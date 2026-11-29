package backend

import (
	"net/http"
	"time"
)

// Brief login bursts queue without increasing simultaneous password work.
// Queue capacity, deadline and the existing per-IP/account limits bound cost.
func (h *httpHandler) acquireLoginHash(w http.ResponseWriter, r *http.Request) bool {
	if r.Context().Err() != nil {
		httpFail(w, http.StatusRequestTimeout, "login request cancelled")
		return false
	}
	select {
	case h.hashSlots <- struct{}{}:
		return true
	default:
	}
	select {
	case h.loginWaiters <- struct{}{}:
		defer func() { <-h.loginWaiters }()
	default:
		w.Header().Set("Retry-After", "1")
		httpFail(w, 429, "authentication busy")
		return false
	}
	timer := time.NewTimer(8 * time.Second)
	defer timer.Stop()
	select {
	case h.hashSlots <- struct{}{}:
		return true
	case <-r.Context().Done():
		httpFail(w, http.StatusRequestTimeout, "login request cancelled")
	case <-timer.C:
		w.Header().Set("Retry-After", "1")
		httpFail(w, 429, "authentication busy")
	}
	return false
}
