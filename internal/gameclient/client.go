package gameclient

import (
	"context"
	"crypto/tls"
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
	"lol.local/arena/internal/capture"
)

var sgpHosts = map[string]string{
	"HN1": "hn1-k8s-sgp.lol.qq.com", "HN10": "hn10-k8s-sgp.lol.qq.com",
	"TJ100": "tj100-sgp.lol.qq.com", "TJ101": "tj101-sgp.lol.qq.com",
	"NJ100": "nj100-sgp.lol.qq.com", "GZ100": "gz100-sgp.lol.qq.com",
	"CQ100": "cq100-sgp.lol.qq.com", "BGP2": "bgp2-k8s-sgp.lol.qq.com",
}
var issuerHost = regexp.MustCompile(`^([a-z0-9]+)(?:-k8s)?-bcs-internal\.lol\.qq\.com$`)
var versionString = regexp.MustCompile(`^[A-Za-z0-9.+_-]{1,120}$`)

type Client struct {
	mu            sync.Mutex
	auth          capture.Auth
	closed        bool
	local, remote *http.Client
	pageGate      chan struct{}
	nextPageAt    time.Time // Protected by pageGate; remote request start spacing.
	userAgent     string
}

func New(auth capture.Auth) *Client {
	return &Client{auth: auth, local: newHTTPClient(true), remote: newHTTPClient(false), pageGate: make(chan struct{}, 1)}
}
func (c *Client) Close() {
	c.mu.Lock()
	c.closed = true
	c.auth.Password = ""
	c.mu.Unlock()
	c.local.CloseIdleConnections()
	c.remote.CloseIdleConnections()
}

// Identity reads current login sources. Historical games never establish identity.
func (c *Client) Identity(ctx context.Context) (backend.Identity, error) {
	identity, _, err := c.readState(ctx)
	return identity, err
}
func (c *Client) Check(ctx context.Context, expected backend.Identity) error {
	_, err := c.guard(ctx, expected)
	return err
}

func (c *Client) Page(ctx context.Context, expected backend.Identity, start, count, queue int) (Page, error) {
	if err := ctx.Err(); err != nil {
		return Page{}, err
	}
	if queue != 2400 || start < 0 || start > 1000000 || count < 1 || count > 200 {
		return Page{}, errors.New("分页参数无效，当前版本只支持海斗（2400），每页最多 200 场")
	}
	if expected.Validate() != nil || !supportedPlatform(expected.PlatformID) {
		return Page{}, ErrIdentity
	}
	// A cancellable gate prevents concurrent callers from bypassing rate limits.
	select {
	case c.pageGate <- struct{}{}:
		defer func() { <-c.pageGate }()
	case <-ctx.Done():
		return Page{}, ctx.Err()
	}
	if err := c.loadUserAgent(ctx); err != nil {
		return Page{}, err
	}
	query := url.Values{"startIndex": {strconv.Itoa(start)}, "count": {strconv.Itoa(count)}, "tag": {"q_2400"}}
	u := url.URL{Scheme: "https", Host: net.JoinHostPort(sgpHosts[expected.PlatformID], "21019"), Path: "/match-history-query/v1/products/lol/player/" + expected.PUUID + "/SUMMARY", RawQuery: query.Encode()}
	for attempt := 0; attempt < 3; attempt++ {
		// Time spent reading, decoding and uploading the previous page already
		// counts toward the upstream pacing interval. Never add another fixed
		// sleep after slow work; identity is still checked after any waiting.
		if delay := time.Until(c.nextPageAt); delay > 0 {
			if err := waitContext(ctx, delay); err != nil {
				return Page{}, err
			}
		}
		token, err := c.guard(ctx, expected)
		if err != nil {
			return Page{}, err
		}
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, u.String(), nil)
		if err != nil {
			return Page{}, errors.New("无法创建战绩请求")
		}
		req.Header.Set("Authorization", "Bearer "+token)
		token = ""
		req.Header.Set("Accept", "application/json")
		req.Header.Set("User-Agent", c.userAgent)
		c.nextPageAt = time.Now().Add(500 * time.Millisecond)
		raw, requestErr := readResponse(ctx, c.remote, req, "战绩服务")
		req.Header.Del("Authorization")
		// Recheck even failed remote requests: retries must not cross an account,
		// shard, or game-state transition.
		if _, err = c.guard(ctx, expected); err != nil {
			return Page{}, err
		}
		if requestErr == nil {
			page, err := DecodePage(raw, expected, queue)
			var source *SourceError
			if errors.As(err, &source) {
				source.PageStart = start
			}
			if ctx.Err() != nil {
				return Page{}, ctx.Err()
			}
			return page, err
		}
		var status *httpFailure
		if attempt == 2 || !errors.As(requestErr, &status) || !retryableStatus(status.status) {
			return Page{}, requestErr
		}
		if err = waitContext(ctx, time.Duration(1<<uint(attempt+1))*time.Second); err != nil {
			return Page{}, err
		}
	}
	return Page{}, errors.New("战绩请求重试次数已用尽，请稍后重试")
}

func (c *Client) guard(ctx context.Context, expected backend.Identity) (string, error) {
	if expected.Validate() != nil || !supportedPlatform(expected.PlatformID) {
		return "", ErrIdentity
	}
	identity, token, err := c.readState(ctx)
	if err != nil {
		return "", err
	}
	if identity.PUUID != expected.PUUID || identity.PlatformID != expected.PlatformID {
		return "", ErrIdentityChanged
	}
	return token, nil
}

func (c *Client) readState(ctx context.Context) (backend.Identity, string, error) {
	var empty backend.Identity
	if err := c.checkPhase(ctx); err != nil {
		return empty, "", err
	}
	account, err := c.currentSummoner(ctx)
	if err != nil {
		return empty, "", err
	}
	// Entitlements and chat metadata are independent read-only local LCU endpoints;
	// issuing them concurrently cuts local guard latency without weakening bracketing.
	var (
		raw, chatRaw    []byte
		entErr, chatErr error
		wg              sync.WaitGroup
	)
	wg.Add(2)
	go func() {
		defer wg.Done()
		raw, entErr = c.localGet(ctx, "/entitlements/v1/token")
	}()
	go func() {
		defer wg.Done()
		chatRaw, chatErr = c.localGet(ctx, "/lol-chat/v1/me")
	}()
	wg.Wait()
	if entErr != nil {
		clear(chatRaw)
		return empty, "", safeIdentityError(ctx, entErr)
	}
	ent, err := decodeObject(raw)
	clear(raw)
	raw = nil
	if err != nil {
		clear(chatRaw)
		return empty, "", ErrIdentity
	}
	issuer, _ := ent["issuer"].(string)
	token, _ := ent["accessToken"].(string)
	// Delete credentials from the decoded container promptly. Only this stack's
	// string survives until the authenticated request has been constructed.
	delete(ent, "accessToken")
	ent = nil
	if token == "" || len(token) > 64*1024 || strings.ContainsAny(token, "\r\n\x00") {
		clear(chatRaw)
		return empty, "", ErrIdentity
	}
	if ctx.Err() != nil {
		clear(chatRaw)
		return empty, "", ctx.Err()
	}
	var chat map[string]any
	if chatErr == nil {
		chat, _ = decodeObject(chatRaw)
	}
	clear(chatRaw)
	chatRaw = nil
	platform, err := resolvePlatform(issuer, chat)
	if err != nil {
		return empty, "", err
	}
	account.PlatformID = platform
	if account.Validate() != nil {
		return empty, "", ErrIdentity
	}
	// Login or game phase can change between pre-check and entitlement calls.
	// Verify both post-conditions concurrently after the entitlement read completes.
	var (
		current          backend.Identity
		curErr, phaseErr error
	)
	wg.Add(2)
	go func() {
		defer wg.Done()
		current, curErr = c.currentSummoner(ctx)
	}()
	go func() {
		defer wg.Done()
		phaseErr = c.checkPhase(ctx)
	}()
	wg.Wait()
	if curErr != nil {
		return empty, "", curErr
	}
	if current.PUUID != account.PUUID {
		return empty, "", ErrIdentityChanged
	}
	if phaseErr != nil {
		return empty, "", phaseErr
	}
	if err = ctx.Err(); err != nil {
		return empty, "", err
	}
	return account, token, nil
}

func (c *Client) currentSummoner(ctx context.Context) (backend.Identity, error) {
	raw, err := c.localGet(ctx, "/lol-summoner/v1/current-summoner")
	if err != nil {
		return backend.Identity{}, safeIdentityError(ctx, err)
	}
	account, err := decodeObject(raw)
	if err != nil {
		return backend.Identity{}, ErrIdentity
	}
	id := backend.Identity{}
	id.PUUID, _ = account["puuid"].(string)
	id.GameName, _ = account["gameName"].(string)
	id.TagLine, _ = account["tagLine"].(string)
	// A supported placeholder platform permits validating the remaining fields.
	check := id
	check.PlatformID = "HN1"
	if check.Validate() != nil {
		return backend.Identity{}, ErrIdentity
	}
	return id, nil
}

func (c *Client) checkPhase(ctx context.Context) error {
	raw, err := c.localGet(ctx, "/lol-gameflow/v1/gameflow-phase")
	if err != nil {
		return safeIdentityError(ctx, err)
	}
	var phase string
	if json.Unmarshal(raw, &phase) != nil {
		return errors.New("无法确认游戏状态，请返回客户端大厅后重试")
	}
	switch phase {
	case "None", "Lobby", "EndOfGame":
		return nil
	default:
		return ErrInGame
	}
}

func (c *Client) loadUserAgent(ctx context.Context) error {
	if c.userAgent != "" {
		return nil
	}
	raw, err := c.localGet(ctx, "/lol-patch/v1/game-version")
	if ctx.Err() != nil {
		return ctx.Err()
	}
	c.userAgent = "lol-haidou-sync/1.0"
	var version string
	if err == nil && json.Unmarshal(raw, &version) == nil && versionString.MatchString(version) {
		c.userAgent = "LeagueOfLegendsClient/" + strings.SplitN(version, "+", 2)[0] + " (rcp-be-lol-match-history)"
	}
	return nil
}

func (c *Client) localGet(ctx context.Context, path string) ([]byte, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	c.mu.Lock()
	auth, closed := c.auth, c.closed
	c.mu.Unlock()
	if closed {
		return nil, errors.New("游戏连接已关闭")
	}
	if auth.Port < 1 || auth.Port > 65535 || auth.Password == "" {
		return nil, ErrIdentity
	}
	u := url.URL{Scheme: "https", Host: net.JoinHostPort("127.0.0.1", strconv.Itoa(auth.Port)), Path: path}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u.String(), nil)
	if err != nil {
		return nil, ErrIdentity
	}
	req.SetBasicAuth("riot", auth.Password)
	auth.Password = ""
	raw, err := readResponse(ctx, c.local, req, "本机游戏客户端")
	req.Header.Del("Authorization")
	return raw, err
}

func supportedPlatform(platform string) bool { _, ok := sgpHosts[platform]; return ok }
func resolvePlatform(issuer string, chat map[string]any) (string, error) {
	candidates := map[string]bool{}
	u, err := url.Parse(issuer)
	if err == nil && (u.Scheme == "http" || u.Scheme == "https") && u.User == nil {
		match := issuerHost.FindStringSubmatch(strings.ToLower(u.Hostname()))
		if len(match) == 2 {
			p := strings.ToUpper(match[1])
			if supportedPlatform(p) {
				candidates[p] = true
			}
		}
	}
	addChat := func(obj map[string]any) {
		if raw, ok := obj["platformId"].(string); ok {
			p := strings.ToUpper(raw)
			if supportedPlatform(p) {
				candidates[p] = true
			}
		}
	}
	addChat(chat)
	if nested, ok := chat["lol"].(map[string]any); ok {
		addChat(nested)
	}
	if len(candidates) != 1 {
		return "", ErrPlatform
	}
	for p := range candidates {
		return p, nil
	}
	return "", ErrPlatform
}

func newHTTPClient(local bool) *http.Client {
	maxIdle := 2
	if local {
		maxIdle = 6
	}
	transport := &http.Transport{Proxy: nil, TLSClientConfig: &tls.Config{MinVersion: tls.VersionTLS12, InsecureSkipVerify: local},
		TLSHandshakeTimeout: 10 * time.Second, ResponseHeaderTimeout: 15 * time.Second, IdleConnTimeout: 30 * time.Second, MaxIdleConns: maxIdle, MaxIdleConnsPerHost: maxIdle,
		DialContext: func(ctx context.Context, network, address string) (net.Conn, error) {
			host, port, err := net.SplitHostPort(address)
			allowed := false
			if err == nil {
				if local {
					allowed = host == "127.0.0.1"
				} else if port == "21019" {
					for _, fixed := range sgpHosts {
						if host == fixed {
							allowed = true
							break
						}
					}
				}
			}
			if !allowed {
				return nil, errors.New("拒绝连接未授权的游戏服务地址")
			}
			return (&net.Dialer{Timeout: 8 * time.Second, KeepAlive: 30 * time.Second}).DialContext(ctx, network, address)
		}}
	timeout := 20 * time.Second
	if local {
		timeout = 10 * time.Second
	}
	return &http.Client{Transport: transport, Timeout: timeout, CheckRedirect: func(*http.Request, []*http.Request) error { return errors.New("游戏服务不允许重定向") }}
}

type httpFailure struct {
	source string
	status int
}

func (e *httpFailure) Error() string {
	return fmt.Sprintf("%s返回 HTTP %d，请稍后重试", e.source, e.status)
}
func readResponse(ctx context.Context, client *http.Client, req *http.Request, source string) ([]byte, error) {
	response, err := client.Do(req)
	if err != nil {
		if response != nil && response.Body != nil {
			response.Body.Close()
		}
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
		return nil, fmt.Errorf("无法连接%s，请检查客户端登录状态或网络", source)
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return nil, &httpFailure{source: source, status: response.StatusCode}
	}
	raw, err := io.ReadAll(io.LimitReader(response.Body, maxResponseBytes+1))
	if ctx.Err() != nil {
		return nil, ctx.Err()
	}
	if err != nil {
		return nil, fmt.Errorf("读取%s响应失败，请重试", source)
	}
	if len(raw) > maxResponseBytes {
		return nil, errors.New("游戏服务响应超过 32 MiB 限制")
	}
	return raw, nil
}
func safeIdentityError(ctx context.Context, err error) error {
	if ctx.Err() != nil {
		return ctx.Err()
	}
	if errors.Is(err, context.Canceled) || errors.Is(err, context.DeadlineExceeded) {
		return err
	}
	return ErrIdentity
}
func retryableStatus(status int) bool {
	return status == 429 || status == 502 || status == 503 || status == 504
}
func waitContext(ctx context.Context, d time.Duration) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	timer := time.NewTimer(d)
	defer timer.Stop()
	select {
	case <-timer.C:
		return ctx.Err()
	case <-ctx.Done():
		return ctx.Err()
	}
}
