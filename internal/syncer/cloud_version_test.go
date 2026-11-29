package syncer

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestClaimUpgradeResponseStopsBeforeTokenAndHasSpecificFailureCode(t *testing.T) {
	calls := 0
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		w.WriteHeader(http.StatusUpgradeRequired)
		fmt.Fprint(w, `{"error":"syncer_update_required","untrusted":"secret-value"}`)
	}))
	defer s.Close()
	c := &Cloud{base: s.URL, client: s.Client()}
	_, err := c.Claim(context.Background(), strings.Repeat("t", 43))
	var api *APIError
	if !errors.As(err, &api) || api.FailureCode() != "syncer_update_required" || !strings.Contains(err.Error(), "更新") {
		t.Fatal("upgrade response lost its actionable failure code", err)
	}
	if c.token != "" || c.ready || calls != 1 || strings.Contains(err.Error(), "secret-value") {
		t.Fatal("rejected claim installed token, retried, or leaked response text")
	}
}

func TestClaimVersionSendsActualBuildAndAcceptsOnlySuccessToken(t *testing.T) {
	for _, version := range []string{"0.10.1", "0.10.3", "1.0.0"} {
		t.Run(version, func(t *testing.T) {
			s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				var body map[string]string
				if r.URL.Path != "/api/v2/sync/claim" || json.NewDecoder(r.Body).Decode(&body) != nil || body["client_version"] != version || body["ticket"] != strings.Repeat("t", 43) {
					t.Error("claim did not carry actual build version")
				}
				if version == "0.10.1" {
					w.WriteHeader(http.StatusUpgradeRequired)
					fmt.Fprint(w, `{"error":"syncer_update_required"}`)
					return
				}
				json.NewEncoder(w).Encode(map[string]any{"sync_token": strings.Repeat("s", 43), "job": map[string]any{"id": strings.Repeat("j", 43), "queue_id": 2400, "state": "started", "client_version": version, "required_version": "0.10.3"}})
			}))
			defer s.Close()
			c := &Cloud{base: s.URL, client: s.Client()}
			job, err := c.ClaimVersion(context.Background(), strings.Repeat("t", 43), version)
			if version == "0.10.1" {
				if err == nil || c.token != "" {
					t.Fatal("obsolete release received usable token")
				}
			} else if err != nil || c.token == "" || job.ClientVersion != version || job.RequiredVersion != "0.10.3" {
				t.Fatal("supported claim lost release metadata", err)
			}
		})
	}
}
