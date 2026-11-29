package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"lol.local/arena/internal/backend"
	"lol.local/arena/internal/gameclient"
	"lol.local/arena/internal/syncer"
)

func TestFailureDetailKeepsTypedSourceLocationThroughWrapping(t *testing.T) {
	err := fmt.Errorf("raw-secret wrapper: %w", &gameclient.SourceError{Field: "challenges.killParticipation", Rule: "range", PageStart: 400, Row: 3})
	detail := failureDetail("sync_history", err)
	if detail.Stage != "sync_history" || detail.SyncerVersion != version || detail.Field != "challenges.killParticipation" || detail.Rule != "range" || detail.PageStart != 400 || detail.Row != 3 {
		t.Fatalf("typed source diagnosis lost: %+v", detail)
	}
	encoded, _ := json.Marshal(detail)
	if strings.Contains(string(encoded), "raw-secret") || detail.Validate() != nil {
		t.Fatal("arbitrary error text reached failure detail")
	}
	if failureCode(err) != "invalid_data" {
		t.Fatal("typed source error changed its safe failure code")
	}
}

func TestFailureDetailDropsAllUnreviewedInput(t *testing.T) {
	oldVersion := version
	version = "secret-build-token"
	t.Cleanup(func() { version = oldVersion })
	for _, err := range []error{
		errors.New("source={secret-account:secret-token}"),
		&gameclient.SourceError{Field: "secret-account", Rule: "type", PageStart: 40, Row: 1},
		&gameclient.SourceError{Field: "kills", Rule: "secret-token"},
		&gameclient.SourceError{Field: "kills", Rule: "range", PageStart: 1000001},
		&gameclient.SourceError{Field: "kills", Rule: "range", Row: 200},
		&syncer.APIError{Status: 1000},
	} {
		detail := failureDetail("secret-stage-token", err)
		encoded, _ := json.Marshal(detail)
		if detail.Validate() != nil || detail.Field != "" || detail.HTTPStatus != 0 || strings.Contains(string(encoded), "secret") {
			t.Fatal("unreviewed text/numbers reached diagnostic", string(encoded))
		}
	}
}

func TestFailureDetailKeepsHTTPStatusWithoutErrorText(t *testing.T) {
	err := fmt.Errorf("secret-token wrapper: %w", &syncer.APIError{Status: 422})
	detail := failureDetail("sync_history", err)
	if detail.HTTPStatus != 422 || detail.Field != "" || detail.Rule != "" {
		t.Fatal("HTTP-only diagnostic changed", detail)
	}
}

func TestLaunchDiagnosticFileContainsOnlyReviewedFields(t *testing.T) {
	cache := t.TempDir()
	t.Setenv("LOCALAPPDATA", cache)
	t.Setenv("XDG_CACHE_HOME", cache)
	previousStage := launchStage
	t.Cleanup(func() { launchStage = previousStage })
	err := fmt.Errorf("secret-token and account-id: %w", &gameclient.SourceError{Field: "kills", Rule: "integer", PageStart: 200, Row: 2})
	launchDiagnostic("sync_history", err)
	path := filepath.Join(cache, "HextechData", "last-launch.json")
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(data), "secret-token") || strings.Contains(string(data), "account-id") {
		t.Fatal("local diagnostic retained error text")
	}
	var detail backend.SyncFailureDetail
	if err := json.Unmarshal(data, &detail); err != nil || detail.Stage != "sync_history" || detail.SyncerVersion != version || detail.Field != "kills" || detail.Rule != "integer" || detail.PageStart != 200 || detail.Row != 2 {
		t.Fatal("local diagnostic missing reviewed location", string(data), err)
	}
	launchDiagnostic("secret-stage-token", errors.New("secret-error-token"))
	data, err = os.ReadFile(path)
	if err != nil || strings.Contains(string(data), "secret") || launchStage != "start" {
		t.Fatal("unreviewed local stage was retained", string(data), err)
	}
}
