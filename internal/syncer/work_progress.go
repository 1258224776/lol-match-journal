package syncer

import (
	"math"
	"time"

	"lol.local/arena/internal/backend"
)

type workTracker struct {
	started                    time.Time
	total, processed, pageDone int
}

func newWorkTracker(now time.Time) *workTracker { return &workTracker{started: now} }
func (w *workTracker) beginPage()               { w.pageDone = 0 }
func (w *workTracker) observe(now time.Time, offset, total, done int) backend.SyncWorkProgress {
	if done > w.pageDone {
		w.processed += done - w.pageDone
	}
	w.pageDone = done
	covered := offset + done
	if w.total > 0 && offset+total > w.total {
		w.total = 0
	}
	if covered > 100000 {
		// Very deep resumed history can exceed the optional estimate protocol.
		// Keep local batch progress without making required receipts invalid.
		w.total, covered = 0, 0
	}
	p := backend.SyncWorkProgress{EstimatedTotal: w.total, Covered: covered, PageTotal: total, PageDone: done}
	if w.total > 0 {
		p.EstimateKind = "source_boundary"
	}
	if elapsed := now.Sub(w.started).Seconds(); elapsed >= 3 && w.processed >= 10 {
		p.Rate = math.Min(100000, float64(w.processed)/elapsed)
		if p.EstimatedTotal > covered && p.Rate > 0 {
			p.ETASeconds = int(math.Min(14400, math.Ceil(float64(p.EstimatedTotal-covered)/p.Rate)))
		}
	}
	return p
}
