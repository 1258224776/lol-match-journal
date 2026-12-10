// Package syncer implements a bounded, one-shot sync; it never stores game tokens.
package syncer

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"lol.local/arena/internal/backend"
)

var ticketRE = regexp.MustCompile(`^[A-Za-z0-9_-]{43}$`)

func ParseURI(raw string) (string, error) {
	if len(raw) > 256 {
		return "", errors.New("同步链接过长，请从网页重新发起")
	}
	u, e := url.Parse(raw)
	if e != nil || u.Scheme != "haidou" || u.Host != "sync" || u.User != nil || (u.Path != "" && u.Path != "/") || u.RawPath != "" || u.Fragment != "" || u.Opaque != "" {
		return "", errors.New("同步链接无效，请从网页重新发起")
	}
	q, e := url.ParseQuery(u.RawQuery)
	if e != nil || len(q) != 1 || len(q["ticket"]) != 1 || !ticketRE.MatchString(q.Get("ticket")) {
		return "", errors.New("同步票据无效，请从网页重新发起")
	}
	return q.Get("ticket"), nil
}

type APIError struct {
	Status     int
	RetryAfter time.Duration
	code       string
}

func (e *APIError) FailureCode() string {
	if e.code != "" {
		return e.code
	}
	switch e.Status {
	case http.StatusUpgradeRequired:
		return "syncer_update_required"
	case 400, 413, 415, 422:
		return "invalid_data"
	case 401, 403, 410:
		return "auth_expired"
	case 409:
		return "conflict"
	case 429:
		return "rate_limited"
	case 500, 502, 503, 504:
		return "server_busy"
	default:
		return "network_error"
	}
}

func (e *APIError) Error() string {
	message := map[string]string{"syncer_update_required": "同步器版本过旧，请更新同步器后再发起同步", "invalid_data": "同步数据未通过校验，已保存记录会保留；请回网页查看失败位置并联系站长检查", "identity_changed": "当前游戏账号与同步任务不一致，请核对账号后重新发起", "auth_expired": "同步授权已失效，请回网页重新登录并发起同步", "conflict": "同步状态或数据冲突，请回网页核对任务", "rate_limited": "网站要求降低请求频率，请稍后重试", "server_busy": "网站暂时无法处理请求，请稍后继续同步"}[e.FailureCode()]
	if message == "" {
		message = "无法完成网站请求，请检查网络后重试"
	}
	return fmt.Sprintf("%s（HTTP %d）", message, e.Status)
}

type Cloud struct {
	stateMu         sync.RWMutex
	compactBatches  bool
	batchFormat     string
	maxBatchSize    int
	identity        *backend.Identity
	queueID         int
	serverSkew      time.Duration
	hasServerSkew   bool
	timings         runTimings
	base            string
	client          *http.Client
	token           string
	ready           bool
	feedbackMu      sync.Mutex
	feedbackPhase   string
	feedbackWork    *backend.SyncWorkProgress
	feedbackCancel  context.CancelFunc
	feedbackDone    chan struct{}
	feedbackStopped bool
}

func (c *Cloud) MaxBatchSize() int {
	c.stateMu.RLock()
	n := c.maxBatchSize
	c.stateMu.RUnlock()
	if n >= 1 && n <= 25 {
		return n
	}
	return 10
}

// LocalDeadline converts a server UTC expiry into a local-clock deadline using
// the HTTP Date header observed during claim/status responses, so skewed Windows
// PC clocks never cancel a 4-hour sync prematurely.
func (c *Cloud) LocalDeadline(serverExpiry time.Time) time.Time {
	c.stateMu.RLock()
	hasSkew, skew := c.hasServerSkew, c.serverSkew
	c.stateMu.RUnlock()
	return AdjustServerDeadline(time.Now(), serverExpiry, skew, hasSkew)
}

func AdjustServerDeadline(now, serverExpiry time.Time, skew time.Duration, hasSkew bool) time.Time {
	if serverExpiry.IsZero() {
		return serverExpiry
	}
	if !hasSkew {
		return serverExpiry
	}
	// skew = localNow - serverNow, so serverExpiry in local clock is serverExpiry + skew.
	// Clamp remaining duration to [0, 4h] to guard against malformed Date headers.
	adjusted := serverExpiry.Add(skew)
	remaining := adjusted.Sub(now)
	if remaining < 0 {
		return now
	}
	if remaining > 4*time.Hour {
		return now.Add(4 * time.Hour)
	}
	return adjusted
}

func retryWithJitter(delay time.Duration) time.Duration {
	var b [2]byte
	if _, err := rand.Read(b[:]); err != nil {
		return delay
	}
	// Spread synchronized retries across 0..300ms while preserving Retry-After as a floor.
	jitterMS := int(binary.LittleEndian.Uint16(b[:]) % 300)
	return delay + time.Duration(jitterMS)*time.Millisecond
}

func (c *Cloud) SetTransport(rt http.RoundTripper) {
	if rt != nil && c.client != nil {
		c.client.Transport = rt
	}
}

func NewCloud(base string) (*Cloud, error) {
	u, e := url.Parse(base)
	if e != nil || u.Host == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" || (u.Path != "" && u.Path != "/") || u.Opaque != "" {
		return nil, errors.New("网站地址配置无效")
	}
	local := u.Scheme == "http" && (u.Host == "127.0.0.1:18080" || u.Host == "localhost:18080")
	if !local && u.Scheme != "https" {
		return nil, errors.New("网站地址必须使用 HTTPS")
	}
	transport := &http.Transport{Proxy: nil, DialContext: (&net.Dialer{Timeout: 5 * time.Second}).DialContext, TLSHandshakeTimeout: 5 * time.Second, IdleConnTimeout: 30 * time.Second, MaxIdleConns: 8, MaxIdleConnsPerHost: 8}
	return &Cloud{base: strings.TrimRight(base, "/"), maxBatchSize: 10, client: &http.Client{Transport: transport, Timeout: 20 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return errors.New("网站接口不允许重定向") }}}, nil
}
func (c *Cloud) Close() {
	c.stopFeedback()
	c.stateMu.Lock()
	c.token = ""
	c.identity = nil
	c.queueID = 0
	c.compactBatches = false
	c.batchFormat = ""
	c.maxBatchSize = 10
	c.ready = false
	c.hasServerSkew = false
	c.serverSkew = 0
	c.stateMu.Unlock()
	c.client.CloseIdleConnections()
}

// Phase is optional observation: it must never block reading, uploads, or resume
// checkpoints. Coalesce rapid transitions; send at most once per two seconds.
func (c *Cloud) Phase(ctx context.Context, phase string) {
	c.stateMu.RLock()
	ready := c.ready
	c.stateMu.RUnlock()
	if !ready {
		return
	}
	c.feedbackMu.Lock()
	defer c.feedbackMu.Unlock()
	if c.feedbackStopped {
		return
	}
	c.feedbackPhase = phase
	c.startFeedbackLocked(ctx)
}

// Work carries estimates separately from server-confirmed upload counters.
// A slow telemetry endpoint never delays the actual synchronization pipeline.
func (c *Cloud) Work(ctx context.Context, work backend.SyncWorkProgress) {
	c.stateMu.RLock()
	ready := c.ready
	c.stateMu.RUnlock()
	if !ready {
		return
	}
	c.feedbackMu.Lock()
	defer c.feedbackMu.Unlock()
	if c.feedbackStopped {
		return
	}
	c.feedbackWork = &work
	c.startFeedbackLocked(ctx)
}

func (c *Cloud) startFeedbackLocked(ctx context.Context) {
	if c.feedbackDone != nil {
		return
	}
	reportCtx, cancel := context.WithCancel(ctx)
	c.feedbackCancel, c.feedbackDone = cancel, make(chan struct{})
	go func() {
		defer close(c.feedbackDone)
		ticker := time.NewTicker(2 * time.Second)
		defer ticker.Stop()
		last := ""
		var lastWork *backend.SyncWorkProgress
		lastAt := time.Time{}
		for {
			select {
			case <-reportCtx.Done():
				return
			case <-ticker.C:
			}
			c.feedbackMu.Lock()
			current := c.feedbackPhase
			var work *backend.SyncWorkProgress
			if c.feedbackWork != nil {
				copy := *c.feedbackWork
				work = &copy
			}
			c.feedbackMu.Unlock()
			sameWork := work == nil && lastWork == nil || work != nil && lastWork != nil && *work == *lastWork
			if current == last && sameWork && time.Since(lastAt) < 15*time.Second {
				continue
			}
			requestCtx, stop := context.WithTimeout(reportCtx, 2*time.Second)
			body := map[string]any{}
			if current != "" {
				body["phase"] = current
			}
			if work != nil {
				body["work"] = work
			}
			_ = c.request(requestCtx, "POST", "/sync/progress", body, nil, false)
			stop()
			last, lastAt = current, time.Now()
			lastWork = work
		}
	}()
}

func (c *Cloud) stopFeedback() {
	c.feedbackMu.Lock()
	c.feedbackStopped = true
	cancel, done := c.feedbackCancel, c.feedbackDone
	c.feedbackMu.Unlock()
	if cancel != nil {
		cancel()
		<-done
	}
}
func wait(ctx context.Context, d time.Duration) error {
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-t.C:
		return nil
	}
}
func (c *Cloud) request(ctx context.Context, method, path string, body any, out any, retry bool) error {
	return c.requestWithRecovery(ctx, method, path, body, out, retry, nil)
}
func (c *Cloud) requestWithRecovery(ctx context.Context, method, path string, body any, out any, retry bool, recoverBatch func() (bool, error)) error {
	var data []byte
	var e error
	if body != nil {
		data, e = json.Marshal(body)
		if e != nil {
			return e
		}
	}
	c.stateMu.RLock()
	batchFormat, compactBatches := c.batchFormat, c.compactBatches
	c.stateMu.RUnlock()
	plainLimit := 2 * 1024 * 1024
	if path == "/sync/batch" && batchFormat == backend.CompactSyncBatchFormatV2 {
		plainLimit = 4 * 1024 * 1024
	}
	if len(data) > plainLimit {
		if path == "/sync/batch" {
			return backend.ErrCompactTooLarge
		}
		return errors.New("同步批次过大")
	}
	encoding := ""
	if path == "/sync/batch" {
		if batchFormat == backend.CompactSyncBatchFormatV2 {
			data, encoding, e = backend.EncodeCompactSyncBatchV2(data)
		} else if compactBatches {
			data, encoding, e = backend.EncodeCompactSyncBatch(data)
		} else {
			data, encoding, e = backend.EncodeSyncBatch(data)
		}
		if e != nil {
			return e
		}
	}
	requestPhase := ""
	if path == "/sync/batch" || path == "/sync/diff" {
		requestPhase = "uploading"
	} else if path == "/sync/progress" && retry {
		// Counter receipts participate in bounded retries; optional phase-only
		// telemetry always uses retry=false and must never observe itself.
		c.feedbackMu.Lock()
		requestPhase = c.feedbackPhase
		c.feedbackMu.Unlock()
		if requestPhase == "" || strings.HasPrefix(requestPhase, "retry_") {
			requestPhase = "uploading"
		}
	}
	for attempt := 0; attempt < 4; attempt++ {
		if requestPhase != "" {
			c.Phase(ctx, requestPhase)
		}
		r, e := http.NewRequestWithContext(ctx, method, c.base+"/api/v2"+path, bytes.NewReader(data))
		if e != nil {
			return errors.New("无法创建网站请求")
		}
		r.Header.Set("Content-Type", "application/json")
		if path == "/sync/batch" {
			if batchFormat == backend.CompactSyncBatchFormatV2 {
				r.Header.Set("X-Haidou-Batch-Format", backend.CompactSyncBatchFormatV2)
			} else if compactBatches {
				r.Header.Set("X-Haidou-Batch-Format", backend.CompactSyncBatchFormat)
			}
		}
		if path == "/sync/progress" || path == "/sync/complete" || path == "/sync/fail" {
			if stats := c.TimingSnapshot(); stats != (backend.SyncTimings{}) {
				header, err := json.Marshal(stats)
				if err == nil {
					r.Header.Set("X-Haidou-Sync-Timing", string(header))
				}
			}
		}
		if encoding != "" {
			r.Header.Set("Content-Encoding", encoding)
		}
		c.stateMu.RLock()
		token := c.token
		c.stateMu.RUnlock()
		if token != "" {
			r.Header.Set("Authorization", "Bearer "+token)
		}
		client := c.client
		var finishAttempt func()
		if path == "/sync/batch" {
			// A full settlement batch may queue during evening import bursts.
			// Keep ordinary API calls fast and preserve cancellation/attempt bounds.
			batchClient := *c.client
			batchClient.Timeout = 80 * time.Second
			client = &batchClient
			r, finishAttempt = c.traceBatch(r, attempt > 0)
		}
		response, e := client.Do(r)
		delay := time.Duration(1<<attempt) * time.Second
		if e != nil {
			if finishAttempt != nil {
				finishAttempt()
			}
			if ctx.Err() != nil {
				return ctx.Err()
			}
			e = errors.New("无法连接网站，请检查测试入口和网络")
		} else {
			if dateHeader := response.Header.Get("Date"); dateHeader != "" {
				if serverNow, parseErr := http.ParseTime(dateHeader); parseErr == nil {
					skew := time.Since(serverNow)
					c.stateMu.Lock()
					c.serverSkew = skew
					c.hasServerSkew = true
					c.stateMu.Unlock()
				}
			}
			limited, readErr := io.ReadAll(io.LimitReader(response.Body, 4*1024*1024+1))
			response.Body.Close()
			if finishAttempt != nil {
				finishAttempt()
			}
			if response.StatusCode >= 200 && response.StatusCode < 300 {
				if readErr != nil || len(limited) > 4*1024*1024 {
					e = errors.New("网站响应不完整")
				} else if out != nil && json.Unmarshal(limited, out) != nil {
					e = errors.New("网站响应格式无效")
				} else {
					return nil
				}
				if recoverBatch == nil {
					return e
				}
			} else {
				if n, _ := strconv.Atoi(response.Header.Get("Retry-After")); n > 0 && n <= 60 {
					delay = time.Duration(n) * time.Second
				}
				apiError := &APIError{Status: response.StatusCode, RetryAfter: delay}
				// Retain only exact, public validation reasons; never echo response text.
				var failure struct {
					Error string `json:"error"`
				}
				if len(limited) <= 4096 && json.Unmarshal(limited, &failure) == nil {
					switch failure.Error {
					case "match does not belong to sync identity and queue", "bound account does not match sync", "sync identity cannot change", "confirmed identity mismatch":
						apiError.code = "identity_changed"
					}
				}
				e = apiError
				if response.StatusCode != 429 && response.StatusCode != 502 && response.StatusCode != 503 && response.StatusCode != 504 {
					return e
				}
			}
		}
		if ctx.Err() != nil {
			return ctx.Err()
		}
		var api *APIError
		if recoverBatch != nil && (!errors.As(e, &api) || api.Status != 429) {
			if recovered, err := recoverBatch(); err != nil {
				return err
			} else if recovered {
				return nil
			}
		}
		if !retry || attempt == 3 {
			return e
		}
		if requestPhase != "" {
			phase := "retry_network"
			var apiError *APIError
			if errors.As(e, &apiError) {
				if apiError.Status == 429 {
					phase = "retry_rate"
				} else {
					phase = "retry_busy"
				}
			}
			c.Phase(ctx, phase)
		}
		if e = wait(ctx, retryWithJitter(delay)); e != nil {
			return e
		}
	}
	return errors.New("网站请求失败")
}
func (c *Cloud) Claim(ctx context.Context, ticket string) (backend.SyncJob, error) {
	return c.ClaimVersion(ctx, ticket, "")
}

// ClaimVersion reports the actual compiled release. Claim deliberately leaves
// it unknown, so an old caller cannot silently claim compatibility.
func (c *Cloud) ClaimVersion(ctx context.Context, ticket, version string) (backend.SyncJob, error) {
	var v struct {
		BatchFormat           string          `json:"batch_format"`
		SupportedBatchFormats []string        `json:"supported_batch_formats"`
		MaxBatchSize          int             `json:"max_batch_size"`
		Token                 string          `json:"sync_token"`
		Job                   backend.SyncJob `json:"job"`
	}
	if !ticketRE.MatchString(ticket) {
		return v.Job, errors.New("同步票据格式无效")
	}
	e := c.request(ctx, "POST", "/sync/claim", map[string]string{"ticket": ticket, "client_version": version}, &v, false)
	if e != nil {
		return v.Job, e
	}
	if !ticketRE.MatchString(v.Token) || !ticketRE.MatchString(v.Job.ID) || v.Job.QueueID != 2400 || !backend.ValidSyncMode(v.Job.Mode) {
		return v.Job, errors.New("同步会话不受支持")
	}
	compact := v.BatchFormat == backend.CompactSyncBatchFormat
	batchFormat := ""
	maxBatch := 10
	if compact {
		batchFormat = backend.CompactSyncBatchFormat
	}
	for _, f := range v.SupportedBatchFormats {
		if f == backend.CompactSyncBatchFormatV2 {
			compact = true
			batchFormat = backend.CompactSyncBatchFormatV2
			if v.MaxBatchSize >= 10 && v.MaxBatchSize <= 25 {
				maxBatch = v.MaxBatchSize
			} else {
				maxBatch = 25
			}
			break
		}
	}
	var idCopy *backend.Identity
	if v.Job.Identity != nil {
		cp := *v.Job.Identity
		idCopy = &cp
	}
	c.stateMu.Lock()
	c.compactBatches = compact
	c.batchFormat = batchFormat
	c.maxBatchSize = maxBatch
	c.identity = idCopy
	c.queueID = v.Job.QueueID
	c.token = v.Token
	c.ready = v.Job.State == "ready"
	c.stateMu.Unlock()
	return v.Job, nil
}
func (c *Cloud) Status(ctx context.Context) (backend.SyncJob, error) {
	var j backend.SyncJob
	e := c.request(ctx, "GET", "/sync/status", nil, &j, true)
	if e == nil {
		var idCopy *backend.Identity
		if j.Identity != nil {
			cp := *j.Identity
			idCopy = &cp
		}
		c.stateMu.Lock()
		c.ready = j.State == "ready"
		c.identity, c.queueID = idCopy, j.QueueID
		c.stateMu.Unlock()
	}
	return j, e
}
func (c *Cloud) Identity(ctx context.Context, id backend.Identity) (backend.SyncJob, error) {
	var j backend.SyncJob
	e := c.request(ctx, "POST", "/sync/identity", id, &j, false)
	if e == nil {
		var idCopy *backend.Identity
		if j.Identity != nil {
			cp := *j.Identity
			idCopy = &cp
		}
		c.stateMu.Lock()
		c.ready = j.State == "ready"
		c.identity, c.queueID = idCopy, j.QueueID
		c.stateMu.Unlock()
	}
	if e != nil {
		current, se := c.Status(ctx)
		if se == nil && current.Identity != nil && current.Identity.PlatformID == id.PlatformID && current.Identity.PUUID == id.PUUID && (current.State == "ready" || current.State == "needs_binding") {
			return current, nil
		}
	}
	return j, e
}
func (c *Cloud) Diff(ctx context.Context, ids []string) ([]backend.DiffItem, error) {
	var r struct {
		Missing *[]backend.DiffItem `json:"missing"`
	}
	e := c.request(ctx, "POST", "/sync/diff", map[string]any{"game_ids": ids}, &r, true)
	if e != nil {
		return nil, e
	}
	if r.Missing == nil {
		return nil, errors.New("网站差量响应缺少有效列表")
	}
	return *r.Missing, nil
}

type BatchItem struct {
	GameID string `json:"game_id"`
	Status string `json:"status"`
}

func (c *Cloud) Batch(ctx context.Context, matches []backend.MatchUpload) ([]BatchItem, error) {
	var r struct {
		Results []BatchItem `json:"results"`
	}
	// Only the authenticated job's exact identity/queue can establish that this
	// batch is durable. Diff checks participant and detail completeness as well.
	recoverBatch := func() (bool, error) {
		c.stateMu.RLock()
		id := c.identity
		queueID := c.queueID
		maxBatch := c.maxBatchSize
		c.stateMu.RUnlock()
		if maxBatch < 1 || maxBatch > 25 {
			maxBatch = 10
		}
		if id == nil || len(matches) == 0 || len(matches) > maxBatch {
			return false, nil
		}
		ids := make([]string, 0, len(matches))
		seen := map[string]bool{}
		for _, m := range matches {
			if m.PlatformID != id.PlatformID || m.CollectorPUUID != id.PUUID || m.QueueID != queueID || seen[m.RawGameID] {
				return false, nil
			}
			seen[m.RawGameID] = true
			ids = append(ids, m.RawGameID)
		}
		missing, err := c.Diff(ctx, ids)
		if err != nil {
			var api *APIError
			if ctx.Err() != nil {
				return false, ctx.Err()
			}
			if errors.As(err, &api) && api.Status >= 400 && api.Status < 500 && api.Status != 429 {
				return false, err
			}
			return false, nil
		}
		if len(missing) != 0 {
			return false, nil
		}
		r.Results = make([]BatchItem, len(matches))
		for i, m := range matches {
			r.Results[i] = BatchItem{GameID: m.PlatformID + ":" + m.RawGameID, Status: "skipped"}
		}
		return true, nil
	}
	e := c.requestWithRecovery(ctx, "POST", "/sync/batch", map[string]any{"matches": matches}, &r, true, recoverBatch)
	if e != nil && len(matches) > 1 {
		var api *APIError
		if errors.Is(e, backend.ErrCompactTooLarge) || (errors.As(e, &api) && api.Status == http.StatusRequestEntityTooLarge) {
			mid := len(matches) / 2
			left, err := c.Batch(ctx, matches[:mid])
			if err != nil {
				return nil, err
			}
			right, err := c.Batch(ctx, matches[mid:])
			if err != nil {
				return nil, err
			}
			return append(left, right...), nil
		}
	}
	if errors.Is(e, backend.ErrCompactTooLarge) {
		return nil, errors.New("同步批次过大")
	}
	return r.Results, e
}
func (c *Cloud) Progress(ctx context.Context, scanned, pages, skipped int) error {
	body := map[string]any{"scanned": scanned, "pages": pages, "skipped": skipped}
	c.feedbackMu.Lock()
	if c.feedbackWork != nil {
		body["work"] = *c.feedbackWork
	}
	c.feedbackMu.Unlock()
	return c.request(ctx, "POST", "/sync/progress", body, nil, true)
}
func (c *Cloud) Complete(ctx context.Context, reason string) error {
	c.stopFeedback()
	e := c.request(ctx, "POST", "/sync/complete", map[string]string{"stop_reason": reason}, nil, false)
	if e == nil {
		return nil
	}
	j, check := c.Status(ctx)
	if check == nil && j.State == "completed" && j.StopReason == reason {
		return nil
	}
	if check == nil && j.State == "ready" {
		e = c.request(ctx, "POST", "/sync/complete", map[string]string{"stop_reason": reason}, nil, false)
		if e == nil {
			return nil
		}
		j, check = c.Status(ctx)
		if check == nil && j.State == "completed" && j.StopReason == reason {
			return nil
		}
	}
	return e
}
func (c *Cloud) Fail(ctx context.Context, code string) error {
	return c.FailWithDetail(ctx, code, nil)
}

// FailWithDetail only sends reviewed diagnostic metadata. Callers retaining an
// original failure must use Fail if their optional detail fails validation.
func (c *Cloud) FailWithDetail(ctx context.Context, code string, detail *backend.SyncFailureDetail) error {
	if err := detail.Validate(); err != nil {
		return err
	}
	c.stopFeedback()
	body := struct {
		Message       string                     `json:"message"`
		FailureDetail *backend.SyncFailureDetail `json:"failure_detail,omitempty"`
	}{Message: code, FailureDetail: detail}
	return c.request(ctx, "POST", "/sync/fail", body, nil, false)
}
