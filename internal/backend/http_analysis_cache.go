package backend

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"sync"
	"time"
)

const analysisCacheTTL = 15 * time.Second
const analysisCacheEntries = 256
const analysisCacheBytes = 4 * 1024 * 1024
const analysisCacheFlights = 32

var errAnalysisBusy = errors.New("analysis queue busy")

// Only use after readFilter has verified current account ownership. Keeping the
// full normalized filter in the key also isolates future filter extensions.
type analysisCacheKey struct {
	Filter          MatchFilter
	Endpoint, Scope string
	Champion        int
}

func (k analysisCacheKey) cost(body []byte) int {
	return len(body) + len(k.Filter.UserID) + len(k.Filter.AccountID) + len(k.Filter.Patch) + len(k.Filter.Cursor) + len(k.Endpoint) + len(k.Scope) + 256
}

type analysisCacheEntry struct {
	body    json.RawMessage
	expires time.Time
	used    uint64
	cost    int
}
type analysisFlight struct {
	done              chan struct{}
	cancel            context.CancelFunc
	waiters           int
	finished, invalid bool
	body              json.RawMessage
	err               error
}
type analysisCache struct {
	mu         sync.Mutex
	entries    map[analysisCacheKey]analysisCacheEntry
	flights    map[analysisCacheKey]*analysisFlight
	bytes      int
	sequence   uint64
	now        func() time.Time
	accel      *RedisAccel
	maxEntries int
	maxBytes   int
	maxFlights int
}

func newAnalysisCache() *analysisCache {
	return &analysisCache{
		entries:    make(map[analysisCacheKey]analysisCacheEntry),
		flights:    make(map[analysisCacheKey]*analysisFlight),
		now:        time.Now,
		maxEntries: analysisCacheEntries,
		maxBytes:   analysisCacheBytes,
		maxFlights: analysisCacheFlights,
	}
}

func (c *analysisCache) remove(key analysisCacheKey) {
	if entry, ok := c.entries[key]; ok {
		c.bytes -= entry.cost
		delete(c.entries, key)
	}
}

func (c *analysisCache) get(ctx context.Context, key analysisCacheKey, load func(context.Context) (json.RawMessage, error)) (json.RawMessage, error) {
	if c == nil {
		result, err := load(ctx)
		return append(json.RawMessage(nil), result...), err
	}
	for {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		c.mu.Lock()
		now := c.now()
		if entry, ok := c.entries[key]; ok {
			if now.Before(entry.expires) {
				c.sequence++
				entry.used = c.sequence
				c.entries[key] = entry
				result := append(json.RawMessage(nil), entry.body...)
				c.mu.Unlock()
				return result, nil
			}
			c.remove(key)
		}
		flight := c.flights[key]
		if flight != nil && flight.finished && flight.invalid {
			// Old waiters still hold this flight, but a fresh generation must not
			// keep rejoining its already closed result channel.
			delete(c.flights, key)
			flight = nil
		}
		if flight == nil {
			maxFlights := c.maxFlights
			if maxFlights <= 0 {
				maxFlights = analysisCacheFlights
			}
			if len(c.flights) >= maxFlights {
				c.mu.Unlock()
				return nil, errAnalysisBusy
			}
			// A canceled tab must not abort a query another tab is awaiting. Each
			// waiter respects its own context; the last departure cancels work.
			workCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 12*time.Second)
			flight = &analysisFlight{done: make(chan struct{}), cancel: cancel}
			c.flights[key] = flight
			go c.compute(workCtx, key, flight, load)
		}
		flight.waiters++
		c.mu.Unlock()
		select {
		case <-ctx.Done():
		case <-flight.done:
		}
		c.mu.Lock()
		flight.waiters--
		if flight.waiters == 0 {
			if flight.finished {
				if c.flights[key] == flight {
					delete(c.flights, key)
				}
			} else {
				flight.invalid = true
				flight.cancel()
			}
		}
		invalid, err := flight.invalid, flight.err
		result := append(json.RawMessage(nil), flight.body...)
		c.mu.Unlock()
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
		if invalid {
			continue
		}
		return result, err
	}
}

func (c *analysisCache) compute(ctx context.Context, key analysisCacheKey, flight *analysisFlight, load func(context.Context) (json.RawMessage, error)) {
	var body json.RawMessage
	var err error
	defer func() {
		// Keep repository panics within the request's error boundary even though
		// shared work runs independently of the first waiting HTTP request.
		if recover() != nil {
			err = errors.New("analysis computation failed")
		}
		if ctx.Err() != nil {
			err = ctx.Err()
		}
		flight.cancel()
		c.mu.Lock()
		defer c.mu.Unlock()
		flight.finished = true
		flight.err = err
		if !flight.invalid && err == nil {
			flight.body = append(json.RawMessage(nil), body...)
			cost := key.cost(body)
			maxEntries, maxBytes := c.maxEntries, c.maxBytes
			if maxEntries <= 0 {
				maxEntries = analysisCacheEntries
			}
			if maxBytes <= 0 {
				maxBytes = analysisCacheBytes
			}
			if cost <= maxBytes {
				now := c.now()
				if len(c.entries) >= maxEntries || c.bytes+cost > maxBytes {
					for k, entry := range c.entries {
						if !now.Before(entry.expires) {
							c.remove(k)
						}
					}
				}
				for len(c.entries) >= maxEntries || c.bytes+cost > maxBytes {
					var oldest analysisCacheKey
					var sequence uint64
					first := true
					for k, entry := range c.entries {
						if first || entry.used < sequence {
							oldest, sequence, first = k, entry.used, false
						}
					}
					c.remove(oldest)
				}
				c.sequence++
				ttl := analysisCacheTTL
				if key.Endpoint == "annual2026" {
					ttl = 2 * time.Minute
				}
				c.entries[key] = analysisCacheEntry{body: flight.body, expires: now.Add(ttl), used: c.sequence, cost: cost}
				c.bytes += cost
			}
		}
		if flight.waiters == 0 {
			delete(c.flights, key)
		}
		close(flight.done)
	}()
	if c.accel != nil {
		if cached, ok := c.accel.GetAnalysisL2(ctx, key); ok {
			body, err = cached, nil
			return
		}
	}
	body, err = load(ctx)
	if err == nil && c.accel != nil {
		c.accel.SetAnalysisL2(ctx, key, body)
	}
}

func (c *analysisCache) invalidate(user, account string) {
	if c == nil {
		return
	}
	c.mu.Lock()
	for key := range c.entries {
		if key.Filter.UserID == user && key.Filter.AccountID == account {
			c.remove(key)
		}
	}
	for key, flight := range c.flights {
		if key.Filter.UserID == user && key.Filter.AccountID == account {
			flight.invalid = true
			flight.cancel()
		}
	}
	c.mu.Unlock()
	if c.accel != nil {
		c.accel.BumpAccountEpoch(context.Background(), user, account)
	}
}

func (h *httpHandler) analysis(w http.ResponseWriter, r *http.Request, key analysisCacheKey, load func(context.Context) (json.RawMessage, error)) {
	value, err := h.analysisCache.get(r.Context(), key, load)
	if errors.Is(err, errAnalysisBusy) {
		w.Header().Set("Retry-After", "1")
		httpFail(w, 503, "analysis queue busy; retry shortly")
		return
	}
	httpRespond(w, value, err)
}
