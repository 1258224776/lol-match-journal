package backend

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestParticipantsArchiveLosslessAndHighRatio(t *testing.T) {
	u := capacityUser{Account: Account{Identity: Identity{PUUID: "archive-owner-001"}}}
	match := capacityFullMatch(u, "987654321", nil)
	if err := match.Normalize(); err != nil {
		t.Fatal(err)
	}
	plain, err := json.Marshal(match.Participants)
	if err != nil {
		t.Fatal(err)
	}
	gz, err := encodeParticipantsArchive(match.Participants)
	if err != nil {
		t.Fatal(err)
	}
	ratio := float64(len(plain)) / float64(len(gz))
	if ratio < 5.0 {
		t.Fatalf("expected strong archive compression ratio, got %.2fx (plain=%d gz=%d)", ratio, len(plain), len(gz))
	}
	decoded, err := decodeParticipantsArchive(gz)
	if err != nil {
		t.Fatal(err)
	}
	if len(decoded) != len(match.Participants) {
		t.Fatalf("participant count changed: got %d want %d", len(decoded), len(match.Participants))
	}
	for i := range decoded {
		if decoded[i].Fingerprint() != match.Participants[i].Fingerprint() {
			t.Fatalf("participant %d fingerprint drifted after archive round-trip", i)
		}
	}
	t.Logf("10-participant archive: plain=%d bytes -> gz=%d bytes (%.2fx reduction)", len(plain), len(gz), ratio)
}

func TestSyncBatchV2Accepts25WhileV1StaysCappedAt10(t *testing.T) {
	h, repo, sessions := newHTTPFixture()
	matches := make([]MatchUpload, 25)
	for i := range matches {
		m := modelSample()
		m.RawGameID = fmt.Sprint(20000 + i)
		matches[i] = m
	}
	plain, err := json.Marshal(map[string]any{"matches": matches})
	if err != nil {
		t.Fatal(err)
	}
	// v1 must still reject >10 matches.
	if _, _, err := EncodeCompactSyncBatch(plain); err == nil {
		t.Fatal("fields-v1 unexpectedly accepted 25 matches")
	}
	// v2 encodes and uploads all 25 matches in a single HTTP request.
	wire, enc, err := EncodeCompactSyncBatchV2(plain)
	if err != nil {
		t.Fatal(err)
	}
	r := httptest.NewRequest("POST", "/api/v2/sync/batch", bytes.NewReader(wire))
	r.Header.Set("Content-Type", "application/json")
	r.Header.Set("Authorization", "Bearer sync1")
	r.Header.Set("X-Haidou-Batch-Format", CompactSyncBatchFormatV2)
	if enc != "" {
		r.Header.Set("Content-Encoding", enc)
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != http.StatusOK {
		t.Fatalf("fields-v2 25-match batch failed: %d %s", w.Code, w.Body.String())
	}
	if repo.ingests != 25 || sessions.job.Uploaded != 25 {
		t.Fatalf("expected 25 ingested/uploaded, got ingests=%d uploaded=%d", repo.ingests, sessions.job.Uploaded)
	}
}

func TestTrafficTelemetryAdminEndpointAndRouteNormalization(t *testing.T) {
	if got := normalizeTelemetryRoute("/api/v2/matches/HN1:123456789"); got != "/api/v2/matches/{id}" {
		t.Fatalf("unexpected route normalization: %s", got)
	}
	if got := normalizeTelemetryRoute("/api/v2/sync/abc123/confirm"); got != "/api/v2/sync/{id}/confirm" {
		t.Fatalf("unexpected sync confirm route: %s", got)
	}

	_, repo, sessions := newHTTPFixture()
	tel := NewTrafficTelemetry(nil, "lol:test", nil)
	h := NewHandlerWithOptions(repo, sessions, strings.Repeat("a", 32), nil, false, HandlerOptions{Telemetry: tel})

	// Non-admin receives 403.
	if w := httpRequest(h, "GET", "/api/v2/admin/traffic", "", "browser1", "", ""); w.Code != http.StatusForbidden {
		t.Fatalf("non-admin accessed traffic endpoint: %d", w.Code)
	}

	// Promote fixture user to admin and confirm snapshot reflects observed requests.
	u := repo.users["player"]
	u.IsAdmin = true
	repo.users["player"] = u

	w := httpRequest(h, "GET", "/api/v2/admin/traffic", "", "browser1", "", "")
	if w.Code != http.StatusOK {
		t.Fatalf("admin traffic endpoint failed: %d %s", w.Code, w.Body.String())
	}
	var snap TrafficSnapshot
	if err := json.Unmarshal(w.Body.Bytes(), &snap); err != nil {
		t.Fatal(err)
	}
	if snap.TotalRequests < 1 || snap.Status["4xx"] < 1 {
		t.Fatalf("telemetry did not record prior request: %+v", snap)
	}
}
