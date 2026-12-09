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
func (h *httpHandler) newEmailChallenge(u User, email string) (EmailChallenge, string, error) {
	id, e := newID()
	if e != nil {
		return EmailChallenge{}, "", e
	}
	n, e := rand.Int(rand.Reader, big.NewInt(1000000))
	if e != nil {
		return EmailChallenge{}, "", e
	}
	code := fmt.Sprintf("%06d", n.Int64())
	return EmailChallenge{ID: id, UserID: u.ID, Email: email, Hash: h.emailHash(id, code), AuthVersion: u.AuthVersion}, code, nil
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
	if !h.rate(w, r, "mail-target-minute:"+email, 1, time.Minute) || !h.rate(w, r, "mail-target-day:"+email, 10, 24*time.Hour) || !h.rate(w, r, "mail-global-day", 500, 24*time.Hour) {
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
		challenge, code, e := h.newEmailChallenge(user, email)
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
				if h.mailer.SendRecoveryCode(ctx, email, code) != nil {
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
	if !validNewPassword(b.Password) {
		httpFail(w, 400, newPasswordLengthError)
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
	e = repo.ConsumeEmailChallenge(r.Context(), b.ID, b.Username, h.emailHash(b.ID, b.Code), hash)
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
