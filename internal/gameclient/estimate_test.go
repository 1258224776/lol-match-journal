package gameclient

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"lol.local/arena/internal/backend"
)

func countPage(index int) Page {
	return Page{RawCount: 1, Games: []backend.MatchUpload{{RawGameID: fmt.Sprint(1000000 + index)}}}
}

func TestSourceCountEstimateBoundariesAndBudget(t *testing.T) {
	for _, total := range []int{0, 1, 199, 200, 961, 20000, 100000, 100001, 200000} {
		t.Run(fmt.Sprint(total), func(t *testing.T) {
			reads := map[int]int{}
			fetch := func(_ context.Context, index int) (Page, error) {
				if index < 0 || index > 100000 {
					t.Fatal("probe escaped the authorized source range", index)
				}
				reads[index]++
				if index >= total {
					return Page{}, nil
				}
				return countPage(index), nil
			}
			got, err := estimateCount(context.Background(), fetch, 20*time.Second, 32)
			if err != nil || got.Known != (total <= 100000) || got.Calls > 32 || got.Calls == 0 {
				t.Fatal("wrong availability or unbounded request count", got, err)
			}
			if got.Known && (got.Total != total || reads[total] < 2 || (total > 0 && reads[total-1] < 2)) {
				t.Fatal("unverified end or positive boundary", got, reads)
			}
			if !got.Known && got.Total != 0 {
				t.Fatal("unbounded tail masqueraded as a total", got)
			}
			t.Logf("total=%d estimated=%t calls=%d", total, got.Known, got.Calls)
		})
	}
}

func TestSourceCountEstimateRejectsObservedHolesRepeatedPagesAndMovement(t *testing.T) {
	for _, mode := range []string{"hole-at-exponential", "hole-at-binary", "repeated-page", "moving-positive-boundary", "transient-empty", "invalid-shape"} {
		t.Run(mode, func(t *testing.T) {
			reads := map[int]int{}
			fetch := func(_ context.Context, index int) (Page, error) {
				reads[index]++
				if mode == "repeated-page" {
					return countPage(0), nil
				}
				if mode == "invalid-shape" {
					return Page{RawCount: 1}, nil
				}
				if mode == "hole-at-exponential" && index == 200 || mode == "hole-at-binary" && index == 100 {
					return Page{}, nil
				}
				if mode == "transient-empty" && index == 200 && reads[index] == 1 {
					return Page{}, nil
				}
				if mode == "moving-positive-boundary" && index == 960 && reads[index] > 1 {
					return countPage(index + 1), nil
				}
				limit := 961
				if mode == "hole-at-binary" {
					limit = 199
				}
				if index >= limit {
					return Page{}, nil
				}
				return countPage(index), nil
			}
			got, err := estimateCount(context.Background(), fetch, 20*time.Second, 32)
			if err != nil || got.Known || got.Total != 0 || got.Calls > 32 {
				t.Fatal("unreliable source returned a usable total", got, err)
			}
		})
	}
}

func TestSourceCountEstimatePropagatesIdentityStateAndCancellation(t *testing.T) {
	for _, failure := range []error{ErrIdentityChanged, ErrInGame, ErrIdentity, ErrPlatform, context.Canceled} {
		t.Run(failure.Error(), func(t *testing.T) {
			calls := 0
			fetch := func(context.Context, int) (Page, error) {
				calls++
				return Page{}, failure
			}
			got, err := estimateCount(context.Background(), fetch, 20*time.Second, 32)
			if !errors.Is(err, failure) || got.Known || calls != 1 {
				t.Fatal("safety failure was hidden", got, err, calls)
			}
		})
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	got, err := estimateCount(ctx, func(context.Context, int) (Page, error) {
		t.Fatal("cancelled estimate read the source")
		return Page{}, nil
	}, 20*time.Second, 32)
	if !errors.Is(err, context.Canceled) || got.Known || got.Calls != 0 {
		t.Fatal(got, err)
	}
}

func TestSourceCountEstimateOptionalFailureAndTimeoutStayUnknown(t *testing.T) {
	for _, failure := range []error{errors.New("transport unavailable"), ErrSource, &httpFailure{status: 429}, &httpFailure{status: 503}, context.DeadlineExceeded} {
		got, err := estimateCount(context.Background(), func(context.Context, int) (Page, error) {
			return Page{}, failure
		}, 20*time.Second, 32)
		if err != nil || got.Known || got.Total != 0 || got.Calls != 1 {
			t.Fatal("optional estimate failure disrupted import", got, err)
		}
	}
	var active atomic.Int32
	fetch := func(ctx context.Context, _ int) (Page, error) {
		active.Add(1)
		defer active.Add(-1)
		<-ctx.Done()
		return Page{}, ctx.Err()
	}
	started := time.Now()
	got, err := estimateCount(context.Background(), fetch, 10*time.Millisecond, 32)
	if err != nil || got.Known || got.Calls != 1 || active.Load() != 0 || time.Since(started) > time.Second {
		t.Fatal("estimate timeout leaked work or failed import", got, err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Millisecond)
	defer cancel()
	got, err = estimateCount(ctx, fetch, 20*time.Second, 32)
	if !errors.Is(err, context.DeadlineExceeded) || got.Known || active.Load() != 0 {
		t.Fatal("parent deadline was hidden", got, err)
	}
	got, err = estimateCount(context.Background(), func(_ context.Context, index int) (Page, error) { return countPage(index), nil }, 20*time.Second, 3)
	if err != nil || got.Known || got.Calls != 3 {
		t.Fatal("call budget was not a hard bound", got, err)
	}
}

func TestSourceCountEstimatorUsesGuardedSingleRecordQueueReads(t *testing.T) {
	c, _ := newFixtureClient(t)
	var offsets []string
	c.remote.Transport = roundTripFunc(func(r *http.Request) (*http.Response, error) {
		if r.URL.Query().Get("count") != "1" || r.URL.Query().Get("tag") != "q_2400" {
			t.Fatal("estimate escaped the single-record queue scope")
		}
		offsets = append(offsets, r.URL.Query().Get("startIndex"))
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(`{"games":[]}`)), Header: make(http.Header)}, nil
	})
	got, err := c.EstimateCount(context.Background(), fixtureIdentity)
	if err != nil || !got.Known || got.Total != 0 || got.Calls != 3 || fmt.Sprint(offsets) != "[0 1 0]" {
		t.Fatal("estimator bypassed the production page reader", got, err, offsets)
	}
}

func TestSourceCountEstimateSafetyFailureDiscardsPartialObservations(t *testing.T) {
	for _, failure := range []error{ErrIdentityChanged, ErrInGame, context.Canceled} {
		calls := 0
		got, err := estimateCount(context.Background(), func(_ context.Context, index int) (Page, error) {
			calls++
			if calls == 4 {
				return Page{}, failure
			}
			return countPage(index), nil
		}, 20*time.Second, 32)
		if !errors.Is(err, failure) || got.Known || got.Total != 0 || got.Calls != 4 {
			t.Fatal("partial estimate survived a safety failure", got, err)
		}
	}
}
