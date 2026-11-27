package backend

import "net/http"

func validStopReason(s string) bool {
	switch s {
	case "", "empty_page", "caught_up", "page_limit", "time_budget", "repeated_page", "partial":
		return true
	}
	return false
}
func validFailureCode(s string) bool {
	switch s {
	case "game_unavailable", "identity_changed", "game_in_progress", "binding_timeout", "network_error", "unsupported_platform", "invalid_data", "conflict", "cancelled", "internal_error", "account_bound_elsewhere":
		return true
	}
	return false
}

func (h *httpHandler) progress(w http.ResponseWriter, r *http.Request, j SyncJob) {
	var b struct {
		Scanned int `json:"scanned"`
		Pages   int `json:"pages"`
		Skipped int `json:"skipped"`
	}
	if !decodeHTTP(w, r, &b, 4096) {
		return
	}
	if b.Scanned < j.Scanned || b.Pages < j.Pages || b.Skipped < j.Skipped || b.Scanned > 100000 || b.Pages > 10000 || b.Skipped > b.Scanned || b.Scanned < 0 || b.Pages < 0 || b.Skipped < 0 {
		httpFail(w, 400, "invalid progress counters")
		return
	}
	j.Scanned, j.Pages, j.Skipped = b.Scanned, b.Pages, b.Skipped
	h.updateAndRespond(w, r, j)
}
func (h *httpHandler) failSync(w http.ResponseWriter, r *http.Request, j SyncJob) {
	var b struct {
		Message string `json:"message"`
	}
	if !decodeHTTP(w, r, &b, 4096) {
		return
	}
	if !validFailureCode(b.Message) {
		httpFail(w, 400, "invalid failure code")
		return
	}
	j.State = "failed"
	j.Message = b.Message
	h.updateAndRespond(w, r, j)
}
