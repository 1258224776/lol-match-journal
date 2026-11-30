package backend

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"
)

type httpRepo struct {
	Repository
	account    Account
	ingests    int
	lastFilter MatchFilter
	bindCalls  int
	users      map[string]User
	userMu     sync.Mutex
}

func (r *httpRepo) UserByName(_ context.Context, name string) (User, error) {
	r.userMu.Lock()
	defer r.userMu.Unlock()
	if u, ok := r.users[name]; ok {
		return u, nil
	}
	return User{}, ErrNotFound
}
func (r *httpRepo) UserByID(_ context.Context, id string) (User, error) {
	r.userMu.Lock()
	defer r.userMu.Unlock()
	for _, u := range r.users {
		if u.ID == id {
			return u, nil
		}
	}
	return User{}, ErrNotFound
}
func (r *httpRepo) ChangePassword(_ context.Context, id, expected, next string) error {
	r.userMu.Lock()
	defer r.userMu.Unlock()
	for name, u := range r.users {
		if u.ID == id && u.PasswordHash == expected {
			u.PasswordHash = next
			u.AuthVersion++
			u.MustChangePassword = false
			u.SetupRequired = u.OnboardingRequired && !u.IsAdmin && !u.EmailVerified
			r.users[name] = u
			return nil
		}
	}
	return ErrConflict
}
func (r *httpRepo) CreateUser(_ context.Context, name, hash string) (User, error) {
	r.userMu.Lock()
	defer r.userMu.Unlock()
	if r.users == nil {
		r.users = map[string]User{}
	}
	if _, ok := r.users[name]; ok {
		return User{}, ErrConflict
	}
	for oldName, u := range r.users {
		if u.ID == "u1" {
			delete(r.users, oldName)
		}
	}
	u := User{ID: "u1", Username: name, PasswordHash: hash, AuthVersion: 1}
	r.users[name] = u
	return u, nil
}

func (r *httpRepo) Account(_ context.Context, user, id string) (Account, error) {
	if user != r.account.UserID || id != r.account.ID {
		return Account{}, ErrNotFound
	}
	return r.account, nil
}
func (r *httpRepo) FindAccount(_ context.Context, user string, id Identity) (Account, error) {
	if user != r.account.UserID || id.PlatformID != r.account.PlatformID || id.PUUID != r.account.PUUID {
		return Account{}, ErrNotFound
	}
	return r.account, nil
}
func (r *httpRepo) GameAccountBound(_ context.Context, id Identity) (bool, error) {
	return sameIdentity(r.account.Identity, id), nil
}
func (r *httpRepo) BindAccount(_ context.Context, user string, id Identity) (Account, error) {
	r.bindCalls++
	if user != r.account.UserID {
		return Account{}, ErrConflict
	}
	return r.account, nil
}
func (r *httpRepo) ListAccounts(_ context.Context, user string) ([]Account, error) {
	if user == r.account.UserID {
		return []Account{r.account}, nil
	}
	return []Account{}, nil
}
func (r *httpRepo) ListMatches(_ context.Context, f MatchFilter) (MatchPage, error) {
	r.lastFilter = f
	return MatchPage{Items: []json.RawMessage{}}, nil
}
func (r *httpRepo) Ingest(context.Context, string, string, MatchUpload) (IngestResult, error) {
	r.ingests++
	return IngestResult{GameID: "HN1:1", Added: 1}, nil
}
func (r *httpRepo) MatchDetail(_ context.Context, user, id string) (json.RawMessage, error) {
	if user != "u1" {
		return nil, ErrNotFound
	}
	return json.RawMessage(`{"game_id":"HN1:1"}`), nil
}

type httpSessions struct {
	SessionStore
	job            SyncJob
	consumed       bool
	allowed        bool
	inviteConsumed bool
	deleted        string
}

func (s *httpSessions) ConsumeInvite(_ context.Context, invite string) error {
	if invite != strings.Repeat("i", 43) || s.inviteConsumed {
		return ErrExpired
	}
	s.inviteConsumed = true
	return nil
}
func (s *httpSessions) NewBrowserSession(_ context.Context, user string, version int64) (string, BrowserSession, error) {
	return "browser1", BrowserSession{UserID: user, CSRF: "csrf1", AuthVersion: version}, nil
}
func (s *httpSessions) DeleteBrowserSession(_ context.Context, token string) error {
	s.deleted = token
	return nil
}

func (s *httpSessions) Allow(context.Context, string, int, time.Duration) (bool, error) {
	return s.allowed, nil
}
func (s *httpSessions) BrowserSession(_ context.Context, token string) (BrowserSession, error) {
	if token == "browser1" {
		return BrowserSession{UserID: "u1", CSRF: "csrf1", AuthVersion: 1}, nil
	}
	if token == "browser2" {
		return BrowserSession{UserID: "u2", CSRF: "csrf2", AuthVersion: 1}, nil
	}
	return BrowserSession{}, ErrUnauthorized
}
func (s *httpSessions) SyncSession(_ context.Context, token string) (SyncJob, error) {
	if token != "sync1" {
		return SyncJob{}, ErrUnauthorized
	}
	return s.job, nil
}
func (s *httpSessions) SyncReceipt(ctx context.Context, token string) (SyncJob, error) {
	return s.SyncSession(ctx, token)
}
func (s *httpSessions) Job(_ context.Context, user, id string) (SyncJob, error) {
	if user != s.job.UserID || id != s.job.ID {
		return SyncJob{}, ErrNotFound
	}
	return s.job, nil
}
func (s *httpSessions) UpdateJob(_ context.Context, j SyncJob, v int) error {
	if v != s.job.Version {
		return ErrConflict
	}
	j.Version = v + 1
	s.job = j
	return nil
}
func (s *httpSessions) RecordUpload(ctx context.Context, token string, j SyncJob, n int) error {
	current, err := s.SyncSession(ctx, token)
	if err != nil {
		return err
	}
	if current.State != "ready" || current.ID != j.ID || current.AccountID != j.AccountID {
		return ErrConflict
	}
	current.Uploaded += n
	current.ProgressAt = time.Now().UnixMilli()
	return s.UpdateJob(ctx, current, current.Version)
}
func (s *httpSessions) ClaimTicket(_ context.Context, ticket string) (string, SyncJob, error) {
	if ticket != "ticket1" || s.consumed {
		return "", SyncJob{}, ErrExpired
	}
	s.consumed = true
	return "sync1", s.job, nil
}
func (s *httpSessions) CreateInvite(context.Context) (string, error) { return "invitation", nil }
func (s *httpSessions) CreateTicket(_ context.Context, user, account string, queue int, version int64, modes ...string) (Ticket, error) {
	s.job.Mode = SyncModeIncremental
	if len(modes) > 0 {
		s.job.Mode = normalizeSyncMode(modes[0])
	}
	s.job.UserID = user
	s.job.AuthVersion = version
	s.job.ExpectedAccountID = account
	s.job.QueueID = queue
	return Ticket{SyncID: s.job.ID, Ticket: "ticket1", ExpiresIn: 60}, nil
}
func newHTTPFixture() (http.Handler, *httpRepo, *httpSessions) {
	id := Identity{PlatformID: "HN1", PUUID: "player-a"}
	repo := &httpRepo{account: Account{ID: "account1", UserID: "u1", Identity: id}, users: map[string]User{"player": {ID: "u1", Username: "player", AuthVersion: 1}, "other": {ID: "u2", Username: "other", AuthVersion: 1}}}
	sessions := &httpSessions{allowed: true, job: SyncJob{ID: "job1", UserID: "u1", AuthVersion: 1, ExpectedAccountID: "account1", AccountID: "account1", QueueID: 2400, Identity: &id, State: "ready", Version: 1, ExpiresAt: time.Now().Add(time.Minute)}}
	return NewHandler(repo, sessions, strings.Repeat("a", 32), func(context.Context) error { return nil }, false), repo, sessions
}
func httpRequest(h http.Handler, method, path, body, cookie, token, csrf string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, path, strings.NewReader(body))
	r.Header.Set("Content-Type", "application/json")
	if cookie != "" {
		r.AddCookie(&http.Cookie{Name: "lol_session", Value: cookie})
	}
	if token != "" {
		r.Header.Set("Authorization", "Bearer "+token)
	}
	if csrf != "" {
		r.Header.Set("X-CSRF-Token", csrf)
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}

func TestHTTPV2BrowserAndSyncCredentialsAreSeparated(t *testing.T) {
	h, _, _ := newHTTPFixture()
	for _, tc := range []struct{ path, cookie, token string }{{"/api/v2/accounts", "", "sync1"}, {"/api/v2/sync/diff", "browser1", ""}, {"/api/v2/accounts", "sync1", ""}} {
		method := "GET"
		if strings.HasSuffix(tc.path, "diff") {
			method = "POST"
		}
		w := httpRequest(h, method, tc.path, `{"game_ids":["1"]}`, tc.cookie, tc.token, "")
		if w.Code != 401 {
			t.Fatalf("%s status=%d body=%s", tc.path, w.Code, w.Body)
		}
	}
}
func TestHTTPV2CSRFAndCrossSiteRejected(t *testing.T) {
	h, _, _ := newHTTPFixture()
	for _, csrf := range []string{"", "wrong"} {
		w := httpRequest(h, "POST", "/api/v2/sync/tickets", `{"account_id":"account1","queue_id":2400}`, "browser1", "", csrf)
		if w.Code != 403 {
			t.Fatal(w.Code, w.Body)
		}
	}
	r := httptest.NewRequest("POST", "/api/v2/auth/login", strings.NewReader(`{"username":"player","password":"long password"}`))
	r.Header.Set("Content-Type", "application/json")
	r.Header.Set("Sec-Fetch-Site", "cross-site")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != 403 {
		t.Fatal(w.Code)
	}
}
func TestHTTPV2AccountAndJobOwnership(t *testing.T) {
	h, repo, _ := newHTTPFixture()
	for _, path := range []string{"/api/v2/matches?account_id=account1", "/api/v2/sync/job1", "/api/v2/matches/HN1:1"} {
		w := httpRequest(h, "GET", path, "", "browser2", "", "")
		if w.Code != 404 {
			t.Fatal(path, w.Code, w.Body)
		}
	}
	if repo.lastFilter.UserID != "" {
		t.Fatal("unauthorized query reached repository")
	}
	w := httpRequest(h, "GET", "/api/v2/matches?account_id=account1&queue_id=450&patch=16.23", "", "browser1", "", "")
	if w.Code != 200 || repo.lastFilter.QueueID != 450 || repo.lastFilter.UserID != "u1" || repo.lastFilter.Patch != "16.23" {
		t.Fatal(w.Code, repo.lastFilter)
	}
}
func TestHTTPV2TicketOneTimeAndExpectedIdentity(t *testing.T) {
	h, _, s := newHTTPFixture()
	s.job.State = "started"
	s.job.Identity = nil
	s.job.AccountID = ""
	if w := httpRequest(h, "POST", "/api/v2/sync/claim", `{"ticket":"ticket1","client_version":"`+MinimumSyncerVersion+`"}`, "", "", ""); w.Code != 200 {
		t.Fatal(w.Code, w.Body)
	}
	if w := httpRequest(h, "POST", "/api/v2/sync/claim", `{"ticket":"ticket1"}`, "", "", ""); w.Code != 410 {
		t.Fatal(w.Code, w.Body)
	}
	w := httpRequest(h, "POST", "/api/v2/sync/identity", `{"platform_id":"HN1","puuid":"different-player"}`, "", "sync1", "")
	if w.Code != 200 || s.job.State != "needs_binding" || s.job.BindingStatus != "unbound" || !s.job.AccountMismatch {
		t.Fatal(w.Code, w.Body, s.job)
	}
	w = httpRequest(h, "POST", "/api/v2/sync/identity", `{"platform_id":"HN1","puuid":"player-a"}`, "", "sync1", "")
	if w.Code != 409 || s.job.Identity.PUUID != "different-player" {
		t.Fatal("identity changed before confirmation", w.Code, w.Body)
	}

}
func TestHTTPV2CannotChangeIdentityAfterReady(t *testing.T) {
	h, _, s := newHTTPFixture()
	w := httpRequest(h, "POST", "/api/v2/sync/identity", `{"platform_id":"HN1","puuid":"other"}`, "", "sync1", "")
	if w.Code != 409 || s.job.Identity.PUUID != "player-a" {
		t.Fatal(w.Code, w.Body)
	}
}

func TestHTTPV2PendingIdentityRetryIsIdempotent(t *testing.T) {
	h, repo, s := newHTTPFixture()
	s.job.State = "needs_binding"
	s.job.ExpectedAccountID = ""
	s.job.AccountID = ""
	repo.account.UserID = "different-owner"
	before := s.job.Version
	w := httpRequest(h, "POST", "/api/v2/sync/identity", `{"platform_id":"HN1","puuid":"player-a"}`, "", "sync1", "")
	if w.Code != 200 || s.job.Version != before {
		t.Fatal(w.Code, w.Body, s.job.Version)
	}
}

func TestHTTPV2UnknownPatchCanBeInspectedSeparately(t *testing.T) {
	h, repo, _ := newHTTPFixture()
	w := httpRequest(h, "GET", "/api/v2/matches?account_id=account1&patch=unknown", "", "browser1", "", "")
	if w.Code != 200 || repo.lastFilter.Patch != "unknown" {
		t.Fatal(w.Code, w.Body)
	}
}
func TestHTTPV2BindingRequiresBrowserOwnerAndPendingState(t *testing.T) {
	h, repo, s := newHTTPFixture()
	s.job.State = "needs_binding"
	s.job.ExpectedAccountID = ""
	s.job.AccountID = ""
	w := httpRequest(h, "POST", "/api/v2/sync/job1/confirm", `{}`, "browser2", "", "csrf2")
	if w.Code != 404 || repo.bindCalls != 0 {
		t.Fatal(w.Code)
	}
	w = httpRequest(h, "POST", "/api/v2/sync/job1/confirm", `{}`, "browser1", "", "csrf1")
	if w.Code != 200 || s.job.State != "ready" || repo.bindCalls != 1 {
		t.Fatal(w.Code, w.Body)
	}
}
func TestHTTPV2LimitsAndDisabledLegacy(t *testing.T) {
	h, _, s := newHTTPFixture()
	if w := httpRequest(h, "GET", "/api/v1/summary", "", "", strings.Repeat("a", 32), ""); w.Code != 410 {
		t.Fatal(w.Code)
	}
	if w := httpRequest(h, "POST", "/api/v2/admin/invites", `{}`, "", "wrong", ""); w.Code != 410 {
		t.Fatal(w.Code)
	}
	if w := httpRequest(h, "POST", "/api/v2/admin/invites", `{}`, "", strings.Repeat("a", 32), ""); w.Code != 410 {
		t.Fatal(w.Code, w.Body)
	}
	if w := httpRequest(h, "POST", "/api/v2/sync/batch", strings.Repeat(" ", 2*1024*1024+1), "", "sync1", ""); w.Code != 413 {
		t.Fatal(w.Code, w.Body)
	}
	s.allowed = false
	if w := httpRequest(h, "GET", "/api/v2/accounts", "", "browser1", "", ""); w.Code != 429 {
		t.Fatal(w.Code)
	}
}
func TestHTTPV2MissingReadyStateAndForeignBatchRejected(t *testing.T) {
	h, repo, s := newHTTPFixture()
	s.job.State = "needs_binding"
	if w := httpRequest(h, "POST", "/api/v2/sync/batch", `{"matches":[]}`, "", "sync1", ""); w.Code != 409 {
		t.Fatal(w.Code)
	}
	s.job.State = "ready"
	payload := `{"matches":[{"schema_version":2,"platform_id":"HN1","raw_game_id":"1","started_at":"2026-11-25T10:00:00Z","duration_seconds":600,"queue_id":450,"map_id":12,"game_mode":"ARAM","game_type":"MATCHED_GAME","game_version_raw":"16.23.1","collector_puuid":"player-a","participants":[]}]}`
	if w := httpRequest(h, "POST", "/api/v2/sync/batch", payload, "", "sync1", ""); w.Code != 400 {
		t.Fatal(w.Code, w.Body)
	}
	if repo.ingests != 0 {
		t.Fatal("foreign queue reached ingest")
	}
}

func TestHTTPV2ClosedRegistrationLoginCookieAndLogout(t *testing.T) {
	h, repo, s := newHTTPFixture()
	for _, path := range []string{"/api/v2/auth/register", "/api/v2/admin/invites"} {
		w := httpRequest(h, "POST", path, `{"username":"new_player","password":"correct password value","invite":"old-invitation"}`, "", strings.Repeat("a", 32), "")
		if w.Code != 410 || s.inviteConsumed {
			t.Fatal("registration not retired", w.Code)
		}
	}
	hash, _ := HashPassword("correct password value")
	u := repo.users["player"]
	u.PasswordHash = hash
	repo.users["player"] = u
	w := httpRequest(h, "POST", "/api/v2/auth/login", `{"username":"player","password":"wrong password value"}`, "", "", "")
	if w.Code != 401 {
		t.Fatal(w.Code)
	}
	w = httpRequest(h, "POST", "/api/v2/auth/login", `{"username":"player","password":"correct password value"}`, "oldbrowser", "", "")
	if w.Code != 200 || s.deleted != "oldbrowser" {
		t.Fatal(w.Code, w.Body)
	}
	if strings.Contains(w.Body.String(), hash) || strings.Contains(w.Body.String(), "correct password value") {
		t.Fatal("credential leaked")
	}
	cookies := w.Result().Cookies()
	if len(cookies) != 1 || !cookies[0].HttpOnly || cookies[0].SameSite != http.SameSiteStrictMode || cookies[0].Path != "/api/v2" {
		t.Fatal(cookies)
	}
	w = httpRequest(h, "POST", "/api/v2/auth/logout", `{}`, "browser1", "", "csrf1")
	if w.Code != 200 || s.deleted != "browser1" || w.Result().Cookies()[0].MaxAge != -1 {
		t.Fatal(w.Code, w.Body)
	}
}

func TestHTTPV2ValidBatchAndComplete(t *testing.T) {
	h, repo, s := newHTTPFixture()
	body := `{"matches":[{"schema_version":2,"platform_id":"HN1","raw_game_id":"1","started_at":"2026-11-25T10:00:00Z","duration_seconds":600,"queue_id":2400,"map_id":12,"game_mode":"KIWI","game_type":"MATCHED_GAME","game_version_raw":"16.23.1","collector_puuid":"player-a","participants":[{"puuid":"player-a","champion_id":1,"is_win":true,"kills":1,"deaths":0,"assists":2,"damage_to_champions":500,"damage_taken":400,"gold_earned":1000,"items":[1001,0,0,0,0,0,0],"augments":[{"slot":1,"augment_id":123}]}]}]}`
	w := httpRequest(h, "POST", "/api/v2/sync/batch", body, "", "sync1", "")
	if w.Code != 200 || repo.ingests != 1 || s.job.Uploaded != 1 {
		t.Fatal(w.Code, w.Body, s.job)
	}
	w = httpRequest(h, "POST", "/api/v2/sync/complete", `{}`, "", "sync1", "")
	if w.Code != 200 || s.job.State != "completed" {
		t.Fatal(w.Code, w.Body)
	}
	w = httpRequest(h, "POST", "/api/v2/sync/batch", body, "", "sync1", "")
	if w.Code != 409 || repo.ingests != 1 {
		t.Fatal(w.Code, w.Body)
	}
}

func TestHTTPV2StrictBodyAndMediaType(t *testing.T) {
	h, _, _ := newHTTPFixture()
	for _, body := range []string{`{"ticket":"ticket1","unexpected":1}`, `{"ticket":"ticket1"} {}`, `null`} {
		w := httpRequest(h, "POST", "/api/v2/sync/claim", body, "", "", "")
		if w.Code != 400 {
			t.Fatal(w.Code, w.Body)
		}
	}
	r := httptest.NewRequest("POST", "/api/v2/sync/claim", strings.NewReader(`{"ticket":"ticket1"}`))
	r.Header.Set("Content-Type", "text/plain")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != 415 {
		t.Fatal(w.Code)
	}
}

var _ Repository = (*httpRepo)(nil)
var _ SessionStore = (*httpSessions)(nil)
