package syncer

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"

	"lol.local/arena/internal/backend"
)

type resumeCloud struct {
	saved                   map[string]bool
	failBatch, failProgress bool
}

func (f *resumeCloud) Diff(_ context.Context, ids []string) ([]backend.DiffItem, error) {
	var out []backend.DiffItem
	for _, id := range ids {
		if !f.saved[id] {
			out = append(out, backend.DiffItem{RawGameID: id, Reason: "missing"})
		}
	}
	return out, nil
}
func (f *resumeCloud) Batch(_ context.Context, games []backend.MatchUpload) ([]BatchItem, error) {
	if f.failBatch {
		return nil, errors.New("upload failed")
	}
	var out []BatchItem
	for _, g := range games {
		f.saved[g.RawGameID] = true
		out = append(out, BatchItem{GameID: g.GameID(), Status: "stored"})
	}
	return out, nil
}
func (f *resumeCloud) Progress(context.Context, int, int, int) error {
	if f.failProgress {
		return errors.New("progress failed")
	}
	return nil
}
func (f *resumeCloud) Complete(context.Context, string) error { return nil }
func resumeGuard(context.Context) error                       { return nil }
func resumeStore(t *testing.T, dir, site, account, puuid string) *ResumeStore {
	t.Helper()
	s, e := NewResumeStore(dir, site, account, backend.Identity{PlatformID: "HN1", PUUID: puuid}, 2400)
	if e != nil {
		t.Fatal(e)
	}
	return s
}
func resumeGames(head, count int) []backend.MatchUpload {
	out := make([]backend.MatchUpload, count)
	for i := range out {
		out[i] = backend.MatchUpload{PlatformID: "HN1", RawGameID: strconv.Itoa(head - i)}
	}
	return out
}
func resumeFetch(games []backend.MatchUpload, offsets *[]int) PageFetch {
	return func(_ context.Context, start, count int) ([]backend.MatchUpload, int, error) {
		if offsets != nil {
			*offsets = append(*offsets, start)
		}
		if start >= len(games) {
			return nil, 0, nil
		}
		end := min(start+count, len(games))
		return games[start:end], end - start, nil
	}
}

func TestResumeAdvancesPastBudgetAfterNewHeadGames(t *testing.T) {
	s := resumeStore(t, t.TempDir(), "https://site.test", "account-one", "player-one")
	f := &resumeCloud{saved: map[string]bool{}}
	old := resumeGames(1000, 80)
	first, e := Run(context.Background(), f, resumeFetch(old, nil), resumeGuard, Options{MaxPages: 3, Resume: s})
	if e != nil || first.NextOffset != 60 {
		t.Fatal(first, e)
	}
	newGames := append(resumeGames(1003, 3), old...)
	var offsets []int
	r, e := Run(context.Background(), f, resumeFetch(newGames, &offsets), resumeGuard, Options{MaxPages: 8, Resume: s})
	if e != nil || !r.Resumed || r.StopReason != "empty_page" {
		t.Fatal(r, e, offsets)
	}
	if len(f.saved) != 83 {
		t.Fatalf("lost new or old games: %d", len(f.saved))
	}
	found := false
	for _, offset := range offsets {
		if offset == 63 {
			found = true
		}
	}
	if !found {
		t.Fatal("did not resume after shifted committed boundary", offsets)
	}
	cp, e := s.Load()
	if e != nil || cp == nil || !cp.Complete || cp.NextOffset != 83 {
		t.Fatal(cp, e)
	}
}

func TestResumeStoreIsolatesWebsiteAndAccounts(t *testing.T) {
	dir := t.TempDir()
	s := resumeStore(t, dir, "https://site.test", "account-one", "private-player")
	f := &resumeCloud{saved: map[string]bool{}}
	if _, e := Run(context.Background(), f, resumeFetch(resumeGames(1000, 80), nil), resumeGuard, Options{MaxPages: 1, Resume: s}); e != nil {
		t.Fatal(e)
	}
	for _, other := range []*ResumeStore{resumeStore(t, dir, "https://other.test", "account-one", "private-player"), resumeStore(t, dir, "https://site.test", "account-two", "private-player"), resumeStore(t, dir, "https://site.test", "account-one", "other-player")} {
		if cp, e := other.Load(); e != nil || cp != nil {
			t.Fatal("checkpoint crossed account boundary")
		}
	}
	files, e := os.ReadDir(dir)
	if e != nil {
		t.Fatal(e)
	}
	for _, file := range files {
		b, e := os.ReadFile(filepath.Join(dir, file.Name()))
		if e != nil {
			t.Fatal(e)
		}
		if strings.Contains(string(b), "private-player") || strings.Contains(file.Name(), "private-player") || strings.Contains(string(b), "account-one") {
			t.Fatal("checkpoint stores player identity")
		}
	}
}

func TestResumeDoesNotAdvanceBeforeCloudReceipts(t *testing.T) {
	for _, failure := range []string{"batch", "progress"} {
		t.Run(failure, func(t *testing.T) {
			s := resumeStore(t, t.TempDir(), "https://site.test", "account", "player")
			f := &resumeCloud{saved: map[string]bool{}, failBatch: failure == "batch", failProgress: failure == "progress"}
			if _, e := Run(context.Background(), f, resumeFetch(resumeGames(100, 40), nil), resumeGuard, Options{MaxPages: 1, Resume: s}); e == nil {
				t.Fatal("failure not returned")
			}
			if cp, e := s.Load(); e != nil || cp != nil {
				t.Fatal("checkpoint advanced without cloud receipt")
			}
		})
	}
}

func TestResumeInvalidAnchorFallsBackWithoutLosingGames(t *testing.T) {
	s := resumeStore(t, t.TempDir(), "https://site.test", "account", "player")
	f := &resumeCloud{saved: map[string]bool{}}
	old := resumeGames(1000, 100)
	if _, e := Run(context.Background(), f, resumeFetch(old, nil), resumeGuard, Options{MaxPages: 3, Resume: s}); e != nil {
		t.Fatal(e)
	}
	changed := append([]backend.MatchUpload{}, old...)
	changed[40].RawGameID = "2000"
	var offsets []int
	r, e := Run(context.Background(), f, resumeFetch(changed, &offsets), resumeGuard, Options{MaxPages: 12, Resume: s})
	if e != nil || r.Resumed || !f.saved["2000"] || !f.saved["901"] {
		t.Fatal("invalid anchor skipped unverified records", r, e, offsets)
	}
}

func TestCompletedCheckpointStillChecksForOlderAccessibleGames(t *testing.T) {
	s := resumeStore(t, t.TempDir(), "https://site.test", "account", "player")
	f := &resumeCloud{saved: map[string]bool{}}
	if _, e := Run(context.Background(), f, resumeFetch(resumeGames(1000, 60), nil), resumeGuard, Options{MaxPages: 8, Resume: s}); e != nil {
		t.Fatal(e)
	}
	cp, err := s.Load()
	if err != nil || cp == nil {
		t.Fatal(err)
	}
	cp.LastDeepCheck = time.Now().Add(-8 * 24 * time.Hour).Unix()
	if err = s.Save(*cp); err != nil {
		t.Fatal(err)
	}
	r, e := Run(context.Background(), f, resumeFetch(resumeGames(1000, 80), nil), resumeGuard, Options{MaxPages: 8, Resume: s})
	if e != nil || !r.Resumed || len(f.saved) != 80 {
		t.Fatal(r, e, len(f.saved))
	}
}

func TestResumeTimeBudgetReturnsCommittedPosition(t *testing.T) {
	s := resumeStore(t, t.TempDir(), "https://site.test", "account", "player")
	f := &resumeCloud{saved: map[string]bool{}}
	if _, e := Run(context.Background(), f, resumeFetch(resumeGames(1000, 80), nil), resumeGuard, Options{MaxPages: 1, Resume: s}); e != nil {
		t.Fatal(e)
	}
	r, e := Run(context.Background(), f, resumeFetch(resumeGames(1000, 80), nil), resumeGuard, Options{MaxPages: 8, Resume: s, FinishBy: time.Now().Add(-time.Second)})
	if e != nil || r.StopReason != "time_budget" {
		t.Fatal(r, e)
	}
	cp, e := s.Load()
	if e != nil || cp == nil || cp.NextOffset != 20 {
		t.Fatal(cp, e)
	}
}

func TestResumeMissingHeadSafelyScansFromStart(t *testing.T) {
	s := resumeStore(t, t.TempDir(), "https://site.test", "account", "player")
	f := &resumeCloud{saved: map[string]bool{}}
	old := resumeGames(1000, 80)
	if _, e := Run(context.Background(), f, resumeFetch(old, nil), resumeGuard, Options{MaxPages: 2, Resume: s}); e != nil {
		t.Fatal(e)
	}
	r, e := Run(context.Background(), f, resumeFetch(old[1:], nil), resumeGuard, Options{MaxPages: 10, Resume: s})
	if e != nil || r.Resumed || !f.saved["921"] {
		t.Fatal("missing head caused unsafe jump", r, e)
	}
}

func TestResumePlaceholderHeadDisablesUnprovableOffsets(t *testing.T) {
	s := resumeStore(t, t.TempDir(), "https://site.test", "account", "player")
	f := &resumeCloud{saved: map[string]bool{}}
	all := resumeGames(1000, 40)
	fetch := func(_ context.Context, start, count int) ([]backend.MatchUpload, int, error) {
		if start >= len(all) {
			return nil, 0, nil
		}
		end := min(start+count, len(all))
		games := all[start:end]
		if start == 0 {
			games = games[1:]
		} // A raw gameId=0 placeholder has no normalized row.
		return games, end - start, nil
	}
	r, e := Run(context.Background(), f, fetch, resumeGuard, Options{MaxPages: 2, Resume: s})
	if e != nil || r.Resumed {
		t.Fatal(r, e)
	}
	if cp, e := s.Load(); e != nil || cp != nil {
		t.Fatal("checkpoint inferred an unknown raw head offset", cp, e)
	}
}

func TestResumeLaterUploadFailureKeepsLastAcknowledgedPage(t *testing.T) {
	s := resumeStore(t, t.TempDir(), "https://site.test", "account", "player")
	f := &resumeCloud{saved: map[string]bool{}}
	base := resumeFetch(resumeGames(1000, 80), nil)
	fetch := func(ctx context.Context, start, count int) ([]backend.MatchUpload, int, error) {
		if start >= 20 {
			f.failBatch = true
		}
		return base(ctx, start, count)
	}
	if _, e := Run(context.Background(), f, fetch, resumeGuard, Options{MaxPages: 4, Resume: s}); e == nil {
		t.Fatal("batch error not returned")
	}
	cp, e := s.Load()
	if e != nil || cp == nil || cp.NextOffset != 20 {
		t.Fatal("failed page advanced checkpoint", cp, e)
	}
}

func TestResumeForceFullDoesNotSkipKnownMiddle(t *testing.T) {
	s := resumeStore(t, t.TempDir(), "https://site.test", "account", "player")
	f := &resumeCloud{saved: map[string]bool{}}
	all := resumeGames(1000, 80)
	if _, e := Run(context.Background(), f, resumeFetch(all, nil), resumeGuard, Options{MaxPages: 3, Resume: s}); e != nil {
		t.Fatal(e)
	}
	var offsets []int
	r, e := Run(context.Background(), f, resumeFetch(all, &offsets), resumeGuard, Options{MaxPages: 10, Resume: s, ForceFull: true})
	if e != nil || r.Resumed || len(offsets) < 3 || offsets[1] != 20 || offsets[2] != 40 {
		t.Fatal(r, e, offsets)
	}
}
