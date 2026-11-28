package backend

import (
	"context"
	"net/http"
	"strings"
	"time"
)

const userSelect = `SELECT u.id,u.username,u.password_hash,u.auth_version,u.is_admin,u.must_change_password,u.onboarding_required,EXISTS(SELECT 1 FROM account_emails e WHERE e.user_id=u.id),COALESCE(NULLIF(u.nickname,''),'玩家·'||right(u.id,4)),u.avatar_version FROM users u `

func scanUser(row interface{ Scan(...any) error }) (User, error) {
	var u User
	err := row.Scan(&u.ID, &u.Username, &u.PasswordHash, &u.AuthVersion, &u.IsAdmin, &u.MustChangePassword, &u.OnboardingRequired, &u.EmailVerified, &u.Nickname, &u.AvatarVersion)
	u.SetupRequired = u.MustChangePassword || (u.OnboardingRequired && !u.IsAdmin && !u.EmailVerified)
	return u, dbError(err)
}

type provisioningRepository interface {
	ProvisionUser(context.Context, string, string) (User, error)
	ListWebsiteUsers(context.Context) ([]User, error)
}

func (s *Store) ProvisionUser(ctx context.Context, name, hash string) (User, error) {
	name = strings.ToLower(strings.TrimSpace(name))
	if !httpUsernamePattern.MatchString(name) || hash == "" || len(hash) > 1024 {
		return User{}, ErrInvalid
	}
	id, e := newID()
	if e != nil {
		return User{}, e
	}
	_, e = s.Pool.Exec(ctx, `INSERT INTO users(id,username,password_hash,must_change_password,onboarding_required) VALUES($1,$2,$3,true,true)`, id, name, hash)
	if e != nil {
		return User{}, dbError(e)
	}
	return s.UserByID(ctx, id)
}
func (s *Store) ListWebsiteUsers(ctx context.Context) ([]User, error) {
	rows, e := s.Pool.Query(ctx, userSelect+`ORDER BY u.created_at DESC,u.id LIMIT 500`)
	if e != nil {
		return nil, e
	}
	defer rows.Close()
	list := []User{}
	for rows.Next() {
		u, e := scanUser(rows)
		if e != nil {
			return nil, e
		}
		list = append(list, u)
	}
	return list, rows.Err()
}
func (h *httpHandler) setupAllowed(w http.ResponseWriter, r *http.Request, u User) bool {
	if !u.SetupRequired {
		return true
	}
	switch r.URL.Path {
	case "/api/v2/auth/me", "/api/v2/auth/logout", "/api/v2/auth/password":
		return true
	case "/api/v2/auth/email", "/api/v2/auth/email/request", "/api/v2/auth/email/verify":
		if !u.MustChangePassword {
			return true
		}
	}
	httpJSON(w, 428, map[string]any{"error": "account setup required", "user": u})
	return false
}
func (h *httpHandler) websiteUsers(w http.ResponseWriter, r *http.Request, s BrowserSession) {
	u, ok := h.authenticatedUser(w, r, s.UserID, s.AuthVersion)
	if !ok {
		return
	}
	if !u.IsAdmin {
		httpFail(w, 403, "administrator required")
		return
	}
	repo, ok := h.repo.(provisioningRepository)
	if !ok {
		httpFail(w, 503, "account provisioning unavailable")
		return
	}
	if r.Method == "GET" {
		items, e := repo.ListWebsiteUsers(r.Context())
		httpRespond(w, map[string]any{"items": items}, e)
		return
	}
	var b struct {
		Username string `json:"username"`
	}
	if !decodeHTTP(w, r, &b, 1024) {
		return
	}
	b.Username = strings.ToLower(strings.TrimSpace(b.Username))
	if !httpUsernamePattern.MatchString(b.Username) {
		httpFail(w, 400, "invalid username")
		return
	}
	if !h.rate(w, r, "provision:"+s.UserID, 20, time.Hour) || !h.acquireHash(w) {
		return
	}
	defer func() { <-h.hashSlots }()
	hash, e := hashPassword(b.Username)
	if e != nil {
		httpError(w, e)
		return
	}
	created, e := repo.ProvisionUser(r.Context(), b.Username, hash)
	if e != nil {
		httpError(w, e)
		return
	}
	httpJSON(w, 201, map[string]any{"user": created, "initial_password_same_as_username": true})
}
