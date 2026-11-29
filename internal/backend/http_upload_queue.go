package backend

import (
	"net/http"
	"time"
)

// Waiters retain only their unread request body. Nginx streams the bounded body;
// Go does not allocate its decoded graph until a slot is available. A bounded
// wait leaves time within the request deadline for decoding and database work.
func (h *httpHandler) acquireUpload(w http.ResponseWriter, r *http.Request) bool {
	if r.Context().Err() != nil {
		httpFail(w, 408, "upload request cancelled")
		return false
	}
	select {
	case h.uploadSlots <- struct{}{}:
		return true
	default:
	}
	busy := func() { w.Header().Set("Retry-After", "2"); httpFail(w, 503, "upload queue busy; retry this batch") }
	select {
	case h.uploadWaiters <- struct{}{}:
		defer func() { <-h.uploadWaiters }()
	default:
		busy()
		return false
	}
	timer := time.NewTimer(50 * time.Second)
	defer timer.Stop()
	select {
	case h.uploadSlots <- struct{}{}:
		return true
	case <-r.Context().Done():
		httpFail(w, 408, "upload request cancelled")
	case <-timer.C:
		busy()
	}
	return false
}
