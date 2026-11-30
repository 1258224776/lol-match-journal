package main

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"time"

	"lol.local/arena/internal/backend"
	"lol.local/arena/internal/gameclient"
	"lol.local/arena/internal/syncer"
)

var launchStage = "start"

// failureDetail retains only validated metadata from typed errors. Wrappers,
// source values and raw error text never become diagnostics, including locally.
func failureDetail(stage string, err error) *backend.SyncFailureDetail {
	detail := &backend.SyncFailureDetail{Stage: stage}
	if detail.Validate() != nil {
		detail.Stage = "start"
	}
	detail.SyncerVersion = version
	if detail.Validate() != nil {
		detail.SyncerVersion = ""
	}
	var source *gameclient.SourceError
	var api *syncer.APIError
	candidate := *detail
	if errors.As(err, &source) && source != nil {
		candidate.Field, candidate.Rule = source.Field, source.Rule
		candidate.PageStart, candidate.Row = source.PageStart, source.Row
	} else if errors.As(err, &api) && api != nil {
		candidate.HTTPStatus = api.Status
	}
	if candidate.Validate() == nil {
		return &candidate
	}
	return detail
}

// Never store a URI, ticket, token, source response, account identity, or
// arbitrary error text. Local and website diagnostics share the same schema.
func launchDiagnostic(stage string, err error) {
	detail := failureDetail(stage, err)
	launchStage = detail.Stage
	entry := struct {
		At     time.Time `json:"at"`
		Failed bool      `json:"failed"`
		*backend.SyncFailureDetail
	}{At: time.Now().UTC(), Failed: err != nil, SyncFailureDetail: detail}
	writeDiagnostic("last-launch.json", entry)
}

func writeDiagnostic(name string, entry any) {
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
	_ = os.WriteFile(filepath.Join(dir, name), data, 0600)
}
