package syncer

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"

	"lol.local/arena/internal/backend"
)

type prefetchCloud struct {
	resumeCloud
	firstBatch func(context.Context) error
	batches    int
}

func (c *prefetchCloud) Batch(ctx context.Context, games []backend.MatchUpload) ([]BatchItem, error) {
	c.batches++
	if c.batches == 1 && c.firstBatch != nil {
		if err := c.firstBatch(ctx); err != nil {
			return nil, err
		}
	}
	return c.resumeCloud.Batch(ctx, games)
}

func TestPrefetchOverlapsOneFutureReadWithSerialUploads(t *testing.T) {
	store := resumeStore(t, t.TempDir(), "https://site.test", "account", "player")
	futureStarted := make(chan struct{})
	releaseFuture := make(chan struct{})
	var mu sync.Mutex
	var offsets []int
	base := resumeFetch(resumeGames(5000, 600), nil)
	fetch := func(ctx context.Context, start, count int) ([]backend.MatchUpload, int, error) {
		mu.Lock()
		offsets = append(offsets, start)
		mu.Unlock()
		if start == 200 {
			close(futureStarted)
			select {
			case <-releaseFuture:
			case <-ctx.Done():
				return nil, 0, ctx.Err()
			}
		}
		return base(ctx, start, count)
	}
	cloud := &prefetchCloud{resumeCloud: resumeCloud{saved: map[string]bool{}}}
	cloud.firstBatch = func(ctx context.Context) error {
		select {
		case <-futureStarted:
		case <-time.After(200 * time.Millisecond):
			return errors.New("next source page did not overlap current upload")
		}
		mu.Lock()
		got := append([]int{}, offsets...)
		mu.Unlock()
		if len(got) != 2 || got[0] != 0 || got[1] != 200 {
			t.Error("read more than one future page", got)
		}
		if cp, err := store.Load(); err != nil || cp != nil {
			t.Error("prefetch advanced unacknowledged checkpoint", cp, err)
		}
		close(releaseFuture)
		return nil
	}
	r, err := Run(context.Background(), cloud, fetch, resumeGuard, Options{MaxPages: 5000, PageSize: 200, Prefetch: true, Resume: store})
	if err != nil || r.Stored != 600 || r.Pages != 5 || r.StopReason != "empty_page" || cloud.batches != 60 {
		t.Fatal("pipeline lost records", r, err, cloud.batches)
	}
	cp, err := store.Load()
	if err != nil || cp == nil || !cp.Complete || cp.NextOffset != 600 {
		t.Fatal(cp, err)
	}
}

func TestPrefetchIdentityFailureCancelsCurrentUploadAndPreservesCheckpoint(t *testing.T) {
	store := resumeStore(t, t.TempDir(), "https://site.test", "account", "player")
	batchStarted := make(chan struct{})
	identityChanged := errors.New("identity changed during future page")
	base := resumeFetch(resumeGames(5000, 600), nil)
	fetch := func(ctx context.Context, start, count int) ([]backend.MatchUpload, int, error) {
		if start == 200 {
			select {
			case <-batchStarted:
				return nil, 0, identityChanged
			case <-ctx.Done():
				return nil, 0, ctx.Err()
			}
		}
		return base(ctx, start, count)
	}
	cloud := &prefetchCloud{resumeCloud: resumeCloud{saved: map[string]bool{}}}
	cloud.firstBatch = func(ctx context.Context) error {
		close(batchStarted)
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(200 * time.Millisecond):
			return errors.New("future identity failure did not cancel active upload")
		}
	}
	_, err := Run(context.Background(), cloud, fetch, resumeGuard, Options{MaxPages: 5000, PageSize: 200, Prefetch: true, Resume: store})
	if !errors.Is(err, identityChanged) || cloud.batches != 1 {
		t.Fatal("identity failure was lost or allowed later uploads", err, cloud.batches)
	}
	if cp, e := store.Load(); e != nil || cp != nil {
		t.Fatal("failed future page advanced checkpoint", cp, e)
	}
}

func TestPrefetchIsJoinedOnUploadFailureAndDoesNotExceedPageBudget(t *testing.T) {
	for _, budget := range []int{1, 2} {
		started := make(chan struct{})
		stopped := make(chan struct{})
		base := resumeFetch(resumeGames(5000, 600), nil)
		fetch := func(ctx context.Context, start, count int) ([]backend.MatchUpload, int, error) {
			if start == 200 {
				close(started)
				<-ctx.Done()
				close(stopped)
				return nil, 0, ctx.Err()
			}
			return base(ctx, start, count)
		}
		uploadFailure := errors.New("upload failed")
		cloud := &prefetchCloud{resumeCloud: resumeCloud{saved: map[string]bool{}}}
		cloud.firstBatch = func(context.Context) error {
			if budget == 2 {
				select {
				case <-started:
				case <-time.After(200 * time.Millisecond):
					t.Error("future read did not begin")
				}
			}
			return uploadFailure
		}
		_, err := Run(context.Background(), cloud, fetch, resumeGuard, Options{MaxPages: budget, PageSize: 200, Prefetch: true})
		if !errors.Is(err, uploadFailure) {
			t.Fatal("upload error lost", err)
		}
		if budget == 1 {
			select {
			case <-started:
				t.Fatal("speculation exceeded page budget")
			default:
			}
		} else {
			select {
			case <-stopped:
			default:
				t.Fatal("future read survived Run failure")
			}
		}
	}
}
