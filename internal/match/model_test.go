package match

import (
	"testing"
	"time"
)

func fixture() Upload {
	return Upload{Version: 1, PlatformID: "HN1", RawGameID: "9007199254740993", StartedAt: time.Date(2026, 11, 25, 10, 0, 0, 0, time.UTC), Duration: 600, Mode: "arena", Patch: "unknown", CollectorPUUID: "player-a", Participants: []Participant{{PUUID: "player-a", ChampionID: 1, Win: boolPtr(true)}}, Timeline: []Sample{{Second: 0}, {Second: 5}}}
}
func boolPtr(v bool) *bool { return &v }
func TestCanonicalIDPreservesLargeNumbers(t *testing.T) {
	u := fixture()
	if err := u.Validate(); err != nil {
		t.Fatal(err)
	}
	if u.GameID() != "HN1:9007199254740993" {
		t.Fatal(u.GameID())
	}
}
func TestRejectInvalidUploads(t *testing.T) {
	for _, tc := range []struct {
		name   string
		change func(*Upload)
	}{
		{"unknown result", func(u *Upload) { u.Participants[0].Win = nil }},
		{"duplicate participant", func(u *Upload) { u.Participants = append(u.Participants, u.Participants[0]) }},
		{"unordered timeline", func(u *Upload) { u.Timeline = []Sample{{Second: 10}, {Second: 5}} }},
		{"outside match", func(u *Upload) { u.Timeline = []Sample{{Second: 601}} }},
		{"wrong collector", func(u *Upload) { u.CollectorPUUID = "missing" }},
		{"invalid platform", func(u *Upload) { u.PlatformID = "HN1:other" }},
		{"negative stat", func(u *Upload) { v := -1; u.Participants[0].Kills = &v }},
		{"duplicate augment slot", func(u *Upload) { u.Participants[0].Augments = []Augment{{Slot: 1, ID: 12}, {Slot: 1, ID: 13}} }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			u := fixture()
			tc.change(&u)
			if u.Validate() == nil {
				t.Fatal("accepted invalid upload")
			}
		})
	}
}
