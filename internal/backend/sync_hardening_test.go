package backend

import (
	"bytes"
	"compress/gzip"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestDecodeCompactSyncBatchIntoParityAndValidation(t *testing.T) {
	u := capacityUser{Account: Account{Identity: Identity{PUUID: "load-player-100"}}}
	matches := make([]MatchUpload, 15)
	for i := range matches {
		m := capacityFullMatch(u, fmt.Sprintf("%d", 2000+i), nil)
		m.Participants[0].Details["riotIdGameName"] = `hello "world" \ 测试`
		m.Participants[0].Details["missions"] = map[string]any{
			"huge":     json.Number("900719925474099"),
			"fraction": json.Number("0.1234567890123456789"),
			"nilVal":   nil,
		}
		matches[i] = m
	}

	plain, err := json.Marshal(map[string]any{"matches": matches})
	if err != nil {
		t.Fatal(err)
	}
	wire, enc, err := EncodeCompactSyncBatchV2(plain)
	if err != nil {
		t.Fatalf("EncodeCompactSyncBatchV2: %v", err)
	}
	compactRaw := wire
	if enc == "gzip" {
		gr, err := gzip.NewReader(bytes.NewReader(wire))
		if err != nil {
			t.Fatal(err)
		}
		compactRaw, err = io.ReadAll(gr)
		gr.Close()
		if err != nil {
			t.Fatal(err)
		}
	}

	// Compare legacy DecodeCompactSyncBatchV2 + json.Unmarshal + Normalize vs
	// single-pass DecodeCompactSyncBatchInto + normalizeOwned.
	expanded, err := DecodeCompactSyncBatchV2(compactRaw)
	if err != nil {
		t.Fatalf("DecodeCompactSyncBatchV2: %v", err)
	}
	var oldReq syncBatchRequest
	dec := json.NewDecoder(bytes.NewReader(expanded))
	dec.UseNumber()
	dec.DisallowUnknownFields()
	if err := dec.Decode(&oldReq); err != nil {
		t.Fatalf("legacy unmarshal: %v", err)
	}
	for i := range oldReq.Matches {
		if err := oldReq.Matches[i].Normalize(); err != nil {
			t.Fatalf("legacy Normalize[%d]: %v", i, err)
		}
	}

	var fastReq syncBatchRequest
	if err := DecodeCompactSyncBatchInto(compactRaw, 25, &fastReq.Matches); err != nil {
		t.Fatalf("DecodeCompactSyncBatchInto: %v", err)
	}
	for i := range fastReq.Matches {
		if err := fastReq.Matches[i].normalizeOwned(); err != nil {
			t.Fatalf("normalizeOwned[%d]: %v", i, err)
		}
	}

	if !reflect.DeepEqual(oldReq.Matches, fastReq.Matches) {
		t.Fatal("DecodeCompactSyncBatchInto + normalizeOwned diverged from legacy path")
	}

	// Verify HTTP decodeSyncBatch uses the fast path cleanly on gzipped fields-v2.
	req := httptest.NewRequest("POST", "/", bytes.NewReader(wire))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Haidou-Batch-Format", CompactSyncBatchFormatV2)
	if enc != "" {
		req.Header.Set("Content-Encoding", enc)
	}
	w := httptest.NewRecorder()
	var httpReq syncBatchRequest
	if !decodeSyncBatch(w, req, &httpReq) || len(httpReq.Matches) != 15 {
		t.Fatalf("decodeSyncBatch fast path failed: status=%d len=%d body=%s", w.Code, len(httpReq.Matches), w.Body.String())
	}

	// Verify all malformed payloads are rejected identically.
	badInputs := []string{
		`{}`, `null`, `{"matches":[],"layouts":[]}`, `{"matches":[null],"layouts":[]}`,
		`{"matches":[{"participants":[null]}],"layouts":[]}`,
		`{"matches":[{}],"layouts":[],"extra":1}`,
		`{"matches":[{"unknown":true}],"layouts":[]}`,
		`{"matches":[{}],"layouts":[["a","a"]]}`,
		`{"matches":[{}],"layouts":[]} {}`,
		`{"layouts":[["a"]],"matches":[{"participants":[{"details":{"s":-1,"v":[1]}}]}]}`,
		`{"layouts":[["a"]],"matches":[{"participants":[{"details":{"s":0,"v":[]}}]}]}`,
		`{"layouts":[["a"]],"matches":[{"participants":[{"details":{"s":0,"v":[1],"x":1}}]}]}`,
	}
	for _, raw := range badInputs {
		var out []MatchUpload
		if err := DecodeCompactSyncBatchInto([]byte(raw), 10, &out); err == nil {
			t.Errorf("DecodeCompactSyncBatchInto accepted malformed input: %s", raw)
		}
	}

	// Expansion bomb rejected with ErrCompactTooLarge on both v1 and v2.
	keys := make([]string, 1024)
	vals := make([]int, 1024)
	for i := range keys {
		keys[i] = fmt.Sprintf("%04d%s", i, strings.Repeat("x", 1020))
	}
	packed := map[string]any{"s": 0, "v": vals}
	participants := make([]any, 5)
	for i := range participants {
		participants[i] = map[string]any{"details": packed}
	}
	bomb, _ := json.Marshal(map[string]any{"layouts": [][]string{keys}, "matches": []any{map[string]any{"participants": participants}}})
	var out []MatchUpload
	if err := DecodeCompactSyncBatchInto(bomb, 10, &out); !errors.Is(err, ErrCompactTooLarge) {
		t.Fatalf("v1 bomb: want ErrCompactTooLarge, got %v", err)
	}
	if err := DecodeCompactSyncBatchInto(bomb, 25, &out); !errors.Is(err, ErrCompactTooLarge) {
		t.Fatalf("v2 bomb: want ErrCompactTooLarge, got %v", err)
	}
}

func TestGzipCompressJSONArrayMatchesMarshal(t *testing.T) {
	u := capacityUser{Account: Account{Identity: Identity{PUUID: "load-player-100"}}}
	m := capacityFullMatch(u, "3001", nil)
	if err := m.Normalize(); err != nil {
		t.Fatal(err)
	}
	wantGz, err := encodeParticipantsArchive(m.Participants)
	if err != nil {
		t.Fatal(err)
	}
	wantRaw, err := decodeParticipantsArchiveRaw(wantGz)
	if err != nil {
		t.Fatal(err)
	}
	_, _, gotGz, complete, err := freshParticipantRows(m)
	if err != nil {
		t.Fatal(err)
	}
	if !complete {
		t.Fatal("expected full match to be complete")
	}
	gotRaw, err := decodeParticipantsArchiveRaw(gotGz)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(wantRaw, gotRaw) {
		t.Fatalf("streamed archive JSON differed from encodeParticipantsArchive: want %dB got %dB", len(wantRaw), len(gotRaw))
	}
}

type casSessions struct {
	SessionStore
	mu  sync.Mutex
	job SyncJob
}

func (s *casSessions) Allow(context.Context, string, int, time.Duration) (bool, error) {
	return true, nil
}
func (s *casSessions) SyncSession(_ context.Context, token string) (SyncJob, error) {
	if token != "sync-cas-token" {
		return SyncJob{}, ErrUnauthorized
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.job, nil
}
func (s *casSessions) SyncReceipt(ctx context.Context, token string) (SyncJob, error) {
	return s.SyncSession(ctx, token)
}
func (s *casSessions) Job(_ context.Context, user, id string) (SyncJob, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if user != s.job.UserID || id != s.job.ID {
		return SyncJob{}, ErrNotFound
	}
	return s.job, nil
}
func (s *casSessions) UpdateJob(_ context.Context, j SyncJob, v int) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if v != s.job.Version {
		return ErrConflict
	}
	j.Version = v + 1
	s.job = j
	return nil
}
func (s *casSessions) RecordUpload(_ context.Context, token string, j SyncJob, n int) error {
	if token != "sync-cas-token" {
		return ErrUnauthorized
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.job.State != "ready" || s.job.ID != j.ID || s.job.AccountID != j.AccountID {
		return ErrConflict
	}
	s.job.Uploaded += n
	s.job.ProgressAt = time.Now().UnixMilli()
	s.job.Version++
	return nil
}

func TestSyncProgressAndCompleteCASConcurrency(t *testing.T) {
	id := Identity{PlatformID: "HN1", PUUID: "cas-player", GameName: "CAS", TagLine: "001"}
	repo := &httpRepo{
		account: Account{ID: "acc-cas", UserID: "u1", Identity: id},
		users:   map[string]User{"cas-user": {ID: "u1", Username: "cas-user", AuthVersion: 1}},
	}
	sessions := &casSessions{
		job: SyncJob{
			ID: "job-cas", UserID: "u1", AuthVersion: 1, ExpectedAccountID: "acc-cas",
			AccountID: "acc-cas", QueueID: 2400, Identity: &id, State: "ready",
			Version: 1, ExpiresAt: time.Now().Add(time.Hour),
		},
	}
	h := NewHandler(repo, sessions, strings.Repeat("a", 32), func(context.Context) error { return nil }, false)
	srv := httptest.NewServer(h)
	defer srv.Close()

	ctx := context.Background()
	token := "sync-cas-token"
	job := sessions.job

	// Hammer RecordUpload and /sync/progress concurrently to provoke CAS collisions,
	// then complete concurrently with trailing telemetry.
	var conflictCount atomic.Int32
	var completing atomic.Bool
	var wg sync.WaitGroup
	stopTelemetry := make(chan struct{})

	// 4 background telemetry writers hammering /sync/progress
	for w := 0; w < 4; w++ {
		wg.Add(1)
		go func(id int) {
			defer wg.Done()
			client := srv.Client()
			for i := 0; i < 15; i++ {
				select {
				case <-stopTelemetry:
					return
				default:
				}
				wasCompleting := completing.Load()
				body := fmt.Sprintf(`{"phase":"uploading","work":{"covered":%d,"page_total":200,"page_done":%d}}`, i+1, i+1)
				req, _ := http.NewRequest("POST", srv.URL+"/api/v2/sync/progress", strings.NewReader(body))
				req.Header.Set("Content-Type", "application/json")
				req.Header.Set("Authorization", "Bearer "+token)
				resp, err := client.Do(req)
				if err == nil {
					if resp.StatusCode == http.StatusConflict && !wasCompleting && !completing.Load() {
						conflictCount.Add(1)
					}
					resp.Body.Close()
				}
			}
		}(w)
	}

	// 4 concurrent RecordUpload callers simulating parallel batch commits
	for w := 0; w < 4; w++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for i := 0; i < 15; i++ {
				_ = sessions.RecordUpload(ctx, token, job, 1)
				time.Sleep(time.Millisecond)
			}
		}()
	}

	// Sequential counter progress receipts racing against the above
	client := srv.Client()
	for page := 1; page <= 10; page++ {
		body := fmt.Sprintf(`{"scanned":%d,"pages":%d,"skipped":0}`, page*10, page)
		req, _ := http.NewRequest("POST", srv.URL+"/api/v2/sync/progress", strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Authorization", "Bearer "+token)
		resp, err := client.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		resp.Body.Close()
		if resp.StatusCode != 200 {
			t.Fatalf("counter progress page %d got HTTP %d under concurrent load", page, resp.StatusCode)
		}
	}

	// Call /sync/complete while telemetry & uploads are still winding down!
	completing.Store(true)
	req, _ := http.NewRequest("POST", srv.URL+"/api/v2/sync/complete", strings.NewReader(`{"stop_reason":"empty_page"}`))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+token)
	resp, err := client.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.StatusCode != 200 {
		t.Fatalf("/sync/complete got HTTP %d under CAS contention", resp.StatusCode)
	}
	close(stopTelemetry)
	wg.Wait()

	// Idempotent repeat /sync/complete with same reason must return 200 OK.
	req2, _ := http.NewRequest("POST", srv.URL+"/api/v2/sync/complete", strings.NewReader(`{"stop_reason":"empty_page"}`))
	req2.Header.Set("Content-Type", "application/json")
	req2.Header.Set("Authorization", "Bearer "+token)
	resp2, err := client.Do(req2)
	if err != nil {
		t.Fatal(err)
	}
	resp2.Body.Close()
	if resp2.StatusCode != 200 {
		t.Fatalf("idempotent repeat /sync/complete got HTTP %d", resp2.StatusCode)
	}

	// Conflicting stop_reason after completion must return 409.
	req3, _ := http.NewRequest("POST", srv.URL+"/api/v2/sync/complete", strings.NewReader(`{"stop_reason":"partial"}`))
	req3.Header.Set("Content-Type", "application/json")
	req3.Header.Set("Authorization", "Bearer "+token)
	resp3, err := client.Do(req3)
	if err != nil {
		t.Fatal(err)
	}
	resp3.Body.Close()
	if resp3.StatusCode != 409 {
		t.Fatalf("conflicting repeat /sync/complete got HTTP %d, want 409", resp3.StatusCode)
	}

	if c := conflictCount.Load(); c > 0 {
		t.Fatalf("saw %d unexpected 409 conflicts on /sync/progress before completion", c)
	}
	finalJob, err := sessions.Job(ctx, "u1", job.ID)
	if err != nil {
		t.Fatal(err)
	}
	if finalJob.State != "completed" || finalJob.StopReason != "empty_page" || finalJob.Uploaded == 0 {
		t.Fatalf("unexpected final job: %+v", finalJob)
	}
}

func BenchmarkCompactSyncBatchDecodeOldVsDirect(b *testing.B) {
	u := capacityUser{Account: Account{Identity: Identity{PUUID: "load-player-100"}}}
	matches := make([]MatchUpload, 15)
	for i := range matches {
		matches[i] = capacityFullMatch(u, fmt.Sprintf("%d", 5000+i), nil)
	}
	plain, _ := json.Marshal(map[string]any{"matches": matches})
	wire, enc, err := EncodeCompactSyncBatchV2(plain)
	if err != nil {
		b.Fatal(err)
	}
	compactRaw := wire
	if enc == "gzip" {
		gr, _ := gzip.NewReader(bytes.NewReader(wire))
		compactRaw, _ = io.ReadAll(gr)
		gr.Close()
	}

	b.Run("LegacyDecodeAndNormalize", func(b *testing.B) {
		b.ReportAllocs()
		for i := 0; i < b.N; i++ {
			expanded, err := DecodeCompactSyncBatchV2(compactRaw)
			if err != nil {
				b.Fatal(err)
			}
			var req syncBatchRequest
			d := json.NewDecoder(bytes.NewReader(expanded))
			d.UseNumber()
			d.DisallowUnknownFields()
			if err := d.Decode(&req); err != nil {
				b.Fatal(err)
			}
			for j := range req.Matches {
				if err := req.Matches[j].Normalize(); err != nil {
					b.Fatal(err)
				}
			}
		}
	})

	b.Run("DirectDecodeAndNormalizeOwned", func(b *testing.B) {
		b.ReportAllocs()
		for i := 0; i < b.N; i++ {
			var req syncBatchRequest
			if err := DecodeCompactSyncBatchInto(compactRaw, 25, &req.Matches); err != nil {
				b.Fatal(err)
			}
			for j := range req.Matches {
				if err := req.Matches[j].normalizeOwned(); err != nil {
					b.Fatal(err)
				}
			}
		}
	})
}

func BenchmarkParticipantArchiveGzipLevels(b *testing.B) {
	u := capacityUser{Account: Account{Identity: Identity{PUUID: "load-player-100"}}}
	m := capacityFullMatch(u, "6001", nil)
	if err := m.Normalize(); err != nil {
		b.Fatal(err)
	}
	raw, _ := json.Marshal(m.Participants)
	for _, level := range []int{gzip.BestSpeed, 2, 3, gzip.DefaultCompression} {
		b.Run(fmt.Sprintf("level_%d", level), func(b *testing.B) {
			var outBytes int
			b.ReportAllocs()
			for i := 0; i < b.N; i++ {
				var buf bytes.Buffer
				w, _ := gzip.NewWriterLevel(&buf, level)
				_, _ = w.Write(raw)
				_ = w.Close()
				outBytes = buf.Len()
			}
			b.ReportMetric(float64(outBytes), "gz_bytes")
			b.ReportMetric(float64(len(raw))/float64(outBytes), "ratio_x")
		})
	}
}
