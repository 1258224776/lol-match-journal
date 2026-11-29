package backend

import (
	"context"
	"encoding/json"
	"errors"
	"net/http/httptest"
	"os"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

func passwordIntegrationStore(t *testing.T) (*Store, context.Context) {
	t.Helper()
	name := os.Getenv("TEST_DATABASE")
	if name == "" {
		t.Skip("TEST_DATABASE not supplied; password integration requires an isolated cloud DB")
	}
	if !strings.HasPrefix(name, "lol_verify_") {
		t.Fatal("refusing non-test database")
	}
	cfg, err := pgxpool.ParseConfig("host=postgres user=lol_app dbname=" + name + " sslmode=disable")
	if err != nil {
		t.Fatal(err)
	}
	secret, err := os.ReadFile("/run/secrets/postgres_app")
	if err != nil {
		t.Fatal(err)
	}
	cfg.ConnConfig.Password = strings.TrimSpace(string(secret))
	cfg.MaxConns = 4
	ctx := context.Background()
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	s := &Store{Pool: pool}
	if err := s.Migrate(ctx); err != nil {
		t.Fatal(err)
	}
	return s, ctx
}

func passwordIntegrationUser(t *testing.T, s *Store, hash string) User {
	t.Helper()
	id, err := newID()
	if err != nil {
		t.Fatal(err)
	}
	u, err := s.CreateUser(context.Background(), "password_"+id[:16], hash)
	if err != nil {
		t.Fatal(err)
	}
	return u
}

func TestV2PasswordDatabaseIntegration(t *testing.T) {
	s, ctx := passwordIntegrationStore(t)
	u := passwordIntegrationUser(t, s, "old-hash")
	other := passwordIntegrationUser(t, s, "other-hash")
	if u.AuthVersion != 1 {
		t.Fatal("new user's version", u.AuthVersion)
	}
	identity := Identity{PlatformID: "HN1", PUUID: "password-" + u.ID}
	account, err := s.BindAccount(ctx, u.ID, identity)
	if err != nil {
		t.Fatal(err)
	}
	upload := databaseFixture(strconv.FormatInt(time.Now().UnixNano(), 10), 2400, "16.23.1")
	upload.CollectorPUUID, upload.Participants[0].PUUID = identity.PUUID, identity.PUUID
	if _, err := s.Ingest(ctx, u.ID, account.ID, upload); err != nil {
		t.Fatal(err)
	}
	before, err := s.MatchDetail(ctx, u.ID, upload.GameID())
	if err != nil {
		t.Fatal(err)
	}
	results := make(chan error, 2)
	for _, next := range []string{"next-hash-a", "next-hash-b"} {
		go func(next string) { results <- s.ChangePassword(ctx, u.ID, u.PasswordHash, next) }(next)
	}
	won, conflicted := 0, 0
	for i := 0; i < 2; i++ {
		err := <-results
		if err == nil {
			won++
		} else if errors.Is(err, ErrConflict) {
			conflicted++
		} else {
			t.Fatal(err)
		}
	}
	if won != 1 || conflicted != 1 {
		t.Fatal("CAS did not have exactly one winner", won, conflicted)
	}
	found, err := s.UserByID(ctx, u.ID)
	if err != nil || found.AuthVersion != 2 || found.PasswordHash == u.PasswordHash {
		t.Fatal("credential version update", err, found.AuthVersion)
	}
	byName, err := s.UserByName(ctx, u.Username)
	if err != nil || byName != found {
		t.Fatal("name lookup missing version", err)
	}
	otherFound, err := s.UserByID(ctx, other.ID)
	if err != nil || otherFound != other {
		t.Fatal("other user's credentials changed", err)
	}
	cancelled, cancel := context.WithCancel(ctx)
	cancel()
	if err := s.ChangePassword(cancelled, u.ID, found.PasswordHash, "must-not-commit"); err == nil {
		t.Fatal("cancelled password write succeeded")
	}
	afterFailure, err := s.UserByID(ctx, u.ID)
	if err != nil || afterFailure != found {
		t.Fatal("failed write changed credentials", err)
	}
	if err := s.ChangePassword(ctx, u.ID, u.PasswordHash, "stale-write"); !errors.Is(err, ErrConflict) {
		t.Fatal("stale CAS accepted", err)
	}
	if got, err := s.Account(ctx, u.ID, account.ID); err != nil || got.ID != account.ID {
		t.Fatal("account lost", err)
	}
	after, err := s.MatchDetail(ctx, u.ID, upload.GameID())
	if err != nil || string(before) != string(after) {
		t.Fatal("password change mutated matches", err)
	}
	if _, err := s.UserByID(ctx, "missing-password-user"); !errors.Is(err, ErrNotFound) {
		t.Fatal(err)
	}
	for _, bad := range []string{"", found.PasswordHash, strings.Repeat("x", 1025)} {
		if err := s.ChangePassword(ctx, u.ID, found.PasswordHash, bad); !errors.Is(err, ErrInvalid) {
			t.Fatal("invalid hash update", err)
		}
	}

	// Verify the additive migration also backfills pre-existing users safely.
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	if _, err := tx.Exec(ctx, `CREATE TEMP TABLE users(id text PRIMARY KEY,password_hash text) ON COMMIT DROP; INSERT INTO users VALUES('legacy','preserved-hash')`); err != nil {
		t.Fatal(err)
	}
	migration, err := migrations.ReadFile("migrations/006_auth_version.sql")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := tx.Exec(ctx, string(migration)); err != nil {
		t.Fatal(err)
	}
	var version int64
	var hash string
	if err := tx.QueryRow(ctx, "SELECT auth_version,password_hash FROM users WHERE id='legacy'").Scan(&version, &hash); err != nil || version != 1 || hash != "preserved-hash" {
		t.Fatal("legacy migration", version, err)
	}
}

type pausedBrowserCreation struct {
	SessionStore
	arrived chan struct{}
	release chan struct{}
}

func (s *pausedBrowserCreation) NewBrowserSession(ctx context.Context, user string, version int64) (string, BrowserSession, error) {
	close(s.arrived)
	<-s.release
	return s.SessionStore.NewBrowserSession(ctx, user, version)
}

func TestV2PasswordDatabaseAndRedisIntegration(t *testing.T) {
	sessions, client, ctx := integrationSessions(t)
	repo, _ := passwordIntegrationStore(t)
	hash, err := HashPassword(passwordBefore)
	if err != nil {
		t.Fatal(err)
	}
	u := passwordIntegrationUser(t, repo, hash)
	other := passwordIntegrationUser(t, repo, hash)
	token, session, err := sessions.NewBrowserSession(ctx, u.ID, u.AuthVersion)
	if err != nil {
		t.Fatal(err)
	}
	second, _, err := sessions.NewBrowserSession(ctx, u.ID, u.AuthVersion)
	if err != nil {
		t.Fatal(err)
	}
	otherToken, _, err := sessions.NewBrowserSession(ctx, other.ID, other.AuthVersion)
	if err != nil {
		t.Fatal(err)
	}
	legacyToken, err := opaqueToken()
	if err != nil {
		t.Fatal(err)
	}
	if err := client.Set(ctx, sessions.key("browser", legacyToken), u.ID, time.Hour).Err(); err != nil {
		t.Fatal(err)
	}
	ticket, err := sessions.CreateTicket(ctx, u.ID, "", 2400, u.AuthVersion)
	if err != nil {
		t.Fatal(err)
	}
	pending, err := sessions.CreateTicket(ctx, u.ID, "", 2400, u.AuthVersion)
	if err != nil {
		t.Fatal(err)
	}
	syncToken, _, err := sessions.ClaimTicket(ctx, ticket.Ticket)
	if err != nil {
		t.Fatal(err)
	}
	h := NewHandler(repo, sessions, strings.Repeat("a", 32), nil, true)
	if w := httpRequest(h, "GET", "/api/v2/auth/me", "", legacyToken, "", ""); w.Code != 200 {
		t.Fatal("legacy session not compatible", w.Code)
	}
	paused := &pausedBrowserCreation{SessionStore: sessions, arrived: make(chan struct{}), release: make(chan struct{})}
	racingHandler := NewHandler(repo, paused, strings.Repeat("a", 32), nil, true)
	loginJSON := func(password string) string {
		data, _ := json.Marshal(map[string]string{"username": u.Username, "password": password})
		return string(data)
	}
	loginResult := make(chan *httptest.ResponseRecorder, 1)
	go func() {
		loginResult <- httpRequest(racingHandler, "POST", "/api/v2/auth/login", loginJSON(passwordBefore), "", "", "")
	}()
	select {
	case <-paused.arrived:
	case <-time.After(10 * time.Second):
		close(paused.release)
		t.Fatal("old login did not reach session creation")
	}
	w := httpRequest(h, "POST", "/api/v2/auth/password", passwordBody(passwordBefore, passwordAfter), token, "", session.CSRF)
	close(paused.release)
	oldLogin := <-loginResult
	if w.Code != 200 || oldLogin.Code != 401 {
		t.Fatal("reset/login race", w.Code, oldLogin.Code)
	}
	for _, old := range []string{token, second, legacyToken} {
		if w := httpRequest(h, "GET", "/api/v2/auth/me", "", old, "", ""); w.Code != 401 {
			t.Fatal("old browser survived", w.Code)
		}
	}
	if w := httpRequest(h, "GET", "/api/v2/auth/me", "", otherToken, "", ""); w.Code != 200 {
		t.Fatal("other user revoked", w.Code)
	}
	if w := httpRequest(h, "GET", "/api/v2/sync/status", "", "", syncToken, ""); w.Code != 401 {
		t.Fatal("old sync survived", w.Code)
	}
	if w := httpRequest(h, "POST", "/api/v2/sync/claim", `{"ticket":"`+pending.Ticket+`"}`, "", "", ""); w.Code != 401 {
		t.Fatal("old ticket survived", w.Code)
	}
	if w := httpRequest(h, "POST", "/api/v2/auth/login", loginJSON(passwordBefore), "", "", ""); w.Code != 401 {
		t.Fatal("old password accepted", w.Code)
	}
	fresh := httpRequest(h, "POST", "/api/v2/auth/login", loginJSON(passwordAfter), "", "", "")
	if fresh.Code != 200 {
		t.Fatal("fresh login failed", fresh.Code, fresh.Body)
	}
	freshToken := fresh.Result().Cookies()[0].Value
	if w := httpRequest(h, "GET", "/api/v2/auth/me", "", freshToken, "", ""); w.Code != 200 {
		t.Fatal("fresh login unusable", w.Code)
	}
	var login struct {
		CSRF string `json:"csrf"`
	}
	if err := json.Unmarshal(fresh.Body.Bytes(), &login); err != nil {
		t.Fatal(err)
	}
	issued := httpRequest(h, "POST", "/api/v2/sync/tickets", `{"queue_id":2400}`, freshToken, "", login.CSRF)
	if issued.Code != 201 {
		t.Fatal("fresh ticket issuance", issued.Code, issued.Body)
	}
	var freshTicket Ticket
	if err := json.Unmarshal(issued.Body.Bytes(), &freshTicket); err != nil {
		t.Fatal(err)
	}
	claimed := httpRequest(h, "POST", "/api/v2/sync/claim", `{"ticket":"`+freshTicket.Ticket+`","client_version":"`+MinimumSyncerVersion+`"}`, "", "", "")
	if claimed.Code != 200 || strings.Contains(claimed.Body.String(), "auth_version") {
		t.Fatal("fresh ticket claim", claimed.Code, claimed.Body)
	}
}
