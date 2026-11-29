package gameclient

import (
	"encoding/json"
	"fmt"
	"testing"
)

// A full 100-game SUMMARY page, generated without private account data. The
// nested numeric counters exercise the same reviewed detail projection as SGP.
func benchmarkHistoryPage(b *testing.B) []byte {
	b.Helper()
	rows := make([]any, 100)
	for i := range rows {
		g := fixtureGame()
		g["gameId"] = 1000000 + i
		players := make([]any, 10)
		for j := range players {
			p := fixtureGame()["participants"].([]any)[0].(map[string]any)
			if j > 0 {
				p["puuid"] = fmt.Sprintf("fixture-player-%d", j)
			}
			stats := make(map[string]any, 300)
			for k := 0; k < 300; k++ {
				stats[fmt.Sprintf("syntheticSettlementCounter%03d", k)] = json.Number("1234.56789")
			}
			stats["killParticipation"] = json.Number("0.75")
			p["challenges"] = stats
			players[j] = p
		}
		g["participants"] = players
		rows[i] = map[string]any{"json": g}
	}
	raw, err := json.Marshal(map[string]any{"games": rows})
	if err != nil {
		b.Fatal(err)
	}
	return raw
}

func BenchmarkDecodeFullHistoryPage(b *testing.B) {
	raw := benchmarkHistoryPage(b)
	b.SetBytes(int64(len(raw)))
	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		page, err := DecodePage(raw, fixtureIdentity, 2400)
		if err != nil || page.RawCount != 100 || len(page.Games) != 100 {
			b.Fatal("full synthetic page rejected")
		}
	}
}
