package backend

import (
	"net/http"
	"time"
)

func (h *httpHandler) changePassword(w http.ResponseWriter, r *http.Request, session BrowserSession) {
	var body struct {
		CurrentPassword string `json:"current_password"`
		NewPassword     string `json:"new_password"`
	}
	if !decodeHTTP(w, r, &body, 4096) {
		return
	}
	if !validNewPassword(body.NewPassword) {
		httpFail(w, 400, newPasswordLengthError)
		return
	}
	if !h.rate(w, r, "password-ip:"+remoteIP(r), 20, time.Minute) ||
		!h.rate(w, r, "password-user:"+session.UserID, 5, time.Minute) || !h.acquireHash(w) {
		return
	}
	defer func() { <-h.hashSlots }()
	// Always read authoritative password hash from PostgreSQL.
	user, err := h.repo.UserByID(r.Context(), session.UserID)
	if err != nil {
		if authError(err) {
			httpFail(w, 401, "login required")
		} else {
			httpError(w, err)
		}
		return
	}
	if user.ID != session.UserID || user.AuthVersion != session.AuthVersion {
		httpFail(w, 401, "login required")
		return
	}
	if !verifyUserPassword(user, body.CurrentPassword) {
		httpFail(w, 400, "current password is incorrect")
		return
	}
	if body.CurrentPassword == body.NewPassword {
		httpFail(w, 400, "new password must differ from current password")
		return
	}
	hash, err := HashPassword(body.NewPassword)
	if err != nil {
		httpError(w, err)
		return
	}
	if err := h.repo.ChangePassword(r.Context(), user.ID, user.PasswordHash, hash); err != nil {
		httpError(w, err)
		return
	}
	h.accel.InvalidateUser(r.Context(), user.ID)
	// Revocation committed with the password in PostgreSQL. Redis deletion is
	// cleanup only: a failed deletion cannot keep any older credentials usable.
	if cookie, err := r.Cookie(sessionCookie); err == nil {
		h.accel.InvalidateBrowserSession(cookie.Value)
		_ = h.sessions.DeleteBrowserSession(r.Context(), cookie.Value)
	}
	// Do not mutate the cookie: a delayed response could otherwise clear a newer
	// login's cookie. The old credential is already unusable after revocation.
	httpJSON(w, 200, map[string]bool{"changed": true, "reauthenticate": true})
}
