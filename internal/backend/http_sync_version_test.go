package backend

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"
)

func TestSyncClaimRequiresSupportedVersionBeforeReturningToken(t *testing.T) {
	for _, version := range []string{"", "0.10.1", "0.10.2", "0.10.3", "0.9.99", "v0.10.4", "00.10.4", "0.10.4-test", "0.10.4+build", "0.10", "secret-token"} {
		t.Run(version, func(t *testing.T) {
			h, _, sessions := newHTTPFixture()
			sessions.job.State, sessions.job.AccountID, sessions.job.Identity = "started", "", nil
			body := map[string]string{"ticket": "ticket1"}
			if version != "" {
				body["client_version"] = version
			}
			encoded, _ := json.Marshal(body)
			w := httpRequest(h, "POST", "/api/v2/sync/claim", string(encoded), "", "", "")
			if w.Code != http.StatusUpgradeRequired {
				t.Fatalf("unsupported version must stop at claim: status=%d", w.Code)
			}
			var response map[string]any
			if err := json.Unmarshal(w.Body.Bytes(), &response); err != nil || response["error"] != "syncer_update_required" || response["sync_token"] != nil {
				t.Fatal("upgrade response exposed token or omitted safe error", err)
			}
			read := httpRequest(h, "GET", "/api/v2/sync/job1", "", "browser1", "", "")
			var job map[string]any
			if err := json.Unmarshal(read.Body.Bytes(), &job); err != nil || job["state"] != "failed" || job["message"] != "syncer_update_required" || job["required_version"] != MinimumSyncerVersion {
				t.Fatal("browser cannot observe upgrade-required receipt", err, read.Code)
			}
			detail, ok := job["failure_detail"].(map[string]any)
			if !ok || detail["stage"] != "claim_ticket" {
				t.Fatal("missing bounded claim diagnostic")
			}
			if strings.Contains(read.Body.String(), "secret-token") || sessions.job.Uploaded != 0 || sessions.job.Identity != nil {
				t.Fatal("claim retained untrusted text or started game-data work")
			}
			if replay := httpRequest(h, "POST", "/api/v2/sync/claim", `{"ticket":"ticket1","client_version":"0.10.3"}`, "", "", ""); replay.Code != http.StatusGone {
				t.Fatal("rejected-version ticket remained reusable", replay.Code)
			}
		})
	}
}

func TestSyncClaimAcceptsCurrentAndFutureStableVersions(t *testing.T) {
	for _, version := range []string{"0.10.4", "0.10.5", "0.11.0", "0.100.0", "1.0.0"} {
		t.Run(version, func(t *testing.T) {
			h, _, sessions := newHTTPFixture()
			sessions.job.State, sessions.job.AccountID, sessions.job.Identity = "started", "", nil
			body, _ := json.Marshal(map[string]string{"ticket": "ticket1", "client_version": version})
			w := httpRequest(h, "POST", "/api/v2/sync/claim", string(body), "", "", "")
			if w.Code != http.StatusOK {
				t.Fatal("supported release could not claim", w.Code)
			}
			var response struct {
				Token string         `json:"sync_token"`
				Job   map[string]any `json:"job"`
			}
			if err := json.Unmarshal(w.Body.Bytes(), &response); err != nil || response.Token == "" || response.Job["state"] != "started" || response.Job["client_version"] != version || response.Job["required_version"] != MinimumSyncerVersion {
				t.Fatal("claim did not return truthful version metadata", err)
			}
			if sessions.job.State != "started" || sessions.job.FailureDetail != nil {
				t.Fatal("supported claim was treated as failure")
			}
			if replay := httpRequest(h, "POST", "/api/v2/sync/claim", string(body), "", "", ""); replay.Code != http.StatusGone {
				t.Fatal("supported claim ticket was replayed", replay.Code)
			}
		})
	}
}

func TestSyncClaimVersionGatePreservesTicketAndAuthenticationBoundaries(t *testing.T) {
	for _, tc := range []struct {
		name, ticket string
		status       int
		change       func(*httpRepo)
	}{
		{"forged ticket", "forged-ticket", http.StatusGone, func(*httpRepo) {}},
		{"revoked login", "ticket1", http.StatusUnauthorized, func(r *httpRepo) { u := r.users["player"]; u.AuthVersion++; r.users["player"] = u }},
		{"setup required", "ticket1", http.StatusPreconditionRequired, func(r *httpRepo) { u := r.users["player"]; u.SetupRequired = true; r.users["player"] = u }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			h, repo, sessions := newHTTPFixture()
			sessions.job.State, sessions.job.AccountID, sessions.job.Identity = "started", "", nil
			tc.change(repo)
			body, _ := json.Marshal(map[string]string{"ticket": tc.ticket, "client_version": "0.10.1"})
			w := httpRequest(h, "POST", "/api/v2/sync/claim", string(body), "", "", "")
			if w.Code != tc.status || strings.Contains(w.Body.String(), "sync_token") || sessions.job.Message != "" {
				t.Fatal("version gate bypassed ticket or account checks", w.Code, sessions.job.Message)
			}
		})
	}
}

func TestSupportedSyncerCanStopForAvailableUpdate(t *testing.T) {
	h, _, sessions := newHTTPFixture()
	sessions.job.State, sessions.job.AccountID, sessions.job.Identity = "started", "", nil
	if w := httpRequest(h, "POST", "/api/v2/sync/claim", `{"ticket":"ticket1","client_version":"0.10.4"}`, "", "", ""); w.Code != http.StatusOK {
		t.Fatal("supported claim failed", w.Code)
	}
	if w := httpRequest(h, "POST", "/api/v2/sync/fail", `{"message":"syncer_update_required","failure_detail":{"stage":"claim_ticket","syncer_version":"0.10.4"}}`, "", "sync1", ""); w.Code != http.StatusOK {
		t.Fatal("supported client could not stop for an available update", w.Code)
	}
	if j := sessions.job; j.State != "failed" || j.Message != "syncer_update_required" || j.ClientVersion != "0.10.4" || j.Uploaded != 0 || j.Identity != nil {
		t.Fatal("update stop altered claim identity or counts")
	}
}
