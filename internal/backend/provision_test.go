package backend

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"
)

type provisionFixture struct {
	*httpRepo
	created User
}

func (r *provisionFixture) ProvisionUser(_ context.Context, name, hash string) (User, error) {
	key := strings.ToLower(name)
	if _, ok := r.users[key]; ok {
		return User{}, ErrConflict
	}
	u := User{ID: "created-user", Username: name, PasswordHash: hash, AuthVersion: 1, MustChangePassword: true, OnboardingRequired: true, SetupRequired: true}
	r.created = u
	r.users[key] = u
	return u, nil
}
func (r *provisionFixture) ListWebsiteUsers(context.Context) ([]User, error) {
	return []User{r.users["player"], r.created}, nil
}
func TestProvisioningAdminAndFirstLoginGate(t *testing.T) {
	_, base, sessions := newHTTPFixture()
	repo := &provisionFixture{httpRepo: base}
	owner := repo.users["player"]
	owner.IsAdmin = true
	repo.users["player"] = owner
	h := NewHandler(repo, sessions, strings.Repeat("a", 32), nil, true)
	for _, tc := range []struct {
		cookie, csrf string
		status       int
	}{{"", "", 401}, {"browser2", "csrf2", 403}, {"browser1", "", 403}} {
		if w := httpRequest(h, "POST", "/api/v2/admin/users", `{"username":"abc"}`, tc.cookie, "", tc.csrf); w.Code != tc.status {
			t.Fatal(w.Code, tc.status)
		}
	}
	w := httpRequest(h, "POST", "/api/v2/admin/users", `{"username":"abc"}`, "browser1", "", "csrf1")
	if w.Code != 201 || repo.created.IsAdmin || !repo.created.SetupRequired || !verifyUserPassword(repo.created, "abc") {
		t.Fatal("provision", w.Code, w.Body)
	}
	if VerifyPassword(repo.created.PasswordHash, "abc") {
		t.Fatal("ordinary short-password policy weakened")
	}
	if strings.Contains(w.Body.String(), repo.created.PasswordHash) {
		t.Fatal("hash leaked")
	}
	if w = httpRequest(h, "POST", "/api/v2/admin/users", `{"username":"abc"}`, "browser1", "", "csrf1"); w.Code != 409 {
		t.Fatal("duplicate", w.Code)
	}
	if w = httpRequest(h, "GET", "/api/v2/admin/users", "", "browser2", "", ""); w.Code != 403 {
		t.Fatal("list access")
	}
	// Use the regular browser/sync fixtures to exercise every pending-account gate.
	u := repo.created
	u.ID = "u1"
	delete(repo.users, "abc")
	repo.users["player"] = u
	w = httpRequest(h, "POST", "/api/v2/auth/login", `{"username":"player","password":"abc","remember":true}`, "", "", "")
	if w.Code != 200 || w.Result().Cookies()[0].MaxAge != 0 {
		t.Fatal("initial login", w.Code, w.Body)
	}
	for _, tc := range []struct{ method, path, body, cookie, bearer, csrf string }{
		{"GET", "/api/v2/accounts", "", "browser1", "", ""},
		{"GET", "/api/v2/matches?id=1", "", "browser1", "", ""},
		{"POST", "/api/v2/sync/tickets", `{"queue_id":2400}`, "browser1", "", "csrf1"},
		{"POST", "/api/v2/auth/email/request", `{"email":"x@example.com","current_password":"abc"}`, "browser1", "", "csrf1"},
		{"POST", "/api/v2/sync/claim", `{"ticket":"ticket1"}`, "", "", ""},
		{"GET", "/api/v2/sync/status", "", "", "sync1", ""},
	} {
		if w = httpRequest(h, tc.method, tc.path, tc.body, tc.cookie, tc.bearer, tc.csrf); w.Code != 428 {
			t.Fatal(tc.path, w.Code, w.Body)
		}
	}
	if w = httpRequest(h, "GET", "/api/v2/auth/me", "", "browser1", "", ""); w.Code != 200 {
		t.Fatal("setup state unavailable")
	}
	w = httpRequest(h, "POST", "/api/v2/auth/password", passwordBody("abc", passwordAfter), "browser1", "", "csrf1")
	if w.Code != 200 {
		t.Fatal(w.Code, w.Body)
	}
	updated := repo.users["player"]
	if updated.MustChangePassword || !updated.SetupRequired {
		t.Fatal("password did not progress gate")
	}
	if w = httpRequest(h, "GET", "/api/v2/accounts", "", "browser1", "", ""); w.Code != 401 {
		t.Fatal("old session survived")
	}
}

func TestProvisioningPreservesUsernameCase(t *testing.T) {
	_, base, sessions := newHTTPFixture()
	repo := &provisionFixture{httpRepo: base}
	owner := repo.users["player"]
	owner.IsAdmin = true
	repo.users["player"] = owner
	h := NewHandler(repo, sessions, strings.Repeat("a", 32), nil, true)
	w := httpRequest(h, "POST", "/api/v2/admin/users", `{"username":" Dxxf "}`, "browser1", "", "csrf1")
	if w.Code != 201 || repo.created.Username != "Dxxf" {
		t.Fatalf("username case lost: status=%d username=%q", w.Code, repo.created.Username)
	}
	if !verifyUserPassword(repo.created, "Dxxf") || verifyUserPassword(repo.created, "dxxf") {
		t.Fatal("initial password must retain the exact username case")
	}
	for _, name := range []string{"Dxxf", "dxxf", "DXXF"} {
		w = httpRequest(h, "POST", "/api/v2/auth/login", `{"username":"`+name+`","password":"Dxxf"}`, "", "", "")
		if w.Code != 200 || !strings.Contains(w.Body.String(), `"username":"Dxxf"`) {
			t.Fatalf("case-insensitive login failed: %q %d", name, w.Code)
		}
		w = httpRequest(h, "POST", "/api/v2/admin/users", `{"username":"`+name+`"}`, "browser1", "", "csrf1")
		if w.Code != 409 {
			t.Fatalf("case variant allowed a second account: %q %d", name, w.Code)
		}
	}
}

func TestUsernameCaseDatabaseLifecycle(t *testing.T) {
	s, ctx := passwordIntegrationStore(t)
	id, _ := newID()
	name := "Mixed_" + id[:10]
	hash, err := hashPassword(name)
	if err != nil {
		t.Fatal(err)
	}
	u, err := s.ProvisionUser(ctx, name, hash)
	if err != nil || u.Username != name {
		t.Fatalf("case preservation: %q %v", u.Username, err)
	}
	for _, variant := range []string{name, strings.ToLower(name), strings.ToUpper(name)} {
		got, e := s.UserByName(ctx, variant)
		if e != nil || got.ID != u.ID || got.Username != name {
			t.Fatal("lookup", variant, e)
		}
		if _, e = s.ProvisionUser(ctx, variant, hash); !errors.Is(e, ErrConflict) {
			t.Fatal("duplicate", e)
		}
	}
	// An insert bypassing application validation must still hit the unique index.
	if _, e := s.Pool.Exec(ctx, `INSERT INTO users(id,username,password_hash) VALUES($1,$2,$3)`, "duplicate-"+id, strings.ToUpper(name), hash); !errors.Is(dbError(e), ErrConflict) {
		t.Fatal("database uniqueness", e)
	}
	page, err := s.ManagedUsers(ctx, strings.ToLower(name), 1)
	if err != nil || len(page.Items) != 1 || page.Items[0].Username != name {
		t.Fatal("admin search", err)
	}
	h := &httpHandler{admin: [32]byte{1}}
	email := "fixture-" + strings.ToLower(name) + "@example.com"
	challenge, _, err := h.newEmailChallenge(u, email, "bind")
	if err != nil {
		t.Fatal(err)
	}
	if err = s.SaveEmailChallenge(ctx, challenge); err != nil {
		t.Fatal(err)
	}
	if err = s.ConsumeEmailChallenge(ctx, challenge.ID, "bind", u.ID, challenge.Hash, ""); err != nil {
		t.Fatal(err)
	}
	for _, variant := range []string{name, strings.ToLower(name), strings.ToUpper(name)} {
		got, e := s.RecoveryUser(ctx, variant, email)
		if e != nil || got.ID != u.ID || got.Username != name {
			t.Fatal("recovery lookup", variant, e)
		}
		reset, _, e := h.newEmailChallenge(got, email, "reset")
		if e != nil {
			t.Fatal(e)
		}
		if e = s.SaveEmailChallenge(ctx, reset); e != nil {
			t.Fatal(e)
		}
		if e = s.ConsumeEmailChallenge(ctx, reset.ID, "reset", variant, reset.Hash, hash); e != nil {
			t.Fatal("recovery reset", variant, e)
		}
	}
}
func TestProvisionedDatabaseLifecycle(t *testing.T) {
	s, ctx := passwordIntegrationStore(t)
	id, _ := newID()
	name := "u" + id[:7]
	hash, e := hashPassword(name)
	if e != nil {
		t.Fatal(e)
	}
	u, e := s.ProvisionUser(ctx, name, hash)
	if e != nil {
		t.Fatal(e)
	}
	if !u.MustChangePassword || !u.SetupRequired || u.EmailVerified || u.IsAdmin || !verifyUserPassword(u, name) {
		t.Fatal("initial state", u)
	}
	if _, e = s.ProvisionUser(ctx, name, hash); !errors.Is(e, ErrConflict) {
		t.Fatal("duplicate replaced account")
	}
	h := &httpHandler{admin: [32]byte{1}}
	old, c, e := h.newEmailChallenge(u, "fixture-"+name+"@example.com", "bind")
	if e != nil || c == "" {
		t.Fatal(e)
	}
	if e = s.SaveEmailChallenge(ctx, old); e != nil {
		t.Fatal(e)
	}
	if e = s.ChangePassword(ctx, u.ID, hash, "new-hash"); e != nil {
		t.Fatal(e)
	}
	u, e = s.UserByName(ctx, name)
	if e != nil || u.MustChangePassword || !u.SetupRequired || u.AuthVersion != 2 {
		t.Fatal("password transition", u, e)
	}
	if e = s.ConsumeEmailChallenge(ctx, old.ID, "bind", u.ID, old.Hash, ""); !errors.Is(e, ErrExpired) {
		t.Fatal("pre-password challenge accepted")
	}
	current, _, e := h.newEmailChallenge(u, "fixture-"+name+"@example.com", "bind")
	if e != nil {
		t.Fatal(e)
	}
	if e = s.SaveEmailChallenge(ctx, current); e != nil {
		t.Fatal(e)
	}
	if e = s.ConsumeEmailChallenge(ctx, current.ID, "bind", u.ID, current.Hash, ""); e != nil {
		t.Fatal(e)
	}
	u, e = s.UserByID(ctx, u.ID)
	if e != nil || u.SetupRequired || !u.EmailVerified {
		t.Fatal("email did not finish setup", u, e)
	}
	list, e := s.ListWebsiteUsers(ctx)
	if e != nil {
		t.Fatal(e)
	}
	found := false
	for _, v := range list {
		if v.ID == u.ID {
			found = true
		}
	}
	if !found {
		t.Fatal("owner list missing user")
	}
	raw, _ := json.Marshal(u)
	if strings.Contains(string(raw), "new-hash") {
		t.Fatal("hash serialized")
	}
	legacy := passwordIntegrationUser(t, s, "legacy-hash")
	if legacy.SetupRequired {
		t.Fatal("existing account locked")
	}
}
