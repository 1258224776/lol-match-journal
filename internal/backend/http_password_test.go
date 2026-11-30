package backend

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"
)

const passwordBefore = "old-password-12345"
const passwordAfter = "new-password-67890"

func passwordBody(current, next string) string {
	b, _ := json.Marshal(map[string]string{"current_password": current, "new_password": next})
	return string(b)
}

func TestHTTPPasswordRequiresBrowserCSRFAndOrigin(t *testing.T) {
	h, _, _ := newHTTPFixture()
	for _, tc := range []struct {
		name, cookie, bearer, csrf, origin string
		status                             int
	}{
		{name: "anonymous", status: 401},
		{name: "sync token", bearer: "sync1", status: 401},
		{name: "missing csrf", cookie: "browser1", status: 403},
		{name: "wrong csrf", cookie: "browser1", csrf: "wrong", status: 403},
		{name: "cross origin", cookie: "browser1", csrf: "csrf1", origin: "https://attacker.invalid", status: 403},
	} {
		t.Run(tc.name, func(t *testing.T) {
			r := httptest.NewRequest("POST", "/api/v2/auth/password", strings.NewReader(passwordBody(passwordBefore, passwordAfter)))
			r.Header.Set("Content-Type", "application/json")
			r.Header.Set("X-CSRF-Token", tc.csrf)
			r.Header.Set("Origin", tc.origin)
			if tc.cookie != "" {
				r.AddCookie(&http.Cookie{Name: sessionCookie, Value: tc.cookie})
			}
			if tc.bearer != "" {
				r.Header.Set("Authorization", "Bearer "+tc.bearer)
			}
			w := httptest.NewRecorder()
			h.ServeHTTP(w, r)
			if w.Code != tc.status {
				t.Fatalf("status=%d want=%d body=%s", w.Code, tc.status, w.Body)
			}
		})
	}
}

func TestHTTPPasswordRejectsWrongCurrentAndInvalidNew(t *testing.T) {
	h, repo, _ := newHTTPFixture()
	hash, err := HashPassword(passwordBefore)
	if err != nil {
		t.Fatal(err)
	}
	repo.users = map[string]User{"player": {ID: "u1", Username: "player", PasswordHash: hash, AuthVersion: 1}}
	for _, tc := range []struct{ name, current, next, message string }{
		{"wrong current", "incorrect-password", passwordAfter, "current password is incorrect"},
		{"too short", passwordBefore, "12345", "at least 6 characters"},
		{"utf8 too short", passwordBefore, strings.Repeat("密", 5), "at least 6 characters"},
		{"too long", passwordBefore, strings.Repeat("x", 129), "at most 128 bytes"},
		{"utf8 too long", passwordBefore, strings.Repeat("密", 43), "at most 128 bytes"},
		{"unchanged", passwordBefore, passwordBefore, "new password must differ from current password"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			w := httpRequest(h, "POST", "/api/v2/auth/password", passwordBody(tc.current, tc.next), "browser1", "", "csrf1")
			if w.Code != 400 || !strings.Contains(w.Body.String(), tc.message) {
				t.Fatalf("status=%d body=%s", w.Code, w.Body)
			}
			if repo.users["player"].PasswordHash != hash {
				t.Fatal("rejected request changed password")
			}
		})
	}
}

func TestHTTPMeIncludesUsername(t *testing.T) {
	h, repo, _ := newHTTPFixture()
	repo.users = map[string]User{"player": {ID: "u1", Username: "player", AuthVersion: 1}}
	w := httpRequest(h, "GET", "/api/v2/auth/me", "", "browser1", "", "")
	var me map[string]any
	if err := json.Unmarshal(w.Body.Bytes(), &me); err != nil {
		t.Fatal(err)
	}
	if w.Code != 200 || me["username"] != "player" || me["csrf"] != "csrf1" {
		t.Fatalf("status=%d body=%s", w.Code, w.Body)
	}
}

type passwordTestRepo struct {
	*httpRepo
	writeError, readError error
	beforeWrite           func()
}

func (r *passwordTestRepo) ChangePassword(ctx context.Context, id, expected, next string) error {
	if r.beforeWrite != nil {
		r.beforeWrite()
	}
	if r.writeError != nil {
		return r.writeError
	}
	return r.httpRepo.ChangePassword(ctx, id, expected, next)
}
func (r *passwordTestRepo) UserByID(ctx context.Context, id string) (User, error) {
	if r.readError != nil {
		return User{}, r.readError
	}
	return r.httpRepo.UserByID(ctx, id)
}

type passwordTestSessions struct {
	*httpSessions
	mu                 sync.Mutex
	browsers           map[string]BrowserSession
	created            int
	deleteError        error
	beforeCreate       func()
	passwordRateDenied bool
	rateError          error
}

func (s *passwordTestSessions) BrowserSession(_ context.Context, token string) (BrowserSession, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if b, ok := s.browsers[token]; ok {
		return b, nil
	}
	return BrowserSession{}, ErrUnauthorized
}
func (s *passwordTestSessions) NewBrowserSession(_ context.Context, user string, version int64) (string, BrowserSession, error) {
	if s.beforeCreate != nil {
		s.beforeCreate()
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.created++
	token := fmt.Sprintf("fresh%d", s.created)
	b := BrowserSession{UserID: user, AuthVersion: version, CSRF: "csrf-" + token}
	s.browsers[token] = b
	return token, b, nil
}
func (s *passwordTestSessions) DeleteBrowserSession(_ context.Context, token string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.deleteError != nil {
		return s.deleteError
	}
	delete(s.browsers, token)
	return nil
}
func (s *passwordTestSessions) Allow(_ context.Context, _ string, limit int, _ time.Duration) (bool, error) {
	if s.rateError != nil {
		return false, s.rateError
	}
	return !s.passwordRateDenied || limit != 5, nil
}
func newPasswordFixture(t *testing.T) (http.Handler, *passwordTestRepo, *passwordTestSessions) {
	t.Helper()
	_, base, sessions := newHTTPFixture()
	hash, err := HashPassword(passwordBefore)
	if err != nil {
		t.Fatal(err)
	}
	base.users["player"] = User{ID: "u1", Username: "player", PasswordHash: hash, AuthVersion: 1}
	repo := &passwordTestRepo{httpRepo: base}
	s := &passwordTestSessions{httpSessions: sessions, browsers: map[string]BrowserSession{
		"browser1":              {UserID: "u1", CSRF: "csrf1", AuthVersion: 1},
		"browser1-other-device": {UserID: "u1", CSRF: "csrf-other", AuthVersion: 1},
		"browser2":              {UserID: "u2", CSRF: "csrf2", AuthVersion: 1},
	}}
	return NewHandler(repo, s, strings.Repeat("a", 32), nil, true), repo, s
}
func loginBody(password string) string {
	b, _ := json.Marshal(map[string]string{"username": "player", "password": password})
	return string(b)
}
func TestHTTPPasswordSuccessRevokesOldCredentialsAndAllowsFreshLogin(t *testing.T) {
	h, repo, _ := newPasswordFixture(t)
	w := httpRequest(h, "POST", "/api/v2/auth/password", passwordBody(passwordBefore, passwordAfter), "browser1", "", "csrf1")
	if w.Code != 200 || strings.TrimSpace(w.Body.String()) != `{"changed":true,"reauthenticate":true}` {
		t.Fatalf("status=%d body=%s", w.Code, w.Body)
	}
	if cookies := w.Header().Values("Set-Cookie"); len(cookies) != 0 {
		t.Fatal("delayed password response can overwrite a newer login cookie", cookies)
	}
	user, _ := repo.UserByID(context.Background(), "u1")
	if user.AuthVersion != 2 || !VerifyPassword(user.PasswordHash, passwordAfter) || VerifyPassword(user.PasswordHash, passwordBefore) {
		t.Fatal("password/version not changed")
	}
	for _, cookie := range []string{"browser1", "browser1-other-device"} {
		if old := httpRequest(h, "GET", "/api/v2/auth/me", "", cookie, "", ""); old.Code != 401 {
			t.Fatal("old browser accepted", old.Code)
		}
	}
	if other := httpRequest(h, "GET", "/api/v2/auth/me", "", "browser2", "", ""); other.Code != 200 {
		t.Fatal("other user's session revoked", other.Code)
	}
	for _, path := range []string{"/api/v2/sync/status", "/api/v2/sync/identity"} {
		method := "POST"
		if strings.HasSuffix(path, "status") {
			method = "GET"
		}
		if old := httpRequest(h, method, path, `{}`, "", "sync1", ""); old.Code != 401 {
			t.Fatal("old sync accepted", path, old.Code)
		}
	}
	if old := httpRequest(h, "POST", "/api/v2/sync/claim", `{"ticket":"ticket1"}`, "", "", ""); old.Code != 401 {
		t.Fatal("old ticket accepted", old.Code)
	}
	if old := httpRequest(h, "POST", "/api/v2/auth/login", loginBody(passwordBefore), "", "", ""); old.Code != 401 {
		t.Fatal("old password accepted", old.Code)
	}
	fresh := httpRequest(h, "POST", "/api/v2/auth/login", loginBody(passwordAfter), "", "", "")
	if fresh.Code != 200 {
		t.Fatal(fresh.Code, fresh.Body)
	}
	if strings.Contains(fresh.Body.String(), "pbkdf2") || strings.Contains(fresh.Body.String(), passwordAfter) {
		t.Fatal("credentials leaked")
	}
	if me := httpRequest(h, "GET", "/api/v2/auth/me", "", fresh.Result().Cookies()[0].Value, "", ""); me.Code != 200 {
		t.Fatal("fresh login rejected", me.Code)
	}
	if accounts, err := repo.ListAccounts(context.Background(), "u1"); err != nil || len(accounts) != 1 {
		t.Fatal("account binding lost", err)
	}
}

func TestHTTPPasswordAcceptsLengthBoundaries(t *testing.T) {
	for _, next := range []string{"123456", "player", strings.Repeat("🔒", 6), strings.Repeat("x", 128)} {
		h, _, _ := newPasswordFixture(t)
		w := httpRequest(h, "POST", "/api/v2/auth/password", passwordBody(passwordBefore, next), "browser1", "", "csrf1")
		if w.Code != 200 {
			t.Fatalf("bytes=%d status=%d body=%s", len(next), w.Code, w.Body)
		}
		if login := httpRequest(h, "POST", "/api/v2/auth/login", loginBody(next), "", "", ""); login.Code != 200 {
			t.Fatalf("new password login: bytes=%d status=%d", len(next), login.Code)
		}
	}
}

func TestHTTPPasswordFailureDoesNotChangeCredentials(t *testing.T) {
	for _, tc := range []struct {
		name   string
		err    error
		status int
	}{
		{"conflict", ErrConflict, 409}, {"database write", errors.New("database failed"), 503},
	} {
		t.Run(tc.name, func(t *testing.T) {
			h, repo, _ := newPasswordFixture(t)
			repo.writeError = tc.err
			w := httpRequest(h, "POST", "/api/v2/auth/password", passwordBody(passwordBefore, passwordAfter), "browser1", "", "csrf1")
			if w.Code != tc.status || len(w.Result().Cookies()) != 0 {
				t.Fatal(w.Code, w.Body)
			}
			u, _ := repo.UserByID(context.Background(), "u1")
			if u.AuthVersion != 1 || !VerifyPassword(u.PasswordHash, passwordBefore) {
				t.Fatal("failed write changed credentials")
			}
			if me := httpRequest(h, "GET", "/api/v2/auth/me", "", "browser1", "", ""); me.Code != 200 {
				t.Fatal("failed write revoked session")
			}
		})
	}
}

func TestHTTPPasswordRevocationSurvivesRedisCleanupFailure(t *testing.T) {
	h, _, s := newPasswordFixture(t)
	s.deleteError = errors.New("redis cleanup failed")
	w := httpRequest(h, "POST", "/api/v2/auth/password", passwordBody(passwordBefore, passwordAfter), "browser1", "", "csrf1")
	if w.Code != 200 {
		t.Fatal("committed password reported as failure", w.Code, w.Body)
	}
	for _, token := range []string{"browser1", "browser1-other-device"} {
		if me := httpRequest(h, "GET", "/api/v2/auth/me", "", token, "", ""); me.Code != 401 {
			t.Fatal("cleanup failure allowed old auth", me.Code)
		}
	}
}

func TestHTTPPasswordConcurrentChangesHaveOneWinner(t *testing.T) {
	h, repo, _ := newPasswordFixture(t)
	arrived := make(chan struct{}, 2)
	release := make(chan struct{})
	repo.beforeWrite = func() { arrived <- struct{}{}; <-release }
	results := make(chan *httptest.ResponseRecorder, 2)
	for _, next := range []string{passwordAfter, "alternate-password-123"} {
		go func(next string) {
			results <- httpRequest(h, "POST", "/api/v2/auth/password", passwordBody(passwordBefore, next), "browser1", "", "csrf1")
		}(next)
	}
	for i := 0; i < 2; i++ {
		select {
		case <-arrived:
		case <-time.After(5 * time.Second):
			close(release)
			t.Fatal("both requests did not reach CAS")
		}
	}
	close(release)
	statuses := map[int]int{}
	for i := 0; i < 2; i++ {
		statuses[(<-results).Code]++
	}
	if statuses[200] != 1 || statuses[409] != 1 {
		t.Fatal(statuses)
	}
	u, _ := repo.UserByID(context.Background(), "u1")
	if u.AuthVersion != 2 {
		t.Fatal("credential version incremented incorrectly", u.AuthVersion)
	}
}

func TestHTTPPasswordOldLoginCannotCreateUsableSession(t *testing.T) {
	h, _, s := newPasswordFixture(t)
	arrived, release := make(chan struct{}), make(chan struct{})
	s.beforeCreate = func() { close(arrived); <-release }
	result := make(chan *httptest.ResponseRecorder, 1)
	go func() { result <- httpRequest(h, "POST", "/api/v2/auth/login", loginBody(passwordBefore), "", "", "") }()
	select {
	case <-arrived:
	case <-time.After(5 * time.Second):
		close(release)
		t.Fatal("login did not reach session creation")
	}
	changed := httpRequest(h, "POST", "/api/v2/auth/password", passwordBody(passwordBefore, passwordAfter), "browser1", "", "csrf1")
	close(release)
	oldLogin := <-result
	if changed.Code != 200 || oldLogin.Code != 401 || len(oldLogin.Result().Cookies()) != 0 {
		t.Fatal("old login survived reset", changed.Code, oldLogin.Code)
	}
	if me := httpRequest(h, "GET", "/api/v2/auth/me", "", "fresh1", "", ""); me.Code != 401 {
		t.Fatal("racing session usable", me.Code)
	}
}

func TestHTTPPasswordStaleAndUnavailableAuthFailClosed(t *testing.T) {
	for _, tc := range []struct {
		name    string
		version int64
		err     error
		status  int
	}{
		{"stale", 2, nil, 401}, {"missing version", 0, nil, 401}, {"missing user", 1, ErrNotFound, 401}, {"database unavailable", 1, errors.New("unavailable"), 503},
	} {
		t.Run(tc.name, func(t *testing.T) {
			h, repo, s := newPasswordFixture(t)
			b := s.browsers["browser1"]
			b.AuthVersion = tc.version
			s.browsers["browser1"] = b
			repo.readError = tc.err
			w := httpRequest(h, "POST", "/api/v2/auth/password", passwordBody(passwordBefore, passwordAfter), "browser1", "", "csrf1")
			if w.Code != tc.status {
				t.Fatal(w.Code, w.Body)
			}
		})
	}
}

func TestHTTPPasswordDedicatedRateAndHashCapacity(t *testing.T) {
	h, repo, s := newPasswordFixture(t)
	s.passwordRateDenied = true
	w := httpRequest(h, "POST", "/api/v2/auth/password", passwordBody(passwordBefore, passwordAfter), "browser1", "", "csrf1")
	if w.Code != 429 || w.Header().Get("Retry-After") == "" {
		t.Fatal("password rate not enforced", w.Code)
	}
	s.passwordRateDenied = false
	s.rateError = errors.New("redis unavailable")
	if w = httpRequest(h, "POST", "/api/v2/auth/password", passwordBody(passwordBefore, passwordAfter), "browser1", "", "csrf1"); w.Code != 503 {
		t.Fatal(w.Code)
	}
	s.rateError = nil
	direct := &httpHandler{repo: repo, sessions: s, hashSlots: make(chan struct{}, 1)}
	direct.hashSlots <- struct{}{}
	r := httptest.NewRequest("POST", "/api/v2/auth/password", strings.NewReader(passwordBody(passwordBefore, passwordAfter)))
	r.Header.Set("Content-Type", "application/json")
	w = httptest.NewRecorder()
	direct.changePassword(w, r, s.browsers["browser1"])
	if w.Code != 429 {
		t.Fatal("unbounded password hashing", w.Code)
	}
}

func TestHTTPPasswordStrictBody(t *testing.T) {
	h, _, _ := newPasswordFixture(t)
	for _, body := range []string{`null`, `{}`, `{"current_password":"old-password-12345","new_password":"new-password-67890","user_id":"u2"}`, `{} {}`} {
		w := httpRequest(h, "POST", "/api/v2/auth/password", body, "browser1", "", "csrf1")
		if w.Code != 400 {
			t.Fatal(w.Code, w.Body)
		}
	}
	w := httpRequest(h, "POST", "/api/v2/auth/password", strings.Repeat(" ", 4097), "browser1", "", "csrf1")
	if w.Code != 413 {
		t.Fatal(w.Code, w.Body)
	}
}

func TestHTTPFreshBrowserCannotConfirmOldSyncJob(t *testing.T) {
	h, repo, s := newPasswordFixture(t)
	u := repo.users["player"]
	u.AuthVersion = 2
	repo.users["player"] = u
	b := s.browsers["browser1"]
	b.AuthVersion = 2
	s.browsers["browser1"] = b
	s.job.State, s.job.ExpectedAccountID, s.job.AccountID = "needs_binding", "", ""
	w := httpRequest(h, "POST", "/api/v2/sync/job1/confirm", `{}`, "browser1", "", "csrf1")
	if w.Code != 401 || repo.bindCalls != 0 {
		t.Fatal("old sync binding accepted", w.Code, repo.bindCalls)
	}
}
