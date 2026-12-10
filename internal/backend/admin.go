package backend

import (
	"context"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"
)

type ManagedUser struct {
	ID                 string     `json:"id"`
	Username           string     `json:"username"`
	IsAdmin            bool       `json:"is_admin"`
	MustChangePassword bool       `json:"must_change_password"`
	SetupRequired      bool       `json:"setup_required"`
	EmailVerified      bool       `json:"email_verified"`
	CreatedAt          time.Time  `json:"created_at"`
	LastLoginAt        *time.Time `json:"last_login_at"`
	LastSyncAt         *time.Time `json:"last_sync_at"`
	Accounts           int64      `json:"accounts"`
	Matches            int64      `json:"matches"`
}
type ManagedPage struct {
	Items    []ManagedUser `json:"items"`
	Total    int64         `json:"total"`
	Page     int           `json:"page"`
	PageSize int           `json:"page_size"`
}
type AdminTable struct {
	Name  string `json:"name"`
	Rows  int64  `json:"rows"`
	Bytes int64  `json:"bytes"`
}
type AdminAction struct {
	Actor     string    `json:"actor"`
	Target    string    `json:"target"`
	Action    string    `json:"action"`
	CreatedAt time.Time `json:"created_at"`
}
type AdminOverview struct {
	Users           int64         `json:"users"`
	ActiveSevenDays int64         `json:"active_seven_days"`
	Pending         int64         `json:"pending"`
	Accounts        int64         `json:"accounts"`
	Matches         int64         `json:"matches"`
	DatabaseBytes   int64         `json:"database_bytes"`
	Tables          []AdminTable  `json:"tables"`
	Actions         []AdminAction `json:"actions"`
	AsOf            time.Time     `json:"as_of"`
}
type adminRepository interface {
	AdminOverview(context.Context) (AdminOverview, error)
	ManagedUsers(context.Context, string, int) (ManagedPage, error)
	ResetManagedPassword(context.Context, User, User, string) error
}
type activityRepository interface {
	RecordActivity(context.Context, string, int64, string) error
}

func (s *Store) RecordActivity(ctx context.Context, id string, version int64, kind string) error {
	column := "last_login_at"
	if kind == "sync" {
		column = "last_sync_at"
	} else if kind != "login" {
		return ErrInvalid
	}
	_, err := s.Pool.Exec(ctx, "UPDATE users SET "+column+"=now() WHERE id=$1 AND auth_version=$2", id, version)
	return err
}
func (h *httpHandler) recordActivity(ctx context.Context, id string, version int64, kind string) {
	if repo, ok := h.repo.(activityRepository); ok {
		bounded, cancel := context.WithTimeout(ctx, 2*time.Second)
		defer cancel()
		if err := repo.RecordActivity(bounded, id, version, kind); err != nil {
			slog.Warn("account activity update failed")
		}
	}
}
func (s *Store) ManagedUsers(ctx context.Context, search string, page int) (ManagedPage, error) {
	result := ManagedPage{Items: []ManagedUser{}, Page: page, PageSize: 25}
	search = strings.ToLower(strings.TrimSpace(search))
	if page < 1 || page > 10000 || len(search) > 32 {
		return result, ErrInvalid
	}
	where := ` WHERE ($1='' OR strpos(lower(u.username),$1)>0)`
	if err := s.Pool.QueryRow(ctx, `SELECT count(*) FROM users u`+where, search).Scan(&result.Total); err != nil {
		return result, err
	}
	rows, err := s.Pool.Query(ctx, `SELECT u.id,u.username,u.is_admin,u.must_change_password,
 EXISTS(SELECT 1 FROM account_emails e WHERE e.user_id=u.id),u.created_at,u.last_login_at,u.last_sync_at,
 (SELECT count(*) FROM user_game_accounts a WHERE a.user_id=u.id),
 (SELECT count(DISTINCT p.game_id) FROM user_game_accounts a JOIN match_participants p ON p.platform_id=a.platform_id AND p.puuid=a.puuid WHERE a.user_id=u.id)
 FROM users u`+where+` ORDER BY u.created_at DESC,u.id LIMIT 25 OFFSET $2`, search, (page-1)*25)
	if err != nil {
		return result, err
	}
	defer rows.Close()
	for rows.Next() {
		var u ManagedUser
		if err = rows.Scan(&u.ID, &u.Username, &u.IsAdmin, &u.MustChangePassword, &u.EmailVerified, &u.CreatedAt, &u.LastLoginAt, &u.LastSyncAt, &u.Accounts, &u.Matches); err != nil {
			return result, err
		}
		u.SetupRequired = u.MustChangePassword
		result.Items = append(result.Items, u)
	}
	return result, rows.Err()
}
func (s *Store) AdminOverview(ctx context.Context) (AdminOverview, error) {
	out := AdminOverview{Tables: []AdminTable{}, Actions: []AdminAction{}, AsOf: time.Now()}
	err := s.Pool.QueryRow(ctx, `SELECT count(*),count(*) FILTER(WHERE last_login_at>=now()-interval '7 days'),count(*) FILTER(WHERE must_change_password),pg_database_size(current_database()) FROM users`).Scan(&out.Users, &out.ActiveSevenDays, &out.Pending, &out.DatabaseBytes)
	if err != nil {
		return out, err
	}
	// Identifiers are a fixed allowlist, never user-supplied SQL.
	for _, name := range []string{"users", "user_game_accounts", "matches", "match_participants", "match_augments", "account_collections", "account_friend_relationships", "patch_versions", "guides", "sync_tasks", "admin_actions", "content_reports"} {
		table := AdminTable{Name: name}
		if err = s.Pool.QueryRow(ctx, `SELECT count(*),pg_total_relation_size($1::regclass) FROM `+name, name).Scan(&table.Rows, &table.Bytes); err != nil {
			return out, err
		}
		out.Tables = append(out.Tables, table)
		if name == "user_game_accounts" {
			out.Accounts = table.Rows
		}
		if name == "matches" {
			out.Matches = table.Rows
		}
	}
	rows, err := s.Pool.Query(ctx, `SELECT a.username,t.username,x.action,x.created_at FROM admin_actions x JOIN users a ON a.id=x.actor_id JOIN users t ON t.id=x.target_id ORDER BY x.created_at DESC,x.id DESC LIMIT 30`)
	if err != nil {
		return out, err
	}
	defer rows.Close()
	for rows.Next() {
		var a AdminAction
		if err = rows.Scan(&a.Actor, &a.Target, &a.Action, &a.CreatedAt); err != nil {
			return out, err
		}
		out.Actions = append(out.Actions, a)
	}
	return out, rows.Err()
}
func (s *Store) ResetManagedPassword(ctx context.Context, actor, target User, newHash string) error {
	if actor.ID == "" || target.ID == "" || actor.ID == target.ID || newHash == "" || len(newHash) > 1024 {
		return ErrInvalid
	}
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	var allowed bool
	err = tx.QueryRow(ctx, `SELECT is_admin AND NOT must_change_password AND auth_version=$2 AND password_hash=$3 FROM users WHERE id=$1 FOR SHARE`, actor.ID, actor.AuthVersion, actor.PasswordHash).Scan(&allowed)
	if err != nil {
		return dbError(err)
	}
	if !allowed {
		return ErrUnauthorized
	}
	result, err := tx.Exec(ctx, `UPDATE users SET password_hash=$3,auth_version=auth_version+1,must_change_password=true WHERE id=$1 AND password_hash=$2 AND NOT is_admin`, target.ID, target.PasswordHash, newHash)
	if err != nil {
		return err
	}
	if result.RowsAffected() != 1 {
		return ErrConflict
	}
	if _, err = tx.Exec(ctx, `DELETE FROM email_challenges WHERE user_id=$1`, target.ID); err != nil {
		return err
	}
	if _, err = tx.Exec(ctx, `INSERT INTO admin_actions(actor_id,target_id,action) VALUES($1,$2,'password_reset')`, actor.ID, target.ID); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return err
	}
	s.accel.InvalidateUser(ctx, target.ID)
	return nil
}
func (h *httpHandler) requireAdmin(w http.ResponseWriter, r *http.Request, s BrowserSession) (User, bool) {
	if s.User.ID == s.UserID && s.User.AuthVersion == s.AuthVersion {
		if !s.User.IsAdmin {
			httpFail(w, 403, "administrator required")
			return s.User, false
		}
		return s.User, true
	}
	u, ok := h.authenticatedUser(w, r, s.UserID, s.AuthVersion)
	if !ok {
		return u, false
	}
	if !u.IsAdmin {
		httpFail(w, 403, "administrator required")
		return u, false
	}
	return u, true
}
func (h *httpHandler) adminOverview(w http.ResponseWriter, r *http.Request, s BrowserSession) {
	if _, ok := h.requireAdmin(w, r, s); !ok {
		return
	}
	repo, ok := h.repo.(adminRepository)
	if !ok {
		httpFail(w, 503, "admin console unavailable")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	out, err := repo.AdminOverview(ctx)
	httpRespond(w, out, err)
}
func (h *httpHandler) adminUsage(w http.ResponseWriter, r *http.Request, s BrowserSession) {
	if _, ok := h.requireAdmin(w, r, s); !ok {
		return
	}
	repo, ok := h.repo.(adminRepository)
	if !ok {
		httpFail(w, 503, "admin console unavailable")
		return
	}
	page := 1
	var err error
	if raw := r.URL.Query().Get("page"); raw != "" {
		page, err = strconv.Atoi(raw)
	}
	search := strings.TrimSpace(r.URL.Query().Get("search"))
	if err != nil || page < 1 || page > 10000 || len(search) > 32 {
		httpFail(w, 400, "invalid user filters")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	out, err := repo.ManagedUsers(ctx, search, page)
	httpRespond(w, out, err)
}
func (h *httpHandler) adminResetPassword(w http.ResponseWriter, r *http.Request, s BrowserSession) {
	actor, ok := h.requireAdmin(w, r, s)
	if !ok {
		return
	}
	repo, ok := h.repo.(adminRepository)
	if !ok {
		httpFail(w, 503, "admin console unavailable")
		return
	}
	var body struct {
		Password string `json:"current_password"`
		Username string `json:"username"`
	}
	if !decodeHTTP(w, r, &body, 2048) {
		return
	}
	id := r.PathValue("id")
	if len(id) == 0 || len(id) > 64 || len(body.Password) > 128 {
		httpFail(w, 400, "invalid reset request")
		return
	}
	if !h.rate(w, r, "admin-reset:"+actor.ID, 10, time.Minute) || !h.acquireHash(w) {
		return
	}
	defer func() { <-h.hashSlots }()
	freshActor, err := h.repo.UserByID(r.Context(), actor.ID)
	if err != nil {
		httpError(w, err)
		return
	}
	if !freshActor.IsAdmin || freshActor.AuthVersion != s.AuthVersion {
		httpFail(w, 401, "login required")
		return
	}
	if !verifyUserPassword(freshActor, body.Password) {
		httpFail(w, 400, "current password is incorrect")
		return
	}
	actor = freshActor
	target, err := h.repo.UserByID(r.Context(), id)
	if err != nil {
		httpError(w, err)
		return
	}
	if target.IsAdmin || target.ID == actor.ID {
		httpFail(w, 403, "use own password settings")
		return
	}
	if target.Username != body.Username {
		httpFail(w, 409, "target account changed")
		return
	}
	hash, err := hashPassword(target.Username)
	if err == nil {
		err = repo.ResetManagedPassword(r.Context(), actor, target, hash)
	}
	if err != nil {
		httpError(w, err)
		return
	}
	h.accel.InvalidateUser(r.Context(), target.ID)
	httpJSON(w, 200, map[string]any{"reset": true, "username": target.Username, "initial_password_same_as_username": true, "data_preserved": true})
}
