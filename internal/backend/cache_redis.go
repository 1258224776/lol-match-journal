package backend

import (
	"context"
	"encoding/json"
	"errors"
	"strconv"
	"sync"
	"time"

	"github.com/redis/go-redis/v9"
)

// RedisAccel provides optional, fail-closed L1+Redis L2 acceleration for hot
// reads, authenticated user validation, account ownership checks, immutable
// match details, and leaderboard snapshots. Redis errors NEVER fail open.
type RedisAccel struct {
	client *redis.Client
	prefix string

	userMu sync.RWMutex
	userL1 map[string]cachedUser

	acctMu sync.RWMutex
	acctL1 map[string]cachedAccount

	verMu sync.RWMutex
	verL1 map[string]cachedEpoch

	sessMu sync.RWMutex
	sessL1 map[string]cachedSession

	detailMu sync.RWMutex
	detailL1 map[string]cachedBytes
	detailSz int
}

type cachedSession struct {
	session BrowserSession
	expires time.Time
}

type cachedUser struct {
	user    User
	expires time.Time
}
type cachedAccount struct {
	account Account
	expires time.Time
}
type cachedEpoch struct {
	epoch   int64
	expires time.Time
}
type cachedBytes struct {
	body    json.RawMessage
	expires time.Time
}

const (
	userL1TTL     = 2 * time.Second
	userL2TTL     = 30 * time.Second
	acctL1TTL     = 5 * time.Second
	acctL2TTL     = 60 * time.Second
	verL1TTL      = 1 * time.Second
	detailL1TTL   = 60 * time.Second
	detailL2TTL   = 30 * time.Minute
	detailL1Max   = 4 * 1024 * 1024
	analysisL2TTL = 60 * time.Second
	annualL2TTL   = 10 * time.Minute
	rankingL2TTL  = 30 * time.Second
)

func NewRedisAccel(client *redis.Client, prefix string) *RedisAccel {
	if client == nil {
		return nil
	}
	return &RedisAccel{
		client:   client,
		prefix:   prefix + ":acc:",
		userL1:   make(map[string]cachedUser, 256),
		acctL1:   make(map[string]cachedAccount, 256),
		verL1:    make(map[string]cachedEpoch, 256),
		sessL1:   make(map[string]cachedSession, 512),
		detailL1: make(map[string]cachedBytes, 64),
	}
}

func (a *RedisAccel) GetBrowserSession(ctx context.Context, token string, load func(context.Context, string) (BrowserSession, error)) (BrowserSession, error) {
	if a == nil {
		return load(ctx, token)
	}
	now := time.Now()
	a.sessMu.RLock()
	if entry, ok := a.sessL1[token]; ok && now.Before(entry.expires) {
		a.sessMu.RUnlock()
		return entry.session, nil
	}
	a.sessMu.RUnlock()
	s, err := load(ctx, token)
	if err != nil {
		return BrowserSession{}, err
	}
	a.sessMu.Lock()
	if len(a.sessL1) > 4096 {
		for k, v := range a.sessL1 {
			if !now.Before(v.expires) || len(a.sessL1) > 2048 {
				delete(a.sessL1, k)
			}
		}
	}
	a.sessL1[token] = cachedSession{session: s, expires: now.Add(userL1TTL)}
	a.sessMu.Unlock()
	return s, nil
}

func (a *RedisAccel) InvalidateBrowserSession(token string) {
	if a == nil || token == "" {
		return
	}
	a.sessMu.Lock()
	delete(a.sessL1, token)
	a.sessMu.Unlock()
}

type cachedUserPayload struct {
	User        User  `json:"u"`
	AuthVersion int64 `json:"v"`
}

func (a *RedisAccel) userKey(id string) string           { return a.prefix + "u:" + id }
func (a *RedisAccel) acctKey(u, id string) string        { return a.prefix + "a:" + u + ":" + id }
func (a *RedisAccel) epochKey(u, id string) string       { return a.prefix + "e:" + u + ":" + id }
func (a *RedisAccel) detailKey(gameID string) string     { return a.prefix + "md:" + gameID }
func (a *RedisAccel) rankingKey(k rankingCacheKey) string {
	return a.prefix + "rk:" + k.Metric + ":" + k.Period + ":" + k.Patch
}

// GetUser reads cached user auth state (including AuthVersion) with strict
// fail-closed semantics: any Redis error transparently falls through to Postgres.
// PasswordHash is intentionally never serialized into Redis.
func (a *RedisAccel) GetUser(ctx context.Context, id string, load func(context.Context, string) (User, error)) (User, error) {
	if a == nil {
		return load(ctx, id)
	}
	now := time.Now()
	a.userMu.RLock()
	if entry, ok := a.userL1[id]; ok && now.Before(entry.expires) {
		a.userMu.RUnlock()
		return entry.user, nil
	}
	a.userMu.RUnlock()

	raw, err := a.client.Get(ctx, a.userKey(id)).Bytes()
	if err == nil && len(raw) > 0 {
		var p cachedUserPayload
		if json.Unmarshal(raw, &p) == nil && p.User.ID == id && p.AuthVersion >= 1 {
			p.User.AuthVersion = p.AuthVersion
			a.putUserL1(id, p.User, now)
			return p.User, nil
		}
	}

	u, err := load(ctx, id)
	if err != nil {
		return User{}, err
	}
	// Strip password hash before caching in memory or Redis.
	safe := u
	safe.PasswordHash = ""
	a.putUserL1(id, safe, now)
	if encoded, e := json.Marshal(cachedUserPayload{User: safe, AuthVersion: safe.AuthVersion}); e == nil {
		_ = a.client.Set(ctx, a.userKey(id), encoded, userL2TTL).Err()
	}
	return u, nil
}

func (a *RedisAccel) putUserL1(id string, u User, now time.Time) {
	a.userMu.Lock()
	if len(a.userL1) > 4096 {
		for k, v := range a.userL1 {
			if !now.Before(v.expires) || len(a.userL1) > 2048 {
				delete(a.userL1, k)
			}
		}
	}
	a.userL1[id] = cachedUser{user: u, expires: now.Add(userL1TTL)}
	a.userMu.Unlock()
}

// InvalidateUser immediately evicts L1 and Redis auth records on password
// changes, logout-all, profile edits, email verification, or admin resets.
func (a *RedisAccel) InvalidateUser(ctx context.Context, id string) {
	if a == nil || id == "" {
		return
	}
	a.userMu.Lock()
	delete(a.userL1, id)
	a.userMu.Unlock()
	delCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 2*time.Second)
	defer cancel()
	_ = a.client.Del(delCtx, a.userKey(id)).Err()
}

func (a *RedisAccel) GetAccount(ctx context.Context, userID, accountID string, load func(context.Context, string, string) (Account, error)) (Account, error) {
	if a == nil {
		return load(ctx, userID, accountID)
	}
	cacheKey := userID + ":" + accountID
	now := time.Now()
	a.acctMu.RLock()
	if entry, ok := a.acctL1[cacheKey]; ok && now.Before(entry.expires) {
		a.acctMu.RUnlock()
		return entry.account, nil
	}
	a.acctMu.RUnlock()

	raw, err := a.client.Get(ctx, a.acctKey(userID, accountID)).Bytes()
	if err == nil && len(raw) > 0 {
		var acct Account
		if json.Unmarshal(raw, &acct) == nil && acct.ID == accountID {
			acct.UserID = userID
			a.putAccountL1(cacheKey, acct, now)
			return acct, nil
		}
	}

	acct, err := load(ctx, userID, accountID)
	if err != nil {
		return Account{}, err
	}
	a.putAccountL1(cacheKey, acct, now)
	if encoded, e := json.Marshal(acct); e == nil {
		_ = a.client.Set(ctx, a.acctKey(userID, accountID), encoded, acctL2TTL).Err()
	}
	return acct, nil
}

func (a *RedisAccel) putAccountL1(key string, acct Account, now time.Time) {
	a.acctMu.Lock()
	if len(a.acctL1) > 4096 {
		for k, v := range a.acctL1 {
			if !now.Before(v.expires) || len(a.acctL1) > 2048 {
				delete(a.acctL1, k)
			}
		}
	}
	a.acctL1[key] = cachedAccount{account: acct, expires: now.Add(acctL1TTL)}
	a.acctMu.Unlock()
}

func (a *RedisAccel) InvalidateAccount(ctx context.Context, userID, accountID string) {
	if a == nil || userID == "" || accountID == "" {
		return
	}
	a.acctMu.Lock()
	delete(a.acctL1, userID+":"+accountID)
	a.acctMu.Unlock()
	delCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 2*time.Second)
	defer cancel()
	_ = a.client.Del(delCtx, a.acctKey(userID, accountID)).Err()
}

// AccountEpoch returns an O(1) monotonic cache version for an account so sync
// writes invalidate all cached patches/filters/pages with a single INCR.
func (a *RedisAccel) AccountEpoch(ctx context.Context, userID, accountID string) int64 {
	if a == nil {
		return 0
	}
	key := userID + ":" + accountID
	now := time.Now()
	a.verMu.RLock()
	if entry, ok := a.verL1[key]; ok && now.Before(entry.expires) {
		a.verMu.RUnlock()
		return entry.epoch
	}
	a.verMu.RUnlock()

	val, err := a.client.Get(ctx, a.epochKey(userID, accountID)).Int64()
	if errors.Is(err, redis.Nil) {
		val = 0
	} else if err != nil {
		return -1
	}
	a.verMu.Lock()
	if len(a.verL1) > 4096 {
		a.verL1 = make(map[string]cachedEpoch, 256)
	}
	a.verL1[key] = cachedEpoch{epoch: val, expires: now.Add(verL1TTL)}
	a.verMu.Unlock()
	return val
}

func (a *RedisAccel) BumpAccountEpoch(ctx context.Context, userID, accountID string) {
	if a == nil || userID == "" || accountID == "" {
		return
	}
	key := userID + ":" + accountID
	a.verMu.Lock()
	delete(a.verL1, key)
	a.verMu.Unlock()
	opCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 2*time.Second)
	defer cancel()
	if val, err := a.client.Incr(opCtx, a.epochKey(userID, accountID)).Result(); err == nil {
		_ = a.client.Expire(opCtx, a.epochKey(userID, accountID), 24*time.Hour).Err()
		a.verMu.Lock()
		a.verL1[key] = cachedEpoch{epoch: val, expires: time.Now().Add(verL1TTL)}
		a.verMu.Unlock()
	}
}

func (a *RedisAccel) GetAnalysisL2(ctx context.Context, k analysisCacheKey) (json.RawMessage, bool) {
	if a == nil {
		return nil, false
	}
	epoch := a.AccountEpoch(ctx, k.Filter.UserID, k.Filter.AccountID)
	if epoch < 0 {
		return nil, false
	}
	raw, err := a.client.Get(ctx, a.analysisRedisKey(k, epoch)).Bytes()
	if err != nil || len(raw) == 0 {
		return nil, false
	}
	if len(raw) >= 2 && raw[0] == 0x1f && raw[1] == 0x8b {
		plain, decErr := decodeParticipantsArchiveRaw(raw)
		if decErr != nil || len(plain) == 0 {
			return nil, false
		}
		return json.RawMessage(plain), true
	}
	return json.RawMessage(raw), true
}

func (a *RedisAccel) SetAnalysisL2(ctx context.Context, k analysisCacheKey, body json.RawMessage) {
	maxBytes := 512 * 1024
	ttl := analysisL2TTL
	if k.Endpoint == "annual2026" {
		maxBytes = 2 * 1024 * 1024
		ttl = annualL2TTL
	}
	if a == nil || len(body) == 0 || len(body) > maxBytes {
		return
	}
	epoch := a.AccountEpoch(ctx, k.Filter.UserID, k.Filter.AccountID)
	if epoch < 0 {
		return
	}
	payload := []byte(body)
	if k.Endpoint == "annual2026" {
		if gz, err := gzipCompressBytes(payload); err == nil && len(gz) > 0 {
			payload = gz
		}
	}
	opCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 2*time.Second)
	defer cancel()
	_ = a.client.Set(opCtx, a.analysisRedisKey(k, epoch), payload, ttl).Err()
}

func (a *RedisAccel) analysisRedisKey(k analysisCacheKey, epoch int64) string {
	return a.prefix + "an:" + k.Endpoint + ":" + k.Filter.UserID + ":" + k.Filter.AccountID +
		":v" + strconv.FormatInt(epoch, 10) +
		":q" + strconv.Itoa(k.Filter.QueueID) +
		":p" + k.Filter.Patch +
		":c" + strconv.Itoa(k.Filter.ChampionID) +
		":l" + strconv.Itoa(k.Filter.Limit) +
		":s" + k.Scope +
		":ch" + strconv.Itoa(k.Champion) +
		":cur" + k.Filter.Cursor
}

// GetMatchDetail caches immutable complete match details AFTER caller verifies
// account ownership (never bypasses per-user ownership check).
func (a *RedisAccel) GetMatchDetailL1L2(ctx context.Context, gameID string) (json.RawMessage, bool) {
	if a == nil || gameID == "" {
		return nil, false
	}
	now := time.Now()
	a.detailMu.RLock()
	if entry, ok := a.detailL1[gameID]; ok && now.Before(entry.expires) {
		out := append(json.RawMessage(nil), entry.body...)
		a.detailMu.RUnlock()
		return out, true
	}
	a.detailMu.RUnlock()

	gz, err := a.client.Get(ctx, a.detailKey(gameID)).Bytes()
	if err != nil || len(gz) == 0 {
		return nil, false
	}
	raw, err := decodeParticipantsArchiveRaw(gz)
	if err != nil || len(raw) == 0 {
		return nil, false
	}
	a.putDetailL1(gameID, raw, now)
	return json.RawMessage(raw), true
}

func (a *RedisAccel) SetMatchDetailL1L2(ctx context.Context, gameID string, body json.RawMessage) {
	if a == nil || gameID == "" || len(body) == 0 || len(body) > 512*1024 {
		return
	}
	a.putDetailL1(gameID, body, time.Now())
	if gz, err := gzipCompressBytes(body); err == nil && len(gz) <= 128*1024 {
		opCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 2*time.Second)
		defer cancel()
		_ = a.client.Set(opCtx, a.detailKey(gameID), gz, detailL2TTL).Err()
	}
}

func (a *RedisAccel) putDetailL1(gameID string, body []byte, now time.Time) {
	a.detailMu.Lock()
	if len(body) <= detailL1Max {
		for a.detailSz+len(body) > detailL1Max && len(a.detailL1) > 0 {
			for k, v := range a.detailL1 {
				a.detailSz -= len(v.body)
				delete(a.detailL1, k)
				break
			}
		}
		if prev, ok := a.detailL1[gameID]; ok {
			a.detailSz -= len(prev.body)
		}
		cp := append(json.RawMessage(nil), body...)
		a.detailL1[gameID] = cachedBytes{body: cp, expires: now.Add(detailL1TTL)}
		a.detailSz += len(cp)
	}
	a.detailMu.Unlock()
}

func (a *RedisAccel) GetRankingL2(ctx context.Context, key rankingCacheKey) (rankingSnapshot, bool) {
	if a == nil {
		return rankingSnapshot{}, false
	}
	raw, err := a.client.Get(ctx, a.rankingKey(key)).Bytes()
	if err != nil || len(raw) == 0 {
		return rankingSnapshot{}, false
	}
	var snap rankingSnapshot
	if json.Unmarshal(raw, &snap) != nil {
		return rankingSnapshot{}, false
	}
	return snap, true
}

func (a *RedisAccel) SetRankingL2(ctx context.Context, key rankingCacheKey, snap rankingSnapshot) {
	if a == nil || len(snap.Members) > 5000 {
		return
	}
	raw, err := json.Marshal(snap)
	if err != nil || len(raw) > 512*1024 {
		return
	}
	opCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 2*time.Second)
	defer cancel()
	_ = a.client.Set(opCtx, a.rankingKey(key), raw, rankingL2TTL).Err()
}
