package backend

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"testing"
)

func TestFullScanRefusesGameAccountSwitch(t *testing.T) {
	h, _, sessions := newHTTPFixture()
	sessions.job.Mode = SyncModeFull
	sessions.job.State = "started"
	sessions.job.AccountID = ""
	sessions.job.Identity = nil
	w := httpRequest(h, "POST", "/api/v2/sync/identity", `{"platform_id":"HN1","puuid":"another-player"}`, "", "sync1", "")
	if w.Code != 200 || sessions.job.State != "failed" || sessions.job.Message != "identity_changed" || sessions.job.AccountID != "" {
		t.Fatal("full scan changed target identity", w.Code, sessions.job.State)
	}
	if sessions.job.Identity == nil || sessions.job.Identity.PUUID != "another-player" || sessions.job.ExpectedIdentity == nil || sessions.job.ExpectedIdentity.PUUID != "player-a" || sessions.job.AccountChangeConfirmed {
		t.Fatal("failed full scan lost the current and expected identity or confirmed a switch")
	}
	if w = httpRequest(h, "POST", "/api/v2/sync/job1/confirm", `{}`, "browser1", "", "csrf1"); w.Code != 409 {
		t.Fatal("failed full scan allowed account switch confirmation", w.Code)
	}
}

func TestRedisFullScanModePersistsAndCannotChange(t *testing.T) {
	s, _, ctx := integrationSessions(t)
	ticket, err := s.CreateTicket(ctx, "mode-user", "mode-account", 2400, 1, SyncModeFull)
	if err != nil {
		t.Fatal(err)
	}
	_, job, err := s.ClaimTicket(ctx, ticket.Ticket)
	if err != nil || job.Mode != SyncModeFull {
		t.Fatal("claim lost full mode", err, job.Mode)
	}
	job.RequiredVersion, job.ClientVersion = MinimumFullSyncerVersion, MinimumFullSyncerVersion
	if err = s.UpdateJob(ctx, job, job.Version); err != nil {
		t.Fatal("version handshake", err)
	}
	job, err = s.Job(ctx, "mode-user", job.ID)
	if err != nil || job.Mode != SyncModeFull {
		t.Fatal("persisted mode", err)
	}
	for _, mode := range []string{"", SyncModeIncremental, "erase"} {
		changed := job
		changed.Mode = mode
		changed.State = "failed"
		changed.Message = "cancelled"
		if err = s.UpdateJob(ctx, changed, changed.Version); !errors.Is(err, ErrInvalid) {
			t.Fatal("mode mutated after ticket", mode, err)
		}
	}
	if _, err = s.Job(ctx, "other-user", job.ID); !errors.Is(err, ErrNotFound) {
		t.Fatal("full job crossed account boundary", err)
	}
	if _, err = s.CreateTicket(context.Background(), "mode-user", "", 2400, 1, SyncModeFull); !errors.Is(err, ErrInvalid) {
		t.Fatal("unscoped full ticket", err)
	}
}

func TestSyncTicketModeDefaultsAndValidation(t *testing.T) {
	for _, tc := range []struct {
		mode, account string
		status        int
	}{
		{"", "account1", 201}, {"incremental", "", 201}, {"full", "account1", 201},
		{"full", "", 400}, {"FULL", "account1", 400}, {"erase", "account1", 400}, {"full", "foreign", 404},
	} {
		t.Run(tc.mode+"/"+tc.account, func(t *testing.T) {
			h, _, _ := newHTTPFixture()
			body, _ := json.Marshal(map[string]any{"account_id": tc.account, "queue_id": 2400, "mode": tc.mode})
			w := httpRequest(h, "POST", "/api/v2/sync/tickets", string(body), "browser1", "", "csrf1")
			if w.Code != tc.status {
				t.Fatalf("ticket status=%d want=%d", w.Code, tc.status)
			}
			if tc.status == 201 {
				var job map[string]any
				read := httpRequest(h, "GET", "/api/v2/sync/job1", "", "browser1", "", "")
				if json.Unmarshal(read.Body.Bytes(), &job) != nil {
					t.Fatal("job unreadable")
				}
				want := tc.mode
				if want == "" {
					want = "incremental"
				}
				if job["mode"] != want {
					t.Fatal("ticket lost requested scan mode", job["mode"])
				}
			}
		})
	}
}

func TestFullScanModeRequiresNewSyncerBeforeToken(t *testing.T) {
	for _, tc := range []struct {
		mode, version, required string
		status                  int
	}{
		{"incremental", "0.10.4", "0.10.4", 200}, {"full", "0.10.4", "0.10.5", 426}, {"full", "0.10.5", "0.10.5", 200},
	} {
		t.Run(tc.mode+tc.version, func(t *testing.T) {
			h, _, sessions := newHTTPFixture()
			sessions.job.State, sessions.job.AccountID, sessions.job.Identity = "started", "", nil
			body, _ := json.Marshal(map[string]any{"account_id": "account1", "queue_id": 2400, "mode": tc.mode})
			if w := httpRequest(h, "POST", "/api/v2/sync/tickets", string(body), "browser1", "", "csrf1"); w.Code != 201 {
				t.Fatal("ticket", w.Code)
			}
			claim, _ := json.Marshal(map[string]string{"ticket": "ticket1", "client_version": tc.version})
			w := httpRequest(h, "POST", "/api/v2/sync/claim", string(claim), "", "", "")
			if w.Code != tc.status {
				t.Fatal("mode gate", w.Code, tc.status)
			}
			var response map[string]any
			if json.Unmarshal(w.Body.Bytes(), &response) != nil {
				t.Fatal("bad claim response")
			}
			if tc.status == http.StatusUpgradeRequired && (response["sync_token"] != nil || response["required_version"] != tc.required || sessions.job.State != "failed") {
				t.Fatal("old full client gained token or missing upgrade receipt")
			}
			if sessions.job.RequiredVersion != tc.required {
				t.Fatal("wrong mode-specific minimum", sessions.job.RequiredVersion)
			}
		})
	}
}

func TestFullScanTicketKeepsAuthenticationAndCSRF(t *testing.T) {
	for _, tc := range []struct {
		cookie, csrf string
		status       int
	}{{"", "", 401}, {"browser1", "", 403}, {"browser1", "wrong", 403}} {
		h, _, _ := newHTTPFixture()
		w := httpRequest(h, "POST", "/api/v2/sync/tickets", `{"account_id":"account1","queue_id":2400,"mode":"full"}`, tc.cookie, "", tc.csrf)
		if w.Code != tc.status {
			t.Fatal("full mode bypassed existing protection", w.Code, tc.status)
		}
	}
}
