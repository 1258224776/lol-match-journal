package syncer

import (
	"context"
	"errors"
	"fmt"
	"sync"
	"testing"
	"time"

	"lol.local/arena/internal/backend"
	"lol.local/arena/internal/gameclient"
)

type prefetchCloud struct {
	resumeCloud
	firstBatch  func(context.Context) error
	beforeBatch func(context.Context, []backend.MatchUpload) error
	batches     int
}

func (c *prefetchCloud) Batch(ctx context.Context, games []backend.MatchUpload) ([]BatchItem, error) {
	c.batches++
	if c.beforeBatch != nil {
		if err := c.beforeBatch(ctx, games); err != nil {
			return nil, err
		}
	}
	if c.batches == 1 && c.firstBatch != nil {
		if err := c.firstBatch(ctx); err != nil {
			return nil, err
		}
	}
	return c.resumeCloud.Batch(ctx, games)
}

func TestPrefetchSourceFailurePreservesCurrentPageAndResumesHistory(t *testing.T) {
	store := resumeStore(t, t.TempDir(), "https://site.test", "account", "player")
	games := resumeGames(5000, 987)
	base := resumeFetch(games, nil)
	currentUpload := make(chan struct{})
	sourceFailure := fmt.Errorf("decode future page: %w", gameclient.ErrSource)
	fetch := func(ctx context.Context, start, count int) ([]backend.MatchUpload, int, error) {
		if start == 600 {
			select {
			case <-currentUpload:
				return nil, 0, sourceFailure
			case <-ctx.Done():
				return nil, 0, ctx.Err()
			}
		}
		return base(ctx, start, count)
	}
	cloud := &prefetchCloud{resumeCloud: resumeCloud{saved: map[string]bool{}}}
	writes := map[string]int{}
	cloud.beforeBatch = func(ctx context.Context, batch []backend.MatchUpload) error {
		if len(cloud.saved) == 400 {
			close(currentUpload)
			// A pending source error must allow this already-validated upload
			// to finish, while cancellation would interrupt the active request.
			select {
			case <-ctx.Done():
				return ctx.Err()
			case <-time.After(100 * time.Millisecond):
			}
		}
		for _, game := range batch {
			writes[game.RawGameID]++
		}
		return nil
	}
	options := Options{MaxPages: 5000, PageSize: 200, Prefetch: true, Resume: store}
	first, err := Run(context.Background(), cloud, fetch, resumeGuard, options)
	if !errors.Is(err, sourceFailure) || first.Scanned != 600 || first.Stored != 600 || len(cloud.saved) != 600 {
		t.Fatal("future source failure interrupted a valid current page", first, err, len(cloud.saved))
	}
	cp, err := store.Load()
	if err != nil || cp == nil || cp.Complete || cp.NextOffset != 600 {
		t.Fatal("valid current page was not checkpointed", cp, err)
	}
	var retryOffsets []int
	retryFetch := func(ctx context.Context, start, count int) ([]backend.MatchUpload, int, error) {
		retryOffsets = append(retryOffsets, start)
		return fetch(ctx, start, count)
	}
	retry, err := Run(context.Background(), cloud, retryFetch, resumeGuard, options)
	if !errors.Is(err, sourceFailure) || !retry.Resumed || retry.Scanned != 200 || retry.Stored != 0 || len(cloud.saved) != 600 {
		t.Fatal("retry lost acknowledged history", retry, err, len(cloud.saved))
	}
	if len(retryOffsets) != 3 || retryOffsets[0] != 0 || retryOffsets[1] != 400 || retryOffsets[2] != 600 {
		t.Fatal("retry did not verify then resume at the failed page", retryOffsets)
	}
	cp, err = store.Load()
	if err != nil || cp == nil || cp.Complete || cp.NextOffset != 600 {
		t.Fatal("retry moved the checkpoint past the failed page", cp, err)
	}
	complete, err := Run(context.Background(), cloud, base, resumeGuard, options)
	if err != nil || !complete.Resumed || complete.StopReason != "empty_page" || complete.Stored != 387 || len(cloud.saved) != 987 {
		t.Fatal("recovered source did not complete remaining history", complete, err, len(cloud.saved))
	}
	for _, count := range writes {
		if count != 1 {
			t.Fatal("resume uploaded an already acknowledged record again")
		}
	}
	cp, err = store.Load()
	if err != nil || cp == nil || !cp.Complete || cp.NextOffset != 987 {
		t.Fatal("completed history checkpoint missing", cp, err)
	}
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
	for name, failure := range map[string]error{
		"unknown identity error": errors.New("identity changed during future page"),
		"identity changed":       gameclient.ErrIdentityChanged,
		"identity unavailable":   gameclient.ErrIdentity,
		"platform changed":       gameclient.ErrPlatform,
		"in game":                gameclient.ErrInGame,
		"authentication":         &APIError{Status: 401},
	} {
		t.Run(name, func(t *testing.T) { assertPrefetchFailureCancelsUpload(t, failure) })
	}
}

func assertPrefetchFailureCancelsUpload(t *testing.T, identityChanged error) {
	t.Helper()
	store := resumeStore(t, t.TempDir(), "https://site.test", "account", "player")
	batchStarted := make(chan struct{})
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
