package backend

import (
	"fmt"
	"math"
	"testing"
)

func TestTeamContributionDoesNotRankPartialTeamsOrMissingStats(t *testing.T) {
	n := 1.0
	p := insightPlayer{Damage: &n, Taken: &n, Participation: &n, Gold: &n, Healing: &n, Shielding: &n, Control: &n}
	team := []insightPlayer{p, p, p, p, p}
	if v := teamContribution(team, 0); v == nil || *v != 50 {
		t.Fatal("ties", v)
	}
	if teamContribution(team[:4], 0) != nil {
		t.Fatal("partial team counted")
	}
	team[4].Control = nil
	if teamContribution(team, 0) != nil {
		t.Fatal("missing stat counted")
	}
}

func TestCompanionHighlightsRequireComparableEvidence(t *testing.T) {
	peer := func(id string, games, scored int, score float64, status string) *companion {
		return &companion{PUUID: id, Games: games, ScoreGames: scored, Score: &score, FriendStatus: status}
	}
	for _, tc := range []struct {
		name                string
		peers               []*companion
		reason              string
		candidate, eligible int
		most, carry, rough  string
	}{
		{"empty", nil, "no_companions", 0, 0, "", "", ""},
		{"friend without shared games", []*companion{peer("friend", 0, 0, 50, "current"), peer("stranger", 1, 0, 0, "unconfirmed")}, "insufficient_samples", 1, 0, "stranger", "", ""},
		{"one eligible friend", []*companion{peer("a", 8, 8, 60, "manual")}, "single_candidate", 1, 1, "a", "", ""},
		{"missing scores", []*companion{peer("a", 8, 4, 60, "current"), peer("b", 8, 0, 40, "historical")}, "insufficient_samples", 2, 0, "a", "", ""},
		{"only one of two eligible", []*companion{peer("a", 8, 8, 60, "current"), peer("b", 8, 4, 40, "historical")}, "single_candidate", 2, 1, "a", "", ""},
		{"rounded tie", []*companion{peer("a", 8, 8, 51.171, "manual"), peer("b", 8, 8, 51.174, "manual")}, "tied", 2, 2, "a", "", ""},
		{"mixed relationships", []*companion{peer("stranger", 100, 100, 99, "unconfirmed"), peer("a", 8, 8, 51.17, "current"), peer("b", 8, 8, 63.88, "historical"), peer("c", 8, 8, 46.47, "pending_absence")}, "ranked", 4, 4, "stranger", "stranger", "c"},
		{"no friend evidence", []*companion{peer("a", 8, 8, 60, "unconfirmed"), peer("b", 8, 8, 40, "unconfirmed")}, "ranked", 2, 2, "a", "a", "b"},
		{"partial best tie", []*companion{peer("a", 8, 8, 60.01, "current"), peer("b", 8, 8, 60.02, "unconfirmed"), peer("c", 8, 8, 40, "unconfirmed")}, "ranked", 3, 3, "a", "", "c"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			h := rankCompanions(tc.peers)
			if h.Reason != tc.reason || h.Scope != "companions" || h.ConfirmedOnly || h.CandidateCount != tc.candidate || h.EligibleCount != tc.eligible {
				t.Fatalf("metadata %+v", h)
			}
			id := func(c *companion) string {
				if c == nil {
					return ""
				}
				return c.PUUID
			}
			if id(h.Most) != tc.most || id(h.Carry) != tc.carry || id(h.Rough) != tc.rough {
				t.Fatalf("unjustified extrema %+v", h)
			}
			if tc.name == "partial best tie" && h.CarryTieCount != 2 {
				t.Fatal("missing tie count", h)
			}
		})
	}
}

func TestCompanionRankingCountsBeforeDisplayLimit(t *testing.T) {
	peers := []*companion{}
	for i := 0; i < 60; i++ {
		score := float64(i)
		peers = append(peers, &companion{PUUID: fmt.Sprint(i), Games: 6, ScoreGames: 6, Score: &score, FriendStatus: "historical"})
	}
	h := rankCompanions(peers)
	if h.CandidateCount != 60 || h.EligibleCount != 60 || h.Carry.PUUID != "59" || h.Rough.PUUID != "0" {
		t.Fatal(h)
	}
}
func TestWilsonSmallSamplesAreUncertain(t *testing.T) {
	a, b := wilson(1, 1)
	if a > 21 || b < 99 {
		t.Fatal(a, b)
	}
	a, b = wilson(50, 100)
	if math.Abs(a-40.383) > 0.01 || math.Abs(b-59.617) > 0.01 {
		t.Fatal(a, b)
	}
}
