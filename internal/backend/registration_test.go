package backend

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"testing"
	"time"
)

type registrationFixture struct {
	*httpRepo
	enabled   bool
	challenge VerificationRequest
	email     string
	completed bool
	attempts  int
}

func (r *registrationFixture) RegistrationEnabled(context.Context) (bool, error) {
	return r.enabled, nil
}
func (r *registrationFixture) SetRegistrationEnabled(_ context.Context, v bool) error {
	r.enabled = v
	return nil
}
func (r *registrationFixture) AccountEmail(context.Context, string) (string, error) {
	return r.email, nil
}
func (r *registrationFixture) SaveVerification(_ context.Context, c VerificationRequest) error {
	if c.Purpose == "register" && !r.enabled {
		return ErrUnauthorized
	}
	if c.Email == r.email {
		return ErrConflict
	}
	r.challenge = c
	r.completed = false
	r.attempts = 0
	return nil
}
func (r *registrationFixture) CompleteVerification(_ context.Context, c VerificationRequest, name, hash string) (User, error) {
	if c.Purpose == "register" && !r.enabled {
		return User{}, ErrUnauthorized
	}
	if r.completed || c.ID != r.challenge.ID || c.Hash != r.challenge.Hash || c.Email != r.challenge.Email || c.UserID != r.challenge.UserID || r.attempts >= 5 {
		r.attempts++
		return User{}, ErrExpired
	}
	r.completed = true
	r.email = c.Email
	return User{ID: "new", Username: name, PasswordHash: hash, EmailVerified: true}, nil
}
func (m *fixtureMailer) SendVerificationCode(ctx context.Context, email, code, purpose string) error {
	return m.SendRecoveryCode(ctx, email, code)
}
func TestPublicRegistrationVerifiedOnly(t *testing.T) {
	_, base, sessions := newHTTPFixture()
	repo := &registrationFixture{httpRepo: base}
	mailer := &fixtureMailer{sent: make(chan sentCode, 10)}
	h := NewHandler(repo, sessions, strings.Repeat("a", 32), nil, true, mailer)
	call := func(path string, body any, status int) map[string]any {
		t.Helper()
		data, _ := json.Marshal(body)
		w := httpRequest(h, "POST", "/api/v2/"+path, string(data), "", "", "")
		if w.Code != status {
			t.Fatalf("%s got %d %s", path, w.Code, w.Body.String())
		}
		var result map[string]any
		json.Unmarshal(w.Body.Bytes(), &result)
		return result
	}
	call("auth/register/request", map[string]string{"email": "new@example.com"}, 403)
	repo.enabled = true
	usersBefore := len(base.users)
	d := call("auth/register/request", map[string]string{"email": "new@example.com"}, 202)
	var mail sentCode
	select {
	case mail = <-mailer.sent:
	case <-time.After(time.Second):
		t.Fatal("mail not sent")
	}
	if repo.completed || len(base.users) != usersBefore {
		t.Fatal("request created an account")
	}
	b := map[string]string{"email": mail.email, "challenge_id": d["challenge_id"].(string), "code": mail.code, "username": "NewPlayer", "password": "abc123"}
	wrong := mail.code
	if wrong == "000000" {
		wrong = "000001"
	} else {
		wrong = "000000"
	}
	b["code"] = wrong
	call("auth/register", b, 400)
	b["code"] = mail.code
	repo.enabled = false
	call("auth/register", b, 403)
	repo.enabled = true
	result := call("auth/register", b, 200)
	if result["registered"] != true || !repo.completed {
		t.Fatal("not verified")
	}
	call("auth/register", b, 400)
}
func TestPublicRegistrationAdminAndCSRF(t *testing.T) {
	_, base, sessions := newHTTPFixture()
	repo := &registrationFixture{httpRepo: base}
	h := NewHandler(repo, sessions, strings.Repeat("a", 32), nil, true)
	for _, c := range []struct {
		cookie, csrf string
		want         int
	}{{"", "", 401}, {"browser1", "", 403}, {"browser1", "csrf1", 403}} {
		w := httpRequest(h, http.MethodPost, "/api/v2/admin/registration", `{"enabled":true,"current_password":"abc123"}`, c.cookie, "", c.csrf)
		if w.Code != c.want {
			t.Fatalf("admin gate %d want %d", w.Code, c.want)
		}
	}
	w := httpRequest(h, "GET", "/api/v2/auth/registration", "", "", "", "")
	if w.Code != 200 || !strings.Contains(w.Body.String(), `"enabled":false`) {
		t.Fatal("must fail closed without SMTP")
	}
	w = httpRequest(h, "POST", "/api/v2/auth/email/request", `{"email":"new@example.com"}`, "browser1", "", "")
	if w.Code != 403 {
		t.Fatal("bind without CSRF")
	}
}
