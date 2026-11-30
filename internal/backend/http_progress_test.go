package backend

import (
	"context"
	"encoding/json"
	"math"
	"net/http"
	"reflect"
	"strconv"
	"testing"
	"time"
)

type progressRaceSessions struct {
	*httpSessions
	conflict bool
	terminal bool
}

func (s *progressRaceSessions) UpdateJob(ctx context.Context, j SyncJob, v int) error {
	if !s.conflict {
		s.conflict = true
		s.job.Version++
		if s.terminal {
			s.job.State = "completed"
		} else {
			s.job.Uploaded = 30
			s.job.Scanned = 40
			s.job.Pages = 2
			s.job.Skipped = 10
		}
		return ErrConflict
	}
	return s.httpSessions.UpdateJob(ctx, j, v)
}
func TestPhaseCASRetriesPreserveConcurrentBatchAndTerminalReceipts(t *testing.T) {
	for _, terminal := range []bool{false, true} {
		_, repo, base := newHTTPFixture()
		sessions := &progressRaceSessions{httpSessions: base, terminal: terminal}
		handler := NewHandler(repo, sessions, "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", func(context.Context) error { return nil }, false)
		w := httpRequest(handler, "POST", "/api/v2/sync/progress", `{"phase":"reading"}`, "", "sync1", "")
		if terminal {
			if w.Code != http.StatusConflict || sessions.job.State != "completed" {
				t.Fatal("phase resurrected concurrent terminal receipt", w.Code)
			}
		} else if w.Code != 200 || sessions.job.Uploaded != 30 || sessions.job.Scanned != 40 || sessions.job.Pages != 2 || sessions.job.Skipped != 10 || sessions.job.Phase != "reading" {
			t.Fatalf("phase overwrote concurrent batch receipt: %d %+v", w.Code, sessions.job)
		}
	}
}

func TestPhaseReceiptsPreserveCountersAndRejectUntrustedValues(t *testing.T) {
	h, _, s := newHTTPFixture()
	s.job.Scanned, s.job.Pages, s.job.Skipped, s.job.Uploaded = 20, 1, 10, 10
	for _, phase := range []string{"estimating", "reading", "uploading", "retry_busy", "retry_network", "retry_rate", "finalizing"} {
		w := httpRequest(h, "POST", "/api/v2/sync/progress", `{"phase":"`+phase+`"}`, "", "sync1", "")
		if w.Code != 200 {
			t.Fatalf("phase %s rejected: %d %s", phase, w.Code, w.Body)
		}
		var receipt map[string]any
		if err := json.Unmarshal(w.Body.Bytes(), &receipt); err != nil {
			t.Fatal(err)
		}
		if receipt["phase"] != phase || receipt["phase_at_ms"].(float64) <= 0 {
			t.Fatalf("missing server receipt: %v", receipt)
		}
		if s.job.Scanned != 20 || s.job.Pages != 1 || s.job.Skipped != 10 || s.job.Uploaded != 10 {
			t.Fatal("phase regressed acknowledged counts")
		}
	}
	for _, body := range []string{`{"phase":"secret-player-token"}`, `{}`, `{"phase":"reading","uploaded":999}`, `{"phase":"reading","phase_at_ms":1}`, `{"phase":"uploading","scanned":2,"pages":1,"skipped":0}`} {
		if w := httpRequest(h, "POST", "/api/v2/sync/progress", body, "", "sync1", ""); w.Code != 400 {
			t.Fatalf("untrusted receipt accepted: %s %d", body, w.Code)
		}
	}
	s.job.State = "completed"
	if w := httpRequest(h, "POST", "/api/v2/sync/progress", `{"phase":"reading"}`, "", "sync1", ""); w.Code == 200 || s.job.State != "completed" {
		t.Fatal("terminal job resurrected")
	}
}

func TestActionableFailureCodes(t *testing.T) {
	for _, code := range []string{"server_busy", "rate_limited", "auth_expired"} {
		h, _, s := newHTTPFixture()
		w := httpRequest(h, "POST", "/api/v2/sync/fail", `{"message":"`+code+`"}`, "", "sync1", "")
		if w.Code != 200 || s.job.Message != code {
			t.Fatalf("failure %s not reported: %d", code, w.Code)
		}
	}
}

func TestPageReceiptDisjoinsPreviouslyCommittedRetryFromSkipped(t *testing.T) {
	_, base, s := newHTTPFixture()
	repo := &partialBatchHTTPRepo{httpRepo: base, stored: map[string]bool{}}
	h := NewHandler(repo, s, "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", nil, false)
	games := make([]MatchUpload, 10)
	for i := range games {
		games[i] = modelSample()
		games[i].RawGameID = strconv.Itoa(i + 1)
	}
	payload, err := json.Marshal(map[string]any{"matches": games})
	if err != nil {
		t.Fatal(err)
	}
	// The first reply is lost after commit. The native client's retry sees all
	// ten as duplicates, plus ten genuinely pre-existing games from its diff.
	for i, want := range []string{"stored", "duplicate"} {
		w := httpRequest(h, "POST", "/api/v2/sync/batch", string(payload), "", "sync1", "")
		var ack struct{ Results []struct{ Status string } }
		if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &ack) != nil || len(ack.Results) != 10 {
			t.Fatal("batch receipt", w.Code)
		}
		for _, result := range ack.Results {
			if result.Status != want {
				t.Fatalf("attempt %d returned %s", i, result.Status)
			}
		}
	}
	progress := func(body string) {
		t.Helper()
		if w := httpRequest(h, "POST", "/api/v2/sync/progress", body, "", "sync1", ""); w.Code != 200 {
			t.Fatal("page receipt rejected", w.Code)
		}
	}
	progress(`{"scanned":20,"skipped":20,"pages":1}`)
	if s.job.Scanned != 20 || s.job.Uploaded != 10 || s.job.Skipped != 10 || len(repo.stored) != 10 {
		t.Fatalf("page totals scanned=%d saved=%d skipped=%d", s.job.Scanned, s.job.Uploaded, s.job.Skipped)
	}
	// An old page receipt in flight cannot reduce already accepted skips when
	// the next page has started committing, but has not acknowledged its scan.
	s.job.Uploaded += 5
	progress(`{"scanned":20,"skipped":20,"pages":1}`)
	if s.job.Skipped != 10 {
		t.Fatal("late receipt lowered acknowledged skips")
	}
	progress(`{"scanned":28,"skipped":23,"pages":2}`)
	if s.job.Skipped != 13 || s.job.Uploaded+s.job.Skipped != s.job.Scanned {
		t.Fatal("next completed page counted the lost response twice")
	}
}

// The real Redis store exposes terminal jobs only through SyncReceipt.
type failureRaceSessions struct{ *progressRaceSessions }

func (s *failureRaceSessions) SyncSession(ctx context.Context, token string) (SyncJob, error) {
	j, err := s.httpSessions.SyncSession(ctx, token)
	if j.State == "failed" || j.State == "completed" {
		return SyncJob{}, ErrExpired
	}
	return j, err
}

func TestFailReceiptSurvivesConcurrentBatchAndDuplicateDelivery(t *testing.T) {
	for _, terminal := range []bool{false, true} {
		_, repo, base := newHTTPFixture()
		s := &failureRaceSessions{&progressRaceSessions{httpSessions: base, terminal: terminal}}
		h := NewHandler(repo, s, "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", nil, false)
		post := func(body string) int {
			return httpRequest(h, "POST", "/api/v2/sync/fail", body, "", "sync1", "").Code
		}
		failure := `{"message":"network_error","failure_detail":{"stage":"sync_history"}}`
		code := post(failure)
		if terminal {
			if code != 409 || s.job.State != "completed" {
				t.Fatal("late failure overwrote completion", code, s.job.State)
			}
			continue
		}
		if code != 200 || s.job.State != "failed" || s.job.Uploaded != 30 || s.job.Message != "network_error" {
			t.Fatalf("concurrent upload lost terminal receipt: %d %+v", code, s.job)
		}
		version := s.job.Version
		if code := post(failure); code != 200 || s.job.Version != version {
			t.Fatal("repeated failure changed the receipt", code)
		}
		if code := post(`{"message":"invalid_data"}`); code != 409 || s.job.Message != "network_error" || s.job.Version != version {
			t.Fatal("different failure replaced the first receipt", code)
		}
	}
}

func TestNativeStatusAndProgressScope(t *testing.T) {
	h, _, s := newHTTPFixture()
	if w := httpRequest(h, "GET", "/api/v2/sync/status", "", "", "sync1", ""); w.Code != 200 {
		t.Fatalf("native status: %d", w.Code)
	}
	if w := httpRequest(h, "GET", "/api/v2/sync/status", "", "browser1", "", ""); w.Code != 401 {
		t.Fatalf("browser used as sync token: %d", w.Code)
	}
	if w := httpRequest(h, "POST", "/api/v2/sync/progress", `{"scanned":20,"pages":1,"skipped":12}`, "", "sync1", ""); w.Code != 200 {
		t.Fatalf("progress: %d", w.Code)
	}
	if w := httpRequest(h, "POST", "/api/v2/sync/progress", `{"scanned":19,"pages":1,"skipped":12}`, "", "sync1", ""); w.Code != 400 {
		t.Fatalf("regression accepted: %d", w.Code)
	}
	if w := httpRequest(h, "POST", "/api/v2/sync/progress", `{"scanned":20,"pages":1,"skipped":21}`, "", "sync1", ""); w.Code != 400 {
		t.Fatalf("invalid counters accepted: %d", w.Code)
	}
	s.job.State = "started"
	if w := httpRequest(h, "POST", "/api/v2/sync/progress", `{"scanned":20,"pages":1,"skipped":12}`, "", "sync1", ""); w.Code != 409 {
		t.Fatalf("unbound progress: %d", w.Code)
	}
}

func TestNativeFailureCodesAndCompletionReason(t *testing.T) {
	h, _, s := newHTTPFixture()
	if w := httpRequest(h, "POST", "/api/v2/sync/fail", `{"message":"raw-secret-payload"}`, "", "sync1", ""); w.Code != 400 {
		t.Fatalf("arbitrary failure text persisted: %d", w.Code)
	}
	s.job.State = "started"
	if w := httpRequest(h, "POST", "/api/v2/sync/fail", `{"message":"game_unavailable"}`, "", "sync1", ""); w.Code != 200 || s.job.State != "failed" {
		t.Fatalf("failure report: %d", w.Code)
	}
	h, _, s = newHTTPFixture()
	if w := httpRequest(h, "POST", "/api/v2/sync/complete", `{"stop_reason":"page_limit"}`, "", "sync1", ""); w.Code != 200 || s.job.State != "completed" {
		t.Fatalf("bounded completion: %d", w.Code)
	}
}

func TestWorkProgressUnknownKnownAndIndependentReceipts(t *testing.T) {
	h, _, s := newHTTPFixture()
	s.job.Uploaded, s.job.Scanned, s.job.Pages, s.job.Skipped = 10, 20, 1, 10
	for _, body := range []string{
		`{"work":{"estimated_total":0,"covered":20,"page_total":100,"page_done":10,"rate":12.5,"eta_seconds":0}}`,
		`{"phase":"uploading","work":{"estimated_total":20000,"covered":120,"page_total":200,"page_done":20,"rate":100,"eta_seconds":199,"estimate_kind":"source_boundary"}}`,
		`{"work":{"estimated_total":18000,"covered":100,"page_total":100,"page_done":0,"rate":90.5,"eta_seconds":200,"estimate_kind":"source_boundary"}}`,
	} {
		before := time.Now().UnixMilli()
		w := httpRequest(h, "POST", "/api/v2/sync/progress", body, "", "sync1", "")
		if w.Code != 200 || s.job.Work == nil || s.job.WorkAt < before || s.job.WorkAt > time.Now().UnixMilli() {
			t.Fatalf("work receipt missing or not server stamped: %d %s", w.Code, w.Body)
		}
		if s.job.Uploaded != 10 || s.job.Scanned != 20 || s.job.Pages != 1 || s.job.Skipped != 10 {
			t.Fatal("estimated work changed acknowledged counters")
		}
		var returned SyncJob
		if err := json.Unmarshal(w.Body.Bytes(), &returned); err != nil || returned.WorkAt != s.job.WorkAt || !reflect.DeepEqual(returned.Work, s.job.Work) {
			t.Fatal("work contract did not survive JSON response", err)
		}
	}
	work, at := *s.job.Work, s.job.WorkAt
	for _, body := range []string{`{"phase":"reading"}`, `{"scanned":40,"pages":2,"skipped":20}`} {
		w := httpRequest(h, "POST", "/api/v2/sync/progress", body, "", "sync1", "")
		if w.Code != 200 || *s.job.Work != work || s.job.WorkAt != at {
			t.Fatal("legacy phase/count progress erased work estimate", w.Code)
		}
	}
	if s.job.Uploaded != 10 || s.job.Scanned != 40 || s.job.Phase != "reading" {
		t.Fatal("independent progress fields lost")
	}
	// Repeated estimates are still fresh telemetry, without claiming more work.
	s.job.WorkAt = 1
	encodedWork, _ := json.Marshal(work)
	if w := httpRequest(h, "POST", "/api/v2/sync/progress", `{"work":`+string(encodedWork)+`}`, "", "sync1", ""); w.Code != 200 || s.job.WorkAt <= 1 || *s.job.Work != work {
		t.Fatal("identical work report did not refresh server receipt time", w.Code)
	}
	if w := httpRequest(h, "POST", "/api/v2/sync/progress", `{"scanned":40,"pages":2,"skipped":20,"phase":"finalizing","work":{}}`, "", "sync1", ""); w.Code != 200 || s.job.Work == nil || *s.job.Work != (SyncWorkProgress{}) {
		t.Fatal("combined counts/phase/work receipt rejected", w.Code)
	}
}

func TestWorkProgressRejectsInvalidAndClientTimestamps(t *testing.T) {
	for _, body := range []string{
		`{"work":{"estimated_total":-1}}`, `{"work":{"estimated_total":100001}}`,
		`{"work":{"covered":-1}}`, `{"work":{"covered":100001}}`,
		`{"work":{"page_total":-1}}`, `{"work":{"page_total":201}}`,
		`{"work":{"page_total":10,"page_done":11}}`, `{"work":{"page_done":-1}}`,
		`{"work":{"rate":-0.1}}`, `{"work":{"rate":100000.1}}`, `{"work":{"rate":1e1000}}`,
		`{"work":{"eta_seconds":-1}}`, `{"work":{"eta_seconds":14401}}`,
		`{"work":{"estimate_kind":"private-source-token"}}`, `{"work":{"covered":1.5}}`,
		`{"work":{},"work_at_ms":1}`, `{"work":{"work_at_ms":1}}`,
		`{"work":{},"uploaded":999}`, `{"work":{},"scanned":20}`, `{"work":null}`,
	} {
		h, _, s := newHTTPFixture()
		before := s.job
		if w := httpRequest(h, "POST", "/api/v2/sync/progress", body, "", "sync1", ""); w.Code != 400 || !reflect.DeepEqual(s.job, before) {
			t.Fatalf("invalid work changed job: %s status=%d", body, w.Code)
		}
	}
	for _, work := range []*SyncWorkProgress{nil, {}, {EstimatedTotal: 100000, Covered: 100000, PageTotal: 200, PageDone: 200, Rate: 100000, ETASeconds: 14400, EstimateKind: "source_boundary"}} {
		if !validSyncWork(work) {
			t.Fatal("valid boundary work rejected")
		}
	}
	for _, rate := range []float64{math.NaN(), math.Inf(1), math.Inf(-1)} {
		if validSyncWork(&SyncWorkProgress{Rate: rate}) {
			t.Fatal("nonfinite rate accepted")
		}
	}
}

func TestWorkCASRetriesPreserveConcurrentCountsAndTerminalState(t *testing.T) {
	for _, terminal := range []bool{false, true} {
		_, repo, base := newHTTPFixture()
		sessions := &progressRaceSessions{httpSessions: base, terminal: terminal}
		h := NewHandler(repo, sessions, "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", func(context.Context) error { return nil }, false)
		w := httpRequest(h, "POST", "/api/v2/sync/progress", `{"phase":"uploading","work":{"estimated_total":2000,"covered":20,"page_total":100,"page_done":10,"eta_seconds":120,"estimate_kind":"source_boundary"}}`, "", "sync1", "")
		if terminal {
			if w.Code != 409 || sessions.job.State != "completed" || sessions.job.Work != nil {
				t.Fatal("work receipt resurrected terminal job", w.Code)
			}
		} else if w.Code != 200 || sessions.job.Uploaded != 30 || sessions.job.Scanned != 40 || sessions.job.Pages != 2 || sessions.job.Skipped != 10 || sessions.job.Work == nil || sessions.job.Work.Covered != 20 || sessions.job.Phase != "uploading" {
			t.Fatalf("work receipt overwrote concurrently acknowledged counts: %d %+v", w.Code, sessions.job)
		}
	}
}

func TestWorkProgressRetainsCredentialAndTerminalBoundaries(t *testing.T) {
	for _, state := range []string{"started", "needs_binding", "completed", "failed"} {
		h, _, s := newHTTPFixture()
		s.job.State = state
		if w := httpRequest(h, "POST", "/api/v2/sync/progress", `{"work":{}}`, "", "sync1", ""); w.Code == 200 || s.job.Work != nil || s.job.State != state {
			t.Fatal("work modified a non-ready job", state, w.Code)
		}
	}
	h, _, s := newHTTPFixture()
	for _, credentials := range [][2]string{{"browser1", ""}, {"browser2", ""}, {"", "wrong-sync"}} {
		if w := httpRequest(h, "POST", "/api/v2/sync/progress", `{"work":{}}`, credentials[0], credentials[1], ""); w.Code != 401 || s.job.Work != nil {
			t.Fatal("unrelated credentials updated work", w.Code)
		}
	}
}

type workRaceSessions struct {
	*httpSessions
	conflict bool
}

func (s *workRaceSessions) UpdateJob(ctx context.Context, j SyncJob, version int) error {
	if !s.conflict {
		s.conflict = true
		s.job.Work = &SyncWorkProgress{EstimatedTotal: 2000, Covered: 50, PageTotal: 100, PageDone: 20, EstimateKind: "source_boundary"}
		s.job.WorkAt = time.Now().UnixMilli()
		s.job.Version++
		return ErrConflict
	}
	return s.httpSessions.UpdateJob(ctx, j, version)
}

func TestCountsCASRetriesPreserveConcurrentWork(t *testing.T) {
	_, repo, base := newHTTPFixture()
	sessions := &workRaceSessions{httpSessions: base}
	h := NewHandler(repo, sessions, "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", func(context.Context) error { return nil }, false)
	w := httpRequest(h, "POST", "/api/v2/sync/progress", `{"scanned":100,"pages":1,"skipped":10}`, "", "sync1", "")
	if w.Code != 200 || sessions.job.Scanned != 100 || sessions.job.Pages != 1 || sessions.job.Skipped != 10 || sessions.job.Work == nil || sessions.job.Work.Covered != 50 || sessions.job.WorkAt == 0 {
		t.Fatal("count receipt erased concurrently updated estimate", w.Code)
	}
}
