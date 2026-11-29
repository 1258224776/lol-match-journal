package backend

import (
	"encoding/json"
	"reflect"
	"strings"
	"testing"
)

func settlementSources(u MatchUpload) (map[string]any, []map[string]any) {
	match := map[string]any{"queueId": json.Number("2400"), "gameVersion": u.GameVersionRaw,
		"teams": []any{map[string]any{"teamId": json.Number("100")}}, "accessToken": "excluded"}
	players := []map[string]any{{"kills": json.Number("10"), "teamId": json.Number("100"),
		"challenges":     map[string]any{"preciseCounter": json.Number("1234.567890123"), "killParticipation": json.Number("0.75")},
		"missions":       map[string]any{"progress": []any{json.Number("0"), nil, json.Number("2")}},
		"riotIdGameName": "<Test>&玩家", "summonerId": json.Number("123"), "puuid": "excluded", "accessToken": "excluded"}}
	return match, players
}

func TestNormalizeSettlementSourceMatchesLegacyProjectionAndOwnsDetails(t *testing.T) {
	legacy, got := modelSample(), modelSample()
	match, players := settlementSources(got)
	var err error
	legacy.DetailVersion = SettlementDetailVersion
	legacy.Details, err = MatchDetails(match)
	if err != nil {
		t.Fatal(err)
	}
	for i := range legacy.Participants {
		legacy.Participants[i].DetailVersion = SettlementDetailVersion
		legacy.Participants[i].Details, err = ParticipantDetails(players[i])
		if err != nil {
			t.Fatal(err)
		}
	}
	if err = legacy.Normalize(); err != nil {
		t.Fatal(err)
	}
	if err = got.NormalizeSettlementSource(match, players); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(got, legacy) {
		t.Fatal("single normalization changed projected values or canonical fields")
	}
	for _, key := range []string{"puuid", "summonerId", "accessToken"} {
		if _, found := got.Participants[0].Details[key]; found {
			t.Fatal("unreviewed source identity was retained")
		}
	}
	if value, found := got.Participants[0].Details["visionScore"]; !found || value != nil {
		t.Fatal("missing optional source field must remain an explicit null")
	}
	players[0]["challenges"].(map[string]any)["preciseCounter"] = json.Number("5")
	players[0]["missions"].(map[string]any)["progress"].([]any)[0] = json.Number("9")
	match["teams"].([]any)[0].(map[string]any)["teamId"] = json.Number("200")
	if !reflect.DeepEqual(got, legacy) {
		t.Fatal("source mutation leaked through returned detail maps or slices")
	}
	got.Participants[0].Details["challenges"].(map[string]any)["accessToken"] = "must be rejected"
	if err = got.Normalize(); err == nil {
		t.Fatal("a previous successful projection must never skip future validation")
	}
}

func TestNormalizeSettlementSourceRetainsFullValidation(t *testing.T) {
	cases := map[string]func(*MatchUpload, map[string]any, []map[string]any){
		"queue":              func(u *MatchUpload, _ map[string]any, _ []map[string]any) { u.QueueID = 450 },
		"owner":              func(u *MatchUpload, _ map[string]any, _ []map[string]any) { u.CollectorPUUID = "different-owner" },
		"schema":             func(u *MatchUpload, _ map[string]any, _ []map[string]any) { u.SchemaVersion = 3 },
		"contradictory-stat": func(_ *MatchUpload, _ map[string]any, p []map[string]any) { p[0]["kills"] = json.Number("99") },
		"secret-nested": func(_ *MatchUpload, _ map[string]any, p []map[string]any) {
			p[0]["challenges"] = map[string]any{"accessToken": "private"}
		},
		"bad-number": func(_ *MatchUpload, _ map[string]any, p []map[string]any) {
			p[0]["challenges"] = map[string]any{"counter": json.Number("1e100")}
		},
		"bad-string": func(_ *MatchUpload, _ map[string]any, p []map[string]any) {
			p[0]["riotIdGameName"] = strings.Repeat("x", 1025)
		},
		"nested-limit": func(_ *MatchUpload, _ map[string]any, p []map[string]any) {
			p[0]["missions"] = map[string]any{"progress": make([]any, 4097)}
		},
		"missing-player": func(_ *MatchUpload, _ map[string]any, p []map[string]any) { p[0] = nil },
	}
	for name, mutate := range cases {
		t.Run(name, func(t *testing.T) {
			u := modelSample()
			match, players := settlementSources(u)
			mutate(&u, match, players)
			if err := u.NormalizeSettlementSource(match, players); err == nil {
				t.Fatal("invalid source or canonical match accepted")
			}
		})
	}
	for _, missingMatch := range []bool{false, true} {
		u := modelSample()
		match, players := settlementSources(u)
		if missingMatch {
			match = nil
		} else {
			players = nil
		}
		if err := u.NormalizeSettlementSource(match, players); err == nil {
			t.Fatal("mismatched source objects accepted")
		}
	}
}

func TestNormalizeSettlementSourceKeepsParticipantAssociationAfterSorting(t *testing.T) {
	u := modelSample()
	first, second := u.Participants[0], modelSample().Participants[0]
	first.PUUID, second.ChampionID = "player-z", 2
	u.Participants = []Participant{first, second}
	match := map[string]any{"queueId": json.Number("2400")}
	players := []map[string]any{
		{"riotIdGameName": "Z", "championId": json.Number("1"), "teamId": json.Number("100")},
		{"riotIdGameName": "A", "championId": json.Number("2"), "teamId": json.Number("200")},
	}
	if err := u.NormalizeSettlementSource(match, players); err != nil {
		t.Fatal(err)
	}
	if u.Participants[0].PUUID != "player-a" || u.Participants[0].Details["riotIdGameName"] != "A" ||
		u.Participants[1].PUUID != "player-z" || u.Participants[1].Details["riotIdGameName"] != "Z" {
		t.Fatal("participant sorting mixed settlement identities")
	}
}
