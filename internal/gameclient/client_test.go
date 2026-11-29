package gameclient

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"lol.local/arena/internal/backend"
	"lol.local/arena/internal/capture"
)

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

type localFixture struct{ owner, phase, issuer, platform atomic.Value }

func newFixtureClient(t *testing.T) (*Client, *localFixture) {
	t.Helper()
	f := &localFixture{}
	f.owner.Store("fixture-owner")
	f.phase.Store("Lobby")
	f.issuer.Store("http://hn1-k8s-bcs-internal.lol.qq.com:28088")
	f.platform.Store("HN1")
	s := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		username, password, ok := r.BasicAuth()
		if !ok || username != "riot" || password != "fixture-lcu-secret" {
			t.Error("bad local authentication")
		}
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/lol-summoner/v1/current-summoner":
			fmt.Fprintf(w, `{"puuid":%q,"gameName":"Fixture","tagLine":"TEST"}`, f.owner.Load().(string))
		case "/entitlements/v1/token":
			fmt.Fprintf(w, `{"issuer":%q,"accessToken":"fixture-access-secret"}`, f.issuer.Load().(string))
		case "/lol-chat/v1/me":
			fmt.Fprintf(w, `{"lol":{"platformId":%q}}`, f.platform.Load().(string))
		case "/lol-gameflow/v1/gameflow-phase":
			fmt.Fprintf(w, `%q`, f.phase.Load().(string))
		case "/lol-patch/v1/game-version":
			fmt.Fprint(w, `"16.23.123.456+branch"`)
		default:
			w.WriteHeader(404)
		}
	}))
	t.Cleanup(s.Close)
	u, _ := url.Parse(s.URL)
	port, _ := strconv.Atoi(u.Port())
	c := New(capture.Auth{Port: port, Password: "fixture-lcu-secret"})
	t.Cleanup(c.Close)
	return c, f
}
func TestIdentityResolvesTencentK8sAndCurrentChat(t *testing.T) {
	c, f := newFixtureClient(t)
	identity, err := c.Identity(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if identity.PlatformID != "HN1" || identity.PUUID != "fixture-owner" || identity.GameName != "Fixture" || identity.TagLine != "TEST" {
		t.Fatal("identity mapping failed")
	}
	f.issuer.Store("https://entitlements.auth.riotgames.com")
	if _, err = c.Identity(context.Background()); err != nil {
		t.Fatal("chat fallback rejected:", err)
	}
	f.issuer.Store("http://hn10-bcs-internal.lol.qq.com:28088")
	if _, err = c.Identity(context.Background()); !errors.Is(err, ErrPlatform) {
		t.Fatal("conflicting platforms accepted")
	}
}
func TestIdentityRejectsMissingAccountAndUnsafePhases(t *testing.T) {
	c, f := newFixtureClient(t)
	for _, phase := range []string{"InProgress", "Reconnect", "ChampSelect", "GameStart", "ReadyCheck", "Matchmaking", "", "unexpected"} {
		f.phase.Store(phase)
		if err := c.Check(context.Background(), fixtureIdentity); !errors.Is(err, ErrInGame) {
			t.Fatalf("phase %q not blocked: %v", phase, err)
		}
	}
	for _, phase := range []string{"None", "Lobby", "EndOfGame"} {
		f.phase.Store(phase)
		if err := c.Check(context.Background(), fixtureIdentity); err != nil {
			t.Fatal(err)
		}
	}
	f.owner.Store("")
	if _, err := c.Identity(context.Background()); !errors.Is(err, ErrIdentity) {
		t.Fatal("missing account accepted")
	}
}
func TestPageSendsOnlyToFixedSGPAndDiscardsAccountSwitch(t *testing.T) {
	c, f := newFixtureClient(t)
	calls := 0
	c.remote.Transport = roundTripFunc(func(r *http.Request) (*http.Response, error) {
		calls++
		if r.URL.Scheme != "https" || r.URL.Host != "hn1-k8s-sgp.lol.qq.com:21019" || r.URL.Path != "/match-history-query/v1/products/lol/player/fixture-owner/SUMMARY" || r.URL.Query().Get("startIndex") != "20" || r.URL.Query().Get("count") != "20" || r.URL.Query().Get("tag") != "q_2400" || r.Header.Get("Authorization") != "Bearer fixture-access-secret" {
			t.Error("unsafe or incorrect SGP request")
		}
		f.owner.Store("changed-owner")
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(string(fixturePage(t, fixtureGame())))), Header: make(http.Header)}, nil
	})
	page, err := c.Page(context.Background(), fixtureIdentity, 20, 20, 2400)
	if !errors.Is(err, ErrIdentityChanged) || calls != 1 || len(page.Games) != 0 {
		t.Fatalf("changed account response accepted: %v", err)
	}
}
func TestPageDiscardsPlatformOrGameStateChange(t *testing.T) {
	for _, kind := range []string{"platform", "phase"} {
		t.Run(kind, func(t *testing.T) {
			c, f := newFixtureClient(t)
			c.remote.Transport = roundTripFunc(func(r *http.Request) (*http.Response, error) {
				if kind == "platform" {
					f.issuer.Store("http://hn10-bcs-internal.lol.qq.com")
					f.platform.Store("HN10")
				} else {
					f.phase.Store("InProgress")
				}
				return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(`{"games":[]}`)), Header: make(http.Header)}, nil
			})
			_, err := c.Page(context.Background(), fixtureIdentity, 0, 20, 2400)
			if err == nil {
				t.Fatal("changed state accepted")
			}
		})
	}
}
func TestPageRejectsMismatchBeforeRemoteAndHonorsCancellation(t *testing.T) {
	c, f := newFixtureClient(t)
	var calls atomic.Int32
	c.remote.Transport = roundTripFunc(func(r *http.Request) (*http.Response, error) {
		calls.Add(1)
		return nil, errors.New("fixture-access-secret")
	})
	f.owner.Store("someone-else")
	if _, err := c.Page(context.Background(), fixtureIdentity, 0, 20, 2400); !errors.Is(err, ErrIdentityChanged) || calls.Load() != 0 {
		t.Fatal("mismatched account contacted remote")
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := c.Page(ctx, fixtureIdentity, 0, 20, 2400); !errors.Is(err, context.Canceled) || calls.Load() != 0 {
		t.Fatal("cancellation ignored")
	}
	f.owner.Store("fixture-owner")
	_, err := c.Page(context.Background(), fixtureIdentity, 0, 20, 2400)
	if err == nil || strings.Contains(err.Error(), "fixture-access-secret") {
		t.Fatal("raw transport error leaked")
	}
}
func TestRemoteRetryIsBoundedAndCancellationInterruptsBackoff(t *testing.T) {
	c, _ := newFixtureClient(t)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	calls := 0
	c.remote.Transport = roundTripFunc(func(r *http.Request) (*http.Response, error) {
		calls++
		cancel()
		return &http.Response{StatusCode: 429, Body: io.NopCloser(strings.NewReader("fixture-access-secret")), Header: make(http.Header)}, nil
	})
	start := time.Now()
	_, err := c.Page(ctx, fixtureIdentity, 0, 20, 2400)
	if !errors.Is(err, context.Canceled) || calls != 1 || time.Since(start) > time.Second {
		t.Fatal("retry cancellation did not stop promptly")
	}
}
func TestClientsRejectUnapprovedHostsAndRedirects(t *testing.T) {
	c := New(capture.Auth{Port: 12345, Password: "fixture-lcu-secret"})
	defer c.Close()
	for _, tc := range []struct {
		client   *http.Client
		endpoint string
	}{
		{c.local, "https://example.invalid:443/a"}, {c.local, "https://localhost:12345/a"},
		{c.remote, "https://example.invalid:21019/a"}, {c.remote, "https://hn1-k8s-sgp.lol.qq.com:443/a"},
	} {
		req, _ := http.NewRequestWithContext(context.Background(), "GET", tc.endpoint, nil)
		if _, err := tc.client.Do(req); err == nil {
			t.Fatal("unapproved destination accepted")
		}
	}
	if tr := c.local.Transport.(*http.Transport); tr.Proxy != nil || !tr.TLSClientConfig.InsecureSkipVerify {
		t.Fatal("local transport policy changed")
	}
	if tr := c.remote.Transport.(*http.Transport); tr.Proxy != nil || tr.TLSClientConfig.InsecureSkipVerify {
		t.Fatal("remote TLS/proxy policy changed")
	}
	var hits atomic.Int32
	s := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits.Add(1)
		http.Redirect(w, r, "https://example.invalid/fixture-access-secret", 302)
	}))
	defer s.Close()
	u, _ := url.Parse(s.URL)
	port, _ := strconv.Atoi(u.Port())
	redirectClient := New(capture.Auth{Port: port, Password: "fixture-lcu-secret"})
	defer redirectClient.Close()
	_, err := redirectClient.Identity(context.Background())
	if err == nil || hits.Load() != 1 || strings.Contains(err.Error(), "fixture-access-secret") {
		t.Fatal("redirect was followed or leaked")
	}
}
func TestPlatformIssuerCannotChooseRemoteHost(t *testing.T) {
	for _, issuer := range []string{"http://hn1-k8s-bcs-internal.lol.qq.com.evil.test", "https://user:secret@hn1-bcs-internal.lol.qq.com", "file://hn1-bcs-internal.lol.qq.com", "http://unknown-bcs-internal.lol.qq.com"} {
		if _, err := resolvePlatform(issuer, nil); !errors.Is(err, ErrPlatform) {
			t.Fatal("invalid issuer accepted")
		}
	}
}
func TestClosedClientDoesNotReadIdentity(t *testing.T) {
	c, _ := newFixtureClient(t)
	c.Close()
	if _, err := c.Identity(context.Background()); err == nil {
		t.Fatal("closed client accepted")
	}
	if err := c.Check(context.Background(), backend.Identity{}); err == nil {
		t.Fatal("empty expected identity accepted")
	}
}

func TestPageSuccessfulResponsePreservesPaginationAndQueueBoundary(t *testing.T) {
	c, _ := newFixtureClient(t)
	calls := 0
	c.remote.Transport = roundTripFunc(func(r *http.Request) (*http.Response, error) {
		calls++
		if r.Header.Get("User-Agent") != "LeagueOfLegendsClient/16.23.123.456 (rcp-be-lol-match-history)" {
			t.Fatal("unexpected SGP user agent")
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(string(fixturePage(t, fixtureGame(), map[string]any{"gameId": 0})))), Header: make(http.Header)}, nil
	})
	p, err := c.Page(context.Background(), fixtureIdentity, 0, 20, 2400)
	if err != nil || p.RawCount != 2 || len(p.Games) != 1 || calls != 1 {
		t.Fatalf("successful page failed: %v", err)
	}
	for _, args := range [][3]int{{0, 20, 450}, {-1, 20, 2400}, {0, 201, 2400}, {0, 0, 2400}} {
		if _, err := c.Page(context.Background(), fixtureIdentity, args[0], args[1], args[2]); err == nil {
			t.Fatal("invalid request reached SGP")
		}
	}
	if calls != 1 {
		t.Fatal("invalid pagination contacted SGP")
	}
}

func TestRetryStopsAfterThreeResponses(t *testing.T) {
	c, _ := newFixtureClient(t)
	calls := 0
	c.remote.Transport = roundTripFunc(func(r *http.Request) (*http.Response, error) {
		calls++
		return &http.Response{StatusCode: 503, Body: io.NopCloser(strings.NewReader("fixture-access-secret")), Header: make(http.Header)}, nil
	})
	_, err := c.Page(context.Background(), fixtureIdentity, 0, 20, 2400)
	if err == nil || calls != 3 || strings.Contains(err.Error(), "fixture-access-secret") {
		t.Fatalf("unbounded or unsafe retry: calls=%d", calls)
	}
}

func TestReadResponseEnforcesSizeAndDoesNotLeakBody(t *testing.T) {
	client := &http.Client{Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
		return &http.Response{StatusCode: 200, Body: io.NopCloser(io.LimitReader(zeroReader{}, maxResponseBytes+1)), Header: make(http.Header)}, nil
	})}
	req, _ := http.NewRequestWithContext(context.Background(), http.MethodGet, "https://fixture.invalid", nil)
	if _, err := readResponse(context.Background(), client, req, "测试服务"); err == nil {
		t.Fatal("oversized body accepted")
	}
	if _, err := DecodePage(make([]byte, maxResponseBytes+1), fixtureIdentity, 2400); err == nil {
		t.Fatal("oversized decoder input accepted")
	}
}

type zeroReader struct{}

func (zeroReader) Read(p []byte) (int, error) { clear(p); return len(p), nil }
