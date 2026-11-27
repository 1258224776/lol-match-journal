package backend

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"
)

func TestFriendsDatabaseTransitionsIsolationAndReplay(t *testing.T) {
	s, ctx := passwordIntegrationStore(t)
	u := passwordIntegrationUser(t, s, "friends-test")
	a, err := s.BindAccount(ctx, u.ID, Identity{PlatformID: "HN1", PUUID: "friends-" + u.ID})
	if err != nil {
		t.Fatal(err)
	}
	other := passwordIntegrationUser(t, s, "friends-other")
	b, err := s.BindAccount(ctx, other.ID, Identity{PlatformID: "HN1", PUUID: "friends-" + other.ID})
	if err != nil {
		t.Fatal(err)
	}
	base := time.Now().UTC().Add(-5 * time.Minute).Truncate(time.Microsecond)
	snapshot := func(n int, status string, ids ...string) FriendSnapshot {
		f := FriendSnapshot{PlatformID: a.PlatformID, OwnerPUUID: a.PUUID, ObservedAt: base.Add(time.Duration(n) * time.Second), Status: status, Friends: []FriendIdentity{}}
		for _, id := range ids {
			f.Friends = append(f.Friends, FriendIdentity{PUUID: id, GameName: "name-" + id, TagLine: "test"})
		}
		return f
	}
	apply := func(job string, f FriendSnapshot) FriendSyncReceipt {
		t.Helper()
		v, e := s.SyncFriends(ctx, u.ID, a.ID, job, f)
		if e != nil {
			t.Fatal(job, e)
		}
		return v
	}
	assertState := func(id string, count int, first, last time.Time, absent *time.Time) {
		t.Helper()
		var gotCount int
		var gotFirst, gotLast time.Time
		var gotAbsent *time.Time
		e := s.Pool.QueryRow(ctx, `SELECT absence_count,first_seen_at,last_seen_at,absent_since FROM account_friend_relationships WHERE account_id=$1 AND puuid=$2`, a.ID, id).Scan(&gotCount, &gotFirst, &gotLast, &gotAbsent)
		if e != nil || gotCount != count || !gotFirst.Equal(first) || !gotLast.Equal(last) || (absent == nil) != (gotAbsent == nil) || absent != nil && !absent.Equal(*gotAbsent) {
			t.Fatalf("state %s: count=%d first=%s last=%s absent=%v error=%v", id, gotCount, gotFirst, gotLast, gotAbsent, e)
		}
	}
	first := snapshot(0, "complete", "friend-a", "friend-b")
	apply("initial", first)
	// Manual flags remain an independent table and are never rewritten by snapshots.
	if _, err = s.Pool.Exec(ctx, `INSERT INTO account_companions(account_id,puuid,is_friend) VALUES($1,'friend-a',true),($1,'manual-only',true)`, a.ID); err != nil {
		t.Fatal(err)
	}
	assertState("friend-a", 0, base, base, nil)
	if v := apply("initial", first); !v.Duplicate {
		t.Fatal("duplicate not acknowledged")
	}
	reordered := first
	reordered.Friends = []FriendIdentity{first.Friends[1], first.Friends[0]}
	if v := apply("initial", reordered); !v.Duplicate {
		t.Fatal("set ordering changed retry fingerprint")
	}
	changed := first
	changed.Friends = []FriendIdentity{{PUUID: "friend-a"}}
	if _, err = s.SyncFriends(ctx, u.ID, a.ID, "initial", changed); !errors.Is(err, ErrConflict) {
		t.Fatal("changed retry", err)
	}
	if _, err = s.SyncFriends(ctx, other.ID, a.ID, "foreign", first); !errors.Is(err, ErrNotFound) {
		t.Fatal("foreign owner", err)
	}
	if _, err = s.SyncFriends(ctx, u.ID, b.ID, "foreign-account", first); !errors.Is(err, ErrNotFound) {
		t.Fatal("foreign account", err)
	}
	wrong := snapshot(1, "complete")
	wrong.OwnerPUUID = "someone-else"
	if _, err = s.SyncFriends(ctx, u.ID, a.ID, "wrong-identity", wrong); !errors.Is(err, ErrInvalid) {
		t.Fatal("identity", err)
	}
	partial := snapshot(1, "partial")
	if _, err = s.SyncFriends(ctx, u.ID, a.ID, "partial", partial); !errors.Is(err, ErrInvalid) {
		t.Fatal("partial", err)
	}
	missing := snapshot(1, "complete")
	missing.Friends = nil
	if _, err = s.SyncFriends(ctx, u.ID, a.ID, "missing", missing); !errors.Is(err, ErrInvalid) {
		t.Fatal("nil complete", err)
	}
	apply("unavailable", snapshot(1, "unavailable"))
	assertState("friend-a", 0, base, base, nil)
	one := snapshot(2, "complete", "friend-b")
	apply("first-absence", one)
	absent := base.Add(2 * time.Second)
	assertState("friend-a", 1, base, base, &absent)
	apply("first-absence", one)
	assertState("friend-a", 1, base, base, &absent)
	apply("unavailable-2", snapshot(3, "unavailable"))
	assertState("friend-a", 1, base, base, &absent)
	apply("second-absence", snapshot(4, "complete", "friend-b"))
	assertState("friend-a", 2, base, base, &absent)
	for _, f := range []FriendSnapshot{snapshot(3, "complete"), snapshot(4, "complete"), snapshot(-1801, "complete"), snapshot(500, "complete")} {
		_, err = s.SyncFriends(ctx, u.ID, a.ID, fmt.Sprintf("rejected-%d", f.ObservedAt.UnixNano()), f)
		if !errors.Is(err, ErrConflict) && !errors.Is(err, ErrInvalid) {
			t.Fatal("stale/future accepted", err)
		}
	}
	assertState("friend-a", 2, base, base, &absent)
	apply("returned", snapshot(5, "complete", "friend-a", "friend-b"))
	assertState("friend-a", 0, base, base.Add(5*time.Second), nil)
	// Concurrent identical retries must produce one state transition, never two absences.
	empty := snapshot(6, "complete")
	results := make(chan error, 8)
	duplicates := make(chan bool, 8)
	for i := 0; i < 8; i++ {
		go func() {
			v, e := s.SyncFriends(ctx, u.ID, a.ID, "concurrent-empty", empty)
			results <- e
			duplicates <- v.Duplicate
		}()
	}
	n := 0
	for i := 0; i < 8; i++ {
		if e := <-results; e != nil {
			t.Fatal(e)
		}
		if <-duplicates {
			n++
		}
	}
	if n != 7 {
		t.Fatal("receipt winners", n)
	}
	absent = base.Add(6 * time.Second)
	assertState("friend-a", 1, base, base.Add(5*time.Second), &absent)
	apply("empty-confirmed", snapshot(7, "complete"))
	assertState("friend-a", 2, base, base.Add(5*time.Second), &absent)
	apply("last-unavailable", snapshot(8, "unavailable"))
	var d struct {
		Companions []companion      `json:"companions"`
		FriendSync FriendSyncStatus `json:"friend_sync"`
		Highlights struct {
			Scope          string `json:"scope"`
			CandidateCount int    `json:"candidate_count"`
			EligibleCount  int    `json:"eligible_count"`
			Reason         string `json:"reason"`
		} `json:"highlights"`
	}
	raw, err := s.Insights(ctx, MatchFilter{UserID: u.ID, AccountID: a.ID, QueueID: 2400, Limit: 20})
	if err != nil || json.Unmarshal(raw, &d) != nil {
		t.Fatal("insights", err, string(raw))
	}
	if d.FriendSync.LastAttemptStatus != "unavailable" || d.FriendSync.HistoricalCount != 2 || d.FriendSync.CurrentCount != 0 || d.FriendSync.PendingCount != 0 || d.FriendSync.LastCompleteAt == nil || !d.FriendSync.LastCompleteAt.Equal(base.Add(7*time.Second)) {
		t.Fatal("sync metadata", d.FriendSync)
	}
	if len(d.Companions) != 3 || d.Highlights.Scope != "companions" || d.Highlights.CandidateCount != 0 || d.Highlights.EligibleCount != 0 || d.Highlights.Reason != "no_companions" {
		t.Fatal("friend-only identities", string(raw))
	}
	for _, c := range d.Companions {
		if c.PUUID == "friend-a" && (!c.Friend || c.FriendStatus != "historical") {
			t.Fatal("manual/client precedence", c)
		}
	}
	var count int
	if err = s.Pool.QueryRow(ctx, `SELECT count(*) FROM account_friend_relationships WHERE account_id=$1`, b.ID).Scan(&count); err != nil || count != 0 {
		t.Fatal("other account changed", count, err)
	}
	// An idempotent receipt is valid after newer complete snapshots too.
	if v := apply("initial", first); !v.Duplicate {
		t.Fatal("old replay rejected")
	}
	assertState("friend-a", 2, base, base.Add(5*time.Second), &absent)
	// Cancellation and concurrent jobs with the same observation cannot advance
	// the absence streak or create an additional receipt.
	cancelled, cancel := context.WithCancel(ctx)
	cancel()
	if _, e := s.SyncFriends(cancelled, u.ID, a.ID, "cancelled", snapshot(9, "complete")); e == nil {
		t.Fatal("cancelled write succeeded")
	}
	results = make(chan error, 2)
	for _, job := range []string{"same-time-a", "same-time-b"} {
		go func(job string) {
			_, e := s.SyncFriends(ctx, u.ID, a.ID, job, snapshot(9, "complete", "friend-a"))
			results <- e
		}(job)
	}
	won, conflicted := 0, 0
	for i := 0; i < 2; i++ {
		e := <-results
		if e == nil {
			won++
		} else if errors.Is(e, ErrConflict) {
			conflicted++
		} else {
			t.Fatal(e)
		}
	}
	if won != 1 || conflicted != 1 {
		t.Fatal("same observation winners", won, conflicted)
	}
	assertState("friend-a", 0, base, base.Add(9*time.Second), nil)
	var receipts int
	if e := s.Pool.QueryRow(ctx, `SELECT count(*) FROM account_friend_receipts WHERE account_id=$1 AND sync_id IN ('same-time-a','same-time-b','cancelled')`, a.ID).Scan(&receipts); e != nil || receipts != 1 {
		t.Fatal("failed writes persisted receipts", receipts, e)
	}
	// The first unavailable attempt on another account conveys no friendship.
	unavailable := snapshot(10, "unavailable")
	unavailable.OwnerPUUID = b.PUUID
	if _, e := s.SyncFriends(ctx, other.ID, b.ID, "first-unavailable", unavailable); e != nil {
		t.Fatal(e)
	}
	var emptyStatus struct {
		FriendSync FriendSyncStatus `json:"friend_sync"`
	}
	raw, e := s.Insights(ctx, MatchFilter{UserID: other.ID, AccountID: b.ID, QueueID: 2400, Limit: 20})
	if e != nil || json.Unmarshal(raw, &emptyStatus) != nil || emptyStatus.FriendSync.LastAttemptStatus != "unavailable" || emptyStatus.FriendSync.LastCompleteAt != nil || emptyStatus.FriendSync.CurrentCount != 0 {
		t.Fatal("first unavailable", e, string(raw))
	}
}

func TestFriendsDatabaseAndRedisAccessBoundary(t *testing.T) {
	sessions, _, ctx := integrationSessions(t)
	repo, _ := passwordIntegrationStore(t)
	u := passwordIntegrationUser(t, repo, "friends-http")
	a, e := repo.BindAccount(ctx, u.ID, Identity{PlatformID: "HN1", PUUID: "friends-http-" + u.ID})
	if e != nil {
		t.Fatal(e)
	}
	ticket, e := sessions.CreateTicket(ctx, u.ID, a.ID, 2400, u.AuthVersion)
	if e != nil {
		t.Fatal(e)
	}
	token, job, e := sessions.ClaimTicket(ctx, ticket.Ticket)
	if e != nil {
		t.Fatal(e)
	}
	h := NewHandler(repo, sessions, strings.Repeat("a", 32), nil, true)
	snap := FriendSnapshot{PlatformID: a.PlatformID, OwnerPUUID: a.PUUID, ObservedAt: time.Now().UTC().Add(-time.Second), Status: "complete", Friends: []FriendIdentity{{PUUID: "friends-http-peer"}}}
	if w := httpRequest(h, "POST", "/api/v2/sync/friends", friendBody(snap), "", token, ""); w.Code != 409 {
		t.Fatal("unready", w.Code, w.Body)
	}
	job.Identity = &a.Identity
	job.AccountID = a.ID
	job.State = "ready"
	if e = sessions.UpdateJob(ctx, job, job.Version); e != nil {
		t.Fatal(e)
	}
	for i := 0; i < 2; i++ {
		if w := httpRequest(h, "POST", "/api/v2/sync/friends", friendBody(snap), "", token, ""); w.Code != 200 {
			t.Fatal("upload/retry", w.Code, w.Body)
		}
	}
	if e = repo.ChangePassword(ctx, u.ID, u.PasswordHash, "new-friends-password"); e != nil {
		t.Fatal(e)
	}
	if w := httpRequest(h, "POST", "/api/v2/sync/friends", friendBody(snap), "", token, ""); w.Code != 401 {
		t.Fatal("old auth version", w.Code, w.Body)
	}
}
