package backend

import (
	"errors"
	"testing"
)

func TestParticipantCompletionDoesNotOverwriteKnownValues(t *testing.T) {
	a, b := 10, 11
	yes := true
	old := Participant{PUUID: "p", ChampionID: 1, Win: &yes, Damage: &a, Items: []int{1, 0, 0, 0, 0, 0, 0}, Augments: []Augment{}}
	incoming := Participant{PUUID: "p", ChampionID: 1, Win: &yes, Gold: &b}
	merged, err := mergeParticipant(old, incoming)
	if err != nil || merged.Damage == nil || *merged.Damage != 10 || merged.Gold == nil || *merged.Gold != 11 || merged.Items == nil || merged.Augments == nil {
		t.Fatal("known data erased", merged, err)
	}
	incoming.Damage = &b
	if _, err = mergeParticipant(old, incoming); !errors.Is(err, ErrConflict) {
		t.Fatal("contradiction accepted", err)
	}
}

func TestKnownEmptyAugmentsConflictWithChangedSelection(t *testing.T) {
	old := Participant{PUUID: "p", ChampionID: 1, Augments: []Augment{}}
	incoming := Participant{PUUID: "p", ChampionID: 1, Augments: []Augment{{Slot: 1, ID: 5}}}
	if _, err := mergeParticipant(old, incoming); !errors.Is(err, ErrConflict) {
		t.Fatal("known empty selection overwritten", err)
	}
	old.Augments = nil
	if merged, err := mergeParticipant(old, incoming); err != nil || len(merged.Augments) != 1 {
		t.Fatal("unknown selection not supplemented", err)
	}
}
