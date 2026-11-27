package backend

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
	"time"
)

type rememberedTestSessions struct {
	*passwordTestSessions
	remembered bool
}

func (s *rememberedTestSessions) NewRememberedBrowserSession(ctx context.Context, user string, version int64) (string, BrowserSession, error) {
	s.remembered = true
	return s.NewBrowserSession(ctx, user, version)
}
func TestRememberLoginLifetimeAndRevocation(t *testing.T) {
	for _, remember := range []bool{false, true} {
		_, repo, base := newPasswordFixture(t)
		sessions := &rememberedTestSessions{passwordTestSessions: base}
		h := NewHandler(repo, sessions, strings.Repeat("a", 32), nil, true)
		b, _ := json.Marshal(map[string]any{"username": "player", "password": passwordBefore, "remember": remember})
		w := httpRequest(h, "POST", "/api/v2/auth/login", string(b), "", "", "")
		if w.Code != 200 {
			t.Fatal(w.Code, w.Body.String())
		}
		cookies := w.Result().Cookies()
		if len(cookies) != 1 {
			t.Fatal(cookies)
		}
		cookie := cookies[0]
		want := 0
		if remember {
			want = 30 * 24 * 60 * 60
		}
		if cookie.MaxAge != want || sessions.remembered != remember || !cookie.HttpOnly || !cookie.Secure || cookie.Path != "/api/v2" {
			t.Fatal(cookie, sessions.remembered)
		}
		if err := repo.ChangePassword(context.Background(), "u1", repo.users["player"].PasswordHash, "changed-hash"); err != nil {
			t.Fatal(err)
		}
		if r := httpRequest(h, "GET", "/api/v2/auth/me", "", cookie.Value, "", ""); r.Code != 401 {
			t.Fatal("remembered session survived password change", r.Code)
		}
	}
}
func TestRememberedRedisTTL(t *testing.T) {
	s, client, ctx := integrationSessions(t)
	for _, remember := range []bool{false, true} {
		var token string
		var err error
		want := 12 * time.Hour
		if remember {
			want = 30 * 24 * time.Hour
			token, _, err = s.NewRememberedBrowserSession(ctx, "remember-user", 1)
		} else {
			token, _, err = s.NewBrowserSession(ctx, "remember-user", 1)
		}
		if err != nil {
			t.Fatal(err)
		}
		ttl, err := client.TTL(ctx, s.key("browser", token)).Result()
		if err != nil || ttl > want || ttl < want-5*time.Second {
			t.Fatal("TTL mismatch", remember, ttl, err)
		}
		if err = s.DeleteBrowserSession(ctx, token); err != nil {
			t.Fatal(err)
		}
		if _, err = s.BrowserSession(ctx, token); err == nil {
			t.Fatal("logout failed")
		}
	}
}
