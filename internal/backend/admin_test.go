package backend

import (
	"context"
	"errors"
	"strconv"
	"strings"
	"testing"
	"time"
)

type adminFixture struct {
	*httpRepo
	resets int
	logins int
	syncs  int
}

func (r *adminFixture) AdminOverview(context.Context) (AdminOverview, error) {
	return AdminOverview{Users: 2, Tables: []AdminTable{}, Actions: []AdminAction{}}, nil
}
func (r *adminFixture) ManagedUsers(context.Context, string, int) (ManagedPage, error) {
	return ManagedPage{Items: []ManagedUser{}, Total: 2, Page: 1, PageSize: 25}, nil
}
func (r *adminFixture) RecordActivity(_ context.Context, _ string, _ int64, kind string) error {
	if kind == "login" {
		r.logins++
	} else {
		r.syncs++
	}
	return nil
}
func (r *adminFixture) ResetManagedPassword(_ context.Context, _ User, target User, hash string) error {
	target.PasswordHash = hash
	target.AuthVersion++
	target.MustChangePassword = true
	target.SetupRequired = true
	r.users[target.Username] = target
	r.resets++
	return nil
}
func TestAdminConsoleHTTPAuthorizationAndReset(t *testing.T) {
	_, base, sessions := newHTTPFixture()
	repo := &adminFixture{httpRepo: base}
	u := repo.users["player"]
	u.IsAdmin = true
	u.PasswordHash, _ = HashPassword("owner-fixture-password")
	repo.users["player"] = u
	h := NewHandler(repo, sessions, strings.Repeat("a", 32), nil, false)
	for _, path := range []string{"/api/v2/admin/overview", "/api/v2/admin/usage"} {
		for _, tc := range []struct {
			cookie string
			status int
		}{{"", 401}, {"browser2", 403}, {"browser1", 200}} {
			if w := httpRequest(h, "GET", path, "", tc.cookie, "", ""); w.Code != tc.status {
				t.Fatal(path, w.Code)
			}
		}
	}
	body := `{"current_password":"owner-fixture-password","username":"other"}`
	path := "/api/v2/admin/users/u2/reset-password"
	for _, tc := range []struct {
		cookie, csrf string
		status       int
	}{{"", "", 401}, {"browser2", "csrf2", 403}, {"browser1", "", 403}} {
		if w := httpRequest(h, "POST", path, body, tc.cookie, "", tc.csrf); w.Code != tc.status {
			t.Fatal(w.Code)
		}
	}
	if w := httpRequest(h, "POST", path, strings.Replace(body, "owner-fixture-password", "incorrect", 1), "browser1", "", "csrf1"); w.Code != 400 {
		t.Fatal("wrong current password")
	}
	if w := httpRequest(h, "POST", path, strings.Replace(body, "other", "different", 1), "browser1", "", "csrf1"); w.Code != 409 {
		t.Fatal("target mismatch")
	}
	if w := httpRequest(h, "POST", "/api/v2/admin/users/u1/reset-password", body, "browser1", "", "csrf1"); w.Code != 403 {
		t.Fatal("admin reset allowed")
	}
	w := httpRequest(h, "POST", path, body, "browser1", "", "csrf1")
	if w.Code != 200 || repo.resets != 1 || !verifyUserPassword(repo.users["other"], "other") {
		t.Fatal(w.Code, w.Body)
	}
	if w = httpRequest(h, "GET", "/api/v2/accounts", "", "browser2", "", ""); w.Code != 401 {
		t.Fatal("reset did not revoke old session")
	}
	if strings.Contains(w.Body.String(), "password_hash") {
		t.Fatal("hash exposed")
	}
	if w = httpRequest(h, "POST", "/api/v2/auth/login", `{"username":"player","password":"owner-fixture-password"}`, "", "", ""); w.Code != 200 || repo.logins != 1 {
		t.Fatal("login activity")
	}
	if w = httpRequest(h, "POST", "/api/v2/sync/complete", `{"stop_reason":"caught_up"}`, "", "sync1", ""); w.Code != 200 || repo.syncs != 1 {
		t.Fatal("sync activity", w.Code, w.Body)
	}
}
func TestAdminConsoleDatabaseResetPreservesData(t *testing.T) {
	s, ctx := passwordIntegrationStore(t)
	actor := passwordIntegrationUser(t, s, "actor-hash")
	target := passwordIntegrationUser(t, s, "friend-hash")
	if _, e := s.Pool.Exec(ctx, `UPDATE users SET is_admin=true WHERE id=$1`, actor.ID); e != nil {
		t.Fatal(e)
	}
	actor, _ = s.UserByID(ctx, actor.ID)
	account, e := s.BindAccount(ctx, target.ID, Identity{PlatformID: "HN1", PUUID: "admin-test-" + target.ID})
	if e != nil {
		t.Fatal(e)
	}
	upload := databaseFixture(strconv.FormatInt(time.Now().UnixNano(), 10), 2400, "16.23.1")
	upload.CollectorPUUID = account.PUUID
	upload.Participants[0].PUUID = account.PUUID
	if _, e = s.Ingest(ctx, target.ID, account.ID, upload); e != nil {
		t.Fatal(e)
	}
	if _, e = s.Pool.Exec(ctx, `INSERT INTO account_emails(user_id,email) VALUES($1,$2)`, target.ID, target.ID+"@example.com"); e != nil {
		t.Fatal(e)
	}
	before, e := s.MatchDetail(ctx, target.ID, upload.GameID())
	if e != nil {
		t.Fatal(e)
	}
	if e = s.ResetManagedPassword(ctx, actor, target, "new-friend-hash"); e != nil {
		t.Fatal(e)
	}
	updated, e := s.UserByID(ctx, target.ID)
	if e != nil || updated.AuthVersion != target.AuthVersion+1 || !updated.MustChangePassword || !updated.EmailVerified {
		t.Fatal("reset state")
	}
	after, e := s.MatchDetail(ctx, target.ID, upload.GameID())
	if e != nil || string(before) != string(after) {
		t.Fatal("match changed")
	}
	if _, e = s.Account(ctx, target.ID, account.ID); e != nil {
		t.Fatal("binding changed")
	}
	if e = s.ResetManagedPassword(ctx, actor, target, "stale-target-hash"); !errors.Is(e, ErrConflict) {
		t.Fatal("stale target accepted", e)
	}
	if e = s.ResetManagedPassword(ctx, target, actor, "unauthorized-hash"); !errors.Is(e, ErrUnauthorized) {
		t.Fatal("non-admin allowed", e)
	}
	if e = s.RecordActivity(ctx, target.ID, updated.AuthVersion, "login"); e != nil {
		t.Fatal(e)
	}
	if e = s.RecordActivity(ctx, target.ID, updated.AuthVersion, "sync"); e != nil {
		t.Fatal(e)
	}
	page, e := s.ManagedUsers(ctx, target.Username, 1)
	if e != nil || len(page.Items) != 1 || page.Items[0].Matches != 1 || page.Items[0].Accounts != 1 || page.Items[0].LastLoginAt == nil || page.Items[0].LastSyncAt == nil {
		t.Fatal("usage", page, e)
	}
	if e = s.RecordActivity(ctx, target.ID, updated.AuthVersion, "invalid"); !errors.Is(e, ErrInvalid) {
		t.Fatal("activity allowlist")
	}
	overview, e := s.AdminOverview(ctx)
	if e != nil || overview.DatabaseBytes <= 0 || len(overview.Actions) == 0 {
		t.Fatal("overview", overview, e)
	}
	visibleTables := make(map[string]bool)
	for _, table := range overview.Tables {
		visibleTables[table.Name] = true
	}
	for _, name := range []string{"users", "user_game_accounts", "matches", "content_reports"} {
		if !visibleTables[name] {
			t.Fatalf("admin overview is missing %s", name)
		}
	}
	found := false
	for _, a := range overview.Actions {
		if a.Target == target.Username && a.Actor == actor.Username {
			found = true
		}
	}
	if !found {
		t.Fatal("audit missing")
	}
	if e = s.ChangePassword(ctx, target.ID, updated.PasswordHash, "final-friend-hash"); e != nil {
		t.Fatal(e)
	}
	updated, _ = s.UserByID(ctx, target.ID)
	if updated.SetupRequired {
		t.Fatal("verified email should remain valid after reset")
	}
	actor.AuthVersion++
	if e = s.ResetManagedPassword(ctx, actor, updated, "invalid-actor-hash"); !errors.Is(e, ErrUnauthorized) {
		t.Fatal("revoked actor accepted", e)
	}
}
