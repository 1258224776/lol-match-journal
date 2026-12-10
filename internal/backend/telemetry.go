package backend

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"runtime"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"
)

// TrafficTelemetry collects near-zero-overhead real-time request, latency,
// status, byte, and approximate UV metrics in RAM and asynchronously flushes
// batched deltas to Redis every 2 seconds via pipeline + HyperLogLog.
type TrafficTelemetry struct {
	client *redis.Client
	prefix string
	pool   *pgxpool.Pool

	totalReqs   atomic.Int64
	totalBytes  atomic.Int64
	status2xx   atomic.Int64
	status3xx   atomic.Int64
	status4xx   atomic.Int64
	status429   atomic.Int64
	status5xx   atomic.Int64
	latLt10     atomic.Int64
	latLt50     atomic.Int64
	latLt200    atomic.Int64
	latLt1000   atomic.Int64
	latGe1000   atomic.Int64
	inFlight    atomic.Int64
	maxInFlight atomic.Int64

	ringMu sync.Mutex
	ring   [60]secondBucket

	flushMu   sync.Mutex
	pendingPV map[string]int64
	pendingSt map[string]int64
	pendingLt map[string]int64
	pendingBy int64
	pendingUV map[string]struct{}

	startedAt time.Time
}

type secondBucket struct {
	sec    int64
	reqs   int64
	errors int64
	rate   int64
	bytes  int64
}

func NewTrafficTelemetry(client *redis.Client, prefix string, pool *pgxpool.Pool) *TrafficTelemetry {
	return &TrafficTelemetry{
		client:    client,
		prefix:    prefix + ":tel:",
		pool:      pool,
		pendingPV: make(map[string]int64, 32),
		pendingSt: make(map[string]int64, 8),
		pendingLt: make(map[string]int64, 8),
		pendingUV: make(map[string]struct{}, 256),
		startedAt: time.Now(),
	}
}

// RunFlusher batches deltas to Redis every 2 seconds without ever blocking HTTP handlers.
func (t *TrafficTelemetry) RunFlusher(ctx context.Context) {
	if t == nil || t.client == nil {
		return
	}
	ticker := time.NewTicker(2 * time.Second)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			t.flushOnce(context.Background())
			return
		case <-ticker.C:
			t.flushOnce(ctx)
		}
	}
}

func (t *TrafficTelemetry) flushOnce(parent context.Context) {
	t.flushMu.Lock()
	if len(t.pendingPV) == 0 && len(t.pendingUV) == 0 && t.pendingBy == 0 {
		t.flushMu.Unlock()
		return
	}
	pv := t.pendingPV
	st := t.pendingSt
	lt := t.pendingLt
	by := t.pendingBy
	uv := t.pendingUV
	t.pendingPV = make(map[string]int64, 32)
	t.pendingSt = make(map[string]int64, 8)
	t.pendingLt = make(map[string]int64, 8)
	t.pendingBy = 0
	t.pendingUV = make(map[string]struct{}, 256)
	t.flushMu.Unlock()

	ctx, cancel := context.WithTimeout(parent, 2*time.Second)
	defer cancel()
	day := time.Now().Format("2006-01-02")
	ttl := 7 * 24 * time.Hour
	pipe := t.client.Pipeline()
	pvKey := t.prefix + "pv:" + day
	stKey := t.prefix + "st:" + day
	ltKey := t.prefix + "lt:" + day
	byKey := t.prefix + "by:" + day
	uvKey := t.prefix + "uv:" + day

	for route, n := range pv {
		pipe.HIncrBy(ctx, pvKey, route, n)
	}
	pipe.Expire(ctx, pvKey, ttl)
	for code, n := range st {
		pipe.HIncrBy(ctx, stKey, code, n)
	}
	pipe.Expire(ctx, stKey, ttl)
	for bucket, n := range lt {
		pipe.HIncrBy(ctx, ltKey, bucket, n)
	}
	pipe.Expire(ctx, ltKey, ttl)
	if by > 0 {
		pipe.HIncrBy(ctx, byKey, "out", by)
		pipe.Expire(ctx, byKey, ttl)
	}
	if len(uv) > 0 {
		args := make([]any, 0, len(uv))
		for id := range uv {
			args = append(args, id)
		}
		pipe.PFAdd(ctx, uvKey, args...)
		pipe.Expire(ctx, uvKey, ttl)
	}
	_, _ = pipe.Exec(ctx)
}

type statusRecorder struct {
	http.ResponseWriter
	status int
	bytes  int64
}

func (r *statusRecorder) WriteHeader(code int) {
	r.status = code
	r.ResponseWriter.WriteHeader(code)
}
func (r *statusRecorder) Write(p []byte) (int, error) {
	if r.status == 0 {
		r.status = http.StatusOK
	}
	n, err := r.ResponseWriter.Write(p)
	r.bytes += int64(n)
	return n, err
}
func (r *statusRecorder) Unwrap() http.ResponseWriter { return r.ResponseWriter }

func normalizeTelemetryRoute(path string) string {
	switch {
	case path == "/healthz" || path == "/readyz":
		return path
	case strings.HasPrefix(path, "/api/v2/matches/"):
		return "/api/v2/matches/{id}"
	case strings.HasPrefix(path, "/api/v2/members/") && strings.HasSuffix(path, "/avatar"):
		return "/api/v2/members/{id}/avatar"
	case strings.HasPrefix(path, "/api/v2/sync/"):
		rest := strings.TrimPrefix(path, "/api/v2/sync/")
		switch rest {
		case "tickets", "claim", "status", "progress", "fail", "identity", "diff", "batch", "friends", "collection", "complete":
			return path
		default:
			if strings.HasSuffix(rest, "/confirm") {
				return "/api/v2/sync/{id}/confirm"
			}
			return "/api/v2/sync/{id}"
		}
	case strings.HasPrefix(path, "/api/v2/admin/"):
		if strings.HasSuffix(path, "/reset-password") {
			return "/api/v2/admin/users/{id}/reset-password"
		}
		if len(path) <= 40 {
			return path
		}
		return "/api/v2/admin/other"
	case strings.HasPrefix(path, "/api/v2/"):
		if len(path) <= 48 && strings.Count(path, "/") <= 4 {
			return path
		}
		return "/api/v2/other"
	default:
		return "other"
	}
}

func (t *TrafficTelemetry) Wrap(next http.Handler) http.Handler {
	if t == nil {
		return next
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		cur := t.inFlight.Add(1)
		for {
			prev := t.maxInFlight.Load()
			if cur <= prev || t.maxInFlight.CompareAndSwap(prev, cur) {
				break
			}
		}
		start := time.Now()
		rec := &statusRecorder{ResponseWriter: w, status: http.StatusOK}
		next.ServeHTTP(rec, r)
		t.inFlight.Add(-1)
		t.observe(r, rec.status, rec.bytes, time.Since(start))
	})
}

func (t *TrafficTelemetry) observe(r *http.Request, status int, bytesOut int64, dur time.Duration) {
	t.totalReqs.Add(1)
	t.totalBytes.Add(bytesOut)

	stClass := "2xx"
	switch {
	case status == 429:
		t.status429.Add(1)
		stClass = "429"
	case status >= 500:
		t.status5xx.Add(1)
		stClass = "5xx"
	case status >= 400:
		t.status4xx.Add(1)
		stClass = "4xx"
	case status >= 300:
		t.status3xx.Add(1)
		stClass = "3xx"
	default:
		t.status2xx.Add(1)
	}

	ms := dur.Milliseconds()
	ltBucket := "lt10ms"
	switch {
	case ms < 10:
		t.latLt10.Add(1)
	case ms < 50:
		t.latLt50.Add(1)
		ltBucket = "lt50ms"
	case ms < 200:
		t.latLt200.Add(1)
		ltBucket = "lt200ms"
	case ms < 1000:
		t.latLt1000.Add(1)
		ltBucket = "lt1000ms"
	default:
		t.latGe1000.Add(1)
		ltBucket = "ge1000ms"
	}

	nowSec := time.Now().Unix()
	slot := nowSec % 60
	t.ringMu.Lock()
	b := &t.ring[slot]
	if b.sec != nowSec {
		*b = secondBucket{sec: nowSec}
	}
	b.reqs++
	b.bytes += bytesOut
	if status >= 500 {
		b.errors++
	} else if status == 429 {
		b.rate++
	}
	t.ringMu.Unlock()

	route := normalizeTelemetryRoute(r.URL.Path)
	// Hash visitor IP / cookie token prefix to protect PII while counting UV.
	visitor := remoteIP(r)
	if c, err := r.Cookie(sessionCookie); err == nil && len(c.Value) >= 16 {
		visitor = "s:" + c.Value[:16]
	}
	sum := sha256.Sum256([]byte(visitor))
	uvID := hex.EncodeToString(sum[:8])

	t.flushMu.Lock()
	t.pendingPV[route]++
	t.pendingSt[stClass]++
	t.pendingLt[ltBucket]++
	t.pendingBy += bytesOut
	if len(t.pendingUV) < 8192 {
		t.pendingUV[uvID] = struct{}{}
	}
	t.flushMu.Unlock()
}

type TrafficSnapshot struct {
	UptimeSeconds int64             `json:"uptime_seconds"`
	InFlight      int64             `json:"in_flight"`
	MaxInFlight   int64             `json:"max_in_flight"`
	TotalRequests int64             `json:"total_requests"`
	TotalBytesOut int64             `json:"total_bytes_out"`
	QPS10s        float64           `json:"qps_10s"`
	QPS60s        float64           `json:"qps_60s"`
	Status        map[string]int64  `json:"status"`
	Latency       map[string]int64  `json:"latency"`
	TodayUV       int64             `json:"today_uv"`
	TodayPV       map[string]string `json:"today_pv,omitempty"`
	Runtime       map[string]any    `json:"runtime"`
	Postgres      map[string]any    `json:"postgres,omitempty"`
	Redis         map[string]any    `json:"redis,omitempty"`
}

func (t *TrafficTelemetry) Snapshot(ctx context.Context) TrafficSnapshot {
	now := time.Now()
	nowSec := now.Unix()
	var req10, req60 int64
	t.ringMu.Lock()
	for _, b := range t.ring {
		age := nowSec - b.sec
		if age >= 0 && age < 60 {
			req60 += b.reqs
			if age < 10 {
				req10 += b.reqs
			}
		}
	}
	t.ringMu.Unlock()

	var ms runtime.MemStats
	runtime.ReadMemStats(&ms)
	snap := TrafficSnapshot{
		UptimeSeconds: int64(now.Sub(t.startedAt).Seconds()),
		InFlight:      t.inFlight.Load(),
		MaxInFlight:   t.maxInFlight.Load(),
		TotalRequests: t.totalReqs.Load(),
		TotalBytesOut: t.totalBytes.Load(),
		QPS10s:        float64(req10) / 10.0,
		QPS60s:        float64(req60) / 60.0,
		Status: map[string]int64{
			"2xx": t.status2xx.Load(),
			"3xx": t.status3xx.Load(),
			"4xx": t.status4xx.Load(),
			"429": t.status429.Load(),
			"5xx": t.status5xx.Load(),
		},
		Latency: map[string]int64{
			"lt10ms":   t.latLt10.Load(),
			"lt50ms":   t.latLt50.Load(),
			"lt200ms":  t.latLt200.Load(),
			"lt1000ms": t.latLt1000.Load(),
			"ge1000ms": t.latGe1000.Load(),
		},
		Runtime: map[string]any{
			"goroutines":     runtime.NumGoroutine(),
			"heap_alloc_mib": float64(ms.HeapAlloc) / (1024 * 1024),
			"heap_inuse_mib": float64(ms.HeapInuse) / (1024 * 1024),
			"sys_mib":        float64(ms.Sys) / (1024 * 1024),
			"num_gc":         ms.NumGC,
		},
	}
	if t.pool != nil {
		st := t.pool.Stat()
		snap.Postgres = map[string]any{
			"acquired_conns": st.AcquiredConns(),
			"idle_conns":     st.IdleConns(),
			"total_conns":    st.TotalConns(),
			"max_conns":      st.MaxConns(),
			"acquire_count":  st.AcquireCount(),
			"empty_acquires": st.EmptyAcquireCount(),
		}
	}
	if t.client != nil {
		ps := t.client.PoolStats()
		snap.Redis = map[string]any{
			"hits":        ps.Hits,
			"misses":      ps.Misses,
			"timeouts":    ps.Timeouts,
			"total_conns": ps.TotalConns,
			"idle_conns":  ps.IdleConns,
		}
		day := now.Format("2006-01-02")
		qCtx, cancel := context.WithTimeout(ctx, 2*time.Second)
		defer cancel()
		if uv, err := t.client.PFCount(qCtx, t.prefix+"uv:"+day).Result(); err == nil {
			snap.TodayUV = uv
		}
		if pv, err := t.client.HGetAll(qCtx, t.prefix+"pv:"+day).Result(); err == nil && len(pv) > 0 {
			snap.TodayPV = pv
		}
	}
	return snap
}
