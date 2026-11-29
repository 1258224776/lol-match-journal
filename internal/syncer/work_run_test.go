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

type workRunCloud struct {
	resumeCloud
	work        []backend.SyncWorkProgress
	beforeBatch func([]backend.MatchUpload) error
	batchResult func([]backend.MatchUpload) ([]BatchItem, error)
	reason      string
	receipts    []backend.SyncWorkProgress
}

func (c *workRunCloud) Work(_ context.Context, work backend.SyncWorkProgress) {
	c.work = append(c.work, work)
}
func (c *workRunCloud) Batch(ctx context.Context, games []backend.MatchUpload) ([]BatchItem, error) {
	if c.beforeBatch != nil {
		if err := c.beforeBatch(games); err != nil {
			return nil, err
		}
	}
	if c.batchResult != nil {
		return c.batchResult(games)
	}
	return c.resumeCloud.Batch(ctx, games)
}
func (c *workRunCloud) Progress(ctx context.Context, scanned, pages, skipped int) error {
	if len(c.work) > 0 {
		c.receipts = append(c.receipts, c.work[len(c.work)-1])
	}
	return c.resumeCloud.Progress(ctx, scanned, pages, skipped)
}
func (c *workRunCloud) Complete(_ context.Context, reason string) error {
	c.reason = reason
	return nil
}

func TestRunWorkAdvancesOnlyAfterValidatedBatchAcknowledgements(t *testing.T) {
	for _, failure := range []string{"none", "network", "short-receipt", "conflict"} {
		t.Run(failure, func(t *testing.T) {
			games := resumeGames(5000, 25)
			cloud := &workRunCloud{resumeCloud: resumeCloud{saved: map[string]bool{}}}
			for _, g := range games[:5] {
				cloud.saved[g.RawGameID] = true
			}
			calls := 0
			cloud.beforeBatch = func(batch []backend.MatchUpload) error {
				calls++
				last := cloud.work[len(cloud.work)-1]
				if last.PageTotal != 25 || last.PageDone != 5+(calls-1)*10 || last.Covered != last.PageDone {
					t.Error("unacknowledged batch entered progress", last, calls)
				}
				return nil
			}
			cloud.batchResult = func(batch []backend.MatchUpload) ([]BatchItem, error) {
				if calls == 2 && failure == "network" {
					return nil, errors.New("lost upload acknowledgement")
				}
				items, err := cloud.resumeCloud.Batch(context.Background(), batch)
				if calls == 2 {
					switch failure {
					case "short-receipt":
						items = items[:len(items)-1]
					case "conflict":
						items[len(items)-1].Status = "conflict"
					}
				}
				return items, err
			}
			r, err := Run(context.Background(), cloud, resumeFetch(games, nil), resumeGuard, Options{MaxPages: 5, PageSize: 200})
			if calls != 2 {
				t.Fatal("did not exercise two batches", calls)
			}
			last := cloud.work[len(cloud.work)-1]
			if failure != "none" {
				if err == nil || last.PageDone != 15 || cloud.reason != "" || len(cloud.receipts) != 0 {
					t.Fatal("failed batch entered progress or completion", r, last, err)
				}
			} else if err != nil || r.Stored != 20 || last.PageDone != 25 || r.StopReason != "empty_page" || len(cloud.receipts) != 2 || cloud.receipts[1] != last {
				t.Fatal("final acknowledged work was not carried to completion", r, last, err)
			}
		})
	}
}

func TestRunEstimateNeverChangesSourceTermination(t *testing.T) {
	for _, estimate := range []int{0, 200, 800, 100001} {
		t.Run(fmt.Sprint(estimate), func(t *testing.T) {
			cloud := &workRunCloud{resumeCloud: resumeCloud{saved: map[string]bool{}}}
			var offsets []int
			estimates := 0
			r, err := Run(context.Background(), cloud, resumeFetch(resumeGames(5000, 450), &offsets), resumeGuard, Options{
				MaxPages: 10, PageSize: 200, Prefetch: true,
				EstimateTotal: func(context.Context) (int, bool, error) {
					estimates++
					return estimate, estimate != 0, nil
				},
			})
			if err != nil || r.Stored != 450 || r.StopReason != "empty_page" || estimates != 1 || fmt.Sprint(offsets) != "[0 200 400 450 450]" {
				t.Fatal("estimate changed scan completion", r, offsets, estimates, err)
			}
			last := cloud.work[len(cloud.work)-1]
			if estimate != 800 && (last.EstimatedTotal != 0 || last.ETASeconds != 0 || last.EstimateKind != "") {
				t.Fatal("unknown, invalid or contradicted estimate survived", last)
			}
		})
	}
}

func TestRunCompletedCheckpointSkipsEstimateIncludingDeepCheck(t *testing.T) {
	for _, deep := range []bool{false, true} {
		t.Run(fmt.Sprint(deep), func(t *testing.T) {
			store := resumeStore(t, t.TempDir(), "https://site.test", "account", "player")
			cloud := &workRunCloud{resumeCloud: resumeCloud{saved: map[string]bool{}}}
			if _, err := Run(context.Background(), cloud, resumeFetch(resumeGames(5000, 400), nil), resumeGuard, Options{MaxPages: 10, PageSize: 200, Resume: store}); err != nil {
				t.Fatal(err)
			}
			count := 405
			if deep {
				cp, err := store.Load()
				if err != nil || cp == nil {
					t.Fatal(cp, err)
				}
				cp.LastDeepCheck = time.Now().Add(-8 * 24 * time.Hour).Unix()
				if err := store.Save(*cp); err != nil {
					t.Fatal(err)
				}
				count = 605 // Previously unavailable older tail becomes readable.
			}
			estimates := 0
			r, err := Run(context.Background(), cloud, resumeFetch(resumeGames(5005, count), nil), resumeGuard, Options{
				MaxPages: 10, PageSize: 200, Resume: store,
				EstimateTotal: func(context.Context) (int, bool, error) { estimates++; return 0, false, nil },
			})
			if err != nil || estimates != 0 || r.Stored != count-400 || !r.Resumed {
				t.Fatal("completed checkpoint unexpectedly probed source count", r, estimates, err)
			}
		})
	}
}

func TestRunEstimateSafetyFailureDoesNotUploadOrAdvanceCheckpoint(t *testing.T) {
	for _, failure := range []error{gameclient.ErrIdentityChanged, gameclient.ErrInGame, context.Canceled} {
		store := resumeStore(t, t.TempDir(), "https://site.test", "account", "player")
		cloud := &workRunCloud{resumeCloud: resumeCloud{saved: map[string]bool{}}}
		r, err := Run(context.Background(), cloud, resumeFetch(resumeGames(5000, 200), nil), resumeGuard, Options{
			MaxPages: 10, PageSize: 200, Prefetch: true, Resume: store,
			EstimateTotal: func(context.Context) (int, bool, error) { return 200, true, failure },
		})
		cp, loadErr := store.Load()
		if !errors.Is(err, failure) || r.Stored != 0 || len(cloud.saved) != 0 || cloud.reason != "" || len(cloud.receipts) != 0 || cp != nil || loadErr != nil {
			t.Fatal("estimate safety failure allowed upload or checkpoint", r, cp, err, loadErr)
		}
	}
}
