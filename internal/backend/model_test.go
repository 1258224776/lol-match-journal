package backend

import (
	"errors"
	"reflect"
	"testing"
	"time"
)

func TestNormalizePreservesRepeatedAugmentIDsInDifferentSlots(t *testing.T) {
	u := modelSample()
	u.Participants[0].Augments = []Augment{{Slot: 6, ID: 123}, {Slot: 2, ID: 456}, {Slot: 1, ID: 123}}
	want := []Augment{{Slot: 1, ID: 123}, {Slot: 2, ID: 456}, {Slot: 6, ID: 123}}
	if err := u.Normalize(); err != nil {
		t.Fatalf("different slots with the same source ID must remain readable: %v", err)
	}
	if !reflect.DeepEqual(u.Participants[0].Augments, want) {
		t.Fatal("source slots were dropped or renumbered", u.Participants[0].Augments)
	}
	hash := u.Participants[0].Fingerprint()
	u.Participants[0].Augments = []Augment{want[2], want[0], want[1]}
	if err := u.Normalize(); err != nil || u.Participants[0].Fingerprint() != hash {
		t.Fatal("normalization must remain idempotent across source array order", err)
	}
	u.Participants[0].Augments = want[:2]
	if u.Participants[0].Fingerprint() == hash {
		t.Fatal("a repeated source slot must remain part of the stored fingerprint")
	}
}

func TestNormalizeStillRejectsInvalidAugmentSlotsAndIDs(t *testing.T) {
	for _, tc := range []struct {
		name     string
		augments []Augment
	}{
		{"same slot different IDs", []Augment{{Slot: 1, ID: 123}, {Slot: 1, ID: 456}}},
		{"same slot same ID", []Augment{{Slot: 1, ID: 123}, {Slot: 1, ID: 123}}},
		{"zero slot", []Augment{{Slot: 0, ID: 123}}},
		{"seventh slot", []Augment{{Slot: 7, ID: 123}}},
		{"zero ID", []Augment{{Slot: 1, ID: 0}}},
		{"negative ID", []Augment{{Slot: 1, ID: -1}}},
		{"ID above bound", []Augment{{Slot: 1, ID: 10000001}}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			u := modelSample()
			u.Participants[0].Augments = tc.augments
			if err := u.Normalize(); !errors.Is(err, ErrInvalid) {
				t.Fatal("invalid source slots or ID accepted", err)
			}
		})
	}
}

func modelSample() MatchUpload {
	yes := true
	n := 10
	return MatchUpload{SchemaVersion: 2, PlatformID: "HN1", RawGameID: "9007199254740993", StartedAt: time.Date(2025, 12, 24, 0, 0, 0, 0, time.UTC), DurationSeconds: 900, QueueID: 2400, GameMode: "KIWI", MapID: 12, GameType: "MATCHED_GAME", GameVersionRaw: "15.24.733.2780", CollectorPUUID: "player-a", Participants: []Participant{{PUUID: "player-a", ChampionID: 1, Win: &yes, Kills: &n, Deaths: &n, Assists: &n, Damage: &n, DamageTaken: &n, Gold: &n, Items: []int{1, 2, 3, 4, 5, 0, 0}, Augments: []Augment{{Slot: 1, ID: 123}}}}}
}
func TestModesCannotMixByMapDateOrAugments(t *testing.T) {
	for _, q := range []int{2400, 450, 420, 440, 400, 430, 480, 490, 65} {
		u := modelSample()
		u.QueueID = q
		switch q {
		case 2400:
		case 450, 65:
			u.GameMode = "ARAM"
			u.Participants[0].Augments = nil
		default:
			u.GameMode = "CLASSIC"
			u.MapID = 11
			u.Participants[0].Augments = nil
		}
		if e := u.Normalize(); e != nil {
			t.Fatalf("queue %d: %v", q, e)
		}
		if u.Patch != "15.24" || u.ModeClass == "" || u.ClassifierVersion != 1 {
			t.Fatal(u)
		}
	}
	for _, mutate := range []func(*MatchUpload){
		func(u *MatchUpload) { u.QueueID = 450 }, func(u *MatchUpload) { u.MapID = 11 },
		func(u *MatchUpload) { u.GameType = "CUSTOM_GAME" }, func(u *MatchUpload) { u.QueueID = 99999 },
	} {
		u := modelSample()
		mutate(&u)
		if u.Normalize() == nil {
			t.Fatal("invalid mode accepted")
		}
	}
}
func TestUnknownVersionsAndLongIDsArePreserved(t *testing.T) {
	u := modelSample()
	u.GameVersionRaw = ""
	if e := u.Normalize(); e != nil {
		t.Fatal(e)
	}
	if u.Patch != "unknown" || u.GameID() != "HN1:9007199254740993" {
		t.Fatal(u)
	}
	u.GameVersionRaw = "16.03.123.456"
	u.Normalize()
	if u.Patch != "16.3" {
		t.Fatal(u.Patch)
	}
}
func TestMissingStatsAreNotZeroAndZeroAugmentsValid(t *testing.T) {
	u := modelSample()
	u.Participants[0].Gold = nil
	u.Participants[0].Augments = []Augment{}
	if e := u.Normalize(); e != nil {
		t.Fatal(e)
	}
	if u.Participants[0].Complete() {
		t.Fatal("missing gold marked complete")
	}
	n := 0
	u.Participants[0].Gold = &n
	if !u.Participants[0].Complete() {
		t.Fatal("explicit zero must be accepted")
	}
}
func TestNormalizationRejectsInvalidIdentityAndItems(t *testing.T) {
	for _, mutate := range []func(*MatchUpload){
		func(u *MatchUpload) { u.RawGameID = "1e20" }, func(u *MatchUpload) { u.CollectorPUUID = "stranger" },
		func(u *MatchUpload) { u.Participants = append(u.Participants, u.Participants[0]) },
		func(u *MatchUpload) { u.Participants[0].Items = []int{1} },
		func(u *MatchUpload) {
			u.Participants[0].Augments = append(u.Participants[0].Augments, Augment{Slot: 1, ID: 456})
		},
	} {
		u := modelSample()
		mutate(&u)
		if u.Normalize() == nil {
			t.Fatal("invalid payload accepted")
		}
	}
}
func TestFingerprintIsStableAcrossChoiceOrder(t *testing.T) {
	u := modelSample()
	u.Participants[0].Augments = []Augment{{Slot: 2, ID: 456}, {Slot: 1, ID: 123}}
	u.Normalize()
	h := u.Participants[0].Fingerprint()
	u.Participants[0].Augments = []Augment{{Slot: 1, ID: 123}, {Slot: 2, ID: 456}}
	u.Normalize()
	if h != u.Participants[0].Fingerprint() {
		t.Fatal("unstable hash")
	}
}
