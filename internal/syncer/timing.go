package syncer

import (
	"net/http"
	"net/http/httptrace"
	"sync"
	"time"

	"lol.local/arena/internal/backend"
)

// Counters span the single browser-initiated run. Elapsed times are summed
// per operation, so simultaneously prefetched pages and uploads can overlap.
type runTimings struct {
	mu     sync.Mutex
	counts backend.SyncTimings
	page   time.Duration
	guard  time.Duration
	http   time.Duration
	write  time.Duration
	wait   time.Duration
}

func (c *Cloud) RecordPage(elapsed time.Duration) {
	t := &c.timings
	t.mu.Lock()
	defer t.mu.Unlock()
	t.counts.PageCalls++
	t.page += elapsed
}

func (c *Cloud) RecordGuard(elapsed time.Duration) {
	t := &c.timings
	t.mu.Lock()
	defer t.mu.Unlock()
	t.counts.GuardCalls++
	t.guard += elapsed
}

func (c *Cloud) TimingSnapshot() backend.SyncTimings {
	t := &c.timings
	t.mu.Lock()
	defer t.mu.Unlock()
	s := t.counts
	s.PageMS = t.page.Milliseconds()
	s.GuardMS = t.guard.Milliseconds()
	s.BatchHTTPMS = t.http.Milliseconds()
	s.WriteMS = t.write.Milliseconds()
	s.ResponseWaitMS = t.wait.Milliseconds()
	return s
}

// WroteRequest reports completion at the client's HTTP transport. The span
// includes connection setup and socket writes; it is not a server-receipt time.
func (c *Cloud) traceBatch(r *http.Request, retry bool) (*http.Request, func()) {
	var mu sync.Mutex
	var wrote, firstByte time.Time
	start := time.Now()
	trace := &httptrace.ClientTrace{
		WroteRequest: func(info httptrace.WroteRequestInfo) {
			if info.Err == nil {
				mu.Lock()
				wrote = time.Now()
				mu.Unlock()
			}
		},
		GotFirstResponseByte: func() {
			mu.Lock()
			firstByte = time.Now()
			mu.Unlock()
		},
	}
	return r.WithContext(httptrace.WithClientTrace(r.Context(), trace)), func() {
		// A failed/cancelled exchange can return before a transport callback.
		mu.Lock()
		writtenAt, receivedAt := wrote, firstByte
		elapsed := time.Since(start)
		mu.Unlock()
		t := &c.timings
		t.mu.Lock()
		defer t.mu.Unlock()
		t.http += elapsed
		t.counts.BatchAttempts++
		if retry {
			t.counts.BatchRetries++
		}
		if !writtenAt.IsZero() {
			t.counts.WriteSamples++
			t.counts.WrittenBodyBytes += r.ContentLength
			t.write += writtenAt.Sub(start)
			if !receivedAt.Before(writtenAt) {
				t.counts.ResponseSamples++
				t.wait += receivedAt.Sub(writtenAt)
			}
		}
	}
}
