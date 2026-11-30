package syncer

import (
	"context"
	"errors"
	"reflect"
	"testing"

	"lol.local/arena/internal/backend"
)

func TestFullRescanChecksKnownMiddleAndResumesAfterInterruption(t *testing.T) {
	store := resumeStore(t, t.TempDir(), "https://site.test", "account", "player")
	cloud := &resumeCloud{saved: map[string]bool{}}
	games := resumeGames(5000, 987)
	options := Options{MaxPages: 5000, PageSize: 200, Resume: store}
	if _, err := Run(context.Background(), cloud, resumeFetch(games, nil), resumeGuard, options); err != nil {
		t.Fatal(err)
	}
	// A complete checkpoint hides older missing rows during ordinary incremental scans.
	delete(cloud.saved, games[425].RawGameID)
	var offsets []int
	r, err := Run(context.Background(), cloud, resumeFetch(games, &offsets), resumeGuard, options)
	if err != nil || r.StopReason != "caught_up" || r.Stored != 0 || !reflect.DeepEqual(offsets, []int{0}) {
		t.Fatal("incremental behavior changed", r, offsets, err)
	}
	options.ForceFull = true
	offsets = nil
	fetch := resumeFetch(games, &offsets)
	failure := errors.New("synthetic page interruption")
	partial, err := Run(context.Background(), cloud, func(ctx context.Context, start, count int) ([]backend.MatchUpload, int, error) {
		if start == 600 {
			return nil, 0, failure
		}
		return fetch(ctx, start, count)
	}, resumeGuard, options)
	if !errors.Is(err, failure) || partial.Stored != 1 || partial.NextOffset != 600 || !reflect.DeepEqual(offsets, []int{0, 200, 400}) {
		t.Fatal("full scan did not repair the old middle before interruption", partial, offsets, err)
	}
	cp, err := store.Load()
	if err != nil || cp == nil || cp.Complete || cp.NextOffset != 600 {
		t.Fatal("partial full scan checkpoint", cp, err)
	}
	// Ordinary retry can resume only confirmed full-scan pages; choosing full
	// again intentionally starts at zero. Neither path clears stored matches.
	options.ForceFull = false
	offsets = nil
	r, err = Run(context.Background(), cloud, resumeFetch(games, &offsets), resumeGuard, options)
	if err != nil || !r.Resumed || r.StopReason != "empty_page" || r.Stored != 0 || !reflect.DeepEqual(offsets, []int{0, 400, 600, 800, 987, 987}) || len(cloud.saved) != 987 {
		t.Fatal("full-scan interruption did not resume safely", r, offsets, err)
	}
	options.ForceFull = true
	offsets = nil
	r, err = Run(context.Background(), cloud, resumeFetch(games, &offsets), resumeGuard, options)
	if err != nil || r.Stored != 0 || r.Scanned != 987 || r.Skipped != 987 || !reflect.DeepEqual(offsets, []int{0, 200, 400, 600, 800, 987, 987}) || len(cloud.saved) != 987 {
		t.Fatal("full scan stopped at known prefix or erased records", r, offsets, err)
	}
}
