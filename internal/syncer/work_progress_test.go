package syncer

import (
	"context"
	"testing"
	"time"
)

func TestWorkEstimateUsesOnlyProcessedWorkNotResumeJump(t *testing.T) {
	start := time.Unix(1000, 0)
	w := newWorkTracker(start)
	w.total = 20000
	w.beginPage()
	if p := w.observe(start, 0, 200, 0); p.Rate != 0 || p.ETASeconds != 0 {
		t.Fatal(p)
	}
	p := w.observe(start.Add(10*time.Second), 0, 200, 100)
	if p.Rate != 10 || p.ETASeconds != 1990 || p.Covered != 100 {
		t.Fatal(p)
	}
	w.beginPage()
	p = w.observe(start.Add(20*time.Second), 12000, 200, 100)
	if p.Rate != 10 || p.Covered != 12100 || p.ETASeconds != 790 {
		t.Fatal("resume must not count previously saved range as new throughput", p)
	}
	w.observe(start.Add(20*time.Second), 12000, 200, 100)
	if w.processed != 200 {
		t.Fatal("repeat observations counted twice")
	}
}

func TestUnknownOrInvalidatedTotalNeverProducesETA(t *testing.T) {
	start := time.Unix(1000, 0)
	w := newWorkTracker(start)
	p := w.observe(start.Add(10*time.Second), 0, 200, 100)
	if p.Rate != 10 || p.EstimatedTotal != 0 || p.ETASeconds != 0 {
		t.Fatal(p)
	}
	w.total = 100
	p = w.observe(start.Add(10*time.Second), 0, 200, 100)
	if p.EstimatedTotal != 0 || p.EstimateKind != "" || p.ETASeconds != 0 {
		t.Fatal("source estimate contradicted observed page", p)
	}
}

func TestWorkRateRequiresMeasuredTimeAndProcessedSamples(t *testing.T) {
	start := time.Unix(1000, 0)
	for _, tc := range []struct {
		elapsed time.Duration
		done    int
	}{
		{2 * time.Second, 100},
		{10 * time.Second, 9},
	} {
		w := newWorkTracker(start)
		w.total = 20000
		p := w.observe(start.Add(tc.elapsed), 0, 200, tc.done)
		if p.Rate != 0 || p.ETASeconds != 0 {
			t.Fatal("ETA appeared before sufficient acknowledged observations", p)
		}
	}
}

func TestWorkIdleTimeDoesNotInventThroughputAndETARemainsBounded(t *testing.T) {
	start := time.Unix(1000, 0)
	w := newWorkTracker(start)
	w.total = 1000
	first := w.observe(start.Add(10*time.Second), 0, 200, 100)
	idle := w.observe(start.Add(100*time.Second), 0, 200, 100)
	if first.Rate != 10 || first.ETASeconds != 90 || idle.Rate != 1 || idle.ETASeconds != 900 || w.processed != 100 {
		t.Fatal("idle observation fabricated processed work", first, idle, w.processed)
	}
	w = newWorkTracker(start)
	w.total = 100000
	p := w.observe(start.Add(3*time.Second), 0, 200, 10)
	if p.ETASeconds != 14400 {
		t.Fatal("ETA escaped the protocol limit", p)
	}
}

func TestWorkBeyondEstimatedProtocolRangeKeepsValidPageProgress(t *testing.T) {
	start := time.Unix(1000, 0)
	for _, offset := range []int{100000, 120000, 1000000} {
		w := newWorkTracker(start)
		w.total = 100000
		p := w.observe(start.Add(10*time.Second), offset, 200, 10)
		if p.Covered != 0 || p.EstimatedTotal != 0 || p.EstimateKind != "" || p.ETASeconds != 0 || p.PageTotal != 200 || p.PageDone != 10 || p.Rate != 1 {
			t.Fatal("deep history invalidated receipt instead of keeping bounded page work", p)
		}
	}
	w := newWorkTracker(start)
	p := w.observe(start.Add(10*time.Second), 99999, 1, 1)
	if p.Covered != 100000 {
		t.Fatal("exact protocol boundary was incorrectly discarded", p)
	}
}

func TestRunWorkStartsRateWindowAfterEstimateSetup(t *testing.T) {
	cloud := &workRunCloud{resumeCloud: resumeCloud{saved: map[string]bool{}}}
	r, err := Run(context.Background(), cloud, resumeFetch(resumeGames(5000, 200), nil), resumeGuard, Options{
		MaxPages: 5, PageSize: 200,
		EstimateTotal: func(context.Context) (int, bool, error) {
			// A slow estimate exceeds the warmup threshold. Its elapsed setup
			// must not enable an ETA on the very first upload acknowledgement.
			time.Sleep(3100 * time.Millisecond)
			return 200, true, nil
		},
	})
	if err != nil || r.Stored != 200 {
		t.Fatal(r, err)
	}
	for _, p := range cloud.work {
		if p.PageDone == 10 {
			if p.Rate != 0 || p.ETASeconds != 0 {
				t.Fatal("estimate setup time enabled premature rate or ETA", p)
			}
			return
		}
	}
	t.Fatal("first acknowledged batch was not observed")
}
