package backend

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"time"

	"github.com/redis/go-redis/v9"
)

type redisSessions struct {
	client *redis.Client
	prefix string
}

var redisPrefixRE = regexp.MustCompile(`^[A-Za-z0-9:_.-]{1,160}$`)
var sessionIDRE = regexp.MustCompile(`^[A-Za-z0-9_-]{1,128}$`)
var bearerRE = regexp.MustCompile(`^[A-Za-z0-9_-]{43}$`)

// Full first-time backfills can queue behind other users. This is a fixed hard
// deadline, never refreshed by progress or polling; launch tickets remain 60s.
const syncSessionLifetime = 4 * time.Hour

// NewSessions isolates keys by deployment/database; the prefix is not user input.
func NewSessions(client *redis.Client, prefix string) SessionStore {
	if client == nil || !redisPrefixRE.MatchString(prefix) {
		panic("invalid Redis session configuration")
	}
	return &redisSessions{client: client, prefix: prefix + ":"}
}
func opaqueToken() (string, error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(b), nil
}
func digest(value string) string {
	sum := sha256.Sum256([]byte(value))
	return hex.EncodeToString(sum[:])
}
func (s *redisSessions) key(kind, token string) string { return s.prefix + kind + ":" + digest(token) }
func (s *redisSessions) jobKey(id string) string       { return s.prefix + "job:" + id }
func csrfFor(token string) string                      { return digest("browser-csrf:" + token) }

func (s *redisSessions) CreateInvite(ctx context.Context) (string, error) {
	token, err := opaqueToken()
	if err != nil {
		return "", err
	}
	ok, err := s.client.SetNX(ctx, s.key("invite", token), "1", 24*time.Hour).Result()
	if err != nil {
		return "", err
	}
	if !ok {
		return "", ErrConflict
	}
	return token, nil
}
func (s *redisSessions) ConsumeInvite(ctx context.Context, token string) error {
	if !bearerRE.MatchString(token) {
		return ErrExpired
	}
	_, err := s.client.GetDel(ctx, s.key("invite", token)).Result()
	if errors.Is(err, redis.Nil) {
		return ErrExpired
	}
	return err
}

type browserRecord struct {
	UserID      string `json:"user_id"`
	AuthVersion int64  `json:"auth_version"`
}

func (s *redisSessions) NewBrowserSession(ctx context.Context, userID string, authVersion int64) (string, BrowserSession, error) {
	return s.newBrowserSession(ctx, userID, authVersion, 12*time.Hour)
}
func (s *redisSessions) NewRememberedBrowserSession(ctx context.Context, userID string, authVersion int64) (string, BrowserSession, error) {
	return s.newBrowserSession(ctx, userID, authVersion, 30*24*time.Hour)
}
func (s *redisSessions) newBrowserSession(ctx context.Context, userID string, authVersion int64, ttl time.Duration) (string, BrowserSession, error) {
	if !sessionIDRE.MatchString(userID) || authVersion < 1 {
		return "", BrowserSession{}, ErrInvalid
	}
	token, err := opaqueToken()
	if err != nil {
		return "", BrowserSession{}, err
	}
	// CSRF is derived from the unknown bearer; neither credential is persisted.
	payload, err := json.Marshal(browserRecord{UserID: userID, AuthVersion: authVersion})
	if err != nil {
		return "", BrowserSession{}, err
	}
	ok, err := s.client.SetNX(ctx, s.key("browser", token), payload, ttl).Result()
	if err != nil {
		return "", BrowserSession{}, err
	}
	if !ok {
		return "", BrowserSession{}, ErrConflict
	}
	return token, BrowserSession{UserID: userID, CSRF: csrfFor(token), AuthVersion: authVersion}, nil
}
func (s *redisSessions) BrowserSession(ctx context.Context, token string) (BrowserSession, error) {
	if !bearerRE.MatchString(token) {
		return BrowserSession{}, ErrUnauthorized
	}
	payload, err := s.client.Get(ctx, s.key("browser", token)).Result()
	if errors.Is(err, redis.Nil) {
		return BrowserSession{}, ErrUnauthorized
	}
	if err != nil {
		return BrowserSession{}, err
	}
	var record browserRecord
	if sessionIDRE.MatchString(payload) {
		// Pre-migration sessions are valid only until the first password change.
		record = browserRecord{UserID: payload, AuthVersion: 1}
	} else if json.Unmarshal([]byte(payload), &record) != nil {
		return BrowserSession{}, ErrUnauthorized
	}
	if !sessionIDRE.MatchString(record.UserID) || record.AuthVersion < 1 {
		return BrowserSession{}, ErrUnauthorized
	}
	return BrowserSession{UserID: record.UserID, CSRF: csrfFor(token), AuthVersion: record.AuthVersion}, nil
}
func (s *redisSessions) DeleteBrowserSession(ctx context.Context, token string) error {
	if !bearerRE.MatchString(token) {
		return ErrUnauthorized
	}
	return s.client.Del(ctx, s.key("browser", token)).Err()
}

var createTicketScript = redis.NewScript(`
if redis.call('EXISTS',KEYS[1])==1 or redis.call('EXISTS',KEYS[2])==1 then return 0 end
local now=redis.call('TIME');local expires=tonumber(now[1])*1000+math.floor(tonumber(now[2])/1000)+60000
redis.call('HSET',KEYS[2],'owner',ARGV[1],'payload',ARGV[2],'expires_ms',expires,'claimed','0','version','0','auth_version',ARGV[4])
redis.call('EXPIRE',KEYS[2],86400)
redis.call('SET',KEYS[1],ARGV[3],'EX',60)
return 1`)

func (s *redisSessions) CreateTicket(ctx context.Context, userID, expectedAccount string, queue int, authVersion int64, modes ...string) (Ticket, error) {
	mode := SyncModeIncremental
	if len(modes) > 1 {
		return Ticket{}, ErrInvalid
	}
	if len(modes) == 1 {
		mode = normalizeSyncMode(modes[0])
	}
	if !ValidSyncMode(mode) || (mode == SyncModeFull && expectedAccount == "") {
		return Ticket{}, ErrInvalid
	}
	if !sessionIDRE.MatchString(userID) || (expectedAccount != "" && !sessionIDRE.MatchString(expectedAccount)) || queue <= 0 || queue > 100000 || authVersion < 1 {
		return Ticket{}, ErrInvalid
	}
	token, err := opaqueToken()
	if err != nil {
		return Ticket{}, err
	}
	id, err := opaqueToken()
	if err != nil {
		return Ticket{}, err
	}
	job := SyncJob{ID: id, UserID: userID, AuthVersion: authVersion, ExpectedAccountID: expectedAccount, QueueID: queue, Mode: mode, State: "started", StartedAt: time.Now().UnixMilli(), ExpiresAt: time.Now().UTC().Add(time.Minute)}
	payload, err := json.Marshal(job)
	if err != nil {
		return Ticket{}, err
	}
	ok, err := createTicketScript.Run(ctx, s.client, []string{s.key("ticket", token), s.jobKey(id)}, userID, string(payload), id, authVersion).Int()
	if err != nil {
		return Ticket{}, err
	}
	if ok != 1 {
		return Ticket{}, ErrConflict
	}
	return Ticket{SyncID: id, Ticket: token, ExpiresIn: 60}, nil
}

var claimTicketScript = redis.NewScript(`
local id=redis.call('GET',KEYS[1]);if not id then return 0 end
local jobkey=ARGV[1]..id
if redis.call('EXISTS',jobkey)==0 or redis.call('HGET',jobkey,'claimed')~='0' then return 0 end
if redis.call('EXISTS',KEYS[2])==1 then return -1 end
local now=redis.call('TIME');local at=tonumber(now[1])*1000+math.floor(tonumber(now[2])/1000)
if tonumber(redis.call('HGET',jobkey,'expires_ms'))<=at then return 0 end
local payload=cjson.decode(redis.call('HGET',jobkey,'payload'));payload.version=1;payload.state='started'
local lifetime=tonumber(ARGV[2])
redis.call('HSET',jobkey,'claimed','1','expires_ms',at+lifetime,'version','1','payload',cjson.encode(payload))
redis.call('SET',KEYS[2],id,'PX',lifetime)
redis.call('DEL',KEYS[1])
return id`)

func (s *redisSessions) ClaimTicket(ctx context.Context, ticket string) (string, SyncJob, error) {
	if !bearerRE.MatchString(ticket) {
		return "", SyncJob{}, ErrExpired
	}
	token, err := opaqueToken()
	if err != nil {
		return "", SyncJob{}, err
	}
	value, err := claimTicketScript.Run(ctx, s.client, []string{s.key("ticket", ticket), s.key("sync", token)}, s.prefix+"job:", syncSessionLifetime.Milliseconds()).Result()
	if err != nil {
		return "", SyncJob{}, err
	}
	id, ok := value.(string)
	if !ok {
		if value == int64(-1) {
			return "", SyncJob{}, ErrConflict
		}
		return "", SyncJob{}, ErrExpired
	}
	job, err := s.readJob(ctx, id, "", true)
	if err != nil {
		return "", SyncJob{}, err
	}
	return token, job, nil
}

var readJobScript = redis.NewScript(`
if redis.call('EXISTS',KEYS[1])==0 then return 0 end
local owner=redis.call('HGET',KEYS[1],'owner')
if ARGV[1]~='' and owner~=ARGV[1] then return 0 end
local payload=redis.call('HGET',KEYS[1],'payload');local expires=redis.call('HGET',KEYS[1],'expires_ms')
if ARGV[2]=='1' then
 local now=redis.call('TIME');local at=tonumber(now[1])*1000+math.floor(tonumber(now[2])/1000)
 local job=cjson.decode(payload)
 if tonumber(expires)<=at or redis.call('HGET',KEYS[1],'claimed')~='1' or job.state=='completed' or job.state=='failed' then return -1 end
end
return {owner,payload,expires,redis.call('HGET',KEYS[1],'auth_version') or '1'}`)

func (s *redisSessions) readJob(ctx context.Context, id, owner string, active bool) (SyncJob, error) {
	if !bearerRE.MatchString(id) {
		return SyncJob{}, ErrNotFound
	}
	check := "0"
	if active {
		check = "1"
	}
	value, err := readJobScript.Run(ctx, s.client, []string{s.jobKey(id)}, owner, check).Result()
	if err != nil {
		return SyncJob{}, err
	}
	values, ok := value.([]any)
	if !ok {
		if value == int64(-1) {
			return SyncJob{}, ErrExpired
		}
		return SyncJob{}, ErrNotFound
	}
	if len(values) != 4 {
		return SyncJob{}, errors.New("invalid Redis sync record")
	}
	ownerValue, ok := values[0].(string)
	if !ok {
		return SyncJob{}, errors.New("invalid Redis owner record")
	}
	payload, ok := values[1].(string)
	if !ok {
		return SyncJob{}, errors.New("invalid Redis payload record")
	}
	expiry, ok := values[2].(string)
	if !ok {
		return SyncJob{}, errors.New("invalid Redis expiry record")
	}
	expires, err := strconv.ParseInt(expiry, 10, 64)
	if err != nil {
		return SyncJob{}, errors.New("invalid Redis expiry")
	}
	var job SyncJob
	if err = json.Unmarshal([]byte(payload), &job); err != nil {
		return SyncJob{}, errors.New("invalid Redis sync payload")
	}
	if !validSyncWork(job.Work) || job.WorkAt < 0 || !validSyncJobVersions(job) || !ValidSyncMode(job.Mode) || (job.Mode == SyncModeFull && job.ExpectedAccountID == "") {
		return SyncJob{}, errors.New("invalid Redis work progress")
	}
	job.UserID = ownerValue
	version, ok := values[3].(string)
	if !ok {
		return SyncJob{}, errors.New("invalid Redis auth version")
	}
	job.AuthVersion, err = strconv.ParseInt(version, 10, 64)
	if err != nil || job.AuthVersion < 1 {
		return SyncJob{}, errors.New("invalid Redis auth version")
	}
	job.ExpiresAt = time.UnixMilli(expires).UTC()
	return job, nil
}
func (s *redisSessions) SyncSession(ctx context.Context, token string) (SyncJob, error) {
	return s.syncJob(ctx, token, true)
}

// SyncReceipt permits read-only confirmation until the original bearer expires.
// It never restores write access to a completed or failed job.
func (s *redisSessions) SyncReceipt(ctx context.Context, token string) (SyncJob, error) {
	return s.syncJob(ctx, token, false)
}
func (s *redisSessions) syncJob(ctx context.Context, token string, active bool) (SyncJob, error) {
	if !bearerRE.MatchString(token) {
		return SyncJob{}, ErrUnauthorized
	}
	id, err := s.client.Get(ctx, s.key("sync", token)).Result()
	if errors.Is(err, redis.Nil) {
		return SyncJob{}, ErrExpired
	}
	if err != nil {
		return SyncJob{}, err
	}
	j, err := s.readJob(ctx, id, "", active)
	if err == nil && !time.Now().Before(j.ExpiresAt) {
		return SyncJob{}, ErrExpired
	}
	return j, err
}
func (s *redisSessions) Job(ctx context.Context, userID, id string) (SyncJob, error) {
	if !sessionIDRE.MatchString(userID) {
		return SyncJob{}, ErrNotFound
	}
	return s.readJob(ctx, id, userID, false)
}

// Increment just the committed counter on the latest job. Progress and uploads
// from two concurrent batches must not need to race on an old job snapshot.
// The short-lived marker makes a Redis retry of the same increment idempotent.
var recordUploadScript = redis.NewScript(`
if redis.call('GET',KEYS[2])~=ARGV[1] then return -1 end
if redis.call('HGET',KEYS[1],'owner')~=ARGV[2] or redis.call('HGET',KEYS[1],'auth_version')~=ARGV[4] then return -1 end
if redis.call('EXISTS',KEYS[3])==1 then return 1 end
local now=redis.call('TIME'); local at=tonumber(now[1])*1000+math.floor(tonumber(now[2])/1000)
if redis.call('HGET',KEYS[1],'claimed')~='1' or tonumber(redis.call('HGET',KEYS[1],'expires_ms'))<=at then return -1 end
local job=cjson.decode(redis.call('HGET',KEYS[1],'payload'))
if (job.state~='ready' and job.state~='failed') or job.account_id~=ARGV[3] then return -2 end
job.uploaded=job.uploaded+tonumber(ARGV[5])
if job.uploaded>1000000 then return -2 end
if job.state=='ready' then job.progress_at_ms=math.max(job.progress_at_ms or 0,at) end
job.version=job.version+1
redis.call('HSET',KEYS[1],'payload',cjson.encode(job),'version',job.version)
redis.call('SET',KEYS[3],'1','EX',120)
return 1`)

func (s *redisSessions) RecordUpload(ctx context.Context, token string, job SyncJob, count int) error {
	if job.State != "ready" || !bearerRE.MatchString(token) || !bearerRE.MatchString(job.ID) || !sessionIDRE.MatchString(job.UserID) ||
		!sessionIDRE.MatchString(job.AccountID) || count < 1 || count > 10 {
		return ErrInvalid
	}
	receipt, err := opaqueToken()
	if err != nil {
		return err
	}
	keys := []string{s.jobKey(job.ID), s.key("sync", token), s.key("upload-ack", receipt)}
	result, err := recordUploadScript.Run(ctx, s.client, keys, job.ID, job.UserID, job.AccountID, job.AuthVersion, count).Int()
	if err != nil {
		return err
	}
	switch result {
	case 1:
		return nil
	case -1:
		return ErrExpired
	default:
		return ErrConflict
	}
}

var updateJobScript = redis.NewScript(`
if redis.call('EXISTS',KEYS[1])==0 then return 0 end
if redis.call('HGET',KEYS[1],'owner')~=ARGV[1] then return 0 end
local now=redis.call('TIME');local at=tonumber(now[1])*1000+math.floor(tonumber(now[2])/1000)
local expiry=tonumber(redis.call('HGET',KEYS[1],'expires_ms'))
if expiry<=at or redis.call('HGET',KEYS[1],'claimed')~='1' then return -1 end
if tonumber(redis.call('HGET',KEYS[1],'version'))~=tonumber(ARGV[2]) then return -2 end
local old=cjson.decode(redis.call('HGET',KEYS[1],'payload'));local new=cjson.decode(ARGV[3])
if (old.mode or '')~=(new.mode or '') then return -3 end
local versionHandshake=false
if (old.required_version or '')~='' then
 if (old.required_version or '')~=(new.required_version or '') or (old.client_version or '')~=(new.client_version or '') then return -3 end
elseif (new.required_version or '')~='' or (new.client_version or '')~='' then
 if old.state~='started' or (new.required_version or '')=='' or (new.state~='started' and new.state~='failed') then return -3 end
 versionHandshake=true
end
if old.id~=new.id or old.queue_id~=new.queue_id or (old.expected_account_id or '')~=(new.expected_account_id or '') or expiry~=tonumber(ARGV[4]) then return -3 end
if new.mode=='full' and (new.account_change_confirmed==true or ((new.account_id or '')~='' and new.account_id~=new.expected_account_id)) then return -3 end
if (old.account_id or '')~='' and old.account_id~=new.account_id then return -3 end
if old.identity and old.identity~=cjson.null then
 if not new.identity or new.identity==cjson.null or old.identity.platform_id~=new.identity.platform_id or old.identity.puuid~=new.identity.puuid then return -3 end
end
if old.account_change_confirmed==true and new.account_change_confirmed~=true then return -3 end
if new.account_change_confirmed==true and old.account_change_confirmed~=true and not (old.state=='needs_binding' and new.state=='ready' and old.account_mismatch==true) then return -3 end
if (old.expected_account_id or '')~='' and (new.account_id or '')~='' and old.expected_account_id~=new.account_id and new.account_change_confirmed~=true then return -3 end
if new.uploaded<old.uploaded then return -3 end
if (new.started_at_ms or 0)~=(old.started_at_ms or 0) or (new.progress_at_ms or 0)<(old.progress_at_ms or 0) or (new.phase_at_ms or 0)<(old.phase_at_ms or 0) or (new.work_at_ms or 0)<(old.work_at_ms or 0) then return -3 end
if (new.scanned or 0)<(old.scanned or 0) or (new.pages or 0)<(old.pages or 0) or (new.skipped or 0)<(old.skipped or 0) then return -3 end
local transitions={started={needs_binding=true,ready=true,failed=true},needs_binding={ready=true,failed=true},ready={ready=true,completed=true,failed=true}}
if versionHandshake and new.state=='started' and (new.client_version or '')~='' and (new.account_id or '')=='' and (not new.identity or new.identity==cjson.null) then transitions.started.started=true end
if not transitions[old.state] or not transitions[old.state][new.state] then return -3 end
if (new.state=='ready' or new.state=='completed') and ((new.account_id or '')=='' or not new.identity or new.identity==cjson.null) then return -3 end
if new.state=='needs_binding' and (not new.identity or new.identity==cjson.null) then return -3 end
new.version=tonumber(ARGV[2])+1
redis.call('HSET',KEYS[1],'payload',cjson.encode(new),'version',new.version)
return 1`)

func (s *redisSessions) UpdateJob(ctx context.Context, job SyncJob, expectedVersion int) error {
	if !validSyncJobVersions(job) || !ValidSyncMode(job.Mode) || (job.Mode == SyncModeFull && job.ExpectedAccountID == "") {
		return ErrInvalid
	}
	if job.FailureDetail.Validate() != nil || (job.FailureDetail != nil && job.State != "failed") {
		return ErrInvalid
	}
	if !validSyncPhase(job.Phase) || !validSyncWork(job.Work) || job.WorkAt < 0 || job.PhaseAt < 0 || job.ProgressAt < 0 || job.StartedAt < 0 {
		return ErrInvalid
	}
	if job.Scanned < 0 || job.Scanned > 100000 || job.Pages < 0 || job.Pages > 10000 || job.Skipped < 0 || job.Skipped > job.Scanned || !validStopReason(job.StopReason) || (job.Message != "" && !validFailureCode(job.Message)) {
		return ErrInvalid
	}
	if !bearerRE.MatchString(job.ID) || !sessionIDRE.MatchString(job.UserID) || expectedVersion < 1 || job.Uploaded < 0 || job.Uploaded > 1000000 {
		return ErrInvalid
	}
	if job.AccountID != "" && !sessionIDRE.MatchString(job.AccountID) {
		return ErrInvalid
	}
	if job.Identity != nil && (!sessionIDRE.MatchString(job.Identity.PlatformID) || !sessionIDRE.MatchString(job.Identity.PUUID) || len(job.Identity.GameName) > 256 || len(job.Identity.TagLine) > 64) {
		return ErrInvalid
	}
	job.Version = expectedVersion + 1
	payload, err := json.Marshal(job)
	if err != nil {
		return err
	}
	n, err := updateJobScript.Run(ctx, s.client, []string{s.jobKey(job.ID)}, job.UserID, expectedVersion, string(payload), job.ExpiresAt.UnixMilli()).Int()
	if err != nil {
		return err
	}
	switch n {
	case 1:
		return nil
	case 0:
		return ErrNotFound
	case -1:
		return ErrExpired
	case -2:
		return ErrConflict
	default:
		return ErrInvalid
	}
}

var allowScript = redis.NewScript(`local count=redis.call('INCR',KEYS[1]);if count==1 then redis.call('PEXPIRE',KEYS[1],ARGV[2]) end;if count<=tonumber(ARGV[1]) then return 1 end;return 0`)

func (s *redisSessions) Allow(ctx context.Context, key string, limit int, window time.Duration) (bool, error) {
	if len(key) < 1 || len(key) > 512 || limit < 1 || limit > 1000000 || window < time.Second || window > 24*time.Hour {
		return false, fmt.Errorf("invalid rate limit: %w", ErrInvalid)
	}
	n, err := allowScript.Run(ctx, s.client, []string{s.key("limit", key)}, limit, window.Milliseconds()).Int()
	return n == 1, err
}
