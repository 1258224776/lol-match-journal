package backend

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"log/slog"
	"math/big"
	"net/http"
	"regexp"
	"strings"
	"time"
)

var emailCodeRE = regexp.MustCompile(`^[0-9]{6}$`)
var challengeRE = regexp.MustCompile(`^[a-f0-9]{32}$`)

func (h *httpHandler) emailHash(id, code string) string {
	mac := hmac.New(sha256.New, h.admin[:])
	mac.Write([]byte("email-code:" + id + ":" + code))
	return hex.EncodeToString(mac.Sum(nil))
}
func (h *httpHandler) emailRepo(w http.ResponseWriter) (emailRepository, bool) {
	repo, ok := h.repo.(emailRepository)
	if !ok {
		httpFail(w, 503, "email service unavailable")
	}
	return repo, ok
}
func (h *httpHandler) emailStatus(w http.ResponseWriter, r *http.Request, s BrowserSession) {
	repo, ok := h.emailRepo(w)
	if !ok {
		return
	}
	email, e := repo.AccountEmail(r.Context(), s.UserID)
	if e != nil {
		httpError(w, e)
		return
	}
	httpJSON(w, 200, map[string]any{"email": email, "verified": email != "", "mail_available": h.mailer != nil})
}
func (h *httpHandler) newEmailChallenge(u User, email, purpose string) (EmailChallenge, string, error) {
	id, e := newID()
	if e != nil {
		return EmailChallenge{}, "", e
	}
	n, e := rand.Int(rand.Reader, big.NewInt(1000000))
	if e != nil {
		return EmailChallenge{}, "", e
	}
	code := fmt.Sprintf("%06d", n.Int64())
	return EmailChallenge{ID: id, UserID: u.ID, Purpose: purpose, Email: email, Hash: h.emailHash(id, code), AuthVersion: u.AuthVersion}, code, nil
}
func (h *httpHandler) mailReady(w http.ResponseWriter) bool {
	if h.mailer == nil {
		httpFail(w, 503, "email not configured")
		return false
	}
	select {
	case h.mailSlots <- struct{}{}:
		return true
	default:
		httpFail(w, 503, "email service busy")
		return false
	}
}
func (h *httpHandler) emailRequest(w http.ResponseWriter, r *http.Request, s BrowserSession) {
	var b struct {
		Email    string `json:"email"`
		Password string `json:"current_password"`
	}
	if !decodeHTTP(w, r, &b, 2048) {
		return
	}
	email, e := normalizeEmail(b.Email)
	if e != nil || len(b.Password) < 1 || len(b.Password) > 128 {
		httpFail(w, 400, "invalid email or password")
		return
	}
	repo, ok := h.emailRepo(w)
	if !ok {
		return
	}
	if !h.rate(w, r, "email-bind:"+s.UserID, 1, time.Minute) || !h.rate(w, r, "email-bind-day:"+s.UserID, 10, 24*time.Hour) {
		return
	}
	if !h.acquireHash(w) {
		return
	}
	user, e := h.repo.UserByID(r.Context(), s.UserID)
	valid := e == nil && VerifyPassword(user.PasswordHash, b.Password)
	<-h.hashSlots
	if e != nil {
		httpError(w, e)
		return
	}
	if !valid {
		httpFail(w, 400, "current password is incorrect")
		return
	}
	if user.AuthVersion != s.AuthVersion {
		httpFail(w, 401, "login required")
		return
	}
	if !h.mailReady(w) {
		return
	}
	defer func() { <-h.mailSlots }()
	challenge, code, e := h.newEmailChallenge(user, email, "bind")
	if e != nil {
		httpError(w, e)
		return
	}
	if e = repo.SaveEmailChallenge(r.Context(), challenge); e != nil {
		httpError(w, e)
		return
	}
	if e = h.mailer.SendCode(r.Context(), email, code, "bind"); e != nil {
		httpFail(w, 503, "email delivery failed")
		return
	}
	httpJSON(w, 200, map[string]any{"challenge_id": challenge.ID, "expires_in": 600, "retry_after": 60})
}
func (h *httpHandler) emailVerify(w http.ResponseWriter, r *http.Request, s BrowserSession) {
	var b struct {
		ID   string `json:"challenge_id"`
		Code string `json:"code"`
	}
	if !decodeHTTP(w, r, &b, 1024) {
		return
	}
	if !h.rate(w, r, "email-verify:"+s.UserID, 10, time.Minute) {
		return
	}
	if !challengeRE.MatchString(b.ID) || !emailCodeRE.MatchString(b.Code) {
		httpFail(w, 400, "email code invalid or expired")
		return
	}
	repo, ok := h.emailRepo(w)
	if !ok {
		return
	}
	e := repo.ConsumeEmailChallenge(r.Context(), b.ID, "bind", s.UserID, h.emailHash(b.ID, b.Code), "")
	if errors.Is(e, ErrExpired) || errors.Is(e, ErrNotFound) {
		httpFail(w, 400, "email code invalid or expired")
		return
	}
	if errors.Is(e, ErrConflict) {
		httpFail(w, 409, "email already bound")
		return
	}
	if e != nil {
		httpError(w, e)
		return
	}
	httpJSON(w, 200, map[string]bool{"verified": true})
}
func (h *httpHandler) recoveryRequest(w http.ResponseWriter, r *http.Request) {
	var b struct {
		Username string `json:"username"`
		Email    string `json:"email"`
	}
	if !decodeHTTP(w, r, &b, 1024) {
		return
	}
	b.Username = strings.ToLower(strings.TrimSpace(b.Username))
	email, e := normalizeEmail(b.Email)
	if !httpUsernamePattern.MatchString(b.Username) || e != nil {
		httpFail(w, 400, "invalid username or email")
		return
	}
	if !h.rate(w, r, "email-reset-ip:"+remoteIP(r), 5, 15*time.Minute) || !h.rate(w, r, "email-reset-user:"+b.Username, 1, time.Minute) || !h.rate(w, r, "email-reset-day:"+b.Username, 10, 24*time.Hour) || !h.rate(w, r, "email-reset-target:"+email, 5, time.Hour) {
		return
	}
	repo, ok := h.emailRepo(w)
	if !ok {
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
	id, e := newID()
	if e != nil {
		httpError(w, e)
		return
	}
	// Same response for unknown accounts and mismatched/unbound email addresses.
	user, e := repo.RecoveryUser(r.Context(), b.Username, email)
	if e != nil && !errors.Is(e, ErrNotFound) {
		httpError(w, e)
		return
	}
	if e == nil {
		challenge, code, e := h.newEmailChallenge(user, email, "reset")
		if e != nil {
			httpError(w, e)
			return
		}
		e = repo.SaveEmailChallenge(r.Context(), challenge)
		if e != nil && !errors.Is(e, ErrExpired) && !errors.Is(e, ErrNotFound) {
			httpError(w, e)
			return
		}
		if e == nil {
			id = challenge.ID
			// Detach SMTP latency from the response to avoid exposing account existence.
			// The reserved slot bounds background sends; it is released by this goroutine.
			transferred = true
			go func() {
				defer func() { <-h.mailSlots }()
				ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
				defer cancel()
				if h.mailer.SendCode(ctx, email, code, "reset") != nil {
					slog.Warn("recovery mail handoff failed")
				}
			}()
		}
	}
	httpJSON(w, 202, map[string]any{"challenge_id": id, "expires_in": 600, "retry_after": 60, "accepted": true})
}
func (h *httpHandler) recoveryConfirm(w http.ResponseWriter, r *http.Request) {
	var b struct {
		Username string `json:"username"`
		ID       string `json:"challenge_id"`
		Code     string `json:"code"`
		Password string `json:"new_password"`
	}
	if !decodeHTTP(w, r, &b, 2048) {
		return
	}
	b.Username = strings.ToLower(strings.TrimSpace(b.Username))
	if !h.rate(w, r, "email-confirm-ip:"+remoteIP(r), 10, time.Minute) || !h.rate(w, r, "email-confirm-user:"+b.Username, 5, time.Minute) {
		return
	}
	if !httpUsernamePattern.MatchString(b.Username) || !challengeRE.MatchString(b.ID) || !emailCodeRE.MatchString(b.Code) {
		httpFail(w, 400, "email code invalid or expired")
		return
	}
	if len(b.Password) < 12 || len(b.Password) > 128 || strings.EqualFold(b.Password, b.Username) {
		httpFail(w, 400, "new password must be 12..128 bytes")
		return
	}
	repo, ok := h.emailRepo(w)
	if !ok {
		return
	}
	if !h.acquireHash(w) {
		return
	}
	defer func() { <-h.hashSlots }()
	hash, e := HashPassword(b.Password)
	if e != nil {
		httpError(w, e)
		return
	}
	e = repo.ConsumeEmailChallenge(r.Context(), b.ID, "reset", b.Username, h.emailHash(b.ID, b.Code), hash)
	if errors.Is(e, ErrExpired) || errors.Is(e, ErrNotFound) {
		httpFail(w, 400, "email code invalid or expired")
		return
	}
	if e != nil {
		httpError(w, e)
		return
	}
	httpJSON(w, 200, map[string]bool{"changed": true, "reauthenticate": true})
}
