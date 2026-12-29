package backend

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

type annualMockRepo struct {
	*httpRepo
	calls         int
	calledUser    string
	calledAccount string
	calledYear    int
	resp          AnnualSummaryResponse
	err           error
}

func (r *annualMockRepo) AnnualMatches(_ context.Context, userID, accountID string, year int) (AnnualSummaryResponse, error) {
	r.calls++
	r.calledUser = userID
	r.calledAccount = accountID
	r.calledYear = year
	return r.resp, r.err
}

func TestSiteConfigAndAnnualEndpoints(t *testing.T) {
	base := &httpRepo{
		users:   map[string]User{"alice": {ID: "u1", Username: "alice", AuthVersion: 1}},
		account: Account{ID: "acc-1", UserID: "u1", Identity: Identity{PlatformID: "HN1", PUUID: "p1"}},
	}
	repo := &annualMockRepo{
		httpRepo: base,
		resp: AnnualSummaryResponse{
			Year:      2026,
			AccountID: "acc-1",
			Player:    "测试玩家",
			Region:    "艾欧尼亚",
			Period:    "2026.01.05 – 12.28",
			Matches: []AnnualMatch{
				{
					At: "2026-11-19T14:30:00+08:00", Seconds: 960, Win: true, Hero: 222,
					Items: []int{3031, 3006}, Augments: []int{1225}, Squad: []string{"老拍档"},
					SquadHeroes: map[string]int{"老拍档": 254}, K: 12, D: 3, A: 14, Damage: 31200,
					Share: 33.2, Taken: 15000, Gold: 14200, CC: 18, Participation: 78.5, Multi: 3,
				},
			},
		},
	}
	sessions := &httpSessions{allowed: true}
	h := NewHandler(repo, sessions, strings.Repeat("a", 32), nil, false)

	// 1. Public site-config returns 200 with 2-week 2026 annual window.
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v2/site-config", nil))
	if rec.Code != 200 {
		t.Fatalf("site-config status=%d body=%s", rec.Code, rec.Body.String())
	}
	var cfg struct {
		Annual struct {
			Enabled bool   `json:"enabled"`
			Year    int    `json:"year"`
			StartAt string `json:"start_at"`
			EndAt   string `json:"end_at"`
			URL     string `json:"url"`
		} `json:"annual_summary"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &cfg); err != nil {
		t.Fatalf("decode site-config: %v", err)
	}
	if !cfg.Annual.Enabled || cfg.Annual.Year != 2026 || cfg.Annual.URL != "/annual/2026.html" ||
		cfg.Annual.StartAt != "2026-12-28T00:00:00+08:00" || cfg.Annual.EndAt != "2027-01-11T23:59:59+08:00" {
		t.Fatalf("unexpected site-config: %+v", cfg.Annual)
	}

	// 2. Unauthenticated annual/2026 request must be rejected with 401.
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v2/annual/2026", nil))
	if rec.Code != 401 {
		t.Fatalf("unauthenticated annual/2026 status=%d, want 401", rec.Code)
	}

	// 3. Authenticated request returns scoped annual matches.
	cookie, _, err := sessions.NewBrowserSession(context.Background(), "u1", 1)
	if err != nil {
		t.Fatalf("session: %v", err)
	}
	req := httptest.NewRequest(http.MethodGet, "/api/v2/annual/2026?account_id=acc-1", nil)
	req.AddCookie(&http.Cookie{Name: sessionCookie, Value: cookie})
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != 200 {
		t.Fatalf("authenticated annual/2026 status=%d body=%s", rec.Code, rec.Body.String())
	}
	if repo.calledUser != "u1" || repo.calledAccount != "acc-1" || repo.calledYear != 2026 {
		t.Fatalf("unexpected repo args: user=%q account=%q year=%d", repo.calledUser, repo.calledAccount, repo.calledYear)
	}
	var got AnnualSummaryResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil {
		t.Fatalf("decode annual response: %v", err)
	}
	if got.Player != "测试玩家" || got.Region != "艾欧尼亚" || len(got.Matches) != 1 || got.Matches[0].SquadHeroes["老拍档"] != 254 {
		t.Fatalf("unexpected annual payload: %+v", got)
	}

	// 3b. Repeated request (even without explicit account_id) MUST hit cache (calls stays 1).
	req2 := httptest.NewRequest(http.MethodGet, "/api/v2/annual/2026", nil)
	req2.AddCookie(&http.Cookie{Name: sessionCookie, Value: cookie})
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req2)
	if rec.Code != 200 || repo.calls != 1 {
		t.Fatalf("cached annual/2026 status=%d calls=%d, want 200 and calls=1", rec.Code, repo.calls)
	}

	// 4. Overlong account_id rejected with 400.
	badReq := httptest.NewRequest(http.MethodGet, "/api/v2/annual/2026?account_id="+strings.Repeat("x", 65), nil)
	badReq.AddCookie(&http.Cookie{Name: sessionCookie, Value: cookie})
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, badReq)
	if rec.Code != 400 {
		t.Fatalf("overlong account_id status=%d, want 400", rec.Code)
	}
}

func TestRegionDisplayName(t *testing.T) {
	if got := regionDisplayName("hn1"); got != "艾欧尼亚" {
		t.Fatalf("hn1=%q", got)
	}
	if got := regionDisplayName("NJ100"); got != "联盟一区" {
		t.Fatalf("NJ100=%q", got)
	}
	if got := regionDisplayName(""); got != "区服待同步" {
		t.Fatalf("empty=%q", got)
	}
	if got := regionDisplayName("KR"); got != "KR" {
		t.Fatalf("KR=%q", got)
	}
}
