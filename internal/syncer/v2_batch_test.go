package syncer

import (
	"compress/gzip"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"

	"lol.local/arena/internal/backend"
)

func TestSyncerNegotiatesFieldsV2AndRecoversAmbiguous502(t *testing.T) {
	var mu sync.Mutex
	seenFormats := map[string]int{}
	maxBatchSeen := 0
	stored := map[string]bool{}
	dropOnce := atomic.Bool{}

	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/v2/sync/claim":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"sync_token":              strings.Repeat("t", 43),
				"batch_format":            "fields-v1",
				"supported_batch_formats": []string{"fields-v1", "fields-v2"},
				"max_batch_size":          25,
				"job": map[string]any{
					"id":       strings.Repeat("j", 43),
					"queue_id": 2400,
					"mode":     "incremental",
					"state":    "ready",
					"identity": map[string]any{"platform_id": "HN1", "puuid": "player-v2"},
				},
			})
		case "/api/v2/sync/diff":
			var body struct {
				GameIDs []string `json:"game_ids"`
			}
			_ = json.NewDecoder(r.Body).Decode(&body)
			mu.Lock()
			missing := []backend.DiffItem{}
			for _, id := range body.GameIDs {
				if !stored[id] {
					missing = append(missing, backend.DiffItem{RawGameID: id, Reason: "missing"})
				}
			}
			mu.Unlock()
			_ = json.NewEncoder(w).Encode(map[string]any{"missing": missing})
		case "/api/v2/sync/batch":
			fmtHeader := r.Header.Get("X-Haidou-Batch-Format")
			if fmtHeader != backend.CompactSyncBatchFormatV2 {
				w.WriteHeader(400)
				return
			}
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
			plain, err := backend.DecodeCompactSyncBatchV2(wire)
			if err != nil {
				w.WriteHeader(400)
				return
			}
			var body struct {
				Matches []backend.MatchUpload `json:"matches"`
			}
			if err := json.Unmarshal(plain, &body); err != nil {
				w.WriteHeader(400)
				return
			}
			mu.Lock()
			seenFormats[fmtHeader]++
			if len(body.Matches) > maxBatchSeen {
				maxBatchSeen = len(body.Matches)
			}
			results := make([]BatchItem, len(body.Matches))
			for i, m := range body.Matches {
				stored[m.RawGameID] = true
				results[i] = BatchItem{GameID: m.PlatformID + ":" + m.RawGameID, Status: "stored"}
			}
			mu.Unlock()
			// Simulate one ambiguous 502 AFTER durable commit to verify end-to-end
			// Run() + recoverBatch ("skipped") recovery without aborting sync!
			if dropOnce.CompareAndSwap(false, true) {
				w.WriteHeader(502)
				return
			}
			_ = json.NewEncoder(w).Encode(map[string]any{"results": results})
		case "/api/v2/sync/progress", "/api/v2/sync/complete":
			w.WriteHeader(200)
			_, _ = w.Write([]byte(`{}`))
		default:
			w.WriteHeader(404)
		}
	}))
	defer srv.Close()

	cloud, err := NewCloud(srv.URL)
	if err != nil {
		t.Fatal(err)
	}
	cloud.client = srv.Client()
	defer cloud.Close()

	if _, err := cloud.ClaimVersion(context.Background(), strings.Repeat("k", 43), "0.10.8"); err != nil {
		t.Fatal(err)
	}
	if cloud.MaxBatchSize() != 25 || cloud.batchFormat != backend.CompactSyncBatchFormatV2 {
		t.Fatalf("did not negotiate fields-v2: format=%q max=%d", cloud.batchFormat, cloud.MaxBatchSize())
	}

	games := resumeGames(90000, 100)
	for i := range games {
		games[i].PlatformID = "HN1"
		games[i].CollectorPUUID = "player-v2"
		games[i].QueueID = 2400
	}
	res, err := Run(context.Background(), cloud, resumeFetch(games, nil), resumeGuard, Options{
		MaxPages:          5,
		PageSize:          200,
		ParallelUploads:   true,
		UploadConcurrency: 4,
	})
	if err != nil {
		t.Fatalf("Run failed on ambiguous post-commit 502 recovery: %v (res=%+v)", err, res)
	}
	if res.StopReason != "empty_page" || res.Stored+res.Skipped != 100 || len(stored) != 100 {
		t.Fatalf("incomplete v2 sync: res=%+v stored=%d", res, len(stored))
	}
	if maxBatchSeen != 25 || seenFormats[backend.CompactSyncBatchFormatV2] != 4 {
		t.Fatalf("expected 4 batches of 25 matches, got max=%d calls=%v", maxBatchSeen, seenFormats)
	}
}
