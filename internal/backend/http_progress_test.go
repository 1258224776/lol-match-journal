package backend

import "testing"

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
