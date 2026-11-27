// Package syncer implements a bounded, one-shot sync; it never stores game tokens.
package syncer

import (
	"bytes"
	"context"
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
}

func (e *APIError) Error() string {
	return fmt.Sprintf("网站接口暂不可用（HTTP %d）", e.Status)
}

type Cloud struct {
	base   string
	client *http.Client
	token  string
	ready  bool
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
	transport := &http.Transport{Proxy: nil, DialContext: (&net.Dialer{Timeout: 5 * time.Second}).DialContext, TLSHandshakeTimeout: 5 * time.Second, IdleConnTimeout: 30 * time.Second, MaxIdleConns: 2}
	return &Cloud{base: strings.TrimRight(base, "/"), client: &http.Client{Transport: transport, Timeout: 20 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return errors.New("网站接口不允许重定向") }}}, nil
}
func (c *Cloud) Close() { c.token = ""; c.ready = false; c.client.CloseIdleConnections() }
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
	var data []byte
	var e error
	if body != nil {
		data, e = json.Marshal(body)
		if e != nil {
			return e
		}
	}
	if len(data) > 2*1024*1024 {
		return errors.New("同步批次过大")
	}
	for attempt := 0; attempt < 4; attempt++ {
		r, e := http.NewRequestWithContext(ctx, method, c.base+"/api/v2"+path, bytes.NewReader(data))
		if e != nil {
			return errors.New("无法创建网站请求")
		}
		r.Header.Set("Content-Type", "application/json")
		if c.token != "" {
			r.Header.Set("Authorization", "Bearer "+c.token)
		}
		response, e := c.client.Do(r)
		delay := time.Duration(1<<attempt) * time.Second
		if e != nil {
			e = errors.New("无法连接网站，请检查测试入口和网络")
		} else {
			limited, readErr := io.ReadAll(io.LimitReader(response.Body, 4*1024*1024+1))
			response.Body.Close()
			if response.StatusCode >= 200 && response.StatusCode < 300 {
				if readErr != nil || len(limited) > 4*1024*1024 {
					return errors.New("网站响应不完整")
				}
				if out != nil {
					if json.Unmarshal(limited, out) != nil {
						return errors.New("网站响应格式无效")
					}
				}
				return nil
			}
			if n, _ := strconv.Atoi(response.Header.Get("Retry-After")); n > 0 && n <= 60 {
				delay = time.Duration(n) * time.Second
			}
			e = &APIError{Status: response.StatusCode, RetryAfter: delay}
			if response.StatusCode != 429 && response.StatusCode != 502 && response.StatusCode != 503 && response.StatusCode != 504 {
				return e
			}
		}
		if !retry || attempt == 3 {
			return e
		}
		if e = wait(ctx, delay); e != nil {
			return e
		}
	}
	return errors.New("网站请求失败")
}
func (c *Cloud) Claim(ctx context.Context, ticket string) (backend.SyncJob, error) {
	var v struct {
		Token string          `json:"sync_token"`
		Job   backend.SyncJob `json:"job"`
	}
	if !ticketRE.MatchString(ticket) {
		return v.Job, errors.New("同步票据格式无效")
	}
	e := c.request(ctx, "POST", "/sync/claim", map[string]string{"ticket": ticket}, &v, false)
	if e != nil {
		return v.Job, e
	}
	if !ticketRE.MatchString(v.Token) || !ticketRE.MatchString(v.Job.ID) || v.Job.QueueID != 2400 {
		return v.Job, errors.New("同步会话不受支持")
	}
	c.token = v.Token
	c.ready = v.Job.State == "ready"
	return v.Job, nil
}
func (c *Cloud) Status(ctx context.Context) (backend.SyncJob, error) {
	var j backend.SyncJob
	e := c.request(ctx, "GET", "/sync/status", nil, &j, true)
	if e == nil {
		c.ready = j.State == "ready"
	}
	return j, e
}
func (c *Cloud) Identity(ctx context.Context, id backend.Identity) (backend.SyncJob, error) {
	var j backend.SyncJob
	e := c.request(ctx, "POST", "/sync/identity", id, &j, false)
	if e == nil {
		c.ready = j.State == "ready"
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
	e := c.request(ctx, "POST", "/sync/batch", map[string]any{"matches": matches}, &r, true)
	return r.Results, e
}
func (c *Cloud) Progress(ctx context.Context, scanned, pages, skipped int) error {
	return c.request(ctx, "POST", "/sync/progress", map[string]int{"scanned": scanned, "pages": pages, "skipped": skipped}, nil, true)
}
func (c *Cloud) Complete(ctx context.Context, reason string) error {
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
	return c.request(ctx, "POST", "/sync/fail", map[string]string{"message": code}, nil, false)
}
