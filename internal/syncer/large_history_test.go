package syncer

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"time"

	"lol.local/arena/internal/backend"
	"lol.local/arena/internal/gameclient"
)

type measuredHistoryCloud struct {
	interruptedBackfillCloud
	diffs, batches, receipts, maxDiff int
}

func (c *measuredHistoryCloud) Diff(ctx context.Context, ids []string) ([]backend.DiffItem, error) {
	c.diffs++
	c.maxDiff = max(c.maxDiff, len(ids))
	return c.resumeCloud.Diff(ctx, ids)
}
func (c *measuredHistoryCloud) Batch(ctx context.Context, games []backend.MatchUpload) ([]BatchItem, error) {
	c.batches++
	return c.interruptedBackfillCloud.Batch(ctx, games)
}
func (c *measuredHistoryCloud) Progress(ctx context.Context, scanned, pages, skipped int) error {
	c.receipts++
	return c.resumeCloud.Progress(ctx, scanned, pages, skipped)
}

func TestTwentyThousandFirstImportAndBoundedIncrementalQueries(t *testing.T) {
	store := resumeStore(t, t.TempDir(), "https://site.test", "account", "player")
	cloud := &measuredHistoryCloud{interruptedBackfillCloud: interruptedBackfillCloud{resumeCloud: resumeCloud{saved: map[string]bool{}}}}
	var offsets []int
	first, err := Run(context.Background(), cloud, resumeFetch(resumeGames(50000, 20000), &offsets), resumeGuard, Options{MaxPages: 5000, PageSize: 200, Prefetch: true, Resume: store})
	if err != nil || first.Stored != 20000 || first.StopReason != "empty_page" || first.Pages != 102 || len(offsets) != 102 || cloud.diffs != 100 || cloud.batches != 2000 || cloud.receipts != 101 || cloud.maxDiff > 200 || cloud.maxBatch > 10 || cloud.accepted != 20000 {
		t.Fatalf("first import: result=%+v calls=%d/%d/%d accepted=%d err=%v", first, cloud.diffs, cloud.batches, cloud.receipts, cloud.accepted, err)
	}
	t.Logf("first import: source_pages=%d diff=%d upload_batches=%d receipts=%d unique_saved=%d", first.Pages, cloud.diffs, cloud.batches, cloud.receipts, cloud.accepted)
	for _, extra := range []int{0, 5} {
		offsets = nil
		beforeDiff, beforeBatch := cloud.diffs, cloud.batches
		r, err := Run(context.Background(), cloud, resumeFetch(resumeGames(50000+extra, 20000+extra), &offsets), resumeGuard, Options{MaxPages: 5000, PageSize: 200, Prefetch: true, Resume: store})
		if err != nil || r.StopReason != "caught_up" || r.Pages != 1 || r.Scanned != 20 || r.Stored != extra || len(offsets) != 1 || offsets[0] != 0 || cloud.diffs-beforeDiff != 1 || cloud.batches-beforeBatch != min(extra, 1) || cloud.accepted != 20000+extra {
			t.Fatalf("incremental +%d rescanned history: result=%+v offsets=%v err=%v", extra, r, offsets, err)
		}
		t.Logf("incremental +%d: source_pages=%d diff=%d upload_batches=%d new_saved=%d", extra, r.Pages, cloud.diffs-beforeDiff, cloud.batches-beforeBatch, r.Stored)
	}
	// Even the periodic older-range check verifies the tail rather than reading
	// the 20,000 already acknowledged games in the middle again.
	cp, err := store.Load()
	if err != nil || cp == nil {
		t.Fatal(cp, err)
	}
	cp.LastDeepCheck = time.Now().Add(-8 * 24 * time.Hour).Unix()
	if err := store.Save(*cp); err != nil {
		t.Fatal(err)
	}
	offsets = nil
	r, err := Run(context.Background(), cloud, resumeFetch(resumeGames(50005, 20005), &offsets), resumeGuard, Options{MaxPages: 5000, PageSize: 200, Prefetch: true, Resume: store})
	if err != nil || !r.Resumed || r.Pages != 4 || r.Stored != 0 || offsets[1] != 19805 || offsets[2] != 20005 {
		t.Fatal("periodic check rescanned middle", r, offsets, err)
	}
	t.Logf("periodic tail verification: source_pages=%d offsets=%v", r.Pages, offsets)
}

func TestTwentyThousandImportDefersFutureSourceFailure(t *testing.T) {
	store := resumeStore(t, t.TempDir(), "https://site.test", "account", "player")
	games := resumeGames(50000, 20000)
	base := resumeFetch(games, nil)
	failure := fmt.Errorf("future page decode failed: %w", gameclient.ErrSource)
	fetch := func(ctx context.Context, start, count int) ([]backend.MatchUpload, int, error) {
		if start == 600 {
			return nil, 0, failure
		}
		return base(ctx, start, count)
	}
	cloud := &measuredHistoryCloud{interruptedBackfillCloud: interruptedBackfillCloud{resumeCloud: resumeCloud{saved: map[string]bool{}}}}
	first, err := Run(context.Background(), cloud, fetch, resumeGuard, Options{MaxPages: 5000, PageSize: 200, Prefetch: true, Resume: store})
	if !errors.Is(err, failure) || first.Scanned != 600 || first.Stored != 600 || cloud.accepted != 600 {
		t.Fatalf("future failure interrupted acknowledged page: result=%+v accepted=%d err=%v", first, cloud.accepted, err)
	}
	cp, err := store.Load()
	if err != nil || cp == nil || cp.Complete || cp.NextOffset != 600 {
		t.Fatalf("acknowledged prefix checkpoint missing: %+v err=%v", cp, err)
	}
	var offsets []int
	retryFetch := func(ctx context.Context, start, count int) ([]backend.MatchUpload, int, error) {
		offsets = append(offsets, start)
		return base(ctx, start, count)
	}
	retry, err := Run(context.Background(), cloud, retryFetch, resumeGuard, Options{MaxPages: 5000, PageSize: 200, Prefetch: true, Resume: store})
	if err != nil || !retry.Resumed || retry.Stored != 19400 || len(cloud.saved) != 20000 || cloud.accepted != 20000 {
		t.Fatalf("large history did not resume after future failure: result=%+v accepted=%d saved=%d err=%v", retry, cloud.accepted, len(cloud.saved), err)
	}
	if len(offsets) == 0 || offsets[0] != 0 || len(offsets) < 3 || offsets[1] != 400 || offsets[2] != 600 || len(offsets) > 105 {
		t.Fatalf("resume rescanned too much history: offsets=%v", offsets)
	}
	cp, err = store.Load()
	if err != nil || cp == nil || !cp.Complete || cp.NextOffset != 20000 {
		t.Fatalf("large history final checkpoint missing: %+v err=%v", cp, err)
	}
}

func TestTwoHundredPageImportResumesLegacyAnchors(t *testing.T) {
	for _, legacySize := range []int{20, 100} {
		t.Run(fmt.Sprint(legacySize), func(t *testing.T) {
			store := resumeStore(t, t.TempDir(), "https://site.test", "account", "player")
			cloud := &resumeCloud{saved: map[string]bool{}}
			_, err := Run(context.Background(), cloud, resumeFetch(resumeGames(5000, 1000), nil), resumeGuard, Options{MaxPages: 400 / legacySize, PageSize: legacySize, Resume: store})
			if err != nil {
				t.Fatal(err)
			}
			cp, err := store.Load()
			if err != nil || cp == nil || cp.AnchorCount != legacySize || cp.NextOffset != 400 {
				t.Fatal("legacy fixture invalid", cp, err)
			}
			var offsets, counts []int
			base := resumeFetch(resumeGames(5005, 1005), &offsets)
			fetch := func(ctx context.Context, start, count int) ([]backend.MatchUpload, int, error) {
				counts = append(counts, count)
				return base(ctx, start, count)
			}
			r, err := Run(context.Background(), cloud, fetch, resumeGuard, Options{MaxPages: 5000, PageSize: 200, Prefetch: true, Resume: store})
			if err != nil || !r.Resumed || r.Stored != 605 || len(cloud.saved) != 1005 || offsets[1] != 405-legacySize || counts[0] != 200 || counts[1] != legacySize || offsets[2] != 405 {
				t.Fatal("legacy anchor lost during page-size upgrade", r, offsets, counts, err)
			}
			cp, err = store.Load()
			if err != nil || cp == nil || cp.Version != 2 || !cp.Complete || cp.AnchorCount != 200 {
				t.Fatal("checkpoint compatibility changed", cp, err)
			}
		})
	}
}

func TestRunPageSizeBoundsAndDefault(t *testing.T) {
	for _, size := range []int{-1, 0, 1, 20, 100, 200, 201} {
		calls := 0
		requested := 0
		fetch := func(_ context.Context, _ int, count int) ([]backend.MatchUpload, int, error) {
			calls++
			requested = count
			return nil, 0, nil
		}
		_, err := Run(context.Background(), &fakeCloud{}, fetch, resumeGuard, Options{MaxPages: 1, PageSize: size})
		if size < 0 || size > 200 {
			if err == nil || calls != 0 {
				t.Fatal("invalid page size read source", size, err, calls)
			}
			continue
		}
		want := size
		if want == 0 {
			want = 20
		}
		if err != nil || requested != want {
			t.Fatal("wrong page size", size, requested, err)
		}
	}
}

func TestTwentyThousandInterruptedImportResumesAfterAcknowledgedBoundary(t *testing.T) {
	store := resumeStore(t, t.TempDir(), "https://site.test", "account", "player")
	cloud := &measuredHistoryCloud{interruptedBackfillCloud: interruptedBackfillCloud{resumeCloud: resumeCloud{saved: map[string]bool{}}, failAt: 12345}}
	_, err := Run(context.Background(), cloud, resumeFetch(resumeGames(50000, 20000), nil), resumeGuard, Options{MaxPages: 5000, PageSize: 200, Prefetch: true, Resume: store})
	if err == nil || cloud.accepted != 12345 {
		t.Fatal("partial batch interruption not exercised", err, cloud.accepted)
	}
	cp, err := store.Load()
	if err != nil || cp == nil || cp.NextOffset != 12200 || cp.Complete {
		t.Fatal("unacknowledged batch advanced checkpoint", cp, err)
	}
	var offsets []int
	beforeDiff, beforeBatch := cloud.diffs, cloud.batches
	// Five new records shift every source offset while the program is stopped.
	r, err := Run(context.Background(), cloud, resumeFetch(resumeGames(50005, 20005), &offsets), resumeGuard, Options{MaxPages: 5000, PageSize: 200, Prefetch: true, Resume: store})
	if err != nil || !r.Resumed || r.StopReason != "empty_page" || r.Pages != 43 || r.Stored != 7660 || cloud.accepted != 20005 || len(cloud.saved) != 20005 || cloud.maxBatch > 10 {
		t.Fatal("resume lost or repeated committed data", r, err, cloud.accepted, len(cloud.saved))
	}
	if offsets[0] != 0 || offsets[1] != 12005 || offsets[2] != 12205 {
		t.Fatal("resume did not jump past acknowledged prefix", offsets[:3])
	}
	cp, err = store.Load()
	if err != nil || cp == nil || !cp.Complete || cp.NextOffset != 20005 {
		t.Fatal(cp, err)
	}
	t.Logf("resume after 12,345 partial commits +5 new: source_pages=%d diff=%d batches=%d new_saved=%d first_offsets=%v", r.Pages, cloud.diffs-beforeDiff, cloud.batches-beforeBatch, r.Stored, offsets[:3])
}

func TestTwoHundredPageBudgetCannotMarkIncompleteHistoryComplete(t *testing.T) {
	for _, budget := range []int{1, 2, 3} {
		t.Run(fmt.Sprint(budget), func(t *testing.T) {
			store := resumeStore(t, t.TempDir(), "https://site.test", "account", "player")
			cloud := &resumeCloud{saved: map[string]bool{}}
			var offsets []int
			r, err := Run(context.Background(), cloud, resumeFetch(resumeGames(5000, 400), &offsets), resumeGuard, Options{MaxPages: budget, PageSize: 200, Prefetch: true, Resume: store})
			if err != nil || r.StopReason != "page_limit" || r.Pages != budget || len(offsets) != budget {
				t.Fatal("exhausted budget claimed a verified end or exceeded budget", r, offsets, err)
			}
			cp, err := store.Load()
			if err != nil || cp == nil || cp.Complete || cp.NextOffset != min(budget, 2)*200 {
				t.Fatal("incomplete budget lost resumability", cp, err)
			}
		})
	}
}

func TestRunRejectsMoreRecordsThanRequested(t *testing.T) {
	cloud := &fakeCloud{}
	fetch := func(context.Context, int, int) ([]backend.MatchUpload, int, error) {
		return resumeGames(5000, 21), 21, nil
	}
	_, err := Run(context.Background(), cloud, fetch, resumeGuard, Options{MaxPages: 1, PageSize: 20})
	if err == nil || cloud.reason != "" || len(cloud.progress) != 0 {
		t.Fatal("oversized source page accepted as completed work", err, cloud.reason)
	}
}

func TestSourceShortPagesDoNotMasqueradeAsEndOfHistory(t *testing.T) {
	cloud := &measuredHistoryCloud{interruptedBackfillCloud: interruptedBackfillCloud{resumeCloud: resumeCloud{saved: map[string]bool{}}}}
	var offsets []int
	base := resumeFetch(resumeGames(5000, 450), &offsets)
	fetch := func(ctx context.Context, start, count int) ([]backend.MatchUpload, int, error) {
		// A server may cap a request below our requested size. Advance by the
		// observed count, and still require the two empty boundary responses.
		return base(ctx, start, min(count, 100))
	}
	r, err := Run(context.Background(), cloud, fetch, resumeGuard, Options{MaxPages: 5000, PageSize: 200, Prefetch: true})
	if err != nil || r.StopReason != "empty_page" || r.Stored != 450 || r.Pages != 7 || fmt.Sprint(offsets) != "[0 100 200 300 400 450 450]" {
		t.Fatal("source cap skipped records or falsely ended history", r, offsets, err)
	}
}
