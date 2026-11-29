package syncer

import (
	"context"
	"errors"
	"testing"

	"lol.local/arena/internal/backend"
)

type interruptedBackfillCloud struct {
	resumeCloud
	failAt, accepted, maxBatch int
}

func (f *interruptedBackfillCloud) Batch(_ context.Context, games []backend.MatchUpload) ([]BatchItem, error) {
	f.maxBatch = max(f.maxBatch, len(games))
	var out []BatchItem
	for _, g := range games {
		if !f.saved[g.RawGameID] {
			f.saved[g.RawGameID] = true
			f.accepted++
		}
		if f.failAt > 0 && f.accepted == f.failAt {
			f.failAt = 0
			return nil, errors.New("connection lost after partial batch commit")
		}
		out = append(out, BatchItem{GameID: g.GameID(), Status: "stored"})
	}
	return out, nil
}

func TestTwoThousandGameBackfillResumesAfterPartialBatch(t *testing.T) {
	s := resumeStore(t, t.TempDir(), "https://site.test", "account", "player")
	f := &interruptedBackfillCloud{resumeCloud: resumeCloud{saved: map[string]bool{}}, failAt: 1235}
	games := resumeGames(5000, 2000)
	_, err := Run(context.Background(), f, resumeFetch(games, nil), resumeGuard, Options{MaxPages: 5000, Resume: s})
	if err == nil || len(f.saved) != 1235 {
		t.Fatal("partial interruption was not exercised", err, len(f.saved))
	}
	cp, err := s.Load()
	if err != nil || cp == nil || cp.NextOffset != 1220 || cp.Complete {
		t.Fatal("unacknowledged page advanced the checkpoint", cp, err)
	}
	var offsets []int
	r, err := Run(context.Background(), f, resumeFetch(games, &offsets), resumeGuard, Options{MaxPages: 5000, Resume: s})
	if err != nil || !r.Resumed || r.StopReason != "empty_page" || len(f.saved) != 2000 || f.accepted != 2000 || f.maxBatch > 10 {
		t.Fatal("large backfill lost data, duplicated writes or grew its batches", r, err, len(f.saved), f.accepted, f.maxBatch)
	}
	if len(offsets) >= 50 {
		t.Fatal("resumed backfill rescanned the committed history", len(offsets))
	}
	cp, err = s.Load()
	if err != nil || cp == nil || !cp.Complete || cp.NextOffset != 2000 {
		t.Fatal("final checkpoint missing", cp, err)
	}
}
