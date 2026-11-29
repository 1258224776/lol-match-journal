package backend

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"testing"
)

func TestFailedSyncInvalidatesPartialResultsWithoutCompleting(t *testing.T) {
	_, base, sessions := newHTTPFixture()
	repo := &analysisHTTPRepo{insightsHTTPRepo: &insightsHTTPRepo{httpRepo: base}}
	h := NewHandler(repo, sessions, strings.Repeat("a", 32), nil, false)
	paths := []string{"profile", "insights", "augments"}
	read := func() {
		t.Helper()
		for _, path := range paths {
			if w := httpRequest(h, "GET", "/api/v2/"+path+"?account_id=account1", "", "browser1", "", ""); w.Code != http.StatusOK {
				t.Fatal(path, w.Code)
			}
		}
	}
	read()
	read()
	if repo.profileCalls != 1 || repo.calls != 2 {
		t.Fatal("initial analytics were not cached", repo.profileCalls, repo.calls)
	}
	sessions.job.Scanned, sessions.job.Uploaded, sessions.job.Skipped = 600, 342, 258
	if w := httpRequest(h, "POST", "/api/v2/sync/fail", `{"message":"invalid_data"}`, "", "sync1", ""); w.Code != http.StatusOK {
		t.Fatal("failure receipt rejected", w.Code)
	}
	if j := sessions.job; j.State != "failed" || j.Message != "invalid_data" || j.Uploaded != 342 || j.Scanned != 600 || j.Skipped != 258 || j.StopReason != "" {
		t.Fatal("partial failure changed terminal status or acknowledged counts", j.State, j.Uploaded, j.Scanned, j.Skipped)
	}
	read()
	if repo.profileCalls != 2 || repo.calls != 4 {
		t.Fatal("failure retained cached analytics instead of exposing saved records", repo.profileCalls, repo.calls)
	}
}

type partialBatchHTTPRepo struct {
	*httpRepo
	stored map[string]bool
	failID string
}

func (r *partialBatchHTTPRepo) Ingest(_ context.Context, _, _ string, u MatchUpload) (IngestResult, error) {
	if u.RawGameID == r.failID {
		return IngestResult{}, errors.New("synthetic database failure")
	}
	result := IngestResult{GameID: u.GameID(), Duplicate: r.stored[u.GameID()]}
	r.stored[u.GameID()] = true
	return result, nil
}

func TestBatchFailureCountsEarlierCommitsAndRetryDoesNotDoubleCount(t *testing.T) {
	_, base, sessions := newHTTPFixture()
	repo := &partialBatchHTTPRepo{httpRepo: base, stored: map[string]bool{}, failID: "2"}
	h := NewHandler(repo, sessions, strings.Repeat("a", 32), nil, false)
	first := modelSample()
	first.RawGameID = "1"
	second := first
	second.RawGameID = "2"
	body, err := json.Marshal(map[string]any{"matches": []MatchUpload{first, second}})
	if err != nil {
		t.Fatal(err)
	}
	if w := httpRequest(h, "POST", "/api/v2/sync/batch", string(body), "", "sync1", ""); w.Code != http.StatusServiceUnavailable {
		t.Fatal("partial batch lost its original error", w.Code)
	}
	if len(repo.stored) != 1 || sessions.job.Uploaded != 1 || sessions.job.State != "ready" {
		t.Fatal("earlier commit was omitted from receipt", len(repo.stored), sessions.job.Uploaded, sessions.job.State)
	}
	repo.failID = ""
	if w := httpRequest(h, "POST", "/api/v2/sync/batch", string(body), "", "sync1", ""); w.Code != http.StatusOK {
		t.Fatal("idempotent retry failed", w.Code)
	}
	if len(repo.stored) != 2 || sessions.job.Uploaded != 2 || sessions.job.State != "ready" {
		t.Fatal("retry counted an earlier committed match again", len(repo.stored), sessions.job.Uploaded, sessions.job.State)
	}
}
