package backend

import (
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"time"
)

// SyncTimings counts cumulative client work. Page reads and uploads may overlap,
// so these totals must not be added to obtain the wall clock duration of a job.
type SyncTimings struct {
	PageCalls        int64 `json:"page_calls"`
	PageMS           int64 `json:"page_ms"`
	GuardCalls       int64 `json:"guard_calls"`
	GuardMS          int64 `json:"guard_ms"`
	BatchAttempts    int64 `json:"batch_attempts"`
	BatchRetries     int64 `json:"batch_retries"`
	BatchHTTPMS      int64 `json:"batch_http_ms"`
	WrittenBodyBytes int64 `json:"written_body_bytes"`
	WriteSamples     int64 `json:"write_samples"`
	WriteMS          int64 `json:"write_ms"`
	ResponseSamples  int64 `json:"response_samples"`
	ResponseWaitMS   int64 `json:"response_wait_ms"`
}

func (s SyncTimings) atLeast(old SyncTimings) bool {
	return s.PageCalls >= old.PageCalls && s.PageMS >= old.PageMS &&
		s.GuardCalls >= old.GuardCalls && s.GuardMS >= old.GuardMS &&
		s.BatchAttempts >= old.BatchAttempts && s.BatchRetries >= old.BatchRetries &&
		s.BatchHTTPMS >= old.BatchHTTPMS && s.WrittenBodyBytes >= old.WrittenBodyBytes &&
		s.WriteSamples >= old.WriteSamples && s.WriteMS >= old.WriteMS &&
		s.ResponseSamples >= old.ResponseSamples && s.ResponseWaitMS >= old.ResponseWaitMS
}

func (s SyncTimings) valid() bool {
	const countLimit = 1_000_000
	const timeLimit = int64(14 * 24 * time.Hour / time.Millisecond)
	maximum := SyncTimings{
		PageCalls: countLimit, PageMS: timeLimit, GuardCalls: countLimit, GuardMS: timeLimit,
		BatchAttempts: countLimit, BatchRetries: countLimit, BatchHTTPMS: timeLimit,
		WrittenBodyBytes: 2 << 40, WriteSamples: countLimit, WriteMS: timeLimit,
		ResponseSamples: countLimit, ResponseWaitMS: timeLimit,
	}
	return maximum.atLeast(s) && s.atLeast(SyncTimings{}) &&
		s.BatchRetries <= s.BatchAttempts && s.WriteSamples <= s.BatchAttempts &&
		s.ResponseSamples <= s.WriteSamples
}

// Telemetry is optional. An older client can omit it and a stale heartbeat
// arriving after a page acknowledgement must not replace a newer snapshot.
func (j *SyncJob) observeTimings(r *http.Request) {
	raw := r.Header.Get("X-Haidou-Sync-Timing")
	if len(raw) == 0 || len(raw) > 1024 {
		return
	}
	var sample *SyncTimings
	decoder := json.NewDecoder(strings.NewReader(raw))
	decoder.DisallowUnknownFields()
	if decoder.Decode(&sample) != nil || sample == nil || decoder.Decode(new(any)) != io.EOF || !sample.valid() {
		return
	}
	if j.Timings == nil || sample.atLeast(*j.Timings) {
		j.Timings = sample
	}
}
