package backend

import (
	"encoding/json"
	"errors"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestHTTPClientTimings(t *testing.T) {
	h, _, _ := newHTTPFixture()
	post := func(path, body, timing string, want int64) {
		t.Helper()
		r := httptest.NewRequest("POST", "/api/v2/sync/"+path, strings.NewReader(body))
		r.Header.Set("Content-Type", "application/json")
		r.Header.Set("Authorization", "Bearer sync1")
		r.Header.Set("X-Haidou-Sync-Timing", timing)
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		var result struct {
			Timings *SyncTimings `json:"timings"`
		}
		if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &result) != nil ||
			result.Timings == nil || result.Timings.BatchAttempts != want {
			t.Fatalf("missing or stale timing snapshot: %s / %d", path, w.Code)
		}
	}
	post("progress", `{"phase":"uploading"}`, `{"batch_attempts":2,"batch_http_ms":280}`, 2)
	post("progress", `{"phase":"reading"}`, `{"batch_attempts":1,"batch_http_ms":95}`, 2)
	for _, bad := range []string{`{"batch_attempts":8888888888}`, `{"batch_attempts":-1}`, `{"unreviewed":"text","batch_attempts":8}`, `{"guard_ms":5}{}`, ""} {
		post("progress", `{"phase":"reading"}`, bad, 2)
	}
	post("complete", `{"stop_reason":"empty_page"}`, `{"batch_attempts":4,"batch_http_ms":595}`, 4)
}

func TestRedisConcurrentUploadReceipts(t *testing.T) {
	s, _, ctx := integrationSessions(t)
	ticket, err := s.CreateTicket(ctx, "owner", "", 2400, 1)
	if err != nil {
		t.Fatal(err)
	}
	token, j, err := s.ClaimTicket(ctx, ticket.Ticket)
	if err != nil {
		t.Fatal(err)
	}
	j.State, j.AccountID = "ready", "game-account"
	j.Identity = &Identity{PlatformID: "HN1", PUUID: "player"}
	if err := s.UpdateJob(ctx, j, j.Version); err != nil {
		t.Fatal(err)
	}
	const workers = 20
	done := make(chan error, workers)
	for i := 0; i < workers; i++ {
		go func() { done <- s.RecordUpload(ctx, token, j, 10) }()
	}
	for i := 0; i < workers; i++ {
		if err := <-done; err != nil {
			t.Fatal(err)
		}
	}
	current, err := s.SyncSession(ctx, token)
	if err != nil || current.Uploaded != workers*10 || current.ProgressAt == 0 {
		t.Fatal("simultaneous commits lost a receipt", current.Uploaded, err)
	}
	wrong := current
	wrong.AccountID = "other"
	if err := s.RecordUpload(ctx, token, wrong, 1); err == nil {
		t.Fatal("cross-account receipt accepted")
	}
	current.State, current.StopReason = "completed", "empty_page"
	if err := s.UpdateJob(ctx, current, current.Version); err != nil {
		t.Fatal(err)
	}
	if err := s.RecordUpload(ctx, token, j, 5); !errors.Is(err, ErrExpired) && !errors.Is(err, ErrConflict) {
		t.Fatal("wrote terminal receipt", err)
	}
}

func TestRedisCommittedUploadAfterPeerFailure(t *testing.T) {
	s, _, ctx := integrationSessions(t)
	ticket, err := s.CreateTicket(ctx, "owner", "", 2400, 1)
	if err != nil {
		t.Fatal(err)
	}
	token, j, err := s.ClaimTicket(ctx, ticket.Ticket)
	if err != nil {
		t.Fatal(err)
	}
	j.State, j.AccountID = "ready", "game-account"
	j.Identity = &Identity{PlatformID: "HN1", PUUID: "player"}
	if err := s.UpdateJob(ctx, j, j.Version); err != nil {
		t.Fatal(err)
	}
	admitted, err := s.SyncSession(ctx, token)
	if err != nil {
		t.Fatal(err)
	}
	terminal := admitted
	terminal.State, terminal.Message = "failed", "network_error"
	if err := s.UpdateJob(ctx, terminal, terminal.Version); err != nil {
		t.Fatal(err)
	}
	if _, err := s.SyncSession(ctx, token); !errors.Is(err, ErrExpired) {
		t.Fatal("new upload after failure", err)
	}
	if err := s.RecordUpload(ctx, token, admitted, 5); err != nil {
		t.Fatal("lost already committed matches", err)
	}
	result, err := s.SyncReceipt(ctx, token)
	if err != nil || result.State != "failed" || result.Message != "network_error" || result.Uploaded != 5 || result.ProgressAt != terminal.ProgressAt {
		t.Fatal("unexpected late receipt", result.State, result.Uploaded, err)
	}
}
