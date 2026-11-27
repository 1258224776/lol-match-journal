package backend

import (
	"net/url"
	"strings"
	"testing"
)

func TestRejectInvalidChampionFilter(t *testing.T) {
	for _, id := range []string{"0", "-1", "nope", "1.5", "1000001", "", "1&champion_id=2"} {
		h, repo, _ := newHTTPFixture()
		w := httpRequest(h, "GET", "/api/v2/matches?account_id=account1&champion_id="+url.QueryEscape(id), "", "browser1", "", "")
		if w.Code != 400 || repo.lastFilter.UserID != "" {
			t.Fatalf("invalid champion %q reached store: %d", id, w.Code)
		}
	}
}

func TestChampionFilter(t *testing.T) {
	h, repo, _ := newHTTPFixture()
	w := httpRequest(h, "GET", "/api/v2/matches?account_id=account1&champion_id=136&patch=16.*", "", "browser1", "", "")
	if w.Code != 200 || repo.lastFilter.ChampionID != 136 || repo.lastFilter.Patch != "16.*" {
		t.Fatal(w.Code, repo.lastFilter)
	}
	w = httpRequest(h, "GET", "/api/v2/matches?account_id=account1&champion_id=1&champion_id=2", "", "browser1", "", "")
	if w.Code != 400 {
		t.Fatal("ambiguous champion filter", w.Code)
	}
}

func TestChampionHistoryPreservesAugmentAllChampions(t *testing.T) {
	// The augment endpoint uses champion_id=0 to mean all champions. Shared
	// account/patch parsing must not apply the match-history-only constraint.
	_, base, sessions := newHTTPFixture()
	repo := &insightsHTTPRepo{httpRepo: base}
	h := NewHandler(repo, sessions, strings.Repeat("a", 32), nil, false)
	w := httpRequest(h, "GET", "/api/v2/augments?account_id=account1&champion_id=0", "", "browser1", "", "")
	if w.Code != 200 || repo.calls != 1 {
		t.Fatal("shared filter rejected all-champion sentinel", w.Code)
	}
}
