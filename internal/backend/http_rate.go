package backend

import (
	"net/http"
	"time"
)

// Only successfully resolved sessions receive an account budget. Unauthenticated
// and invalid credentials share an IP budget, regardless of supplied token text.
func (h *httpHandler) anonymous(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if h.rate(w, r, "requests:anonymous:"+remoteIP(r), 240, time.Minute) {
			next(w, r)
		}
	}
}

func (h *httpHandler) invalidCredential(w http.ResponseWriter, r *http.Request, message string) {
	if h.rate(w, r, "requests:anonymous:"+remoteIP(r), 240, time.Minute) {
		httpFail(w, http.StatusUnauthorized, message)
	}
}
