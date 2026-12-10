package backend

import (
	"context"
	"sync"
	"time"
)

// OwnerID is used only when personalizing the shared snapshot. Only the embedded
// public game identity and its statistics may enter the HTTP response.
type rankedAccount struct {
	MemberRank
	OwnerID string `json:"owner_id"`
}

type rankingSnapshot struct {
	Members                          []rankedAccount `json:"members"`
	Patches                          []string        `json:"patches"`
	PriceUnit, PriceBasis, PriceAsOf string          `json:"-"`
	ScoreBasis                       string          `json:"-"`
	ScoreTiers                       []SkinScoreTier `json:"-"`
	ScoreLimitedBonus                int             `json:"-"`
}
type rankingCacheKey struct{ Metric, Period, Patch string }
type rankingCacheEntry struct {
	value   rankingSnapshot
	expires time.Time
}
type rankingFlight struct {
	done  chan struct{}
	value rankingSnapshot
	err   error
}
type rankingCache struct {
	mu      sync.Mutex
	entries map[rankingCacheKey]rankingCacheEntry
	flights map[rankingCacheKey]*rankingFlight
	ttl     time.Duration
	accel   *RedisAccel
}

// EnableRankingCache is called once before serving requests. Public leaderboard
// snapshots may lag by 15 seconds; authentication and private account data never
// use this cache. Pagination and the current member are derived per request.
func (s *Store) EnableRankingCache() {
	s.rankCache = &rankingCache{ttl: 15 * time.Second, accel: s.accel}
}

func (c *rankingCache) get(ctx context.Context, key rankingCacheKey, fetch func(context.Context) (rankingSnapshot, error)) (rankingSnapshot, error) {
	c.mu.Lock()
	if entry, ok := c.entries[key]; ok && time.Now().Before(entry.expires) {
		c.mu.Unlock()
		return entry.value, nil
	}
	if flight := c.flights[key]; flight != nil {
		c.mu.Unlock()
		select {
		case <-flight.done:
			return flight.value, flight.err
		case <-ctx.Done():
			return rankingSnapshot{}, ctx.Err()
		}
	}
	if c.flights == nil {
		c.flights = make(map[rankingCacheKey]*rankingFlight)
	}
	flight := &rankingFlight{done: make(chan struct{})}
	c.flights[key] = flight
	c.mu.Unlock()
	var value rankingSnapshot
	var err error
	if snap, ok := c.accel.GetRankingL2(ctx, key); ok {
		value = snap
	} else {
		value, err = fetch(ctx)
		if err == nil {
			c.accel.SetRankingL2(ctx, key, value)
		}
	}
	c.mu.Lock()
	if err == nil && len(value.Members) <= 5000 {
		if c.entries == nil {
			c.entries = make(map[rankingCacheKey]rankingCacheEntry)
		}
		now := time.Now()
		members := 0
		for k, entry := range c.entries {
			if !now.Before(entry.expires) {
				delete(c.entries, k)
			} else {
				members += len(entry.value.Members)
			}
		}
		// Bound both key count and member rows, including varied patch filters.
		for len(c.entries) >= 16 || members+len(value.Members) > 20000 {
			var oldest rankingCacheKey
			var at time.Time
			for k, e := range c.entries {
				if at.IsZero() || e.expires.Before(at) {
					oldest, at = k, e.expires
				}
			}
			members -= len(c.entries[oldest].value.Members)
			delete(c.entries, oldest)
		}
		c.entries[key] = rankingCacheEntry{value, now.Add(c.ttl)}
	}
	flight.value, flight.err = value, err
	delete(c.flights, key)
	close(flight.done)
	c.mu.Unlock()
	return value, err
}
