package backend

import (
	"context"
	"net/http"
	"strings"
	"testing"
	"time"
)

type countingSessions struct {
	*httpSessions
	counts map[string]int
}

func (s *countingSessions) Allow(_ context.Context, key string, n int, _ time.Duration) (bool, error) {
	s.counts[key]++
	return s.counts[key] <= n, nil
}
func (s *countingSessions) BrowserSession(ctx context.Context, token string) (BrowserSession, error) {
	if token == "browser1-other-device" {
		token = "browser1"
	}
	return s.httpSessions.BrowserSession(ctx, token)
}
func newRateFixture() (http.Handler, *countingSessions) {
	_, repo, sessions := newHTTPFixture()
	counted := &countingSessions{httpSessions: sessions, counts: map[string]int{}}
	return NewHandler(repo, counted, strings.Repeat("a", 32), nil, false), counted
}
func TestBrowserRateBudgetsSeparateUsersBehindSameProxy(t *testing.T) {
	h, _ := newRateFixture()
	for i := 0; i < 240; i++ {
		if w := httpRequest(h, "GET", "/api/v2/accounts", "", "browser1", "", ""); w.Code != 200 {
			t.Fatalf("request %d: %d", i, w.Code)
		}
	}
	if w := httpRequest(h, "GET", "/api/v2/accounts", "", "browser1", "", ""); w.Code != 429 {
		t.Fatalf("exhausted user: %d", w.Code)
	}
	if w := httpRequest(h, "GET", "/api/v2/accounts", "", "browser1-other-device", "", ""); w.Code != 429 {
		t.Fatalf("new device bypassed same-account budget: %d", w.Code)
	}
	if w := httpRequest(h, "GET", "/api/v2/accounts", "", "browser2", "", ""); w.Code != 200 {
		t.Fatalf("other user shares the exhausted quota: %d", w.Code)
	}
}
func TestSyncRateBudgetDoesNotExhaustBrowserPolling(t *testing.T) {
	h, _ := newRateFixture()
	for i := 0; i < 3600; i++ {
		if w := httpRequest(h, "GET", "/api/v2/sync/status", "", "", "sync1", ""); w.Code != 200 {
			t.Fatalf("sync %d: %d", i, w.Code)
		}
	}
	if w := httpRequest(h, "GET", "/api/v2/sync/status", "", "", "sync1", ""); w.Code != 429 {
		t.Fatalf("sync should remain bounded: %d", w.Code)
	}
	if w := httpRequest(h, "GET", "/api/v2/accounts", "", "browser1", "", ""); w.Code != 200 {
		t.Fatalf("browser polling blocked by sync: %d", w.Code)
	}
}
func TestInvalidSessionsCannotCreateIndependentRateBudgets(t *testing.T) {
	h, _ := newRateFixture()
	for i := 0; i < 240; i++ {
		if w := httpRequest(h, "GET", "/api/v2/accounts", "", strings.Repeat("x", i%20+1), "", ""); w.Code != 401 {
			t.Fatalf("invalid session %d: %d", i, w.Code)
		}
	}
	if w := httpRequest(h, "GET", "/api/v2/accounts", "", "another-invalid-token", "", ""); w.Code != 429 {
		t.Fatalf("invalid sessions bypassed IP quota: %d", w.Code)
	}
}
