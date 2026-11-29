package gameclient

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"testing"
)

func TestNormalPageAcceptsTwoHundredAndRejectsLargerRequests(t *testing.T) {
	c, _ := newFixtureClient(t)
	games := make([]map[string]any, 200)
	for i := range games {
		games[i] = fixtureGame()
		games[i]["gameId"] = json.Number(fmt.Sprint(1000000 + i))
	}
	raw := fixturePage(t, games...)
	calls := 0
	c.remote.Transport = roundTripFunc(func(r *http.Request) (*http.Response, error) {
		calls++
		if r.URL.Query().Get("count") != "200" || r.URL.Query().Get("startIndex") != "200" || r.URL.Query().Get("tag") != "q_2400" {
			t.Error("large page changed pagination or queue isolation")
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(bytes.NewReader(raw)), Header: make(http.Header)}, nil
	})
	page, err := c.Page(context.Background(), fixtureIdentity, 200, 200, 2400)
	if err != nil || page.RawCount != 200 || len(page.Games) != 200 || calls != 1 {
		t.Fatal("two hundred game page rejected", page.RawCount, len(page.Games), calls, err)
	}
	if page.Games[0].RawGameID != "1000000" || page.Games[199].RawGameID != "1000199" || page.Games[199].Participants[0].Details == nil {
		t.Fatal("large page lost identity, records or settlement details")
	}
	for _, count := range []int{201, 500} {
		if _, err := c.Page(context.Background(), fixtureIdentity, 0, count, 2400); err == nil || calls != 1 {
			t.Fatal("request exceeded the observed source ceiling", count, calls, err)
		}
	}
	games = append(games, fixtureGame())
	if _, err := DecodePage(fixturePage(t, games...), fixtureIdentity, 2400); err == nil {
		t.Fatal("decoder accepted more than two hundred rows")
	}
}

func TestHistoryResponseAllowsThirtyTwoMiBAndRejectsExcess(t *testing.T) {
	// Whitespace exercises the wire/decoder boundary without constructing a
	// huge object graph. Real full-detail 200-game samples exceed 16 MiB.
	const limit = 32 << 20
	raw := bytes.Repeat([]byte{' '}, limit)
	copy(raw, []byte(`{"games":[]}`))
	client := &http.Client{Transport: roundTripFunc(func(*http.Request) (*http.Response, error) {
		return &http.Response{StatusCode: 200, Body: io.NopCloser(bytes.NewReader(raw)), Header: make(http.Header)}, nil
	})}
	req, _ := http.NewRequest(http.MethodGet, "https://fixture.invalid", nil)
	got, err := readResponse(context.Background(), client, req, "test")
	if err != nil || len(got) != limit {
		t.Fatal("bounded 32 MiB history response rejected", len(got), err)
	}
	if _, err := DecodePage(got, fixtureIdentity, 2400); err != nil {
		t.Fatal("decoder retained the old 16 MiB limit", err)
	}
	raw = append(raw, ' ')
	if _, err := readResponse(context.Background(), client, req, "test"); err == nil {
		t.Fatal("wire response exceeded 32 MiB")
	}
	if _, err := DecodePage(raw, fixtureIdentity, 2400); err == nil {
		t.Fatal("decoder input exceeded 32 MiB")
	}
}
