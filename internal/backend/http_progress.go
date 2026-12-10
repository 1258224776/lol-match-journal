package backend

import (
	"errors"
	"math"
	"net/http"
	"time"
)

func validStopReason(s string) bool {
	switch s {
	case "", "empty_page", "caught_up", "page_limit", "time_budget", "repeated_page", "partial":
		return true
	}
	return false
}
func validFailureCode(s string) bool {
	switch s {
	case "game_unavailable", "identity_changed", "game_in_progress", "binding_timeout", "network_error", "unsupported_platform", "invalid_data", "conflict", "cancelled", "internal_error", "account_bound_elsewhere", "server_busy", "rate_limited", "auth_expired", "syncer_update_required":
		return true
	}
	return false
}

func validSyncPhase(phase string) bool {
	switch phase {
	case "", "estimating", "reading", "uploading", "retry_network", "retry_rate", "retry_busy", "finalizing":
		return true
	}
	return false
}

func validSyncWork(work *SyncWorkProgress) bool {
	if work == nil {
		return true
	}
	return work.EstimatedTotal >= 0 && work.EstimatedTotal <= 100000 &&
		work.Covered >= 0 && work.Covered <= 100000 &&
		work.PageTotal >= 0 && work.PageTotal <= 200 && work.PageDone >= 0 && work.PageDone <= work.PageTotal &&
		!math.IsNaN(work.Rate) && !math.IsInf(work.Rate, 0) && work.Rate >= 0 && work.Rate <= 100000 &&
		work.ETASeconds >= 0 && work.ETASeconds <= 14400 &&
		(work.EstimateKind == "" || work.EstimateKind == "source_boundary")
}

func (h *httpHandler) progress(w http.ResponseWriter, r *http.Request, j SyncJob) {
	var b struct {
		Scanned *int              `json:"scanned"`
		Pages   *int              `json:"pages"`
		Skipped *int              `json:"skipped"`
		Phase   string            `json:"phase"`
		Work    *SyncWorkProgress `json:"work"`
	}
	if !decodeHTTP(w, r, &b, 4096) {
		return
	}
	counts := b.Scanned != nil && b.Pages != nil && b.Skipped != nil
	if !validSyncPhase(b.Phase) || !validSyncWork(b.Work) || (!counts && (b.Scanned != nil || b.Pages != nil || b.Skipped != nil || (b.Phase == "" && b.Work == nil))) {
		httpFail(w, 400, "invalid progress receipt")
		return
	}
	// Phase/work telemetry may overlap a batch receipt. Merge against the current
	// version so it can never overwrite acknowledged counters or a terminal state.
	for attempt := 0; attempt < 8; attempt++ {
		current, e := h.sessions.SyncSession(r.Context(), bearer(r))
		if e != nil {
			httpError(w, e)
			return
		}
		if current.State != "ready" || current.AccountID != j.AccountID {
			httpFail(w, 409, "sync is not ready")
			return
		}
		if counts {
			if *b.Scanned < current.Scanned || *b.Pages < current.Pages || *b.Skipped < current.Skipped || *b.Scanned > 100000 || *b.Pages > 10000 || *b.Skipped > *b.Scanned || *b.Scanned < 0 || *b.Pages < 0 || *b.Skipped < 0 {
				httpFail(w, 400, "invalid progress counters")
				return
			}
			// A committed batch whose reply was lost comes back "duplicate" on
			// retry. Its games already count in the server's uploaded total.
			// A delayed page receipt may race ahead-of-page upload counters.
			skipped := max(current.Skipped, min(*b.Skipped, *b.Scanned-current.Uploaded))
			if current.Scanned != *b.Scanned || current.Pages != *b.Pages || current.Skipped != skipped {
				current.ProgressAt = max(current.ProgressAt, time.Now().UnixMilli())
			}
			current.Scanned, current.Pages, current.Skipped = *b.Scanned, *b.Pages, skipped
		}
		if b.Phase != "" {
			current.Phase, current.PhaseAt = b.Phase, time.Now().UnixMilli()
		}
		if b.Work != nil {
			work := *b.Work
			current.Work = &work
			current.WorkAt = max(current.WorkAt, time.Now().UnixMilli())
		}
		current.observeTimings(r)
		e = h.sessions.UpdateJob(r.Context(), current, current.Version)
		if errors.Is(e, ErrConflict) && attempt < 7 {
			select {
			case <-r.Context().Done():
				httpError(w, r.Context().Err())
				return
			case <-time.After(5 * time.Millisecond):
			}
			continue
		}
		if e != nil {
			httpError(w, e)
			return
		}
		result, e := h.sessions.Job(r.Context(), current.UserID, current.ID)
		httpRespond(w, result, e)
		return
	}
}
func (h *httpHandler) failSync(w http.ResponseWriter, r *http.Request, j SyncJob) {
	var b struct {
		Message       string             `json:"message"`
		FailureDetail *SyncFailureDetail `json:"failure_detail"`
	}
	if !decodeHTTP(w, r, &b, 4096) {
		return
	}
	if !validFailureCode(b.Message) {
		httpFail(w, 400, "invalid failure code")
		return
	}
	if b.FailureDetail.Validate() != nil {
		httpFail(w, 400, "invalid failure detail")
		return
	}
	// A cancelled in-flight upload can still receive its DB commit receipt.
	// Preserve that count when recording the first terminal state.
	for attempt := 0; ; attempt++ {
		switch j.State {
		case "failed":
			if j.Message == b.Message {
				httpJSON(w, http.StatusOK, j)
			} else {
				httpFail(w, http.StatusConflict, "sync has already failed")
			}
			return
		case "completed":
			httpFail(w, http.StatusConflict, "sync has already completed")
			return
		}
		j.State, j.Message, j.FailureDetail = "failed", b.Message, b.FailureDetail
		j.observeTimings(r)
		err := h.sessions.UpdateJob(r.Context(), j, j.Version)
		if err == nil {
			if j.AccountID != "" {
				h.analysisCache.invalidate(j.UserID, j.AccountID)
			}
			result, readErr := h.sessions.Job(r.Context(), j.UserID, j.ID)
			httpRespond(w, result, readErr)
			return
		}
		if !errors.Is(err, ErrConflict) || attempt >= 5 {
			httpError(w, err)
			return
		}
		select {
		case <-r.Context().Done():
			httpError(w, r.Context().Err())
			return
		case <-time.After(5 * time.Millisecond):
		}
		j, err = h.sessions.SyncReceipt(r.Context(), bearer(r))
		if err != nil {
			httpError(w, err)
			return
		}
	}
}
