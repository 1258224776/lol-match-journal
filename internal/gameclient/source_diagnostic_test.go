package gameclient

import (
	"encoding/json"
	"errors"
	"strings"
	"testing"
)

func TestSourceDiagnosticKeepsFieldAndRowWithoutSourceValues(t *testing.T) {
	cases := []struct {
		name, field string
		mutate      func(map[string]any)
	}{
		{"optional-detail", "visionScore", func(g map[string]any) {
			g["participants"].([]any)[0].(map[string]any)["visionScore"] = "private-secret-value"
		}},
		{"participation", "challenges.killParticipation", func(g map[string]any) {
			g["participants"].([]any)[0].(map[string]any)["challenges"] = map[string]any{"killParticipation": json.Number("1.1")}
		}},
		{"item-history-type", "challenges.legendaryItemUsed", func(g map[string]any) {
			g["participants"].([]any)[0].(map[string]any)["challenges"] = map[string]any{"legendaryItemUsed": []any{"private-secret-value"}}
		}},
		{"invalid-augment", "playerAugment1", func(g map[string]any) {
			p := g["participants"].([]any)[0].(map[string]any)
			p["playerAugment1"] = -1
		}},
		{"duration", "gameDuration", func(g map[string]any) { g["gameDuration"] = 0 }},
		{"identity", "puuid", func(g map[string]any) {
			g["participants"].([]any)[0].(map[string]any)["puuid"] = "private-owner-secret"
		}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			g := fixtureGame()
			tc.mutate(g)
			_, err := DecodePage(fixturePage(t, fixtureGame(), g), fixtureIdentity, 2400)
			if err == nil || !errors.Is(err, ErrSource) {
				t.Fatal("source validation unexpectedly passed")
			}
			var diagnostic *SourceError
			if !errors.As(err, &diagnostic) || diagnostic.Field != tc.field || diagnostic.Row != 1 {
				t.Fatalf("missing safe source diagnostic: %v", err)
			}
			raw, _ := json.Marshal(diagnostic)
			if strings.Contains(string(raw), "private") || strings.Contains(err.Error(), "private") {
				t.Fatal("source value leaked")
			}
		})
	}
}
