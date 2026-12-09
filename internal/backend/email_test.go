package backend

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

type emailFixtureRepo struct {
	*httpRepo
	email     string
	challenge EmailChallenge
	consumed  bool
}

func (r *emailFixtureRepo) RecoveryUser(_ context.Context, name, email string) (User, error) {
	if name == "player" && email == r.email && email != "" {
		return r.users["player"], nil
	}
	return User{}, ErrNotFound
}
func (r *emailFixtureRepo) SaveEmailChallenge(_ context.Context, c EmailChallenge) error {
	r.challenge = c
	r.consumed = false
	return nil
}
func (r *emailFixtureRepo) ConsumeEmailChallenge(ctx context.Context, id, username, hash, newHash string) error {
	c := r.challenge
	u := r.users["player"]
	if r.consumed || c.ID != id || c.Hash != hash || c.AuthVersion != u.AuthVersion || username != "player" {
		return ErrExpired
	}
	r.consumed = true
	return r.ChangePassword(ctx, u.ID, u.PasswordHash, newHash)
}

type sentCode struct{ email, code string }
type fixtureMailer struct {
	sent chan sentCode
}

func (m *fixtureMailer) SendRecoveryCode(_ context.Context, email, code string) error {
	m.sent <- sentCode{email, code}
	return nil
}
func TestEmailRecoveryHTTP(t *testing.T) {
	_, base, sessions := newHTTPFixture()
	hash, _ := HashPassword(passwordBefore)
	u := base.users["player"]
	u.PasswordHash = hash
	base.users["player"] = u
	repo := &emailFixtureRepo{httpRepo: base, email: "player@example.com"}
	mailer := &fixtureMailer{sent: make(chan sentCode, 10)}
	h := NewHandler(repo, sessions, strings.Repeat("a", 32), nil, true, mailer)
	req := func(path string, b any, cookie, csrf string, code int) map[string]any {
		t.Helper()
		data, _ := json.Marshal(b)
		w := httpRequest(h, "POST", "/api/v2/"+path, string(data), cookie, "", csrf)
		if w.Code != code {
			t.Fatalf("%s got %d want %d: %s", path, w.Code, code, w.Body.String())
		}
		var out map[string]any
		json.Unmarshal(w.Body.Bytes(), &out)
		return out
	}
	for _, legacy := range []struct{ method, path string }{
		{"POST", "auth/email/verify"},
	} {
		if w := httpRequest(h, legacy.method, "/api/v2/"+legacy.path, "{}", "browser1", "", "csrf1"); w.Code != 404 {
			t.Fatalf("removed %s route returned %d", legacy.path, w.Code)
		}
	}
	for _, name := range []string{"unknown", "player"} {
		email := "wrong@example.com"
		if name == "unknown" {
			email = repo.email
		}
		d := req("auth/recovery/request", map[string]string{"username": name, "email": email}, "", "", 202)
		if !challengeRE.MatchString(d["challenge_id"].(string)) || d["accepted"] != true {
			t.Fatal("generic response")
		}
	}
	if len(mailer.sent) != 0 {
		t.Fatal("mail sent to unbound address")
	}
	d := req("auth/recovery/request", map[string]string{"username": "player", "email": repo.email}, "", "", 202)
	var sent sentCode
	select {
	case sent = <-mailer.sent:
	case <-time.After(time.Second):
		t.Fatal("recovery mail not queued")
	}
	if sent.email != repo.email || !emailCodeRE.MatchString(sent.code) || repo.challenge.Hash == sent.code {
		t.Fatal("bad recovery challenge")
	}
	confirm := map[string]string{"username": "player", "challenge_id": d["challenge_id"].(string), "code": sent.code, "new_password": passwordAfter}
	confirm["username"] = "other"
	req("auth/recovery/confirm", confirm, "", "", 400)
	confirm["username"] = "player"
	confirm["new_password"] = strings.Repeat("密", 5)
	req("auth/recovery/confirm", confirm, "", "", 400)
	confirm["new_password"] = "123456"
	sessions.allowed = false
	req("auth/recovery/confirm", confirm, "", "", 429)
	sessions.allowed = true
	req("auth/recovery/confirm", confirm, "", "", 200)
	req("auth/recovery/confirm", confirm, "", "", 400)
	if !VerifyPassword(repo.users["player"].PasswordHash, "123456") {
		t.Fatal("reset failed")
	}
	if httpRequest(h, "GET", "/api/v2/auth/me", "", "browser1", "", "").Code != 401 || httpRequest(h, "GET", "/api/v2/auth/me", "", "browser2", "", "").Code != 200 {
		t.Fatal("revocation scope")
	}
	disabled := NewHandler(repo, sessions, strings.Repeat("a", 32), nil, true)
	if httpRequest(disabled, "POST", "/api/v2/auth/recovery/request", `{"username":"player","email":"player@example.com"}`, "", "", "").Code != 503 {
		t.Fatal("disabled mail was presented as delivered")
	}
}
func TestSMTPConfigValidation(t *testing.T) {
	p := filepath.Join(t.TempDir(), "smtp.json")
	if m, e := LoadSMTPMailer(p); e != nil || m != nil {
		t.Fatal("missing file")
	}
	c := SMTPConfig{Host: "smtp.example.com", Port: 465, Username: "sender@example.com", Password: "test-only", From: "sender@example.com"}
	write := func() {
		b, _ := json.Marshal(c)
		if e := os.WriteFile(p, b, 0600); e != nil {
			t.Fatal(e)
		}
	}
	write()
	if m, e := LoadSMTPMailer(p); e != nil || m == nil {
		t.Fatal(e)
	}
	c.Port = 25
	write()
	if _, e := LoadSMTPMailer(p); e == nil {
		t.Fatal("plaintext SMTP allowed")
	}
	for _, email := range []string{"x\r\nBcc: y@example.com", "Name <a@example.com>", "no-at", "a@local", "中文@example.com"} {
		if _, e := normalizeEmail(email); e == nil {
			t.Fatal(email)
		}
	}
}
func TestEmailDatabaseAtomicityAndGuessLimit(t *testing.T) {
	s, ctx := passwordIntegrationStore(t)
	u := passwordIntegrationUser(t, s, "old-hash")
	other := passwordIntegrationUser(t, s, "other-hash")
	address := u.Username + "@example.com"
	h := &httpHandler{admin: [32]byte{1}}
	if _, e := s.Pool.Exec(ctx, `INSERT INTO account_emails(user_id,email) VALUES($1,$2)`, u.ID, address); e != nil {
		t.Fatal(e)
	}
	issue := func() EmailChallenge {
		t.Helper()
		c, _, e := h.newEmailChallenge(u, address)
		if e != nil {
			t.Fatal(e)
		}
		if e = s.SaveEmailChallenge(ctx, c); e != nil {
			t.Fatal(e)
		}
		return c
	}
	if _, e := s.RecoveryUser(ctx, u.Username, address); e != nil {
		t.Fatal(e)
	}
	// A binding code issued before the feature was retired cannot reset a password.
	legacy, _, e := h.newEmailChallenge(u, address)
	if e != nil {
		t.Fatal(e)
	}
	if _, e = s.Pool.Exec(ctx, `INSERT INTO email_challenges(id,user_id,purpose,email,code_hash,auth_version) VALUES($1,$2,'bind',$3,$4,$5)`, legacy.ID, u.ID, address, legacy.Hash, u.AuthVersion); e != nil {
		t.Fatal(e)
	}
	if e = s.ConsumeEmailChallenge(ctx, legacy.ID, u.Username, legacy.Hash, "bad"); !errors.Is(e, ErrExpired) {
		t.Fatal("legacy binding code accepted for password reset", e)
	}
	first := issue()
	if e := s.ConsumeEmailChallenge(ctx, first.ID, other.Username, first.Hash, "bad"); !errors.Is(e, ErrExpired) {
		t.Fatal("cross user")
	}
	second := issue()
	if e := s.ConsumeEmailChallenge(ctx, first.ID, u.Username, first.Hash, "bad"); !errors.Is(e, ErrExpired) {
		t.Fatal("reissue")
	}
	for i := 0; i < 5; i++ {
		if e := s.ConsumeEmailChallenge(ctx, second.ID, u.Username, strings.Repeat("0", 64), "bad"); !errors.Is(e, ErrExpired) {
			t.Fatal(e)
		}
	}
	if e := s.ConsumeEmailChallenge(ctx, second.ID, u.Username, second.Hash, "bad"); !errors.Is(e, ErrExpired) {
		t.Fatal("guess limit")
	}
	expired := issue()
	if _, e := s.Pool.Exec(ctx, `UPDATE email_challenges SET expires_at=now()-interval '1 second' WHERE id=$1`, expired.ID); e != nil {
		t.Fatal(e)
	}
	if e := s.ConsumeEmailChallenge(ctx, expired.ID, u.Username, expired.Hash, "bad"); !errors.Is(e, ErrExpired) {
		t.Fatal("expiry")
	}
	stale := issue()
	if e := s.ChangePassword(ctx, u.ID, "old-hash", "changed-hash"); e != nil {
		t.Fatal(e)
	}
	if e := s.ConsumeEmailChallenge(ctx, stale.ID, u.Username, stale.Hash, "bad"); !errors.Is(e, ErrExpired) {
		t.Fatal("password change")
	}
	u.AuthVersion++
	last := issue()
	var wg sync.WaitGroup
	results := make(chan error, 2)
	for i := 0; i < 2; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			results <- s.ConsumeEmailChallenge(ctx, last.ID, u.Username, last.Hash, "reset-hash")
		}()
	}
	wg.Wait()
	close(results)
	won := 0
	for e := range results {
		if e == nil {
			won++
		} else if !errors.Is(e, ErrExpired) {
			t.Fatal(e)
		}
	}
	if won != 1 {
		t.Fatal("not atomic", won)
	}
	after, e := s.UserByID(ctx, u.ID)
	if e != nil || after.AuthVersion != u.AuthVersion+1 || after.PasswordHash != "reset-hash" {
		t.Fatal("reset outcome")
	}
	if e = s.ConsumeEmailChallenge(ctx, last.ID, u.Username, last.Hash, "replay"); !errors.Is(e, ErrExpired) {
		t.Fatal("replay")
	}
	// Changing the verified email invalidates recovery challenges sent to the old one.
	u = after
	old := issue()
	address = "new-" + address
	if _, e = s.Pool.Exec(ctx, `UPDATE account_emails SET email=$1 WHERE user_id=$2`, address, u.ID); e != nil {
		t.Fatal(e)
	}
	if e = s.ConsumeEmailChallenge(ctx, old.ID, u.Username, old.Hash, "stale"); !errors.Is(e, ErrExpired) {
		t.Fatal("old address retained recovery access")
	}
}
