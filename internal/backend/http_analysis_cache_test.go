package backend

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func analysisTestKey() analysisCacheKey {
	return analysisCacheKey{Filter: MatchFilter{UserID: "u1", AccountID: "account1", QueueID: 2400, Limit: 20}, Endpoint: "profile"}
}

func TestAnalysisCacheTTLIsolationCopiesAndErrors(t *testing.T) {
	c := newAnalysisCache()
	now := time.Now()
	c.now = func() time.Time { return now }
	key := analysisTestKey()
	var calls int
	source := json.RawMessage(`{"value":1}`)
	load := func(context.Context) (json.RawMessage, error) { calls++; return source, nil }
	first, err := c.get(context.Background(), key, load)
	if err != nil {
		t.Fatal(err)
	}
	first[0], source[0] = 'x', 'x'
	hit, err := c.get(context.Background(), key, load)
	if err != nil || string(hit) != `{"value":1}` || calls != 1 {
		t.Fatal("cache exposed caller buffer", string(hit), calls, err)
	}
	source[0] = '{'
	for _, mutate := range []func(*analysisCacheKey){
		func(k *analysisCacheKey) { k.Filter.UserID = "u2" },
		func(k *analysisCacheKey) { k.Filter.AccountID = "account2" },
		func(k *analysisCacheKey) { k.Filter.QueueID = 450 },
		func(k *analysisCacheKey) { k.Filter.Patch = "15.*" },
		func(k *analysisCacheKey) { k.Endpoint = "insights" },
		func(k *analysisCacheKey) { k.Champion = 12 },
		func(k *analysisCacheKey) { k.Scope = "observed" },
		func(k *analysisCacheKey) { k.Filter.Cursor = "cursor" },
		func(k *analysisCacheKey) { k.Filter.Limit = 50 },
	} {
		other := key
		mutate(&other)
		before := calls
		if _, err := c.get(context.Background(), other, load); err != nil || calls != before+1 {
			t.Fatal("cache scopes crossed", other, err)
		}
	}
	now = now.Add(15 * time.Second)
	before := calls
	if _, err := c.get(context.Background(), key, load); err != nil || calls != before+1 {
		t.Fatal("expired result reused", err)
	}
	failingKey := key
	failingKey.Endpoint = "failing"
	for i := 0; i < 2; i++ {
		_, err := c.get(context.Background(), failingKey, func(context.Context) (json.RawMessage, error) { calls++; return nil, ErrInvalid })
		if !errors.Is(err, ErrInvalid) {
			t.Fatal(err)
		}
	}
	if calls != before+3 {
		t.Fatal("failure was cached")
	}
}

func waitAnalysisWaiters(t *testing.T, c *analysisCache, key analysisCacheKey, count int) {
	t.Helper()
	deadline := time.After(time.Second)
	tick := time.NewTicker(time.Millisecond)
	defer tick.Stop()
	for {
		c.mu.Lock()
		f := c.flights[key]
		got := 0
		if f != nil {
			got = f.waiters
		}
		c.mu.Unlock()
		if got == count {
			return
		}
		select {
		case <-deadline:
			t.Fatal("waiters did not join", got, count)
		case <-tick.C:
		}
	}
}

func TestAnalysisCacheCoalescesAndHonorsIndependentCancellation(t *testing.T) {
	c := newAnalysisCache()
	key := analysisTestKey()
	started, release := make(chan struct{}), make(chan struct{})
	var calls atomic.Int32
	load := func(ctx context.Context) (json.RawMessage, error) {
		calls.Add(1)
		close(started)
		select {
		case <-release:
			return json.RawMessage(`{"ok":true}`), nil
		case <-ctx.Done():
			return nil, ctx.Err()
		}
	}
	firstCtx, cancel := context.WithCancel(context.Background())
	defer cancel()
	first, second := make(chan error, 1), make(chan error, 1)
	go func() { _, e := c.get(firstCtx, key, load); first <- e }()
	<-started
	go func() { _, e := c.get(context.Background(), key, load); second <- e }()
	waitAnalysisWaiters(t, c, key, 2)
	cancel()
	if e := <-first; !errors.Is(e, context.Canceled) {
		t.Fatal("canceled waiter stayed blocked", e)
	}
	close(release)
	if e := <-second; e != nil || calls.Load() != 1 {
		t.Fatal("one canceled waiter poisoned shared result", e, calls.Load())
	}
	ctx, stop := context.WithCancel(context.Background())
	stop()
	if _, e := c.get(ctx, key, load); !errors.Is(e, context.Canceled) {
		t.Fatal("canceled context received cached result", e)
	}
}

func TestAnalysisCacheInvalidationRejectsInflightOldResult(t *testing.T) {
	c := newAnalysisCache()
	key := analysisTestKey()
	started, release := make(chan struct{}), make(chan struct{})
	var calls atomic.Int32
	load := func(context.Context) (json.RawMessage, error) {
		if calls.Add(1) == 1 {
			close(started)
			<-release
			return json.RawMessage(`{"version":1}`), nil
		}
		return json.RawMessage(`{"version":2}`), nil
	}
	done := make(chan json.RawMessage, 16)
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	for range 16 {
		go func() { result, _ := c.get(ctx, key, load); done <- result }()
	}
	<-started
	waitAnalysisWaiters(t, c, key, 16)
	c.invalidate("u1", "account1")
	close(release)
	for range 16 {
		if result := <-done; string(result) != `{"version":2}` {
			t.Fatal("old inflight result survived invalidation", string(result))
		}
	}
	if result, e := c.get(context.Background(), key, load); e != nil || string(result) != `{"version":2}` || calls.Load() != 2 {
		t.Fatal("old result refilled cache", string(result), e)
	}
	c.invalidate("other-user", "account1")
	if _, e := c.get(context.Background(), key, load); e != nil || calls.Load() != 2 {
		t.Fatal("invalidation crossed user scope", e)
	}
	c.invalidate("u1", "account1")
	if _, e := c.get(context.Background(), key, load); e != nil || calls.Load() != 3 {
		t.Fatal("cached result survived sync", e)
	}
}

func TestAnalysisCacheBoundsFlightsAndCancelsWorkWithoutWaiters(t *testing.T) {
	const flightLimit = 32 // independent of the number of stored cache entries
	c := newAnalysisCache()
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	started := make(chan struct{}, flightLimit)
	stopped := make(chan struct{}, flightLimit)
	done := make(chan error, flightLimit)
	load := func(ctx context.Context) (json.RawMessage, error) {
		started <- struct{}{}
		<-ctx.Done()
		stopped <- struct{}{}
		return nil, ctx.Err()
	}
	for i := 0; i < flightLimit; i++ {
		key := analysisTestKey()
		key.Filter.AccountID = fmt.Sprint(i)
		go func() { _, err := c.get(ctx, key, load); done <- err }()
	}
	for range flightLimit {
		<-started
	}
	overflowCtx, overflowCancel := context.WithTimeout(context.Background(), 100*time.Millisecond)
	defer overflowCancel()
	if _, err := c.get(overflowCtx, analysisTestKey(), load); !errors.Is(err, errAnalysisBusy) {
		t.Fatal("unbounded independent computations admitted", err)
	}
	cancel()
	for range flightLimit {
		if err := <-done; !errors.Is(err, context.Canceled) {
			t.Fatal("waiter cancellation ignored", err)
		}
		select {
		case <-stopped:
		case <-time.After(time.Second):
			t.Fatal("last waiter did not stop abandoned work")
		}
	}
}

func TestAnalysisCacheFourMiBByteBudget(t *testing.T) {
	c := newAnalysisCache()
	key := analysisTestKey()
	load := func(context.Context) (json.RawMessage, error) {
		return json.RawMessage(strings.Repeat("x", 200000)), nil
	}
	for i := 0; i < 70; i++ {
		key.Filter.AccountID = fmt.Sprint(i)
		if _, err := c.get(context.Background(), key, load); err != nil {
			t.Fatal(err)
		}
		c.mu.Lock()
		entries, bytes := len(c.entries), c.bytes
		c.mu.Unlock()
		if entries > 256 || bytes > 4*1024*1024 {
			t.Fatal("cache exceeded bounds", entries, bytes)
		}
	}
	key.Filter.AccountID = "oversize"
	for i := 0; i < 2; i++ {
		_, err := c.get(context.Background(), key, func(context.Context) (json.RawMessage, error) { return make(json.RawMessage, 4*1024*1024+1), nil })
		if err != nil {
			t.Fatal(err)
		}
		if _, cached := c.entries[key]; cached {
			t.Fatal("oversized response cached")
		}
	}
}

func TestAnalysisCacheRetains256SmallEntriesAndEvictsLeastRecentlyUsed(t *testing.T) {
	c := newAnalysisCache()
	key := analysisTestKey()
	load := func(context.Context) (json.RawMessage, error) { return json.RawMessage(`{}`), nil }
	for i := 0; i < 300; i++ {
		key.Filter.AccountID = fmt.Sprint(i)
		if _, err := c.get(context.Background(), key, load); err != nil {
			t.Fatal(err)
		}
	}
	if len(c.entries) != 256 {
		t.Fatal("small entry capacity differs", len(c.entries))
	}
	for i := 0; i < 300; i++ {
		key.Filter.AccountID = fmt.Sprint(i)
		if _, present := c.entries[key]; present != (i >= 44) {
			t.Fatal("unexpected cache eviction", i)
		}
	}
	key.Filter.AccountID = "44"
	if _, err := c.get(context.Background(), key, load); err != nil {
		t.Fatal(err)
	}
	key.Filter.AccountID = "300"
	if _, err := c.get(context.Background(), key, load); err != nil {
		t.Fatal(err)
	}
	key.Filter.AccountID = "44"
	if _, present := c.entries[key]; !present {
		t.Fatal("recently used entry evicted")
	}
	key.Filter.AccountID = "45"
	if _, present := c.entries[key]; present {
		t.Fatal("least recently used entry retained beyond capacity")
	}
}

func TestAnalysisCacheMixedAccountReadsDoNotRecomputeWithinBudget(t *testing.T) {
	for _, tc := range []struct {
		name              string
		accounts, perUser int
	}{{"50 accounts across three endpoints", 50, 3}, {"200 accounts across mixed endpoints", 200, 1}} {
		t.Run(tc.name, func(t *testing.T) {
			c := newAnalysisCache()
			now := time.Now()
			c.now = func() time.Time { return now }
			keys := []analysisCacheKey{}
			for i := 0; i < tc.accounts; i++ {
				for j := 0; j < tc.perUser; j++ {
					key := analysisTestKey()
					key.Filter.UserID = fmt.Sprintf("user-%d", i)
					key.Filter.AccountID = fmt.Sprintf("account-%d", i)
					key.Endpoint = []string{"profile", "insights", "augments"}[(i+j)%3]
					if key.Endpoint == "augments" {
						key.Scope = []string{"personal", "observed"}[i%2]
						key.Champion = i % 10
					}
					keys = append(keys, key)
				}
			}
			var calls atomic.Int32
			load := func(context.Context) (json.RawMessage, error) {
				calls.Add(1)
				return json.RawMessage(`{"games":2000,"items":[]}`), nil
			}
			for round := 0; round < 4; round++ {
				for _, key := range keys {
					if _, err := c.get(context.Background(), key, load); err != nil {
						t.Fatal(err)
					}
				}
				if got := calls.Load(); int(got) != len(keys) {
					t.Fatalf("round %d recomputed cached results: %d loads for %d keys", round, got, len(keys))
				}
			}
		})
	}
}

type analysisHTTPRepo struct {
	*insightsHTTPRepo
	accountReads, profileCalls int
	revoked                    bool
}

func (r *analysisHTTPRepo) Account(ctx context.Context, user, id string) (Account, error) {
	r.accountReads++
	if r.revoked {
		return Account{}, ErrNotFound
	}
	return r.httpRepo.Account(ctx, user, id)
}
func (r *analysisHTTPRepo) Profile(context.Context, MatchFilter) (json.RawMessage, error) {
	r.profileCalls++
	return json.RawMessage(`{"games":12}`), nil
}

func TestAnalysisHTTPCacheVerifiesOwnershipAndInvalidatesOnCompletion(t *testing.T) {
	_, base, sessions := newHTTPFixture()
	repo := &analysisHTTPRepo{insightsHTTPRepo: &insightsHTTPRepo{httpRepo: base}}
	h := NewHandler(repo, sessions, strings.Repeat("a", 32), nil, false)
	paths := []string{"profile", "insights", "augments"}
	for _, path := range paths {
		url := "/api/v2/" + path + "?account_id=account1"
		for range 2 {
			if w := httpRequest(h, "GET", url, "", "browser1", "", ""); w.Code != 200 {
				t.Fatal(path, w.Code)
			}
		}
		if w := httpRequest(h, "GET", url, "", "browser2", "", ""); w.Code != 404 {
			t.Fatal("cached private data disclosed", path, w.Code)
		}
	}
	if repo.profileCalls != 1 || repo.calls != 2 || repo.accountReads != 9 {
		t.Fatal("cache bypassed validation or repeated computation", repo.profileCalls, repo.calls, repo.accountReads)
	}
	repo.revoked = true
	for _, path := range paths {
		if w := httpRequest(h, "GET", "/api/v2/"+path+"?account_id=account1", "", "browser1", "", ""); w.Code != 404 {
			t.Fatal("revoked account reused cached data", path, w.Code)
		}
	}
	repo.revoked = false
	if w := httpRequest(h, "POST", "/api/v2/sync/complete", `{"stop_reason":"empty_page"}`, "", "sync1", ""); w.Code != http.StatusOK {
		t.Fatal("sync complete", w.Code)
	}
	for _, path := range paths {
		if w := httpRequest(h, "GET", "/api/v2/"+path+"?account_id=account1", "", "browser1", "", ""); w.Code != 200 {
			t.Fatal(path, w.Code)
		}
	}
	if repo.profileCalls != 2 || repo.calls != 4 {
		t.Fatal("completion did not invalidate all analytics", repo.profileCalls, repo.calls)
	}
}
