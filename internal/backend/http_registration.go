package backend

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strings"
	"time"
)

type verificationMailer interface {
	SendVerificationCode(context.Context, string, string, string) error
}

func (h *httpHandler) registerPublicAccounts(m *http.ServeMux) {
	m.HandleFunc("GET /api/v2/auth/registration", h.anonymous(h.registrationStatus))
	m.HandleFunc("POST /api/v2/auth/register/request", h.anonymous(func(w http.ResponseWriter, r *http.Request) {
		h.verificationRequest(w, r, BrowserSession{}, "register")
	}))
	m.HandleFunc("POST /api/v2/auth/register", h.anonymous(func(w http.ResponseWriter, r *http.Request) {
		h.verificationConfirm(w, r, BrowserSession{}, "register")
	}))
	m.HandleFunc("GET /api/v2/auth/email", h.browser(false, func(w http.ResponseWriter, r *http.Request, s BrowserSession) {
		repo, ok := h.registrationRepo(w)
		if !ok {
			return
		}
		email, err := repo.AccountEmail(r.Context(), s.UserID)
		httpRespond(w, map[string]any{"email": email, "verified": email != ""}, err)
	}))
	m.HandleFunc("POST /api/v2/auth/email/request", h.browser(true, func(w http.ResponseWriter, r *http.Request, s BrowserSession) { h.verificationRequest(w, r, s, "bind") }))
	m.HandleFunc("POST /api/v2/auth/email/confirm", h.browser(true, func(w http.ResponseWriter, r *http.Request, s BrowserSession) { h.verificationConfirm(w, r, s, "bind") }))
	m.HandleFunc("POST /api/v2/admin/registration", h.browser(true, h.registrationSwitch))
}
func (h *httpHandler) registrationRepo(w http.ResponseWriter) (registrationRepository, bool) {
	repo, ok := h.repo.(registrationRepository)
	if !ok {
		httpFail(w, 503, "registration unavailable")
	}
	return repo, ok
}
func (h *httpHandler) registrationStatus(w http.ResponseWriter, r *http.Request) {
	repo, ok := h.registrationRepo(w)
	if !ok {
		return
	}
	enabled, err := repo.RegistrationEnabled(r.Context())
	_, mail := h.mailer.(verificationMailer)
	httpRespond(w, map[string]any{"enabled": enabled && mail, "registration_enabled": enabled, "email_available": mail, "password_min_length": 6}, err)
}
func (h *httpHandler) registrationSwitch(w http.ResponseWriter, r *http.Request, s BrowserSession) {
	user, ok := h.requireAdmin(w, r, s)
	if !ok {
		return
	}
	var b struct {
		Enabled  bool   `json:"enabled"`
		Password string `json:"current_password"`
	}
	if !decodeHTTP(w, r, &b, 1024) {
		return
	}
	if !h.rate(w, r, "registration-admin:"+s.UserID, 5, time.Minute) || !h.acquireHash(w) {
		return
	}
	defer func() { <-h.hashSlots }()
	freshUser, err := h.repo.UserByID(r.Context(), user.ID)
	if err != nil {
		httpError(w, err)
		return
	}
	if !freshUser.IsAdmin || freshUser.AuthVersion != s.AuthVersion {
		httpFail(w, 401, "login required")
		return
	}
	if len(b.Password) > 128 || !verifyUserPassword(freshUser, b.Password) {
		httpFail(w, 400, "current password is incorrect")
		return
	}
	if _, ok := h.mailer.(verificationMailer); b.Enabled && !ok {
		httpFail(w, 503, "email not configured")
		return
	}
	repo, ok := h.registrationRepo(w)
	if !ok {
		return
	}
	err = repo.SetRegistrationEnabled(r.Context(), b.Enabled)
	httpRespond(w, map[string]bool{"enabled": b.Enabled}, err)
}
func (h *httpHandler) verificationReauth(w http.ResponseWriter, r *http.Request, s BrowserSession, password string) bool {
	if !h.rate(w, r, "email-reauth:"+s.UserID, 8, time.Minute) || !h.acquireHash(w) {
		return false
	}
	defer func() { <-h.hashSlots }()
	u, err := h.repo.UserByID(r.Context(), s.UserID)
	if err != nil {
		httpError(w, err)
		return false
	}
	if len(password) > 128 || u.AuthVersion != s.AuthVersion || !verifyUserPassword(u, password) {
		httpFail(w, 400, "current password is incorrect")
		return false
	}
	return true
}
func (h *httpHandler) verificationRequest(w http.ResponseWriter, r *http.Request, s BrowserSession, purpose string) {
	var b struct {
		Email    string `json:"email"`
		Password string `json:"current_password"`
	}
	if !decodeHTTP(w, r, &b, 1024) {
		return
	}
	email, err := normalizeEmail(b.Email)
	if err != nil {
		httpFail(w, 400, "invalid email")
		return
	}
	repo, ok := h.registrationRepo(w)
	if !ok {
		return
	}
	if purpose == "bind" && !h.verificationReauth(w, r, s, b.Password) {
		return
	}
	if purpose == "register" {
		enabled, e := repo.RegistrationEnabled(r.Context())
		if e != nil {
			httpError(w, e)
			return
		}
		if !enabled {
			httpFail(w, 403, "registration closed")
			return
		}
	}
	if !h.rate(w, r, "mail-request-ip:"+remoteIP(r), 5, 15*time.Minute) || !h.rate(w, r, "mail-target-minute:"+email, 1, time.Minute) || !h.rate(w, r, "mail-target-day:"+email, 10, 24*time.Hour) || !h.rate(w, r, "mail-global-day", 500, 24*time.Hour) {
		return
	}
	sender, ok := h.mailer.(verificationMailer)
	if !ok {
		httpFail(w, 503, "email not configured")
		return
	}
	if !h.mailReady(w) {
		return
	}
	transferred := false
	defer func() {
		if !transferred {
			<-h.mailSlots
		}
	}()
	c, code, err := h.newEmailChallenge(User{ID: s.UserID, AuthVersion: s.AuthVersion}, email)
	if err != nil {
		httpError(w, err)
		return
	}
	err = repo.SaveVerification(r.Context(), VerificationRequest{ID: c.ID, Purpose: purpose, Email: email, UserID: s.UserID, AuthVersion: s.AuthVersion, Hash: c.Hash})
	if purpose == "register" && errors.Is(err, ErrUnauthorized) {
		httpFail(w, 403, "registration closed")
		return
	}
	if err != nil && !errors.Is(err, ErrConflict) {
		httpError(w, err)
		return
	}
	if err == nil {
		transferred = true
		go func() {
			defer func() { <-h.mailSlots }()
			ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
			defer cancel()
			if sender.SendVerificationCode(ctx, email, code, purpose) != nil {
				slog.Warn("verification mail handoff failed")
			}
		}()
	}
	httpJSON(w, 202, map[string]any{"challenge_id": c.ID, "expires_in": 600, "retry_after": 60, "accepted": true})
}
func (h *httpHandler) verificationConfirm(w http.ResponseWriter, r *http.Request, s BrowserSession, purpose string) {
	var b struct {
		Email           string `json:"email"`
		ID              string `json:"challenge_id"`
		Code            string `json:"code"`
		Username        string `json:"username"`
		Password        string `json:"password"`
		CurrentPassword string `json:"current_password"`
	}
	if !decodeHTTP(w, r, &b, 2048) {
		return
	}
	email, err := normalizeEmail(b.Email)
	b.Username = strings.TrimSpace(b.Username)
	if err != nil || !challengeRE.MatchString(b.ID) || !emailCodeRE.MatchString(b.Code) {
		httpFail(w, 400, "email code invalid or expired")
		return
	}
	if !h.rate(w, r, "verification-ip:"+remoteIP(r), 10, time.Minute) || !h.rate(w, r, "verification-code:"+b.ID, 5, 10*time.Minute) {
		return
	}
	repo, ok := h.registrationRepo(w)
	if !ok {
		return
	}
	hash := ""
	if purpose == "register" {
		if !httpUsernamePattern.MatchString(b.Username) {
			httpFail(w, 400, "invalid username")
			return
		}
		if !validNewPassword(b.Password) {
			httpFail(w, 400, newPasswordLengthError)
			return
		}
		if !h.acquireHash(w) {
			return
		}
		defer func() { <-h.hashSlots }()
		hash, err = HashPassword(b.Password)
		if err != nil {
			httpError(w, err)
			return
		}
	} else if !h.verificationReauth(w, r, s, b.CurrentPassword) {
		return
	}
	u, err := repo.CompleteVerification(r.Context(), VerificationRequest{ID: b.ID, Purpose: purpose, Email: email, UserID: s.UserID, AuthVersion: s.AuthVersion, Hash: h.emailHash(b.ID, b.Code)}, b.Username, hash)
	if purpose == "register" && errors.Is(err, ErrUnauthorized) {
		httpFail(w, 403, "registration closed")
		return
	}
	if errors.Is(err, ErrExpired) {
		httpFail(w, 400, "email code invalid or expired")
		return
	}
	if err != nil {
		httpError(w, err)
		return
	}
	if u.ID != "" {
		h.accel.InvalidateUser(r.Context(), u.ID)
	}
	// Registration does not implicitly log in: account creation remains successful even if Redis session creation is unavailable.
	httpJSON(w, 200, map[string]any{"verified": true, "registered": purpose == "register", "username": u.Username})
}
