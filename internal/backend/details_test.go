package backend

import (
	"encoding/json"
	"errors"
	"strings"
	"testing"
)

func TestSettlementDetailsRetainNestedFieldsAndNulls(t *testing.T) {
	source := map[string]any{"riotIdGameName": "Synthetic", "teamId": json.Number("100"), "champLevel": json.Number("18"), "totalDamageShieldedOnTeammates": json.Number("0"), "challenges": map[string]any{"killParticipation": json.Number("0.75")}, "summonerId": json.Number("999999"), "puuid": "should-not-be-copied", "accessToken": "synthetic-secret"}
	details, err := ParticipantDetails(source)
	if err != nil {
		t.Fatal(err)
	}
	if details["riotIdGameName"] != "Synthetic" || details["teamId"] != json.Number("100") || details["totalDamageShieldedOnTeammates"] != json.Number("0") {
		t.Fatal("settlement fields lost")
	}
	if value, exists := details["visionScore"]; !exists || value != nil {
		t.Fatal("unknown field is not null")
	}
	for _, key := range []string{"summonerId", "puuid", "accessToken"} {
		if _, ok := details[key]; ok {
			t.Fatal("sensitive unrelated identity retained")
		}
	}
}

func TestSettlementDetailValidationRejectsUnsafeOrExcessiveContent(t *testing.T) {
	for _, details := range []map[string]any{
		{"accessToken": "synthetic-secret"}, {"challenges": map[string]any{"accountId": "synthetic"}},
		{"riotIdGameName": strings.Repeat("x", 1025)}, {"teamId": "100"},
		{"challenges": map[string]any{"killParticipation": json.Number("1e100")}},
		{"challenges": map[string]any{"killParticipation": "0.5"}},
		{"challenges": map[string]any{"killParticipation": []any{json.Number("0.5")}}},
		{"challenges": map[string]any{"killParticipation": true}},
		{"challenges": map[string]any{"killParticipation": json.Number("1.1")}},
	} {
		u := modelSample()
		u.Participants[0].DetailVersion = 1
		u.Participants[0].Details = details
		if err := u.Normalize(); err == nil || strings.Contains(err.Error(), "synthetic-secret") {
			t.Fatal("unsafe details accepted or leaked")
		}
	}
}

func TestDetailsOnlyFillUnknownAndNeverMutateInputs(t *testing.T) {
	if _, details, err := mergeDetails(0, nil, 0, nil); err != nil || details != nil {
		t.Fatal("unknown details became an empty known object")
	}
	old := Participant{PUUID: "p", ChampionID: 1, DetailVersion: 1, Details: map[string]any{"challenges": map[string]any{"killParticipation": json.Number("0.5"), "kda": nil}, "riotIdGameName": "Synthetic"}}
	in := Participant{PUUID: "p", ChampionID: 1, DetailVersion: 1, Details: map[string]any{"challenges": map[string]any{"killParticipation": json.Number("0.50"), "kda": json.Number("3")}, "riotIdGameName": nil}}
	got, err := mergeParticipant(old, in)
	if err != nil {
		t.Fatal(err)
	}
	if got.Details["challenges"].(map[string]any)["kda"] != json.Number("3") || old.Details["challenges"].(map[string]any)["kda"] != nil || got.Details["riotIdGameName"] != "Synthetic" {
		t.Fatal("merge erased values or mutated old data")
	}
	in.Details["riotIdGameName"] = "Different"
	if _, err := mergeParticipant(old, in); !errors.Is(err, ErrConflict) {
		t.Fatal("known conflicting name overwritten")
	}
	legacy := Participant{PUUID: "p", ChampionID: 1}
	in.Details["riotIdGameName"] = "Synthetic"
	if got, err := mergeParticipant(legacy, in); err != nil || got.DetailVersion != 1 || got.Details == nil {
		t.Fatal("old participant not enriched")
	}
}

func TestDetailsCannotContradictCanonicalStatistics(t *testing.T) {
	for _, key := range []string{"kills", "item0", "playerAugment1", "playerAugment6"} {
		u := modelSample()
		u.Participants[0].DetailVersion = 1
		u.Participants[0].Details = map[string]any{key: json.Number("999")}
		if err := u.Normalize(); err == nil {
			t.Fatal("details contradicting core accepted")
		}
	}
	kills := 5
	old := Participant{PUUID: "p", ChampionID: 1, Kills: &kills}
	in := Participant{PUUID: "p", ChampionID: 1, DetailVersion: 1, Details: map[string]any{"kills": json.Number("99")}}
	if _, err := mergeParticipant(old, in); !errors.Is(err, ErrConflict) {
		t.Fatal("details contradicted a previously known core value")
	}
}
