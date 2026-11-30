package syncer

import (
	"context"
	"errors"
	"fmt"
	"sync"
	"testing"
	"time"

	"lol.local/arena/internal/backend"
)

type concurrentUploadCloud struct {
	resumeCloud
	mu                    sync.Mutex
	batches, active, peak int
	onBatch               func(context.Context, []backend.MatchUpload) error
	alterReceipt          func([]BatchItem)
}

func (c *concurrentUploadCloud) Batch(ctx context.Context, games []backend.MatchUpload) ([]BatchItem, error) {
	c.mu.Lock()
	c.active++
	c.batches++
	c.peak = max(c.peak, c.active)
	c.mu.Unlock()
	defer func() { c.mu.Lock(); c.active--; c.mu.Unlock() }()
	if c.onBatch != nil {
		if err := c.onBatch(ctx, games); err != nil {
			return nil, err
		}
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	items, err := c.resumeCloud.Batch(ctx, games)
	if c.alterReceipt != nil {
		c.alterReceipt(items)
	}
	return items, err
}

func TestParallelUploadsAcknowledgeOutOfOrderBeforeCheckpoint(t *testing.T) {
	store := resumeStore(t, t.TempDir(), "https://site.test", "account", "player")
	games := resumeGames(5000, 60)
	firstStarted := make(chan struct{})
	releaseFirst := make(chan struct{})
	cloud := &concurrentUploadCloud{resumeCloud: resumeCloud{saved: map[string]bool{}}}
	cloud.alterReceipt = func(items []BatchItem) {
		// Another uploader won one race after our diff. Servers may return
		// matching game IDs in database order rather than submission order.
		for i := range items {
			if items[i].GameID == games[25].GameID() {
				items[i].Status = "duplicate"
			}
		}
		items[0], items[len(items)-1] = items[len(items)-1], items[0]
	}
	cloud.onBatch = func(ctx context.Context, chunk []backend.MatchUpload) error {
		switch chunk[0].RawGameID {
		case games[0].RawGameID:
			close(firstStarted)
			select {
			case <-releaseFirst:
			case <-ctx.Done():
				return ctx.Err()
			}
		case games[10].RawGameID:
			select {
			case <-firstStarted:
			case <-ctx.Done():
				return ctx.Err()
			}
		case games[50].RawGameID:
			if cp, err := store.Load(); err != nil || cp != nil {
				t.Error("checkpoint advanced before first acknowledgement", cp, err)
			}
			close(releaseFirst)
		}
		return nil
	}
	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	r, err := Run(ctx, cloud, resumeFetch(games, nil), resumeGuard, Options{MaxPages: 10, PageSize: 200, ParallelUploads: true, Resume: store})
	if err != nil || r.Stored != len(games)-1 || r.Skipped != 1 || r.StopReason != "empty_page" || len(cloud.saved) != len(games) || cloud.peak != 2 || cloud.active != 0 {
		t.Fatalf("expected two bounded in-flight uploads with all receipts: %+v peak=%d active=%d err=%v", r, cloud.peak, cloud.active, err)
	}
	cp, err := store.Load()
	if err != nil || cp == nil || cp.NextOffset != len(games) || !cp.Complete {
		t.Fatal("missing final checkpoint", cp, err)
	}
}

func TestParallelUploadsFailureDrainsAndResumes(t *testing.T) {
	for _, mode := range []string{"connection lost after commit", "invalid receipt", "conflict", "identity changed"} {
		t.Run(mode, func(t *testing.T) {
			store := resumeStore(t, t.TempDir(), "https://site.test", "account", "player")
			games := resumeGames(5000, 50)
			firstStarted := make(chan struct{})
			cloud := &concurrentUploadCloud{resumeCloud: resumeCloud{saved: map[string]bool{}}}
			batchFailure := errors.New(mode)
			cloud.onBatch = func(ctx context.Context, chunk []backend.MatchUpload) error {
				if chunk[0].RawGameID == games[0].RawGameID {
					// The server commits; the acknowledgement never arrives.
					cloud.mu.Lock()
					for _, g := range chunk {
						cloud.saved[g.RawGameID] = true
					}
					cloud.mu.Unlock()
					close(firstStarted)
					<-ctx.Done()
					return ctx.Err()
				}
				if mode == "connection lost after commit" {
					select {
					case <-firstStarted:
						return batchFailure
					case <-ctx.Done():
						return ctx.Err()
					}
				}
				return nil
			}
			cloud.alterReceipt = func(items []BatchItem) {
				if mode == "invalid receipt" {
					items[0].GameID = "unexpected"
				}
				if mode == "conflict" {
					items[0].Status = "conflict"
				}
			}
			ctx, cancel := context.WithTimeout(context.Background(), time.Second)
			defer cancel()
			guards := 0
			guard := func(ctx context.Context) error {
				guards++
				if mode == "identity changed" && guards == 3 {
					select {
					case <-firstStarted:
						return batchFailure
					case <-ctx.Done():
						return ctx.Err()
					}
				}
				return nil
			}
			opt := Options{MaxPages: 10, PageSize: 200, ParallelUploads: true, Resume: store}
			r, err := Run(ctx, cloud, resumeFetch(games, nil), guard, opt)
			if err == nil || errors.Is(err, context.DeadlineExceeded) || cloud.active != 0 || r.Stored != 0 {
				t.Fatalf("unacknowledged results or uploads survived failure: %+v active=%d err=%v", r, cloud.active, err)
			}
			if mode == "identity changed" && (!errors.Is(err, batchFailure) || cloud.batches != 1) {
				t.Fatal("upload launched after identity changed", cloud.batches, err)
			}
			if cp, err := store.Load(); cp != nil || err != nil {
				t.Fatal("partial page advanced checkpoint", cp, err)
			}
			cloud.onBatch, cloud.alterReceipt = nil, nil
			alreadySaved := len(cloud.saved)
			r, err = Run(context.Background(), cloud, resumeFetch(games, nil), resumeGuard, opt)
			if err != nil || r.StopReason != "empty_page" || r.Skipped != alreadySaved || r.Stored != len(games)-alreadySaved || len(cloud.saved) != len(games) {
				t.Fatal("retry lost or re-uploaded committed matches", alreadySaved, r, err)
			}
		})
	}
}

// Equal per-request latency isolates the upload pipeline from compression,
// bandwidth and the external history provider. Run with -benchtime=1x.
func BenchmarkUploadRoundTrips(b *testing.B) {
	for _, size := range []int{943, 3000} {
		for _, parallel := range []bool{false, true} {
			b.Run(fmt.Sprintf("games=%d/parallel=%t", size, parallel), func(b *testing.B) {
				games := resumeGames(5000, size)
				for b.Loop() {
					cloud := &concurrentUploadCloud{resumeCloud: resumeCloud{saved: map[string]bool{}}}
					expected, batches := size, (size+9)/10
					if size == 943 {
						expected, batches = 463, 48
						for page, missing := range []int{95, 97, 95, 96, 80} {
							for _, g := range games[200*page+missing : min(200*page+200, len(games))] {
								cloud.saved[g.RawGameID] = true
							}
						}
					}
					cloud.onBatch = func(context.Context, []backend.MatchUpload) error {
						time.Sleep(10 * time.Millisecond)
						return nil
					}
					r, err := Run(context.Background(), cloud, resumeFetch(games, nil), resumeGuard, Options{MaxPages: 500, PageSize: 200, Prefetch: true, ParallelUploads: parallel})
					if err != nil || r.Stored != expected || r.Scanned != size || r.Skipped != size-expected || len(cloud.saved) != size || cloud.batches != batches || r.StopReason != "empty_page" {
						b.Fatal("incomplete import", r, cloud.batches, err)
					}
					b.ReportMetric(float64(cloud.batches), "batches/op")
					b.ReportMetric(float64(cloud.peak), "max_inflight")
				}
			})
		}
	}
}
