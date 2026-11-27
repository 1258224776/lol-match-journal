package backend

import (
	"encoding/json"
	"testing"
)

func numberPointer(v float64) *float64 { return &v }
func TestRadarUsesSameMatchPeersAndMidrankTies(t *testing.T) {
	rows := make([]radarRow, 10)
	for n := range rows {
		rows[n].Owner = n == 9
		for d := range rows[n].Values {
			rows[n].Values[d] = numberPointer(float64(n * 10))
		}
	}
	acc := newRadarAccumulator()
	acc.addMatch(rows)
	got := acc.result()
	if got.Method != "same_match_midrank_percentile" || got.Official || len(got.Dimensions) != 6 {
		t.Fatal("wrong radar semantics")
	}
	for _, d := range got.Dimensions {
		if d.Score == nil || *d.Score != 100 || d.Samples != 1 || d.RawMean == nil || *d.RawMean != 90 {
			t.Fatal("highest peer value not 100 percentile")
		}
	}
	for n := range rows {
		for d := range rows[n].Values {
			rows[n].Values[d] = numberPointer(0)
		}
	}
	acc.addMatch(rows)
	got = acc.result()
	if *got.Dimensions[0].Score != 75 || *got.Dimensions[0].RawMean != 45 || got.Dimensions[0].Samples != 2 {
		t.Fatal("ties not assigned midpoint")
	}
}

func TestRadarProjectionPreservesNullZeroAndMergedValues(t *testing.T) {
	p := Participant{PUUID: "p", ChampionID: 1, DetailVersion: 1, Details: map[string]any{"challenges": map[string]any{"killParticipation": json.Number("0.5")}, "totalHealsOnTeammates": json.Number("0"), "timeCCingOthers": json.Number("12")}}
	values := participantRadarValues(p)
	if values.Participation == nil || *values.Participation != 0.5 || values.Healing == nil || *values.Healing != 0 || values.Shielding != nil || values.Control == nil || *values.Control != 12 {
		t.Fatal("projection conflated zero and missing data")
	}
	incoming := Participant{PUUID: "p", ChampionID: 1, DetailVersion: 1, Details: map[string]any{"totalDamageShieldedOnTeammates": json.Number("20"), "timeCCingOthers": nil}}
	merged, err := mergeParticipant(p, incoming)
	if err != nil {
		t.Fatal(err)
	}
	values = participantRadarValues(merged)
	if values.Shielding == nil || *values.Shielding != 20 || values.Control == nil || *values.Control != 12 || values.Participation == nil {
		t.Fatal("projection ignored merged source values")
	}
	if p.Details["totalDamageShieldedOnTeammates"] != nil {
		t.Fatal("projection modified source details")
	}
	unknown := participantRadarValues(Participant{})
	if unknown.Participation != nil || unknown.Healing != nil || unknown.Shielding != nil || unknown.Control != nil {
		t.Fatal("legacy payload fabricated metrics")
	}
}
func TestRadarMissingPeerOrOwnerIsNotZero(t *testing.T) {
	acc := newRadarAccumulator()
	rows := make([]radarRow, 10)
	for n := range rows {
		rows[n].Owner = n == 0
		for d := range rows[n].Values {
			rows[n].Values[d] = numberPointer(10)
		}
	}
	rows[4].Values[3] = nil
	acc.addMatch(rows)
	got := acc.result()
	if got.Dimensions[3].Score != nil || got.Dimensions[3].Samples != 0 || got.Dimensions[3].RawMean != nil {
		t.Fatal("missing peer imputed as zero")
	}
	if got.Dimensions[0].Score == nil || *got.Dimensions[0].Score != 50 {
		t.Fatal("valid dimension lost")
	}
	empty := newRadarAccumulator()
	empty.addMatch(rows[:1])
	got = empty.result()
	for _, d := range got.Dimensions {
		if d.Score != nil || d.Samples != 0 {
			t.Fatal("single participant produced a comparative score")
		}
	}
}
