package syncer

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"lol.local/arena/internal/backend"
)

func TestFailWithDetailPostsReviewedMetadataAndKeepsLegacyFormat(t *testing.T) {
	var payloads []map[string]json.RawMessage
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/v2/sync/fail" || r.Method != "POST" {
			t.Error("unexpected failure route")
		}
		var payload map[string]json.RawMessage
		if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
			t.Error(err)
		}
		payloads = append(payloads, payload)
		_, _ = io.WriteString(w, `{}`)
	}))
	defer server.Close()
	c := &Cloud{base: server.URL, client: server.Client()}
	detail := &backend.SyncFailureDetail{Stage: "sync_history", SyncerVersion: "0.10.0-test", Field: "gameId", Rule: "integer", PageStart: 400, Row: 3}
	if err := c.FailWithDetail(context.Background(), "invalid_data", detail); err != nil {
		t.Fatal(err)
	}
	if err := c.Fail(context.Background(), "network_error"); err != nil {
		t.Fatal(err)
	}
	if len(payloads) != 2 || string(payloads[0]["message"]) != `"invalid_data"` {
		t.Fatal("failure code was changed")
	}
	var received backend.SyncFailureDetail
	if err := json.Unmarshal(payloads[0]["failure_detail"], &received); err != nil || received != *detail {
		t.Fatal("source diagnostic was lost", err)
	}
	if payloads[1]["failure_detail"] != nil {
		t.Fatal("legacy failure contains invented detail")
	}
}

func TestFailWithDetailRejectsSecretsBeforeSending(t *testing.T) {
	calls := 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { calls++; w.WriteHeader(204) }))
	defer server.Close()
	c := &Cloud{base: server.URL, client: server.Client()}
	for _, detail := range []*backend.SyncFailureDetail{
		{Stage: "secret-token"}, {SyncerVersion: strings.Repeat("s", 43)},
		{Field: "participants.private-account", Rule: "type"}, {Field: "puuid", Rule: "secret-account"},
		{HTTPStatus: 1000}, {PageStart: -1}, {Row: 200},
	} {
		if err := c.FailWithDetail(context.Background(), "invalid_data", detail); err == nil {
			t.Fatal("unsafe metadata accepted")
		}
	}
	if calls != 0 {
		t.Fatal("unsafe diagnostic crossed network boundary")
	}
}
