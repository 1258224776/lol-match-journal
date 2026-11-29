package syncer

import (
	"compress/gzip"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"lol.local/arena/internal/backend"
)

func TestImportVolumeMatrixSerialAndPrefetch(t *testing.T) {
	for _, total := range []int{800, 2000, 20000} {
		for _, prefetch := range []bool{false, true} {
			t.Run(fmt.Sprintf("records_%d_prefetch_%t", total, prefetch), func(t *testing.T) {
				store := resumeStore(t, t.TempDir(), "https://site.test", "account", "player")
				cloud := &measuredHistoryCloud{interruptedBackfillCloud: interruptedBackfillCloud{resumeCloud: resumeCloud{saved: map[string]bool{}}}}
				result, err := Run(context.Background(), cloud, resumeFetch(resumeGames(50000, total), nil), resumeGuard, Options{MaxPages: 5000, PageSize: 200, Prefetch: prefetch, Resume: store})
				if err != nil || result.Stored != total || result.Scanned != total || result.StopReason != "empty_page" || cloud.accepted != total || cloud.maxBatch > 10 || cloud.maxDiff > 200 || result.Pages != total/200+2 {
					t.Fatalf("volume import result=%+v unique=%d err=%v", result, cloud.accepted, err)
				}
				checkpoint, err := store.Load()
				if err != nil || checkpoint == nil || !checkpoint.Complete || checkpoint.NextOffset != total {
					t.Fatal("volume import did not persist acknowledged end", err)
				}
				repeat, err := Run(context.Background(), cloud, resumeFetch(resumeGames(50000, total), nil), resumeGuard, Options{MaxPages: 5000, PageSize: 200, Prefetch: prefetch, Resume: store})
				if err != nil || repeat.Stored != 0 || repeat.StopReason != "caught_up" || repeat.Pages != 1 || cloud.accepted != total {
					t.Fatal("completed import repeated or lost records", repeat, err)
				}
				t.Logf("records=%d prefetch=%t pages=%d batches=%d unique_saved=%d repeat_pages=%d", total, prefetch, result.Pages, cloud.batches, cloud.accepted, repeat.Pages)
			})
		}
	}
}

type concurrentMatrixCloud struct {
	resumeCloud
	active, peak atomic.Int32
}

func observeMatrixPeak(peak *atomic.Int32, current int32) {
	for old := peak.Load(); current > old; old = peak.Load() {
		if peak.CompareAndSwap(old, current) {
			return
		}
	}
}

func (c *concurrentMatrixCloud) Batch(ctx context.Context, games []backend.MatchUpload) ([]BatchItem, error) {
	current := c.active.Add(1)
	observeMatrixPeak(&c.peak, current)
	defer c.active.Add(-1)
	if err := wait(ctx, time.Millisecond); err != nil {
		return nil, err
	}
	return c.resumeCloud.Batch(ctx, games)
}

func TestConcurrentIndependentImportsKeepWritesAndCheckpointsScoped(t *testing.T) {
	const workers, records = 8, 800
	directory := t.TempDir()
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	var entered, active, peak atomic.Int32
	allStarted := make(chan struct{})
	type outcome struct {
		result  Result
		cloud   *concurrentMatrixCloud
		store   *ResumeStore
		maxRead int32
		err     error
	}
	results := make(chan outcome, workers)
	for worker := 0; worker < workers; worker++ {
		store := resumeStore(t, directory, "https://site.test", fmt.Sprintf("account-%d", worker), fmt.Sprintf("player-%d", worker))
		go func(worker int, store *ResumeStore) {
			cloud := &concurrentMatrixCloud{resumeCloud: resumeCloud{saved: map[string]bool{}}}
			base := resumeFetch(resumeGames(50000+worker*1000, records), nil)
			var localActive, localPeak atomic.Int32
			fetch := func(ctx context.Context, start, count int) ([]backend.MatchUpload, int, error) {
				observeMatrixPeak(&peak, active.Add(1))
				observeMatrixPeak(&localPeak, localActive.Add(1))
				defer active.Add(-1)
				defer localActive.Add(-1)
				if start == 0 {
					if entered.Add(1) == workers {
						close(allStarted)
					}
					select {
					case <-allStarted:
					case <-ctx.Done():
						return nil, 0, ctx.Err()
					}
				}
				return base(ctx, start, count)
			}
			result, err := Run(ctx, cloud, fetch, resumeGuard, Options{MaxPages: 5000, PageSize: 200, Prefetch: true, Resume: store})
			results <- outcome{result, cloud, store, localPeak.Load(), err}
		}(worker, store)
	}
	unique := map[string]bool{}
	for range workers {
		out := <-results
		if out.err != nil || out.result.Stored != records || out.result.StopReason != "empty_page" || out.cloud.peak.Load() != 1 || out.maxRead != 1 {
			t.Fatalf("concurrent import violated per-client bounds: result=%+v writes=%d reads=%d err=%v", out.result, out.cloud.peak.Load(), out.maxRead, out.err)
		}
		checkpoint, err := out.store.Load()
		if err != nil || checkpoint == nil || !checkpoint.Complete || checkpoint.NextOffset != records {
			t.Fatal("concurrent checkpoint lost", err)
		}
		for id := range out.cloud.saved {
			if unique[id] {
				t.Fatal("synthetic account histories overlapped")
			}
			unique[id] = true
		}
	}
	if peak.Load() != workers || active.Load() != 0 || len(unique) != workers*records {
		t.Fatal("concurrency or completion boundary was not exercised", peak.Load(), active.Load(), len(unique))
	}
	t.Logf("clients=%d records_each=%d max_source_calls=%d unique_saved=%d per_client_upload_concurrency=1 per_client_source_concurrency=1", workers, records, peak.Load(), len(unique))
}

func TestConnectionLossAfterCommitRetriesWithoutDuplicateWrites(t *testing.T) {
	var mu sync.Mutex
	saved := map[string]bool{}
	requests, inserts := 0, 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		switch r.URL.Path {
		case "/api/v2/sync/diff":
			var body struct {
				IDs []string `json:"game_ids"`
			}
			if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
				t.Error(err)
				w.WriteHeader(400)
				return
			}
			missing := []backend.DiffItem{}
			for _, id := range body.IDs {
				if !saved[id] {
					missing = append(missing, backend.DiffItem{RawGameID: id, Reason: "missing"})
				}
			}
			_ = json.NewEncoder(w).Encode(map[string]any{"missing": missing})
		case "/api/v2/sync/batch":
			requests++
			var reader io.Reader = r.Body
			if r.Header.Get("Content-Encoding") == "gzip" {
				gzipReader, err := gzip.NewReader(r.Body)
				if err != nil {
					t.Error(err)
					w.WriteHeader(400)
					return
				}
				defer gzipReader.Close()
				reader = gzipReader
			}
			var body struct {
				Matches []backend.MatchUpload `json:"matches"`
			}
			if err := json.NewDecoder(reader).Decode(&body); err != nil {
				t.Error(err)
				w.WriteHeader(400)
				return
			}
			items := []BatchItem{}
			for _, match := range body.Matches {
				status := "duplicate"
				if !saved[match.RawGameID] {
					saved[match.RawGameID] = true
					inserts++
					status = "stored"
				}
				items = append(items, BatchItem{GameID: match.GameID(), Status: status})
			}
			if requests == 1 {
				connection, _, err := w.(http.Hijacker).Hijack()
				if err != nil {
					t.Error(err)
					return
				}
				_ = connection.Close()
				return
			}
			_ = json.NewEncoder(w).Encode(map[string]any{"results": items})
		case "/api/v2/sync/progress", "/api/v2/sync/complete":
			_, _ = w.Write([]byte(`{}`))
		default:
			t.Error("unexpected route", r.URL.Path)
			w.WriteHeader(404)
		}
	}))
	defer server.Close()
	cloud := &Cloud{base: server.URL, client: server.Client()}
	defer cloud.Close()
	store := resumeStore(t, t.TempDir(), "https://site.test", "account", "player")
	result, err := Run(context.Background(), cloud, resumeFetch(resumeGames(1000, 30), nil), resumeGuard, Options{MaxPages: 5000, PageSize: 200, Prefetch: true, Resume: store})
	mu.Lock()
	defer mu.Unlock()
	if err != nil || result.StopReason != "empty_page" || result.Stored != 20 || result.Skipped != 10 || requests != 4 || inserts != 30 || len(saved) != 30 {
		t.Fatal("lost acknowledgement duplicated or lost commits", result, requests, inserts, err)
	}
	checkpoint, err := store.Load()
	if err != nil || checkpoint == nil || !checkpoint.Complete || checkpoint.NextOffset != 30 {
		t.Fatal("recovered network request did not reach complete checkpoint", err)
	}
	t.Logf("batch_requests=%d unique_commits=%d acknowledged_duplicates=%d", requests, inserts, result.Skipped)
}
