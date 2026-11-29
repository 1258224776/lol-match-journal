package backend

import (
	"context"
	"encoding/json"
	"errors"
	"reflect"
	"strings"
	"testing"
)

func TestFailureReceiptRetainsSafeSourceLocation(t *testing.T) {
	h, _, sessions := newHTTPFixture()
	body := `{"message":"invalid_data","failure_detail":{"stage":"sync_history","syncer_version":"0.10.0-test","field":"challenges.killParticipation","rule":"range","page_start":400,"row":3}}`
	w := httpRequest(h, "POST", "/api/v2/sync/fail", body, "", "sync1", "")
	if w.Code != 200 {
		t.Fatalf("safe diagnostic rejected: %d %s", w.Code, w.Body)
	}
	var response map[string]json.RawMessage
	if err := json.Unmarshal(w.Body.Bytes(), &response); err != nil || response["failure_detail"] == nil {
		t.Fatal("failure receipt lost safe diagnostic", err)
	}
	stored, _ := json.Marshal(sessions.job)
	var persisted map[string]json.RawMessage
	_ = json.Unmarshal(stored, &persisted)
	if !reflect.DeepEqual(response["failure_detail"], persisted["failure_detail"]) {
		t.Fatal("stored failure detail differs from receipt")
	}
}

func TestFailureReceiptRejectsUnreviewedDiagnosticText(t *testing.T) {
	for _, detail := range []string{
		`{"stage":"Bearer secret-token"}`,
		`{"syncer_version":"secret-token"}`,
		`{"syncer_version":"0.10.0-test?token=secret"}`,
		`{"field":"participants.0.secret-token","rule":"type"}`,
		`{"field":"challenges.secret-token","rule":"type"}`,
		`{"field":"kills","rule":"secret-token"}`,
		`{"field":"puuid","value":"secret-account"}`,
		`{"raw_error":"secret-token"}`,
		`{"payload":{"token":"secret-token"}}`,
		`{"http_status":600}`, `{"http_status":99}`,
		`{"page_start":-1}`, `{"page_start":1000001}`,
		`{"row":-1}`, `{"row":200}`, `{"row":1.5}`,
	} {
		t.Run(detail, func(t *testing.T) {
			h, _, sessions := newHTTPFixture()
			before := sessions.job
			w := httpRequest(h, "POST", "/api/v2/sync/fail", `{"message":"invalid_data","failure_detail":`+detail+`}`, "", "sync1", "")
			if w.Code != 400 || !reflect.DeepEqual(before, sessions.job) {
				t.Fatalf("untrusted diagnostic changed persisted job: status=%d", w.Code)
			}
		})
	}
}

func TestLegacyFailureReceiptStillWorks(t *testing.T) {
	h, _, sessions := newHTTPFixture()
	w := httpRequest(h, "POST", "/api/v2/sync/fail", `{"message":"invalid_data"}`, "", "sync1", "")
	if w.Code != 200 || sessions.job.State != "failed" {
		t.Fatalf("legacy failure rejected: %d", w.Code)
	}
	var response map[string]json.RawMessage
	_ = json.Unmarshal(w.Body.Bytes(), &response)
	if response["failure_detail"] != nil {
		t.Fatal("legacy client gained invented detail")
	}
}

func TestSessionRejectsUntrustedFailureDetailsBeforePersistence(t *testing.T) {
	for _, tc := range []struct {
		state  string
		detail SyncFailureDetail
	}{
		{"failed", SyncFailureDetail{Stage: "raw-secret"}},
		{"failed", SyncFailureDetail{Field: "secret-account", Rule: "type"}},
		{"failed", SyncFailureDetail{Field: "kills", Rule: "secret-token"}},
		{"failed", SyncFailureDetail{PageStart: -1}},
		{"ready", SyncFailureDetail{Stage: "sync_history"}},
		{"completed", SyncFailureDetail{Stage: "sync_history"}},
	} {
		// A nil Redis client ensures rejection happens before any persistence call.
		job := SyncJob{ID: strings.Repeat("j", 43), UserID: "user", State: tc.state, FailureDetail: &tc.detail}
		if err := (&redisSessions{}).UpdateJob(context.Background(), job, 1); !errors.Is(err, ErrInvalid) {
			t.Fatal("unsafe failure diagnostic reached persistence", err)
		}
	}
}

func TestFailureDetailAllowlistsAndBounds(t *testing.T) {
	for field := range participantDetailFields {
		if !SafeSourceField(field) {
			t.Fatal("reviewed participant field rejected", field)
		}
	}
	for field := range matchDetailFields {
		if !SafeSourceField(field) {
			t.Fatal("reviewed match field rejected", field)
		}
	}
	for _, field := range []string{"gameId", "participants", "puuid", "items", "augments", "games", "record", "source_json", "challenges.killParticipation"} {
		if !SafeSourceField(field) {
			t.Fatal("fixed schema field rejected", field)
		}
	}
	for _, field := range []string{"", "puuid.secret", "Bearer secret", "participants.secret", "missions.secret", "challenges.token"} {
		if SafeSourceField(field) {
			t.Fatal("unreviewed field accepted", field)
		}
	}
	for _, rule := range []string{"type", "integer", "range", "shape", "duplicate", "identity", "inconsistent", "invalid"} {
		detail := &SyncFailureDetail{Stage: "sync_history", SyncerVersion: "0.10.0-test", Field: "gameId", Rule: rule, HTTPStatus: 599, PageStart: 1000000, Row: 199}
		if detail.Validate() != nil {
			t.Fatal("valid diagnostic boundary rejected", rule)
		}
	}
	for _, detail := range []*SyncFailureDetail{
		{Field: "kills"}, {Rule: "type"}, {SyncerVersion: strings.Repeat("1", 33) + ".0.0"},
		{HTTPStatus: -1}, {HTTPStatus: 600}, {HTTPStatus: 99}, {PageStart: 1000001}, {Row: 200},
	} {
		if detail.Validate() == nil {
			t.Fatal("invalid detail accepted")
		}
	}
}
