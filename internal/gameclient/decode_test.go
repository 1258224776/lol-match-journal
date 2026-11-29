package gameclient

import (
	"encoding/json"
	"strings"
	"testing"
	"time"

	"lol.local/arena/internal/backend"
)

var fixtureIdentity = backend.Identity{PlatformID: "HN1", PUUID: "fixture-owner"}

func fixtureGame() map[string]any {
	p := map[string]any{"puuid": "fixture-owner", "championId": 22, "win": true,
		"kills": 0, "deaths": 3, "assists": 9, "totalDamageDealtToChampions": 12345,
		"totalDamageTaken": 6543, "goldEarned": 9000, "totalHeal": 800}
	for i, n := range []string{"item0", "item1", "item2", "item3", "item4", "item5", "item6"} {
		p[n] = i
	}
	for _, n := range []string{"playerAugment1", "playerAugment2", "playerAugment3", "playerAugment4", "playerAugment5", "playerAugment6"} {
		p[n] = 0
	}
	return map[string]any{"gameId": json.Number("123456789012345678901234"), "gameCreation": int64(1767225600123), "gameDuration": 900,
		"queueId": 2400, "gameMode": "KIWI", "mapId": 12, "gameType": "MATCHED_GAME", "gameVersion": "16.1.123.456",
		"platformId": "HN1", "participants": []any{p}}
}
func fixturePage(t *testing.T, games ...map[string]any) []byte {
	t.Helper()
	entries := make([]any, 0, len(games))
	for _, g := range games {
		entries = append(entries, map[string]any{"json": g})
	}
	b, err := json.Marshal(map[string]any{"games": entries})
	if err != nil {
		t.Fatal(err)
	}
	return b
}
func TestDecodePagePreservesLongIDMillisecondsAndStats(t *testing.T) {
	g := fixtureGame()
	g["participants"].([]any)[0].(map[string]any)["playerAugment3"] = 1234
	p, err := DecodePage(fixturePage(t, g, map[string]any{"gameId": 0}), fixtureIdentity, 2400)
	if err != nil {
		t.Fatal(err)
	}
	if p.RawCount != 2 || len(p.Games) != 1 {
		t.Fatalf("counts = %d/%d", p.RawCount, len(p.Games))
	}
	m := p.Games[0]
	if m.RawGameID != "123456789012345678901234" || !m.StartedAt.Equal(time.UnixMilli(1767225600123)) || m.DurationSeconds != 900 {
		t.Fatalf("metadata mapping failed")
	}
	if m.PlatformID != "HN1" || m.ModeClass != "hextech_aram" || m.Patch != "16.1" || m.CollectorPUUID != "fixture-owner" {
		t.Fatal("normalization failed")
	}
	u := m.Participants[0]
	if u.Kills == nil || *u.Kills != 0 || u.Deaths == nil || *u.Deaths != 3 || u.Assists == nil || *u.Assists != 9 || u.Damage == nil || *u.Damage != 12345 || u.DamageTaken == nil || *u.DamageTaken != 6543 || u.Gold == nil || *u.Gold != 9000 || u.Healing == nil || *u.Healing != 800 || u.Win == nil || !*u.Win {
		t.Fatal("statistics mapping failed")
	}
	if len(u.Items) != 7 || u.Items[6] != 6 || len(u.Augments) != 1 || u.Augments[0] != (backend.Augment{Slot: 3, ID: 1234}) {
		t.Fatal("slot mapping failed")
	}
}
func TestDecodePageDistinguishesMissingFromZero(t *testing.T) {
	g := fixtureGame()
	p := g["participants"].([]any)[0].(map[string]any)
	delete(p, "kills")
	p["totalHeal"] = nil
	got, err := DecodePage(fixturePage(t, g), fixtureIdentity, 2400)
	if err != nil {
		t.Fatal(err)
	}
	u := got.Games[0].Participants[0]
	if u.Kills != nil || u.Healing != nil || u.Augments == nil || len(u.Augments) != 0 {
		t.Fatal("unknown statistics or known empty augments were conflated")
	}
	delete(p, "playerAugment6")
	delete(p, "item6")
	got, err = DecodePage(fixturePage(t, g), fixtureIdentity, 2400)
	if err != nil {
		t.Fatal(err)
	}
	if got.Games[0].Participants[0].Augments != nil || got.Games[0].Participants[0].Items != nil {
		t.Fatal("incomplete slots must be unknown")
	}
}

// A real first-import failed at offset 800 because the source repeated an ID
// across slots. Preserve all source slots through JSON upload serialization.
func TestDecodePagePreservesRepeatedAugmentIDsAcrossSlots(t *testing.T) {
	g := fixtureGame()
	p := g["participants"].([]any)[0].(map[string]any)
	p["playerAugment1"], p["playerAugment3"], p["playerAugment6"] = 1234, 1234, 5678
	items := make([]any, 291)
	for i := range items {
		items[i] = json.Number("3089")
	}
	p["challenges"] = map[string]any{"legendaryItemUsed": items}
	page, err := DecodePage(fixturePage(t, g), fixtureIdentity, 2400)
	if err != nil {
		t.Fatal(err)
	}
	want := []backend.Augment{{Slot: 1, ID: 1234}, {Slot: 3, ID: 1234}, {Slot: 6, ID: 5678}}
	encoded, err := json.Marshal(page.Games[0])
	if err != nil {
		t.Fatal(err)
	}
	var uploaded backend.MatchUpload
	if err := json.Unmarshal(encoded, &uploaded); err != nil {
		t.Fatal(err)
	}
	if err := uploaded.Normalize(); err != nil {
		t.Fatal(err)
	}
	got := uploaded.Participants[0].Augments
	if len(got) != len(want) {
		t.Fatalf("lost source slots: %v", got)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("slot changed: %v", got)
		}
	}
	history := uploaded.Participants[0].Details["challenges"].(map[string]any)["legendaryItemUsed"].([]any)
	if len(history) != len(items) {
		t.Fatal("source item usage history was truncated")
	}
	for _, item := range history {
		if item != json.Number("3089") {
			t.Fatal("source item history changed")
		}
	}
}
func TestDecodePageRejectsIncompatibleOrMalformedData(t *testing.T) {
	cases := map[string]func(map[string]any){
		"queue": func(g map[string]any) { g["queueId"] = 450 }, "mode": func(g map[string]any) { g["gameMode"] = "ARAM" },
		"map": func(g map[string]any) { g["mapId"] = 11 }, "type": func(g map[string]any) { g["gameType"] = "CUSTOM_GAME" },
		"platform": func(g map[string]any) { g["platformId"] = "HN10" }, "platform-null": func(g map[string]any) { g["platformId"] = nil },
		"owner-absent": func(g map[string]any) { g["participants"].([]any)[0].(map[string]any)["puuid"] = "someone-else" },
		"duplicate": func(g map[string]any) {
			g["participants"] = append(g["participants"].([]any), g["participants"].([]any)[0])
		},
		"fractional":    func(g map[string]any) { g["participants"].([]any)[0].(map[string]any)["kills"] = 1.1 },
		"string-stat":   func(g map[string]any) { g["participants"].([]any)[0].(map[string]any)["kills"] = "2" },
		"win-unknown":   func(g map[string]any) { delete(g["participants"].([]any)[0].(map[string]any), "win") },
		"negative-slot": func(g map[string]any) { g["participants"].([]any)[0].(map[string]any)["playerAugment1"] = -1 },
		"id-exponent":   func(g map[string]any) { g["gameId"] = json.Number("1e10") },
		"time-seconds":  func(g map[string]any) { g["gameCreation"] = 1767225600 },
	}
	for name, mutate := range cases {
		t.Run(name, func(t *testing.T) {
			g := fixtureGame()
			mutate(g)
			if _, err := DecodePage(fixturePage(t, g), fixtureIdentity, 2400); err == nil {
				t.Fatal("accepted invalid data")
			}
		})
	}
	for _, raw := range []string{`{}`, `{"games":null}`, `{"games":{}}`, `{"games":[{}]}`, `{"games":[{"json":null}]}`, `{"games":[]} {}`, `null`, `{"games":[],"message":"secret-fixture"`} {
		if _, err := DecodePage([]byte(raw), fixtureIdentity, 2400); err == nil || strings.Contains(err.Error(), "secret-fixture") {
			t.Fatalf("bad response not safely rejected")
		}
	}
	if _, err := DecodePage(fixturePage(t), fixtureIdentity, 450); err == nil {
		t.Fatal("enabled a queue outside this release")
	}
}
func TestDecodePageAcceptsEmptyPageAndAbsentRawPlatform(t *testing.T) {
	p, err := DecodePage(fixturePage(t), fixtureIdentity, 2400)
	if err != nil || p.RawCount != 0 || len(p.Games) != 0 {
		t.Fatal("empty page rejected")
	}
	g := fixtureGame()
	delete(g, "platformId")
	if _, err := DecodePage(fixturePage(t, g), fixtureIdentity, 2400); err != nil {
		t.Fatal(err)
	}
}

func TestDecodePageSettlementProjectionPrivacyAndValidation(t *testing.T) {
	g := fixtureGame()
	p := g["participants"].([]any)[0].(map[string]any)
	p["accessToken"], p["summonerId"] = "private-fixture", json.Number("9007199254740993")
	p["challenges"] = map[string]any{"counter": json.Number("1234.567890123"), "killParticipation": json.Number("0.75")}
	p["missions"] = map[string]any{"progress": []any{json.Number("0"), nil}}
	g["accessToken"] = "private-fixture"
	page, err := DecodePage(fixturePage(t, g), fixtureIdentity, 2400)
	if err != nil {
		t.Fatal(err)
	}
	m := page.Games[0]
	d := m.Participants[0].Details
	if m.DetailVersion != backend.SettlementDetailVersion || m.Participants[0].DetailVersion != backend.SettlementDetailVersion ||
		d["challenges"].(map[string]any)["counter"] != json.Number("1234.567890123") {
		t.Fatal("source projection changed detail version or numeric precision")
	}
	if value, found := d["visionScore"]; !found || value != nil {
		t.Fatal("missing field must remain unknown")
	}
	encoded, err := json.Marshal(m)
	if err != nil || strings.Contains(string(encoded), "private-fixture") || strings.Contains(string(encoded), "summonerId") {
		t.Fatal("source secrets or unrelated identifiers entered the upload")
	}
	p["challenges"].(map[string]any)["accessToken"] = "private-fixture"
	if _, err = DecodePage(fixturePage(t, g), fixtureIdentity, 2400); err == nil || strings.Contains(err.Error(), "private-fixture") {
		t.Fatal("unsafe nested fields must still be rejected without leaking their content")
	}
}
