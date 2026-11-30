package syncer

import (
	"compress/gzip"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"slices"
	"strconv"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"lol.local/arena/internal/backend"
	"lol.local/arena/internal/gameclient"
)

// Set HAIDOU_COLLECTION_TIMING=1 and run go test ./internal/syncer -run
// '^TestCollectionTimingMatrix$' -count=1 -v to reproduce. Uses only loopback.
// The delays model source/transport waits, not production load or LCU timings.
func TestCollectionTimingMatrix(t *testing.T) {
	if os.Getenv("HAIDOU_COLLECTION_TIMING") != "1" {
		t.Skip("opt-in wall-clock comparison")
	}
	for _, test := range []struct {
		name    string
		records int
		rounds  int
	}{
		{"caught_up", 200, 5}, {"first_3000", 3000, 5}, {"first_20000", 20000, 3},
		{"first_3000_slow_read", 3000, 5},
		{"slow_read", 200, 5}, {"slow_upload", 200, 5}, {"upload_error", 200, 5},
		{"wrong_inventory_owner", 200, 5}, {"account_switch", 200, 5}, {"user_cancel", 200, 5},
	} {
		t.Run(test.name, func(t *testing.T) {
			var elapsed [2][]time.Duration
			for i := 0; i < test.rounds; i++ {
				// Alternate the order to reduce CPU and filesystem warm-up bias.
				for _, enabled := range []int{i % 2, 1 - i%2} {
					d := timeCollectionRun(t, test.name, test.records, enabled == 1)
					elapsed[enabled] = append(elapsed[enabled], d.Round(time.Millisecond))
				}
			}
			for enabled, times := range elapsed {
				ordered := slices.Clone(times)
				slices.Sort(ordered)
				t.Logf("collection=%d rounds=%v median=%s range=%s..%s", enabled, times, ordered[len(ordered)/2], ordered[0], ordered[len(ordered)-1])
			}
		})
	}
}

func collectionDelay(ctx context.Context, d time.Duration) error {
	timer := time.NewTimer(d)
	defer timer.Stop()
	select {
	case <-timer.C:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}

func timeCollectionRun(t *testing.T, scenario string, records int, enabled bool) time.Duration {
	t.Helper()
	games := resumeGames(50000, records)
	for i := range games {
		games[i].Participants = make([]backend.Participant, 10)
		for j := range games[i].Participants {
			games[i].Participants[j] = backend.Participant{PUUID: "fixture-player-" + strconv.Itoa(j), ChampionID: (i+j)%160 + 1, Items: []int{3001, 3002, 3003, 3004, 3005, 3006, 0}}
		}
	}
	store := resumeStore(t, t.TempDir(), "https://fixture.test", "timing-account", "timing-owner")
	saved := make(map[string]bool, records)
	first := records >= 3000
	if !first {
		for _, game := range games {
			saved[game.RawGameID] = true
		}
		cp := pageCheckpoint(games[0].RawGameID, 0, len(games), games)
		cp.Complete, cp.LastDeepCheck = true, time.Now().Unix()
		if err := store.Save(*cp); err != nil {
			t.Fatal(err)
		}
	}
	var mu sync.Mutex
	var collectionAttempts, collections, batches atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var input io.Reader = r.Body
		if r.Header.Get("Content-Encoding") == "gzip" {
			g, err := gzip.NewReader(input)
			if err != nil {
				t.Error(err)
				w.WriteHeader(400)
				return
			}
			defer g.Close()
			input = g
		}
		w.Header().Set("Content-Type", "application/json")
		var reply any = map[string]bool{}
		switch r.URL.Path {
		case "/api/v2/sync/collection":
			collectionAttempts.Add(1)
			var snapshot backend.CollectionUpload
			if err := json.NewDecoder(input).Decode(&snapshot); err != nil || snapshot.OwnerPUUID != "timing-owner" || len(snapshot.SkinIDs) != 1800 {
				t.Error("wrong collection payload", err)
				w.WriteHeader(400)
				return
			}
			switch scenario {
			case "slow_upload":
				<-r.Context().Done()
				return
			case "upload_error":
				w.WriteHeader(503)
				return
			}
			if collectionDelay(r.Context(), 8*time.Millisecond) != nil {
				return
			}
			collections.Add(1)
			reply = map[string]bool{"saved": true}
		case "/api/v2/sync/diff":
			var data struct {
				IDs []string `json:"game_ids"`
			}
			if err := json.NewDecoder(input).Decode(&data); err != nil {
				t.Error(err)
				return
			}
			rows := []backend.DiffItem{}
			mu.Lock()
			for _, id := range data.IDs {
				if !saved[id] {
					rows = append(rows, backend.DiffItem{RawGameID: id, Reason: "missing"})
				}
			}
			mu.Unlock()
			reply = map[string]any{"missing": rows}
		case "/api/v2/sync/batch":
			var data struct {
				Matches []backend.MatchUpload `json:"matches"`
			}
			if err := json.NewDecoder(input).Decode(&data); err != nil {
				t.Error(err)
				return
			}
			if collectionDelay(r.Context(), 8*time.Millisecond) != nil {
				return
			}
			rows := make([]BatchItem, 0, len(data.Matches))
			mu.Lock()
			for _, g := range data.Matches {
				if saved[g.RawGameID] || len(g.Participants) != 10 {
					t.Error("duplicate or malformed synthetic match")
				}
				saved[g.RawGameID] = true
				rows = append(rows, BatchItem{GameID: g.GameID(), Status: "stored"})
			}
			mu.Unlock()
			batches.Add(1)
			reply = map[string]any{"results": rows}
		case "/api/v2/sync/progress", "/api/v2/sync/complete":
		default:
			t.Errorf("unexpected route %s", r.URL.Path)
			w.WriteHeader(404)
			return
		}
		_ = json.NewEncoder(w).Encode(reply)
	}))
	defer server.Close()
	cloud := &Cloud{base: server.URL, client: server.Client(), ready: true}
	defer cloud.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	var switched atomic.Bool
	guard := func(c context.Context) error {
		if switched.Load() {
			return gameclient.ErrIdentityChanged
		}
		return c.Err()
	}
	fetch := func(c context.Context, offset, limit int) ([]backend.MatchUpload, int, error) {
		if scenario == "account_switch" {
			switched.Store(true)
			return nil, 0, gameclient.ErrIdentityChanged
		}
		if scenario == "user_cancel" {
			cancel()
			return nil, 0, ctx.Err()
		}
		if err := collectionDelay(c, 12*time.Millisecond); err != nil {
			return nil, 0, err
		}
		return resumeFetch(games, nil)(c, offset, limit)
	}
	ids := make([]int32, 1800)
	for i := range ids {
		ids[i] = int32(i + 1)
	}
	opts := Options{MaxPages: 5000, PageSize: 200, Prefetch: true, ParallelUploads: true, Resume: store}
	started := time.Now()
	if enabled {
		expected := backend.Identity{PUUID: "timing-owner", PlatformID: "HN1"}
		opts.Collection = cloud.StartCollection(ctx, expected, func(c context.Context, identity backend.Identity) (backend.CollectionUpload, error) {
			readLag := 6 * time.Millisecond
			if scenario == "slow_read" || scenario == "first_3000_slow_read" || scenario == "account_switch" || scenario == "user_cancel" {
				readLag = 20 * time.Second
			}
			if err := collectionDelay(c, readLag); err != nil {
				return backend.CollectionUpload{}, err
			}
			if err := guard(c); err != nil {
				return backend.CollectionUpload{}, err
			}
			if scenario == "wrong_inventory_owner" {
				identity.PUUID = "different-owner"
			}
			at := time.Now().UTC()
			return backend.CollectionUpload{OwnerPUUID: identity.PUUID, PlatformID: identity.PlatformID, Collection: backend.Collection{ChampionIDs: []int32{1}, SkinIDs: ids, ObservedAt: &at, Available: true}}, nil
		})
	}
	// Same short startup work in both arms, between identity readiness and first page.
	_ = collectionDelay(ctx, 12*time.Millisecond)
	result, err := Run(ctx, cloud, fetch, guard, opts)
	if enabled {
		opts.Collection.Stop()
		select {
		case <-opts.Collection.done:
		case <-time.After(time.Second):
			t.Fatal("collection worker still running after cancellation")
		}
	}
	elapsed := time.Since(started)
	wantSaved := int32(0)
	if enabled && (scenario == "first_3000" || scenario == "first_20000" || scenario == "caught_up") {
		wantSaved = 1
	}
	wantAttempts := wantSaved
	if enabled && (scenario == "slow_upload" || scenario == "upload_error") {
		wantAttempts = 1
	}
	if collectionAttempts.Load() != wantAttempts {
		t.Fatalf("collection attempts=%d want=%d", collectionAttempts.Load(), wantAttempts)
	}
	if collections.Load() != wantSaved {
		t.Fatalf("collection writes=%d want=%d", collections.Load(), wantSaved)
	}
	if scenario == "account_switch" || scenario == "user_cancel" {
		want := error(gameclient.ErrIdentityChanged)
		if scenario == "user_cancel" {
			want = context.Canceled
		}
		if !errors.Is(err, want) || batches.Load() != 0 {
			t.Fatal("unsafe interrupted sync", err, batches.Load())
		}
		return elapsed
	}
	if err != nil {
		t.Fatal(err)
	}
	if first && (result.Stored != records || result.StopReason != "empty_page" || batches.Load() != int32((records+9)/10)) {
		t.Fatal("incomplete import", result, batches.Load())
	}
	if !first && (result.Stored != 0 || result.StopReason != "caught_up" || result.Pages != 1 || batches.Load() != 0) {
		t.Fatal("unexpected incremental rescan", result, batches.Load())
	}
	return elapsed
}
