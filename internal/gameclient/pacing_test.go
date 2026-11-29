package gameclient

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync"
	"testing"
	"testing/synctest"
	"time"

	"lol.local/arena/internal/capture"
)

// All transports are in memory. The clock is virtual, with no real game calls.
func pacingClient(t *testing.T, remote roundTripFunc) *Client {
	t.Helper()
	c := New(capture.Auth{Port: 12345, Password: "fixture-only"})
	t.Cleanup(c.Close)
	c.local.Transport = roundTripFunc(func(r *http.Request) (*http.Response, error) {
		var body string
		switch r.URL.Path {
		case "/lol-summoner/v1/current-summoner":
			body = `{"puuid":"fixture-owner","gameName":"Fixture","tagLine":"TEST"}`
		case "/entitlements/v1/token":
			body = `{"issuer":"http://hn1-k8s-bcs-internal.lol.qq.com:28088","accessToken":"fixture-only"}`
		case "/lol-chat/v1/me":
			body = `{"lol":{"platformId":"HN1"}}`
		case "/lol-gameflow/v1/gameflow-phase":
			body = `"Lobby"`
		case "/lol-patch/v1/game-version":
			body = `"16.23.123.456+branch"`
		default:
			t.Errorf("unexpected local path %s", r.URL.Path)
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(body)), Header: make(http.Header)}, nil
	})
	c.remote.Transport = remote
	return c
}

func TestPagePacingCreditsElapsedUploadTimeAndPreservesMinimumInterval(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		var starts []time.Time
		c := pacingClient(t, roundTripFunc(func(r *http.Request) (*http.Response, error) {
			starts = append(starts, time.Now())
			if r.URL.Query().Get("count") != "20" || r.URL.Query().Get("tag") != "q_2400" {
				t.Error("page scope changed")
			}
			return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(`{"games":[]}`)), Header: make(http.Header)}, nil
		}))
		page := func() {
			if _, err := c.Page(context.Background(), fixtureIdentity, 0, 20, 2400); err != nil {
				t.Fatal(err)
			}
		}
		page()
		page()
		if starts[1].Sub(starts[0]) < 500*time.Millisecond {
			t.Fatal("upstream request spacing reduced")
		}
		// Uploading the previous page already exceeded the pacing interval.
		time.Sleep(750 * time.Millisecond)
		page()
		if gap := starts[2].Sub(starts[1]); gap != 750*time.Millisecond {
			t.Fatalf("added avoidable delay after upload: %s", gap)
		}
		ctx, cancel := context.WithTimeout(context.Background(), 100*time.Millisecond)
		defer cancel()
		if _, err := c.Page(ctx, fixtureIdentity, 0, 20, 2400); err == nil || len(starts) != 3 {
			t.Fatal("cancelled pacing emitted remote request", err, len(starts))
		}
	})
}

func TestConcurrentPageCallersRemainSerializedAndPaced(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		var starts []time.Time
		active, maxActive := 0, 0
		c := pacingClient(t, roundTripFunc(func(r *http.Request) (*http.Response, error) {
			starts = append(starts, time.Now())
			active++
			maxActive = max(maxActive, active)
			time.Sleep(100 * time.Millisecond)
			active--
			return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(`{"games":[]}`)), Header: make(http.Header)}, nil
		}))
		var group sync.WaitGroup
		for i := 0; i < 3; i++ {
			group.Go(func() {
				if _, err := c.Page(context.Background(), fixtureIdentity, 0, 20, 2400); err != nil {
					t.Error(err)
				}
			})
		}
		group.Wait()
		if len(starts) != 3 || maxActive != 1 {
			t.Fatal("page gate bypassed", len(starts), maxActive)
		}
		for i := 1; i < len(starts); i++ {
			if starts[i].Sub(starts[i-1]) < 500*time.Millisecond {
				t.Fatal(fmt.Sprintf("requests too frequent: %v", starts))
			}
		}
	})
}

func TestFullPageReadsDetailsInOneScopedRequest(t *testing.T) {
	var games []map[string]any
	for i := 0; i < 100; i++ {
		game := fixtureGame()
		game["gameId"] = 1000 + i
		games = append(games, game)
	}
	body := fixturePage(t, games...)
	calls := 0
	c := pacingClient(t, roundTripFunc(func(r *http.Request) (*http.Response, error) {
		calls++
		if r.URL.Host != "hn1-k8s-sgp.lol.qq.com:21019" || r.URL.Path != "/match-history-query/v1/products/lol/player/fixture-owner/SUMMARY" || r.URL.Query().Get("startIndex") != "19900" || r.URL.Query().Get("count") != "100" || r.URL.Query().Get("tag") != "q_2400" {
			t.Error("history source scope changed")
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(string(body))), Header: make(http.Header)}, nil
	}))
	page, err := c.Page(context.Background(), fixtureIdentity, 19900, 100, 2400)
	if err != nil || calls != 1 || page.RawCount != 100 || len(page.Games) != 100 {
		t.Fatal("per-match fetching or missing records", err, calls, page.RawCount, len(page.Games))
	}
	for _, game := range page.Games {
		if game.DetailVersion == 0 || game.Participants[0].Details == nil || game.PlatformID != fixtureIdentity.PlatformID || game.CollectorPUUID != fixtureIdentity.PUUID || game.QueueID != 2400 {
			t.Fatal("details or account isolation lost")
		}
	}
}

func TestPagePacingPreservesUpstreamRetryBackoff(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		var starts []time.Time
		c := pacingClient(t, roundTripFunc(func(r *http.Request) (*http.Response, error) {
			starts = append(starts, time.Now())
			return &http.Response{StatusCode: 429, Body: io.NopCloser(strings.NewReader("")), Header: make(http.Header)}, nil
		}))
		_, err := c.Page(context.Background(), fixtureIdentity, 0, 20, 2400)
		if err == nil || len(starts) != 3 || starts[1].Sub(starts[0]) != 2*time.Second || starts[2].Sub(starts[1]) != 4*time.Second {
			t.Fatal("bounded source retry changed", err, starts)
		}
	})
}
