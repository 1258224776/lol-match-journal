package backend

import (
	"context"
	"errors"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/redis/go-redis/v9"
)

func integrationSessions(t *testing.T) (*redisSessions, *redis.Client, context.Context) {
	t.Helper()
	prefix := os.Getenv("TEST_REDIS_PREFIX")
	if prefix == "" {
		t.Skip("TEST_REDIS_PREFIX not supplied; Redis integration requires isolated cloud namespace")
	}
	if !strings.HasPrefix(prefix, "lol_verify_") {
		t.Fatal("refusing non-test Redis prefix")
	}
	secret, err := os.ReadFile("/run/secrets/redis_password")
	if err != nil {
		t.Fatal(err)
	}
	address := os.Getenv("REDIS_ADDR")
	if address == "" {
		address = "redis:6379"
	}
	client := redis.NewClient(&redis.Options{Addr: address, Password: strings.TrimSpace(string(secret))})
	ctx := context.Background()
	if err := client.Ping(ctx).Err(); err != nil {
		t.Fatal(err)
	}
	unique, err := opaqueToken()
	if err != nil {
		t.Fatal(err)
	}
	sessions := NewSessions(client, prefix+":"+unique).(*redisSessions)
	t.Cleanup(func() {
		var cursor uint64
		for {
			keys, next, err := client.Scan(ctx, cursor, sessions.prefix+"*", 100).Result()
			if err != nil {
				t.Error(err)
				break
			}
			if len(keys) > 0 {
				if err := client.Del(ctx, keys...).Err(); err != nil {
					t.Error(err)
				}
			}
			cursor = next
			if cursor == 0 {
				break
			}
		}
		client.Close()
	})
	return sessions, client, ctx
}

func TestRedisInvitationAndBrowserSessions(t *testing.T) {
	s, client, ctx := integrationSessions(t)
	invite, err := s.CreateInvite(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if err = s.ConsumeInvite(ctx, invite); err != nil {
		t.Fatal(err)
	}
	if !errors.Is(s.ConsumeInvite(ctx, invite), ErrExpired) {
		t.Fatal("invite replay allowed")
	}
	token, created, err := s.NewBrowserSession(ctx, "user-a", 1)
	if err != nil {
		t.Fatal(err)
	}
	found, err := s.BrowserSession(ctx, token)
	if err != nil || found != created {
		t.Fatal("browser session", found, err)
	}
	stored, err := client.Get(ctx, s.key("browser", token)).Result()
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(stored, token) || strings.Contains(stored, created.CSRF) {
		t.Fatal("credential material persisted in Redis")
	}
	if created.CSRF == "" || created.CSRF == token {
		t.Fatal("CSRF must differ from bearer")
	}
	if err := s.DeleteBrowserSession(ctx, token); err != nil {
		t.Fatal(err)
	}
	if _, err := s.BrowserSession(ctx, token); !errors.Is(err, ErrUnauthorized) {
		t.Fatal("logout did not revoke token", err)
	}
}

func TestRedisCredentialVersionSnapshots(t *testing.T) {
	s, client, ctx := integrationSessions(t)
	for _, version := range []int64{1, 7} {
		token, created, err := s.NewBrowserSession(ctx, "user-a", version)
		if err != nil {
			t.Fatal(err)
		}
		found, err := s.BrowserSession(ctx, token)
		if err != nil || found.AuthVersion != version || created != found {
			t.Fatal("browser version not persisted", found.AuthVersion, err)
		}
	}
	for _, version := range []int64{0, -1} {
		if _, _, err := s.NewBrowserSession(ctx, "user-a", version); !errors.Is(err, ErrInvalid) {
			t.Fatal("invalid browser version", err)
		}
		if _, err := s.CreateTicket(ctx, "user-a", "", 2400, version); !errors.Is(err, ErrInvalid) {
			t.Fatal("invalid ticket version", err)
		}
	}
	legacy, err := opaqueToken()
	if err != nil {
		t.Fatal(err)
	}
	if err := client.Set(ctx, s.key("browser", legacy), "user-a", time.Hour).Err(); err != nil {
		t.Fatal(err)
	}
	if found, err := s.BrowserSession(ctx, legacy); err != nil || found.UserID != "user-a" || found.AuthVersion != 1 {
		t.Fatal("legacy version must be exactly one", err)
	}
	for _, invalid := range []string{`{}`, `{"user_id":"user-a"}`, `{"user_id":"user-a","auth_version":0}`, `{"user_id":"user-a","auth_version":-1}`, `{"user_id":"user-a","auth_version":"7"}`, `{"user_id":"","auth_version":1}`, `{`} {
		if err := client.Set(ctx, s.key("browser", legacy), invalid, time.Hour).Err(); err != nil {
			t.Fatal(err)
		}
		if _, err := s.BrowserSession(ctx, legacy); !errors.Is(err, ErrUnauthorized) {
			t.Fatal("corrupt browser accepted", err)
		}
	}
	ticket, err := s.CreateTicket(ctx, "user-a", "", 2400, 7)
	if err != nil {
		t.Fatal(err)
	}
	token, claimed, err := s.ClaimTicket(ctx, ticket.Ticket)
	if err != nil || claimed.AuthVersion != 7 {
		t.Fatal("ticket version lost at claim", err)
	}
	claimed.AuthVersion = 999 // UpdateJob must not change the credential snapshot.
	claimed.State, claimed.Message = "failed", "cancelled"
	if err := s.UpdateJob(ctx, claimed, claimed.Version); err != nil {
		t.Fatal(err)
	}
	if receipt, err := s.SyncReceipt(ctx, token); err != nil || receipt.AuthVersion != 7 {
		t.Fatal("credential snapshot changed during update", err)
	}
	legacyTicket, err := s.CreateTicket(ctx, "user-a", "", 2400, 1)
	if err != nil {
		t.Fatal(err)
	}
	if err := client.HDel(ctx, s.jobKey(legacyTicket.SyncID), "auth_version").Err(); err != nil {
		t.Fatal(err)
	}
	if _, job, err := s.ClaimTicket(ctx, legacyTicket.Ticket); err != nil || job.AuthVersion != 1 {
		t.Fatal("legacy sync version must be exactly one", err)
	}
}

func TestRedisTicketClaimIsAtomicAndScoped(t *testing.T) {
	s, client, ctx := integrationSessions(t)
	ticket, err := s.CreateTicket(ctx, "user-a", "account-a", 2400, 1)
	if err != nil {
		t.Fatal(err)
	}
	var wg sync.WaitGroup
	var mu sync.Mutex
	winners := 0
	var token string
	var job SyncJob
	for range 12 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			candidate, j, err := s.ClaimTicket(ctx, ticket.Ticket)
			mu.Lock()
			defer mu.Unlock()
			if err == nil {
				winners++
				token = candidate
				job = j
			} else if !errors.Is(err, ErrExpired) {
				t.Error(err)
			}
		}()
	}
	wg.Wait()
	if winners != 1 {
		t.Fatalf("ticket produced %d sync sessions", winners)
	}
	if job.UserID != "user-a" || job.ExpectedAccountID != "account-a" || job.QueueID != 2400 || job.State != "started" {
		t.Fatalf("wrong scope: %+v", job)
	}
	if _, err := s.Job(ctx, "user-b", job.ID); !errors.Is(err, ErrNotFound) {
		t.Fatal("job leaked to other user", err)
	}
	if _, err := s.SyncSession(ctx, token); err != nil {
		t.Fatal(err)
	}
	// Force an expired ticket, without an artificial blocking sleep.
	stale, err := s.CreateTicket(ctx, "user-a", "", 2400, 1)
	if err != nil {
		t.Fatal(err)
	}
	client.Del(ctx, s.key("ticket", stale.Ticket))
	if _, _, err := s.ClaimTicket(ctx, stale.Ticket); !errors.Is(err, ErrExpired) {
		t.Fatal("expired ticket accepted", err)
	}
}

func TestRedisJobCASPreservesOwnershipScopeAndLifetime(t *testing.T) {
	s, client, ctx := integrationSessions(t)
	ticket, err := s.CreateTicket(ctx, "user-a", "account-a", 2400, 1)
	if err != nil {
		t.Fatal(err)
	}
	token, job, err := s.ClaimTicket(ctx, ticket.Ticket)
	if err != nil {
		t.Fatal(err)
	}
	beforeTTL := client.PTTL(ctx, s.key("sync", token)).Val()
	for _, modify := range []func(*SyncJob){
		func(j *SyncJob) { j.UserID = "user-b" }, func(j *SyncJob) { j.QueueID = 450 },
		func(j *SyncJob) { j.ExpectedAccountID = "account-b" }, func(j *SyncJob) { j.ExpiresAt = j.ExpiresAt.Add(time.Hour) },
	} {
		changed := job
		modify(&changed)
		if err := s.UpdateJob(ctx, changed, job.Version); err == nil {
			t.Fatal("immutable scope mutation accepted")
		}
	}
	job.Identity = &Identity{PlatformID: "HN1", PUUID: "player-a"}
	job.AccountID = "account-a"
	job.State = "ready"
	if err := s.UpdateJob(ctx, job, job.Version); err != nil {
		t.Fatal(err)
	}
	if !errors.Is(s.UpdateJob(ctx, job, job.Version), ErrConflict) {
		t.Fatal("stale CAS accepted")
	}
	updated, err := s.SyncSession(ctx, token)
	if err != nil {
		t.Fatal(err)
	}
	if updated.Version != job.Version+1 || updated.UserID != "user-a" {
		t.Fatal("CAS result scope/version wrong")
	}
	updated.Identity = &Identity{PlatformID: "HN1", PUUID: "other-player"}
	if err := s.UpdateJob(ctx, updated, updated.Version); err == nil {
		t.Fatal("identity changed after binding")
	}
	if ttl := client.PTTL(ctx, s.key("sync", token)).Val(); ttl > beforeTTL {
		t.Fatal("job updates extended bearer lifetime")
	}
	updated, err = s.SyncSession(ctx, token)
	if err != nil {
		t.Fatal(err)
	}
	updated.State = "completed"
	if err := s.UpdateJob(ctx, updated, updated.Version); err != nil {
		t.Fatal(err)
	}
	if _, err := s.SyncSession(ctx, token); !errors.Is(err, ErrExpired) {
		t.Fatal("completed sync token remains active", err)
	}
	if receipt, err := s.SyncReceipt(ctx, token); err != nil || receipt.State != "completed" {
		t.Fatal("completed sync receipt unavailable", err)
	}
	if visible, err := s.Job(ctx, "user-a", job.ID); err != nil || visible.State != "completed" {
		t.Fatal("owner cannot see finished status", err)
	}
}

func TestRedisJobExpiryAndLimiter(t *testing.T) {
	s, client, ctx := integrationSessions(t)
	ticket, err := s.CreateTicket(ctx, "user-a", "", 2400, 1)
	if err != nil {
		t.Fatal(err)
	}
	token, job, err := s.ClaimTicket(ctx, ticket.Ticket)
	if err != nil {
		t.Fatal(err)
	}
	client.HSet(ctx, s.jobKey(job.ID), "expires_ms", 1)
	if _, err := s.SyncSession(ctx, token); !errors.Is(err, ErrExpired) {
		t.Fatal("expired job accepted", err)
	}
	if err := s.UpdateJob(ctx, job, job.Version); !errors.Is(err, ErrExpired) {
		t.Fatal("expired job mutable", err)
	}
	for i := 0; i < 3; i++ {
		ok, err := s.Allow(ctx, "login-user", 2, time.Minute)
		if err != nil || ok != (i < 2) {
			t.Fatal("rate limit", i, ok, err)
		}
	}
}

func TestRedisAccountSwitchRequiresPendingConfirmation(t *testing.T) {
	s, _, ctx := integrationSessions(t)
	ticket, err := s.CreateTicket(ctx, "user-a", "account-a", 2400, 1)
	if err != nil {
		t.Fatal(err)
	}
	token, j, err := s.ClaimTicket(ctx, ticket.Ticket)
	if err != nil {
		t.Fatal(err)
	}
	j.Identity = &Identity{PlatformID: "HN1", PUUID: "player-b"}
	j.ExpectedIdentity = &Identity{PlatformID: "HN1", PUUID: "player-a"}
	j.AccountMismatch = true
	j.BindingStatus = "bound_here"
	direct := j
	direct.State = "ready"
	direct.AccountID = "account-b"
	direct.AccountChangeConfirmed = true
	if err = s.UpdateJob(ctx, direct, j.Version); err == nil {
		t.Fatal("direct switch bypassed browser decision")
	}
	j.State = "needs_binding"
	if err = s.UpdateJob(ctx, j, j.Version); err != nil {
		t.Fatal(err)
	}
	j, err = s.SyncSession(ctx, token)
	if err != nil {
		t.Fatal(err)
	}
	unconfirmed := j
	unconfirmed.State = "ready"
	unconfirmed.AccountID = "account-b"
	if err = s.UpdateJob(ctx, unconfirmed, j.Version); err == nil {
		t.Fatal("switch without confirmation accepted")
	}
	j.State = "ready"
	j.AccountID = "account-b"
	j.AccountChangeConfirmed = true
	if err = s.UpdateJob(ctx, j, j.Version); err != nil {
		t.Fatal("confirmed switch rejected", err)
	}
	j, err = s.SyncSession(ctx, token)
	if err != nil {
		t.Fatal(err)
	}
	changed := j
	changed.AccountID = "account-c"
	if err = s.UpdateJob(ctx, changed, j.Version); err == nil {
		t.Fatal("confirmed target mutable")
	}
	j.Pages = 1
	j.Scanned = 2
	if err = s.UpdateJob(ctx, j, j.Version); err != nil {
		t.Fatal("confirmed sync progress rejected", err)
	}
}
