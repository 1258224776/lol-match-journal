package syncer

import (
	"context"
	"testing"
)

func TestFewNewGamesOnlyReadLeadingPages(t *testing.T) {
	for _, n := range []int{0, 3, 27} {
		store := resumeStore(t, t.TempDir(), "https://site.test", "account", "player")
		cloud := &resumeCloud{saved: map[string]bool{}}
		if _, err := Run(context.Background(), cloud, resumeFetch(resumeGames(1000, 942), nil), resumeGuard, Options{MaxPages: 100, Resume: store}); err != nil {
			t.Fatal(err)
		}
		var offsets []int
		r, err := Run(context.Background(), cloud, resumeFetch(resumeGames(1000+n, 942+n), &offsets), resumeGuard, Options{MaxPages: 100, Resume: store})
		if err != nil || r.StopReason != "caught_up" || len(offsets) != n/20+1 || r.Stored != n || len(cloud.saved) != 942+n {
			t.Fatal(n, r, offsets, err)
		}
	}
}
