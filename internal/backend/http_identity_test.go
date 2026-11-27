package backend

import (
	"context"
	"net/http"
	"strings"
	"testing"
)

type identityRepo struct {
	*httpRepo
	other          Account
	conflictOnBind bool
}

func (r *identityRepo) FindAccount(ctx context.Context, user string, id Identity) (Account, error) {
	if sameIdentity(r.other.Identity, id) && r.other.UserID == user {
		return r.other, nil
	}
	return r.httpRepo.FindAccount(ctx, user, id)
}
func (r *identityRepo) GameAccountBound(ctx context.Context, id Identity) (bool, error) {
	if r.other.ID != "" && sameIdentity(r.other.Identity, id) {
		return true, nil
	}
	return r.httpRepo.GameAccountBound(ctx, id)
}
func (r *identityRepo) BindAccount(_ context.Context, user string, id Identity) (Account, error) {
	r.bindCalls++
	if r.conflictOnBind || r.other.ID != "" && sameIdentity(r.other.Identity, id) && r.other.UserID != user {
		return Account{}, ErrConflict
	}
	r.other = Account{ID: "account2", UserID: user, Identity: id}
	return r.other, nil
}
func identityFixture() (http.Handler, *identityRepo, *httpSessions) {
	_, base, s := newHTTPFixture()
	r := &identityRepo{httpRepo: base}
	s.job.State = "started"
	s.job.Identity = nil
	s.job.AccountID = ""
	return NewHandler(r, s, strings.Repeat("a", 32), func(context.Context) error { return nil }, false), r, s
}
func TestIdentityPreflightDecisions(t *testing.T) {
	for _, status := range []string{"unbound", "bound_here", "bound_elsewhere"} {
		t.Run(status, func(t *testing.T) {
			h, r, s := identityFixture()
			id := Identity{PlatformID: "HN1", PUUID: "player-b", GameName: "Current", TagLine: "B"}
			if status != "unbound" {
				owner := "u1"
				if status == "bound_elsewhere" {
					owner = "private-other-owner"
				}
				r.other = Account{ID: "account2", UserID: owner, Identity: id}
			}
			w := httpRequest(h, "POST", "/api/v2/sync/identity", `{"platform_id":"HN1","puuid":"player-b","game_name":"Current","tag_line":"B"}`, "", "sync1", "")
			if w.Code != 200 || s.job.BindingStatus != status || !s.job.AccountMismatch || s.job.ExpectedIdentity.PUUID != "player-a" {
				t.Fatal(w.Code, w.Body, s.job)
			}
			if r.bindCalls != 0 || s.job.AccountID != "" {
				t.Fatal("preflight changed ownership or upload scope")
			}
			if strings.Contains(w.Body.String(), "private-other-owner") || strings.Contains(w.Body.String(), "account2") {
				t.Fatal("preflight leaked owner/binding")
			}
			if w = httpRequest(h, "POST", "/api/v2/sync/diff", `{"game_ids":["1"]}`, "", "sync1", ""); w.Code != 409 {
				t.Fatal("upload permitted before decision", w.Code)
			}
			if status == "bound_elsewhere" {
				if s.job.State != "failed" || s.job.Message != "account_bound_elsewhere" {
					t.Fatal(s.job)
				}
				return
			}
			if s.job.State != "needs_binding" {
				t.Fatal(s.job.State)
			}
			w = httpRequest(h, "POST", "/api/v2/sync/job1/confirm", `{}`, "browser2", "", "csrf2")
			if w.Code != 404 {
				t.Fatal("foreign browser confirmed", w.Code)
			}
			w = httpRequest(h, "POST", "/api/v2/sync/job1/confirm", `{}`, "browser1", "", "csrf1")
			if w.Code != 200 || s.job.State != "ready" || s.job.AccountID != "account2" || !s.job.AccountChangeConfirmed || s.job.ExpectedAccountID != "account1" {
				t.Fatal(w.Code, w.Body, s.job)
			}
			want := 0
			if status == "unbound" {
				want = 1
			}
			if r.bindCalls != want {
				t.Fatal("unexpected bind", r.bindCalls)
			}
			if r.account.PUUID != "player-a" {
				t.Fatal("original account replaced")
			}
		})
	}
}
func TestIdentityPreflightSameAccountAndBindingRace(t *testing.T) {
	h, _, s := identityFixture()
	w := httpRequest(h, "POST", "/api/v2/sync/identity", `{"platform_id":"HN1","puuid":"player-a"}`, "", "sync1", "")
	if w.Code != 200 || s.job.State != "ready" || s.job.AccountMismatch || s.job.BindingStatus != "bound_here" {
		t.Fatal(w.Code, w.Body)
	}
	h, r, s := identityFixture()
	w = httpRequest(h, "POST", "/api/v2/sync/identity", `{"platform_id":"HN1","puuid":"player-b"}`, "", "sync1", "")
	if w.Code != 200 {
		t.Fatal(w.Code)
	}
	r.conflictOnBind = true
	w = httpRequest(h, "POST", "/api/v2/sync/job1/confirm", `{}`, "browser1", "", "csrf1")
	if w.Code != 200 || s.job.State != "failed" || s.job.BindingStatus != "bound_elsewhere" || s.job.AccountID != "" {
		t.Fatal("binding race mishandled", w.Code, w.Body, s.job)
	}
}
