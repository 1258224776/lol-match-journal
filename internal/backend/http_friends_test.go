package backend

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
	"time"
)

type httpFriendRepo struct {
	*httpRepo
	calls              int
	user, account, job string
	snapshot           FriendSnapshot
}

func (r *httpFriendRepo) SyncFriends(_ context.Context, user, account, job string, snapshot FriendSnapshot) (FriendSyncReceipt, error) {
	r.calls++
	r.user, r.account, r.job, r.snapshot = user, account, job, snapshot
	return FriendSyncReceipt{Status: snapshot.Status, ObservedAt: snapshot.ObservedAt, FriendCount: len(snapshot.Friends)}, nil
}

func friendBody(snapshot FriendSnapshot) string {
	b, _ := json.Marshal(snapshot)
	return string(b)
}

func validFriendSnapshot() FriendSnapshot {
	return FriendSnapshot{PlatformID: "HN1", OwnerPUUID: "player-a", ObservedAt: time.Now().UTC().Add(-time.Second), Status: "complete", Friends: []FriendIdentity{{PUUID: "friend-a", GameName: "好友", TagLine: "123"}}}
}

func TestHTTPFriendsRequiresSyncBearer(t *testing.T) {
	h, _, _ := newHTTPFixture()
	w := httpRequest(h, "POST", "/api/v2/sync/friends", `{}`, "browser1", "", "csrf1")
	if w.Code != 401 {
		t.Fatalf("friend snapshots must require sync bearer: got %d, body %s", w.Code, w.Body)
	}
}

func TestHTTPFriendsReadyIdentityValidationAndLimits(t *testing.T) {
	_, base, sessions := newHTTPFixture()
	repo := &httpFriendRepo{httpRepo: base}
	h := NewHandler(repo, sessions, strings.Repeat("a", 32), nil, false)
	for _, tc := range []struct {
		name   string
		mutate func(*FriendSnapshot)
	}{
		{"foreign owner", func(s *FriendSnapshot) { s.OwnerPUUID = "foreign" }},
		{"foreign platform", func(s *FriendSnapshot) { s.PlatformID = "HN2" }},
		{"partial", func(s *FriendSnapshot) { s.Status = "partial" }},
		{"missing time", func(s *FriendSnapshot) { s.ObservedAt = time.Time{} }},
		{"missing complete list", func(s *FriendSnapshot) { s.Friends = nil }},
		{"self", func(s *FriendSnapshot) { s.Friends[0].PUUID = s.OwnerPUUID }},
		{"duplicate", func(s *FriendSnapshot) { s.Friends = append(s.Friends, s.Friends[0]) }},
		{"bad id", func(s *FriendSnapshot) { s.Friends[0].PUUID = "bad/id" }},
		{"oversize name", func(s *FriendSnapshot) { s.Friends[0].GameName = strings.Repeat("n", 129) }},
		{"control name", func(s *FriendSnapshot) { s.Friends[0].GameName = "a\nsecret" }},
		{"oversize tag", func(s *FriendSnapshot) { s.Friends[0].TagLine = strings.Repeat("t", 33) }},
		{"unavailable must discard partial", func(s *FriendSnapshot) { s.Status = "unavailable" }},
		{"too many friends", func(s *FriendSnapshot) { s.Friends = make([]FriendIdentity, 5001) }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			s := validFriendSnapshot()
			tc.mutate(&s)
			w := httpRequest(h, "POST", "/api/v2/sync/friends", friendBody(s), "", "sync1", "")
			if w.Code != 400 {
				t.Fatalf("got %d: %s", w.Code, w.Body)
			}
		})
	}
	if repo.calls != 0 {
		t.Fatal("invalid snapshot reached repository")
	}
	for _, state := range []string{"started", "needs_binding", "completed", "failed"} {
		sessions.job.State = state
		if w := httpRequest(h, "POST", "/api/v2/sync/friends", friendBody(validFriendSnapshot()), "", "sync1", ""); w.Code != 409 {
			t.Fatal(state, w.Code)
		}
	}
	sessions.job.State = "ready"
	if w := httpRequest(h, "POST", "/api/v2/sync/friends", strings.Repeat(" ", 2*1024*1024+1), "", "sync1", ""); w.Code != 413 {
		t.Fatal(w.Code)
	}
	for _, body := range []string{`null`, `{}`, friendBody(validFriendSnapshot()) + ` {}`, strings.TrimSuffix(friendBody(validFriendSnapshot()), "}") + `,"chat":"secret"}`} {
		if w := httpRequest(h, "POST", "/api/v2/sync/friends", body, "", "sync1", ""); w.Code != 400 {
			t.Fatal(w.Code, w.Body)
		}
	}
	for _, status := range []string{"complete", "unavailable"} {
		s := validFriendSnapshot()
		s.Status = status
		s.Friends = []FriendIdentity{}
		w := httpRequest(h, "POST", "/api/v2/sync/friends", friendBody(s), "", "sync1", "")
		if w.Code != 200 {
			t.Fatal(w.Code, w.Body)
		}
	}
	if repo.calls != 2 || repo.user != "u1" || repo.account != "account1" || repo.job != "job1" {
		t.Fatal("missing ownership scope", repo)
	}
	base.users["player"] = User{ID: "u1", AuthVersion: 2}
	if w := httpRequest(h, "POST", "/api/v2/sync/friends", friendBody(validFriendSnapshot()), "", "sync1", ""); w.Code != 401 {
		t.Fatal("revoked sync bearer", w.Code)
	}
	if repo.calls != 2 {
		t.Fatal("revoked bearer reached store")
	}
}
