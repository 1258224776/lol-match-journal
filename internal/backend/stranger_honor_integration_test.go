package backend

import (
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"testing"
	"time"
)

func TestStrangerHonorDatabaseScopeAndTies(t *testing.T) {
	s, ctx := passwordIntegrationStore(t)
	u := passwordIntegrationUser(t, s, "honor-test")
	a, err := s.BindAccount(ctx, u.ID, Identity{PlatformID: "HN1", PUUID: "honor-" + u.ID})
	if err != nil {
		t.Fatal(err)
	}
	f := MatchFilter{UserID: u.ID, AccountID: a.ID, QueueID: 2400, Patch: "16.23", Limit: 20}
	first := time.Now().UTC().Add(-5 * time.Minute)
	check := func(reason string, games int, peers ...string) {
		t.Helper()
		raw, err := s.StrangerHonor(ctx, f)
		if err != nil {
			t.Fatal(err)
		}
		var h struct {
			Reason string
			Games  int
			Items  []companion
		}
		if err = json.Unmarshal(raw, &h); err != nil {
			t.Fatal(err)
		}
		if h.Reason != reason || h.Games != games || h.Items == nil || len(h.Items) != len(peers) {
			t.Fatalf("got %s for %+v, want %s %d %v", raw, f, reason, games, peers)
		}
		for i, peer := range peers {
			if c := h.Items[i]; c.PUUID != peer || c.Games != games || c.Name != "name-"+peer || c.Tag != "CN" {
				t.Fatalf("unexpected winner for %s in %s", peer, raw)
			}
		}
	}
	observe := func(second int, status string, peers ...string) {
		t.Helper()
		snap := FriendSnapshot{PlatformID: a.PlatformID, OwnerPUUID: a.PUUID, ObservedAt: first.Add(time.Duration(second) * time.Second), Status: status, Friends: []FriendIdentity{}}
		for _, id := range peers {
			snap.Friends = append(snap.Friends, FriendIdentity{PUUID: id})
		}
		if _, err := s.SyncFriends(ctx, u.ID, a.ID, strconv.Itoa(second), snap); err != nil {
			t.Fatal(err)
		}
	}
	teams := [][]string{
		{"a", "z", "current", "historical"},
		{"a", "z", "current", "historical"},
		{"a", "z", "pending", "manual"},
		{"current", "historical", "pending", "manual"},
		{"current", "historical", "pending", "manual"},
		{"one1", "one2", "one3", "one4"},
		{"a", "one5", "one6", "one7"}, // Other minor patch
		{"alt", "q1", "q2", "q3"},     // Other queue
		{"alt", "q4", "q5", "q6"},
	}
	for i, peers := range teams {
		queue, patch := 2400, "16.23.1"
		if i == 6 {
			patch = "16.24.1"
		}
		if i >= 7 {
			queue = 450
		}
		match := databaseFixture(strconv.FormatInt(first.UnixNano()+int64(i), 10), queue, patch)
		match.PlatformID, match.CollectorPUUID, match.Participants[0].PUUID = a.PlatformID, a.PUUID, a.PUUID
		match.StartedAt = first.Add(time.Duration(i) * time.Second)
		for j, id := range peers {
			p := &match.Participants[j+1]
			p.PUUID = id
			p.Details["riotIdGameName"] = "name-" + id
			p.Details["riotIdTagline"] = "CN"
		}
		if i == 0 {
			match.Participants[1].Details["riotIdGameName"] = "former-name"
		}
		if _, err := s.Ingest(ctx, u.ID, a.ID, match); err != nil {
			t.Fatal(err)
		}
	}
	check("friends_unavailable", 0)
	observe(0, "complete", "current", "historical", "pending")
	observe(1, "complete", "current", "pending")
	observe(2, "complete", "current", "unplayed")
	if err := s.MarkCompanion(ctx, u.ID, a.ID, "manual", true); err != nil {
		t.Fatal(err)
	}
	if err := s.MarkCompanion(ctx, u.ID, a.ID, "a", false); err != nil {
		t.Fatal(err)
	}
	check("ranked", 3, "a", "z")
	raw, err := s.Insights(ctx, f)
	var insights struct {
		Companions []companion
		Highlights companionHighlights
	}
	if err != nil || json.Unmarshal(raw, &insights) != nil {
		t.Fatal("insights", err, string(raw))
	}
	if len(insights.Companions) != 11 || insights.Highlights.CandidateCount != 10 {
		t.Fatalf("single-game teammates or unplayed friends missing: %s", raw)
	}
	for i, c := range insights.Companions {
		if i > 0 && c.Games > insights.Companions[i-1].Games {
			t.Fatalf("shared game count out of order: %s", raw)
		}
	}
	if last := insights.Companions[len(insights.Companions)-1]; last.PUUID != "unplayed" || last.Games != 0 {
		t.Fatal("unplayed friend", last)
	}
	f.Patch = "16.*"
	check("ranked", 4, "a")
	f.Patch = "16.24"
	check("no_matches", 0)
	f.Patch, f.QueueID = "", 450
	check("ranked", 2, "alt")
	observe(3, "unavailable")
	check("friends_unavailable", 0)
	f.UserID = fmt.Sprintf("other-%s", u.ID)
	if _, err := s.StrangerHonor(ctx, f); !errors.Is(err, ErrNotFound) {
		t.Fatal("foreign account", err)
	}
}
