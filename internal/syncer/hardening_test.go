package syncer

import (
	"compress/gzip"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"lol.local/arena/internal/backend"
)

func TestCloudBatchAutoHalvesOn413(t *testing.T) {
	var mu sync.Mutex
	var batchSizes []int
	stored := map[string]bool{}

	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/v2/sync/claim":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"sync_token":              strings.Repeat("a", 43),
				"batch_format":            "fields-v1",
				"supported_batch_formats": []string{"fields-v1", "fields-v2"},
				"max_batch_size":          15,
				"job": map[string]any{
					"id":       strings.Repeat("b", 43),
					"queue_id": 2400,
					"mode":     "incremental",
					"state":    "ready",
					"identity": map[string]any{"platform_id": "HN1", "puuid": "player-split"},
				},
			})
		case "/api/v2/sync/batch":
			var wire []byte
			var err error
			if r.Header.Get("Content-Encoding") == "gzip" {
				gr, gErr := gzip.NewReader(r.Body)
				if gErr != nil {
					w.WriteHeader(400)
					return
				}
				wire, err = io.ReadAll(gr)
				gr.Close()
			} else {
				wire, err = io.ReadAll(r.Body)
			}
			if err != nil {
				w.WriteHeader(400)
				return
			}
			var matches []backend.MatchUpload
			if err := backend.DecodeCompactSyncBatchInto(wire, 25, &matches); err != nil {
				w.WriteHeader(400)
				return
			}
			// Simulate strict 4-match payload ceiling (HTTP 413).
			if len(matches) > 4 {
				w.WriteHeader(http.StatusRequestEntityTooLarge)
				_, _ = w.Write([]byte(`{"error":"request too large"}`))
				return
			}
			mu.Lock()
			batchSizes = append(batchSizes, len(matches))
			results := make([]BatchItem, len(matches))
			for i, m := range matches {
				stored[m.RawGameID] = true
				results[i] = BatchItem{GameID: m.PlatformID + ":" + m.RawGameID, Status: "stored"}
			}
			mu.Unlock()
			_ = json.NewEncoder(w).Encode(map[string]any{"results": results})
		default:
			w.WriteHeader(200)
			_, _ = w.Write([]byte(`{}`))
		}
	}))
	defer srv.Close()

	cloud, err := NewCloud(srv.URL)
	if err != nil {
		t.Fatal(err)
	}
	cloud.client = srv.Client()
	defer cloud.Close()

	if _, err := cloud.ClaimVersion(context.Background(), strings.Repeat("k", 43), "0.10.9"); err != nil {
		t.Fatal(err)
	}
	games := resumeGames(80000, 15)
	for i := range games {
		games[i].PlatformID = "HN1"
		games[i].CollectorPUUID = "player-split"
		games[i].QueueID = 2400
	}
	items, err := cloud.Batch(context.Background(), games)
	if err != nil {
		t.Fatalf("Batch should have auto-halved on 413, got error: %v", err)
	}
	if len(items) != 15 || len(stored) != 15 {
		t.Fatalf("auto-halve lost matches: items=%d stored=%d sizes=%v", len(items), len(stored), batchSizes)
	}
	for i, g := range games {
		if items[i].GameID != g.GameID() || items[i].Status != "stored" {
			t.Fatalf("item[%d] order/status mismatch: got %+v want %s", i, items[i], g.GameID())
		}
	}
}

func TestCloudConcurrentAccessRaceSafety(t *testing.T) {
	var hits atomic.Int32
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits.Add(1)
		w.Header().Set("Date", time.Now().UTC().Format(http.TimeFormat))
		switch r.URL.Path {
		case "/api/v2/sync/claim":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"sync_token":              strings.Repeat("r", 43),
				"batch_format":            "fields-v1",
				"supported_batch_formats": []string{"fields-v1", "fields-v2"},
				"max_batch_size":          15,
				"job": map[string]any{
					"id":         strings.Repeat("s", 43),
					"queue_id":   2400,
					"mode":       "incremental",
					"state":      "ready",
					"expires_at": time.Now().UTC().Add(2 * time.Hour),
					"identity":   map[string]any{"platform_id": "HN1", "puuid": "race-player"},
				},
			})
		case "/api/v2/sync/batch":
			var wire []byte
			if r.Header.Get("Content-Encoding") == "gzip" {
				gr, _ := gzip.NewReader(r.Body)
				wire, _ = io.ReadAll(gr)
				gr.Close()
			} else {
				wire, _ = io.ReadAll(r.Body)
			}
			var matches []backend.MatchUpload
			_ = backend.DecodeCompactSyncBatchInto(wire, 25, &matches)
			results := make([]BatchItem, len(matches))
			for i, m := range matches {
				results[i] = BatchItem{GameID: m.GameID(), Status: "stored"}
			}
			_ = json.NewEncoder(w).Encode(map[string]any{"results": results})
		default:
			w.WriteHeader(200)
			_, _ = w.Write([]byte(`{}`))
		}
	}))
	defer srv.Close()

	cloud, err := NewCloud(srv.URL)
	if err != nil {
		t.Fatal(err)
	}
	cloud.client = srv.Client()

	job, err := cloud.ClaimVersion(context.Background(), strings.Repeat("c", 43), "0.10.9")
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	var wg sync.WaitGroup
	for w := 0; w < 4; w++ {
		wg.Add(1)
		go func(id int) {
			defer wg.Done()
			games := resumeGames(70000+id*100, 5)
			for i := range games {
				games[i].PlatformID = "HN1"
				games[i].CollectorPUUID = "race-player"
				games[i].QueueID = 2400
			}
			for iter := 0; iter < 4; iter++ {
				cloud.Phase(ctx, "uploading")
				cloud.Work(ctx, backend.SyncWorkProgress{Covered: iter + 1, PageTotal: 20, PageDone: iter + 1})
				_ = cloud.MaxBatchSize()
				_ = cloud.LocalDeadline(job.ExpiresAt)
				if _, err := cloud.Batch(ctx, games); err != nil {
					t.Errorf("concurrent Batch error: %v", err)
				}
			}
		}(w)
	}
	wg.Wait()
	cloud.Close()
	if hits.Load() < 16 {
		t.Fatalf("expected >=16 requests, got %d", hits.Load())
	}
}

func TestAdjustServerDeadlineClockSkew(t *testing.T) {
	serverNow := time.Date(2026, 12, 10, 12, 0, 0, 0, time.UTC)
	serverExpiry := serverNow.Add(4 * time.Hour)

	for _, tc := range []struct {
		name      string
		localNow  time.Time
		hasSkew   bool
		wantDelta time.Duration
	}{
		{"normal_clock", serverNow, true, 4 * time.Hour},
		{"pc_ahead_6h", serverNow.Add(6 * time.Hour), true, 4 * time.Hour},
		{"pc_behind_6h", serverNow.Add(-6 * time.Hour), true, 4 * time.Hour},
		{"pc_year_2030", serverNow.Add(4 * 365 * 24 * time.Hour), true, 4 * time.Hour},
		{"no_date_header_fallback", serverNow, false, 4 * time.Hour},
	} {
		t.Run(tc.name, func(t *testing.T) {
			skew := tc.localNow.Sub(serverNow)
			got := AdjustServerDeadline(tc.localNow, serverExpiry, skew, tc.hasSkew)
			delta := got.Sub(tc.localNow)
			if delta < tc.wantDelta-time.Second || delta > tc.wantDelta+time.Second {
				t.Fatalf("got remaining=%v, want %v", delta, tc.wantDelta)
			}
		})
	}

	// Already expired on server must return localNow (0 remaining), not extend.
	expired := serverNow.Add(-10 * time.Minute)
	localBehind := serverNow.Add(-6 * time.Hour)
	got := AdjustServerDeadline(localBehind, expired, localBehind.Sub(serverNow), true)
	if !got.Equal(localBehind) {
		t.Fatalf("expired server job should yield 0 remaining, got %v", got.Sub(localBehind))
	}
}

func TestRunSkipsEstimateWhenFirstPageShort(t *testing.T) {
	cloud := &workRunCloud{resumeCloud: resumeCloud{saved: map[string]bool{}}}
	estimates := 0
	r, err := Run(context.Background(), cloud, resumeFetch(resumeGames(5000, 85), nil), resumeGuard, Options{
		MaxPages: 10, PageSize: 200, Prefetch: true,
		EstimateTotal: func(context.Context) (int, bool, error) {
			estimates++
			return 85, true, nil
		},
	})
	if err != nil {
		t.Fatal(err)
	}
	if estimates != 0 {
		t.Fatalf("expected EstimateTotal to be skipped for short first page (85 < 200), called %d times", estimates)
	}
	if r.Stored != 85 || r.StopReason != "empty_page" {
		t.Fatalf("unexpected result: %+v", r)
	}
	// Verify work progress still got EstimatedTotal = 85!
	sawTotal := false
	for _, w := range cloud.work {
		if w.EstimatedTotal == 85 {
			sawTotal = true
			break
		}
	}
	if !sawTotal {
		t.Fatalf("expected work.EstimatedTotal == 85, got %+v", cloud.work)
	}
	_ = fmt.Sprint(r)
}
