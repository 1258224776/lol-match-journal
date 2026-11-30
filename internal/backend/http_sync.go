package backend

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"time"
)

func sameIdentity(a, b Identity) bool { return a.PlatformID == b.PlatformID && a.PUUID == b.PUUID }
func validIdentityHTTP(i Identity) bool {
	return httpPlatformPattern.MatchString(i.PlatformID) && httpIdentityPattern.MatchString(i.PUUID) && len(i.GameName) <= 128 && len(i.TagLine) <= 32
}

func (h *httpHandler) ticket(w http.ResponseWriter, r *http.Request, s BrowserSession) {
	var b struct {
		AccountID string `json:"account_id,omitempty"`
		QueueID   int    `json:"queue_id"`
		Mode      string `json:"mode,omitempty"`
	}
	if !decodeHTTP(w, r, &b, 4096) {
		return
	}
	if !SupportedQueue(b.QueueID) || len(b.AccountID) > 64 || !ValidSyncMode(b.Mode) || (b.Mode == SyncModeFull && b.AccountID == "") {
		httpFail(w, 400, "supported queue_id required")
		return
	}
	if b.AccountID != "" {
		if _, e := h.repo.Account(r.Context(), s.UserID, b.AccountID); e != nil {
			httpError(w, e)
			return
		}
	}
	if !h.rate(w, r, "tickets:"+s.UserID, 10, time.Minute) {
		return
	}
	result, e := h.sessions.CreateTicket(r.Context(), s.UserID, b.AccountID, b.QueueID, s.AuthVersion, normalizeSyncMode(b.Mode))
	if e != nil {
		httpError(w, e)
		return
	}
	httpJSON(w, 201, result)
}
func (h *httpHandler) claim(w http.ResponseWriter, r *http.Request) {
	var b struct {
		Ticket        string `json:"ticket"`
		ClientVersion string `json:"client_version,omitempty"`
	}
	if !decodeHTTP(w, r, &b, 4096) {
		return
	}
	if b.Ticket == "" || len(b.Ticket) > 256 {
		httpFail(w, 400, "invalid ticket")
		return
	}
	token, job, e := h.sessions.ClaimTicket(r.Context(), b.Ticket)
	if e != nil {
		httpError(w, e)
		return
	}
	if u, ok := h.authenticatedUser(w, r, job.UserID, job.AuthVersion); !ok || !h.setupAllowed(w, r, u) {
		return
	}
	// Redeem and authenticate first: an upgrade receipt must belong to a real,
	// one-use launch ticket. Rejected clients never receive the bearer token.
	job.RequiredVersion = requiredSyncerVersion(job.Mode)
	if validSyncerReleaseVersion(b.ClientVersion) {
		job.ClientVersion = b.ClientVersion
	}
	if !supportedSyncerVersionForMode(b.ClientVersion, job.Mode) {
		job.State, job.Message = "failed", "syncer_update_required"
		job.FailureDetail = &SyncFailureDetail{Stage: "claim_ticket", SyncerVersion: job.ClientVersion}
	}
	if e = h.sessions.UpdateJob(r.Context(), job, job.Version); e != nil {
		httpError(w, e)
		return
	}
	job.Version++
	if job.State == "failed" {
		httpJSON(w, http.StatusUpgradeRequired, map[string]string{"error": "syncer_update_required", "required_version": job.RequiredVersion})
		return
	}
	httpJSON(w, 200, map[string]any{"sync_token": token, "job": job})
}
func (h *httpHandler) identity(w http.ResponseWriter, r *http.Request, j SyncJob) {
	if j.State != "started" && j.State != "needs_binding" {
		httpFail(w, 409, "identity already locked")
		return
	}
	var id Identity
	if !decodeHTTP(w, r, &id, 4096) {
		return
	}
	if !validIdentityHTTP(id) {
		httpFail(w, 400, "invalid game identity")
		return
	}
	if j.Identity != nil && !sameIdentity(*j.Identity, id) {
		httpFail(w, 409, "sync identity cannot change")
		return
	}
	if j.State == "needs_binding" && j.Identity != nil {
		// Retrying the same declaration must not rewrite an awaiting-confirmation job.
		httpJSON(w, http.StatusOK, j)
		return
	}
	if j.ExpectedAccountID != "" {
		a, e := h.repo.Account(r.Context(), j.UserID, j.ExpectedAccountID)
		if e != nil {
			httpError(w, e)
			return
		}
		j.ExpectedIdentity = &a.Identity
		j.AccountMismatch = !sameIdentity(a.Identity, id)
		if j.Mode == SyncModeFull && j.AccountMismatch {
			j.Identity = &id
			j.State, j.Message = "failed", "identity_changed"
			h.updateAndRespond(w, r, j)
			return
		}
	}
	a, e := h.repo.FindAccount(r.Context(), j.UserID, id)
	if e != nil && !errors.Is(e, ErrNotFound) {
		httpError(w, e)
		return
	}
	j.Identity = &id
	if errors.Is(e, ErrNotFound) {
		bound, err := h.repo.GameAccountBound(r.Context(), id)
		if err != nil {
			httpError(w, err)
			return
		}
		if bound {
			j.State, j.BindingStatus, j.Message, j.AccountID = "failed", "bound_elsewhere", "account_bound_elsewhere", ""
			h.updateAndRespond(w, r, j)
			return
		}
		j.State = "needs_binding"
		j.AccountID = ""
		j.BindingStatus = "unbound"
	} else {
		j.BindingStatus = "bound_here"
		if j.AccountMismatch {
			j.State, j.AccountID = "needs_binding", ""
		} else {
			j.State, j.AccountID = "ready", a.ID
		}
	}
	h.updateAndRespond(w, r, j)
}
func (h *httpHandler) confirm(w http.ResponseWriter, r *http.Request, s BrowserSession) {
	var b struct{}
	if !decodeHTTP(w, r, &b, 4096) {
		return
	}
	j, e := h.sessions.Job(r.Context(), s.UserID, r.PathValue("id"))
	if e != nil {
		httpError(w, e)
		return
	}
	if j.AuthVersion != s.AuthVersion {
		httpFail(w, 401, "login required")
		return
	}
	if !time.Now().Before(j.ExpiresAt) {
		httpFail(w, 410, "sync session expired")
		return
	}
	if j.Mode == SyncModeFull || j.State != "needs_binding" || j.Identity == nil || (j.ExpectedAccountID != "" && (!j.AccountMismatch || j.ExpectedIdentity == nil)) {
		httpFail(w, 409, "sync does not need a new binding")
		return
	}
	var a Account
	if j.BindingStatus == "bound_here" {
		a, e = h.repo.FindAccount(r.Context(), s.UserID, *j.Identity)
	} else {
		a, e = h.repo.BindAccount(r.Context(), s.UserID, *j.Identity)
	}
	if e != nil {
		if errors.Is(e, ErrConflict) {
			j.State, j.BindingStatus, j.Message = "failed", "bound_elsewhere", "account_bound_elsewhere"
			h.updateAndRespond(w, r, j)
			return
		}
		httpError(w, e)
		return
	}
	if !sameIdentity(a.Identity, *j.Identity) {
		httpFail(w, 409, "confirmed identity mismatch")
		return
	}
	j.AccountID = a.ID
	j.BindingStatus = "bound_here"
	j.AccountChangeConfirmed = j.AccountMismatch
	j.State = "ready"
	h.updateAndRespond(w, r, j)
}
func (h *httpHandler) updateAndRespond(w http.ResponseWriter, r *http.Request, j SyncJob) {
	if e := h.sessions.UpdateJob(r.Context(), j, j.Version); e != nil {
		httpError(w, e)
		return
	}
	if (j.State == "completed" || j.State == "failed") && j.AccountID != "" {
		h.analysisCache.invalidate(j.UserID, j.AccountID)
	}
	current, e := h.sessions.Job(r.Context(), j.UserID, j.ID)
	if e == nil && current.State == "completed" {
		h.recordActivity(r.Context(), j.UserID, j.AuthVersion, "sync")
	}
	httpRespond(w, current, e)
}
func (h *httpHandler) diff(w http.ResponseWriter, r *http.Request, j SyncJob) {
	var b struct {
		GameIDs []string `json:"game_ids"`
	}
	if !decodeHTTP(w, r, &b, 32*1024) {
		return
	}
	if len(b.GameIDs) == 0 || len(b.GameIDs) > 200 {
		httpFail(w, 400, "game_ids requires 1..200 entries")
		return
	}
	seen := map[string]bool{}
	for _, id := range b.GameIDs {
		if !httpRawGamePattern.MatchString(id) || seen[id] {
			httpFail(w, 400, "game_ids must be unique positive integer strings")
			return
		}
		seen[id] = true
	}
	items, e := h.repo.Diff(r.Context(), j.UserID, j.AccountID, j.QueueID, b.GameIDs)
	httpRespond(w, map[string]any{"missing": items}, e)
}
func (h *httpHandler) batch(w http.ResponseWriter, r *http.Request, j SyncJob) {
	// Admit before decoding: dozens of full settlement batches otherwise keep
	// large JSON graphs alive together and exhaust the small Go memory budget.
	if !h.acquireUpload(w, r) {
		return
	}
	defer func() { <-h.uploadSlots }()
	var b struct {
		Matches []MatchUpload `json:"matches"`
	}
	if !decodeSyncBatch(w, r, &b) {
		return
	}
	if len(b.Matches) == 0 || len(b.Matches) > 10 {
		httpFail(w, 400, "batch requires 1..10 matches")
		return
	}
	seen := map[string]bool{}
	for index := range b.Matches {
		u := &b.Matches[index]
		if u.PlatformID != j.Identity.PlatformID || u.CollectorPUUID != j.Identity.PUUID || u.QueueID != j.QueueID {
			httpFail(w, 400, "match does not belong to sync identity and queue")
			return
		}
		if e := u.Normalize(); e != nil {
			httpFail(w, 400, "invalid normalized match")
			return
		}
		if seen[u.GameID()] {
			httpFail(w, 400, "duplicate game in batch")
			return
		}
		seen[u.GameID()] = true
	}
	type item struct {
		GameID string        `json:"game_id"`
		Status string        `json:"status"`
		Result *IngestResult `json:"result,omitempty"`
	}
	results := make([]item, 0, len(b.Matches))
	uploaded := 0
	remaining := b.Matches
	if bulk, ok := h.repo.(interface {
		ingestFreshBatch(context.Context, string, string, []MatchUpload) ([]IngestResult, bool, error)
	}); ok {
		fresh, used, err := bulk.ingestFreshBatch(r.Context(), j.UserID, j.AccountID, b.Matches)
		if err != nil {
			httpError(w, err)
			return
		}
		if used {
			for i := range fresh {
				results = append(results, item{GameID: fresh[i].GameID, Status: "stored", Result: &fresh[i]})
			}
			uploaded = len(fresh)
			remaining = nil
		}
	}
	var ingestErr error
	for _, u := range remaining {
		result, e := h.repo.Ingest(r.Context(), j.UserID, j.AccountID, u)
		if errors.Is(e, ErrConflict) {
			results = append(results, item{GameID: u.GameID(), Status: "conflict"})
			continue
		}
		if e != nil {
			// Earlier fallback ingests have already committed. Preserve their
			// receipt before reporting the failed remainder of this batch.
			ingestErr = e
			break
		}
		status := "stored"
		if result.Duplicate {
			status = "duplicate"
		} else {
			uploaded++
		}
		results = append(results, item{GameID: u.GameID(), Status: status, Result: &result})
	}
	if uploaded > 0 {
		for attempt := 0; attempt < 3; attempt++ {
			current, e := h.sessions.SyncSession(r.Context(), bearer(r))
			if e != nil {
				httpError(w, e)
				return
			}
			if current.State != "ready" || current.AccountID != j.AccountID {
				httpFail(w, 409, "sync state changed; uploaded matches remain idempotent")
				return
			}
			current.Uploaded += uploaded
			current.ProgressAt = time.Now().UnixMilli()
			e = h.sessions.UpdateJob(r.Context(), current, current.Version)
			if e == nil {
				break
			}
			if !errors.Is(e, ErrConflict) || attempt == 2 {
				httpError(w, e)
				return
			}
		}
	}
	if ingestErr != nil {
		httpError(w, ingestErr)
		return
	}
	httpJSON(w, 200, map[string]any{"results": results})
}
func (h *httpHandler) complete(w http.ResponseWriter, r *http.Request, j SyncJob) {
	var b struct {
		StopReason string `json:"stop_reason"`
	}
	if !decodeHTTP(w, r, &b, 4096) {
		return
	}
	if !validStopReason(b.StopReason) {
		httpFail(w, 400, "invalid completion reason")
		return
	}
	j.State = "completed"
	j.StopReason = b.StopReason
	h.updateAndRespond(w, r, j)
}

func (h *httpHandler) readFilter(w http.ResponseWriter, r *http.Request, s BrowserSession) (MatchFilter, bool) {
	q := r.URL.Query()
	f := MatchFilter{UserID: s.UserID, AccountID: q.Get("account_id"), QueueID: 2400, Patch: q.Get("patch"), Cursor: q.Get("cursor"), Limit: 20}
	if f.AccountID == "" || len(f.AccountID) > 64 || len(f.Cursor) > 1024 || (f.Patch != "" && f.Patch != "unknown" && !httpPatchPattern.MatchString(f.Patch)) {
		httpFail(w, 400, "valid account_id and filters required")
		return f, false
	}
	if x := q.Get("queue_id"); x != "" {
		v, e := strconv.Atoi(x)
		if e != nil || !SupportedQueue(v) {
			httpFail(w, 400, "unsupported queue_id")
			return f, false
		}
		f.QueueID = v
	}
	if x := q.Get("limit"); x != "" {
		v, e := strconv.Atoi(x)
		if e != nil || v < 1 || v > 50 {
			httpFail(w, 400, "limit must be 1..50")
			return f, false
		}
		f.Limit = v
	}
	if _, e := h.repo.Account(r.Context(), s.UserID, f.AccountID); e != nil {
		httpError(w, e)
		return f, false
	}
	return f, true
}
func (h *httpHandler) matches(w http.ResponseWriter, r *http.Request, s BrowserSession) {
	f, ok := h.readFilter(w, r, s)
	if !ok {
		return
	}
	q := r.URL.Query()
	if ids, supplied := q["champion_id"]; supplied {
		v, e := strconv.Atoi(q.Get("champion_id"))
		if e != nil || len(ids) != 1 || v < 1 || v > 1000000 {
			httpFail(w, 400, "invalid champion_id")
			return
		}
		f.ChampionID = v
	}
	v, e := h.repo.ListMatches(r.Context(), f)
	httpRespond(w, v, e)
}
func (h *httpHandler) profile(w http.ResponseWriter, r *http.Request, s BrowserSession) {
	f, ok := h.readFilter(w, r, s)
	if !ok {
		return
	}
	h.analysis(w, r, analysisCacheKey{Filter: f, Endpoint: "profile"}, func(ctx context.Context) (json.RawMessage, error) {
		return h.repo.Profile(ctx, f)
	})
}
func (h *httpHandler) patches(w http.ResponseWriter, r *http.Request, s BrowserSession) {
	f, ok := h.readFilter(w, r, s)
	if !ok {
		return
	}
	v, e := h.repo.Patches(r.Context(), s.UserID, f.AccountID, f.QueueID)
	httpRespond(w, map[string]any{"items": v}, e)
}
