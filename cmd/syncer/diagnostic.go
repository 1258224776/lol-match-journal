package main

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"time"

	"lol.local/arena/internal/syncer"
)

var launchStage = "start"

// Only fixed stage names and HTTP status codes are retained. Never store a URI,
// ticket, token, source response, account identity, or arbitrary error text.
func launchDiagnostic(stage string, err error) {
	launchStage = stage
	entry := struct {
		At         time.Time `json:"at"`
		Stage      string    `json:"stage"`
		Failed     bool      `json:"failed"`
		HTTPStatus int       `json:"http_status,omitempty"`
	}{At: time.Now().UTC(), Stage: stage, Failed: err != nil}
	var api *syncer.APIError
	if errors.As(err, &api) {
		entry.HTTPStatus = api.Status
	}
	dir, e := os.UserCacheDir()
	if e != nil {
		return
	}
	dir = filepath.Join(dir, "HextechData")
	if os.MkdirAll(dir, 0700) != nil {
		return
	}
	data, e := json.Marshal(entry)
	if e != nil {
		return
	}
	_ = os.WriteFile(filepath.Join(dir, "last-launch.json"), data, 0600)
}
