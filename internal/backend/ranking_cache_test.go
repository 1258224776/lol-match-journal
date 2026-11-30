package backend

import (
	"context"
	"errors"
	"fmt"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestRankingSnapshotPersonalizesPagesWithoutSharingIdentity(t *testing.T) {
	s := rankingSnapshot{Patches: []string{"16.23"}}
	for n := 0; n < 60; n++ {
		rank := n + 1
		s.Members = append(s.Members, rankedAccount{OwnerID: fmt.Sprint(n), MemberRank: MemberRank{GameName: fmt.Sprint(n), Games: 10, Rank: &rank}})
	}
	s.Members = append(s.Members, rankedAccount{OwnerID: "55", MemberRank: MemberRank{GameName: "alt", Games: 1}})
	base := MemberRanking{Page: 1, PageSize: 50, MinimumGames: 5, Items: []MemberRank{}}
	a := s.forMember(base, "55")
	if len(a.Items) != 50 || len(a.MyAccounts) != 2 || a.Mine == nil || a.Mine.GameName != "55" || !a.Mine.IsSelf || a.Total != 60 || a.Participants != 61 {
		t.Fatal("off-page member missing", a)
	}
	if alt := a.MyAccounts[1]; alt.GameName != "alt" || alt.Rank != nil || !alt.IsSelf {
		t.Fatal("unqualified alt hidden", alt)
	}
	base.Page = 2
	b := s.forMember(base, "1")
	if len(b.Items) != 10 || len(b.MyAccounts) != 1 || b.Mine.GameName != "1" || !b.Mine.IsSelf {
		t.Fatal("member leaked between requests", b)
	}
	for _, row := range b.Items {
		if row.IsSelf {
			t.Fatal("another member highlighted")
		}
	}
	for _, row := range s.Members {
		if row.IsSelf {
			t.Fatal("shared snapshot mutated")
		}
	}
	c := s.forMember(base, "no binding")
	if c.Mine != nil || c.MyAccounts == nil || len(c.MyAccounts) != 0 {
		t.Fatal("unexpected owned accounts", c)
	}
}

func TestRankingCacheCoalescesExpiresAndSeparatesFilters(t *testing.T) {
	c := &rankingCache{ttl: time.Minute}
	key := rankingCacheKey{"games", "all", "16.*"}
	var calls atomic.Int32
	gate := make(chan struct{})
	fetch := func(context.Context) (rankingSnapshot, error) {
		calls.Add(1)
		<-gate
		return rankingSnapshot{Patches: []string{"16.23"}}, nil
	}
	var wg sync.WaitGroup
	for n := 0; n < 50; n++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if _, err := c.get(context.Background(), key, fetch); err != nil {
				t.Error(err)
			}
		}()
	}
	close(gate)
	wg.Wait()
	if calls.Load() != 1 {
		t.Fatal("duplicate leaderboard work", calls.Load())
	}
	c.mu.Lock()
	entry := c.entries[key]
	entry.expires = time.Now().Add(-time.Second)
	c.entries[key] = entry
	c.mu.Unlock()
	c.get(context.Background(), key, fetch)
	c.get(context.Background(), rankingCacheKey{"damage_total", "all", "16.*"}, fetch)
	c.get(context.Background(), rankingCacheKey{"games", "30d", "16.*"}, fetch)
	c.get(context.Background(), rankingCacheKey{"games", "all", "15.*"}, fetch)
	if calls.Load() != 5 {
		t.Fatal("expiry or filter isolation failed", calls.Load())
	}
	for n := 0; n < 40; n++ {
		c.get(context.Background(), rankingCacheKey{"games", "all", fmt.Sprint(n)}, fetch)
	}
	if len(c.entries) > 16 {
		t.Fatal("cache unbounded")
	}
}

func TestRankingCacheDoesNotCacheErrorsAndCancelsWaiters(t *testing.T) {
	c := &rankingCache{ttl: time.Minute}
	key := rankingCacheKey{"games", "all", ""}
	failure := errors.New("test failure")
	for n := 0; n < 2; n++ {
		if _, e := c.get(context.Background(), key, func(context.Context) (rankingSnapshot, error) { return rankingSnapshot{}, failure }); !errors.Is(e, failure) {
			t.Fatal(e)
		}
	}
	if len(c.entries) != 0 {
		t.Fatal("cached a failure")
	}
	started, release, done := make(chan struct{}), make(chan struct{}), make(chan struct{})
	go func() {
		c.get(context.Background(), key, func(context.Context) (rankingSnapshot, error) {
			close(started)
			<-release
			return rankingSnapshot{}, nil
		})
		close(done)
	}()
	<-started
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	_, err := c.get(ctx, key, func(context.Context) (rankingSnapshot, error) {
		t.Error("waiter loaded independently")
		return rankingSnapshot{}, nil
	})
	if !errors.Is(err, context.Canceled) {
		t.Fatal(err)
	}
	close(release)
	<-done
}
