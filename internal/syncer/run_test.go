package syncer

import (
	"context"
	"errors"
	"lol.local/arena/internal/backend"
	"testing"
)

type fakeCloud struct {
	diff     []backend.DiffItem
	batches  [][]backend.MatchUpload
	reason   string
	progress []int
}

func (f *fakeCloud) Diff(context.Context, []string) ([]backend.DiffItem, error) { return f.diff, nil }
func (f *fakeCloud) Batch(_ context.Context, m []backend.MatchUpload) ([]BatchItem, error) {
	f.batches = append(f.batches, m)
	r := []BatchItem{}
	for _, x := range m {
		r = append(r, BatchItem{x.GameID(), "stored"})
	}
	return r, nil
}
func (f *fakeCloud) Progress(_ context.Context, s, p, k int) error {
	f.progress = []int{s, p, k}
	return nil
}
func (f *fakeCloud) Complete(_ context.Context, r string) error { f.reason = r; return nil }

type observedCloud struct {
	fakeCloud
	phase string
}

func (f *observedCloud) Phase(_ context.Context, phase string) { f.phase = phase }
func (f *observedCloud) Batch(ctx context.Context, m []backend.MatchUpload) ([]BatchItem, error) {
	if f.phase != "uploading" {
		return nil, errors.New("batch started before upload phase")
	}
	return f.fakeCloud.Batch(ctx, m)
}
func (f *observedCloud) Complete(ctx context.Context, reason string) error {
	if f.phase != "finalizing" {
		return errors.New("completion started before finalizing phase")
	}
	return f.fakeCloud.Complete(ctx, reason)
}
func TestRunReportsActualStageBeforeWork(t *testing.T) {
	f := &observedCloud{fakeCloud: fakeCloud{diff: []backend.DiffItem{{RawGameID: "1", Reason: "missing"}}}}
	fetch := func(context.Context, int, int) ([]backend.MatchUpload, int, error) {
		if f.phase != "reading" {
			t.Error("fetch started without reading phase")
		}
		return []backend.MatchUpload{{PlatformID: "HN1", RawGameID: "1"}}, 1, nil
	}
	result, err := Run(context.Background(), f, fetch, func(context.Context) error { return nil }, Options{MaxPages: 1})
	if err != nil || result.Stored != 1 || f.phase != "finalizing" {
		t.Fatal(result, err, f.phase)
	}
}
func TestRunOnlyUploadsMissingAndVerifiesEnd(t *testing.T) {
	f := &fakeCloud{diff: []backend.DiffItem{{RawGameID: "2", Reason: "missing"}}}
	calls := 0
	fetch := func(ctx context.Context, start, count int) ([]backend.MatchUpload, int, error) {
		calls++
		if start == 0 {
			return []backend.MatchUpload{{PlatformID: "HN1", RawGameID: "1"}, {PlatformID: "HN1", RawGameID: "2"}}, 2, nil
		}
		return nil, 0, nil
	}
	guards := 0
	r, e := Run(context.Background(), f, fetch, func(context.Context) error { guards++; return nil }, Options{MaxPages: 10})
	if e != nil || r.Scanned != 2 || len(f.batches) != 1 || len(f.batches[0]) != 1 || f.batches[0][0].RawGameID != "2" || f.reason != "empty_page" || calls != 3 || guards < 3 {
		t.Fatal(r, e, f, calls, guards)
	}
}
func TestRunDoesNotCallRepeatedPagesCompleteHistory(t *testing.T) {
	f := &fakeCloud{}
	fetch := func(context.Context, int, int) ([]backend.MatchUpload, int, error) {
		return []backend.MatchUpload{{PlatformID: "HN1", RawGameID: "1"}}, 1, nil
	}
	r, e := Run(context.Background(), f, fetch, func(context.Context) error { return nil }, Options{MaxPages: 10})
	if e != nil || r.StopReason != "repeated_page" || f.reason == "empty_page" {
		t.Fatal(r, e)
	}
}
func TestRunChecksAccountBeforeEveryUpload(t *testing.T) {
	f := &fakeCloud{diff: []backend.DiffItem{{RawGameID: "1", Reason: "missing"}}}
	fetch := func(context.Context, int, int) ([]backend.MatchUpload, int, error) {
		return []backend.MatchUpload{{PlatformID: "HN1", RawGameID: "1"}}, 1, nil
	}
	n := 0
	_, e := Run(context.Background(), f, fetch, func(context.Context) error {
		n++
		if n >= 2 {
			return errors.New("identity changed")
		}
		return nil
	}, Options{MaxPages: 1})
	if e == nil || len(f.batches) != 0 {
		t.Fatal("uploaded after identity changed")
	}
}
func TestRunBudgetAndUnexpectedDiffAreNotSuccess(t *testing.T) {
	f := &fakeCloud{diff: []backend.DiffItem{{RawGameID: "99", Reason: "missing"}}}
	fetch := func(context.Context, int, int) ([]backend.MatchUpload, int, error) {
		return []backend.MatchUpload{{PlatformID: "HN1", RawGameID: "1"}}, 1, nil
	}
	_, e := Run(context.Background(), f, fetch, func(context.Context) error { return nil }, Options{MaxPages: 1})
	if e == nil || f.reason != "" {
		t.Fatal("unexpected cloud ID accepted")
	}
}
