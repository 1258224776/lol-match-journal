package backend

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
)

type insightsHTTPRepo struct {
	*httpRepo
	calls         int
	strangerCalls int
}

func (r *insightsHTTPRepo) Insights(_ context.Context, f MatchFilter) (json.RawMessage, error) {
	r.calls++
	return json.RawMessage(`{"games":2}`), nil
}
func (r *insightsHTTPRepo) StrangerHonor(_ context.Context, f MatchFilter) (json.RawMessage, error) {
	r.strangerCalls++
	r.lastFilter = f
	return json.RawMessage(`{"reason":"no_matches","games":0,"items":[]}`), nil
}
func (r *insightsHTTPRepo) AugmentStats(_ context.Context, f MatchFilter, c int, scope string) (json.RawMessage, error) {
	r.calls++
	if scope != "personal" && scope != "observed" {
		return nil, ErrInvalid
	}
	return json.RawMessage(`{"items":[]}`), nil
}
func (r *insightsHTTPRepo) MarkCompanion(ctx context.Context, user, account, pu string, friend bool) error {
	if _, e := r.Account(ctx, user, account); e != nil {
		return e
	}
	r.calls++
	return nil
}
func TestInsightsHTTPRequiresOwnerAndCSRF(t *testing.T) {
	_, base, sessions := newHTTPFixture()
	repo := &insightsHTTPRepo{httpRepo: base}
	h := NewHandler(repo, sessions, strings.Repeat("a", 32), nil, false)
	for _, tc := range []struct {
		method, path, body, cookie, csrf string
		code                             int
	}{
		{"GET", "/api/v2/insights?account_id=account1", "", "", "", 401},
		{"GET", "/api/v2/insights?account_id=foreign", "", "browser1", "", 404},
		{"GET", "/api/v2/insights?account_id=account1", "", "browser1", "", 200},
		{"GET", "/api/v2/stranger-honor?account_id=account1", "", "", "", 401},
		{"GET", "/api/v2/stranger-honor?account_id=foreign", "", "browser1", "", 404},
		{"GET", "/api/v2/stranger-honor?account_id=account1&queue_id=1", "", "browser1", "", 400},
		{"GET", "/api/v2/stranger-honor?account_id=account1&patch=bad", "", "browser1", "", 400},
		{"GET", "/api/v2/stranger-honor?account_id=account1&queue_id=450&patch=16.*", "", "browser1", "", 200},
		{"GET", "/api/v2/augments?account_id=account1&champion_id=abc", "", "browser1", "", 400},
		{"GET", "/api/v2/augments?account_id=account1&champion_id=0", "", "browser1", "", 200},
		{"GET", "/api/v2/augments?account_id=account1&scope=all-users", "", "browser1", "", 400},
		{"POST", "/api/v2/companions", `{"account_id":"account1","puuid":"p","is_friend":true}`, "browser1", "", 403},
		{"POST", "/api/v2/companions", `{"account_id":"foreign","puuid":"p","is_friend":true}`, "browser1", "csrf1", 404},
	} {
		w := httpRequest(h, tc.method, tc.path, tc.body, tc.cookie, "", tc.csrf)
		if w.Code != tc.code {
			t.Fatalf("%s got %d want %d", tc.path, w.Code, tc.code)
		}
	}
	if repo.strangerCalls != 1 || repo.lastFilter.UserID != "u1" || repo.lastFilter.QueueID != 450 || repo.lastFilter.Patch != "16.*" {
		t.Fatal("unexpected stranger honor query", repo.strangerCalls, repo.lastFilter)
	}
}
