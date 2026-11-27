package gameclient

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"

	"lol.local/arena/internal/backend"
)

const friendRow = `{"puuid":"fixture-friend","gameName":"Friend","gameTag":"TEST","relationshipOnRiot":"friend","platformId":"","note":"private-note","statusMessage":"private-status","lol":{"gameStatus":"outOfGame"}}`

type friendsFixture struct {
	state                 *localFixture
	list, session, counts string
	listCalls, countCalls int
	onList                func(int)
	status                int
}

func newFriendsClient(t *testing.T) (*Client, *friendsFixture) {
	t.Helper()
	c, state := newFixtureClient(t)
	f := &friendsFixture{state: state, list: "[" + friendRow + "]", session: `{"sessionState":"loaded","sessionExpire":0}`, counts: `{"numFriends":1}`, status: 200}
	original := c.local.Transport
	c.local.Transport = roundTripFunc(func(r *http.Request) (*http.Response, error) {
		var body string
		switch r.URL.Path {
		case "/lol-chat/v1/friends":
			f.listCalls++
			if f.onList != nil {
				f.onList(f.listCalls)
			}
			body = f.list
		case "/lol-chat/v1/session":
			body = f.session
		case "/lol-chat/v1/friend-counts":
			f.countCalls++
			body = f.counts
		default:
			return original.RoundTrip(r)
		}
		if r.Method != http.MethodGet || r.URL.Hostname() != "127.0.0.1" {
			t.Error("friend read escaped local GET boundary")
		}
		u, p, ok := r.BasicAuth()
		if !ok || u != "riot" || p != "fixture-lcu-secret" {
			t.Error("missing local friend authentication")
		}
		return &http.Response{StatusCode: f.status, Body: io.NopCloser(strings.NewReader(body)), Header: make(http.Header)}, nil
	})
	c.remote.Transport = roundTripFunc(func(*http.Request) (*http.Response, error) {
		t.Error("friend read contacted remote game service")
		return nil, errors.New("unexpected request")
	})
	return c, f
}

func TestFriendsUsesVerifiedLCUFieldsAndStableLoadedList(t *testing.T) {
	c, f := newFriendsClient(t)
	before := time.Now()
	s, err := c.Friends(context.Background(), fixtureIdentity)
	if err != nil || s.Status != "complete" || s.PlatformID != fixtureIdentity.PlatformID || s.OwnerPUUID != fixtureIdentity.PUUID || len(s.Friends) != 1 || s.Friends[0] != (backend.FriendIdentity{PUUID: "fixture-friend", GameName: "Friend", TagLine: "TEST"}) {
		t.Fatalf("wrong complete snapshot: status=%s count=%d err=%v", s.Status, len(s.Friends), err)
	}
	if f.listCalls != 2 || f.countCalls != 4 || s.ObservedAt.Before(before) || s.ObservedAt.After(time.Now()) {
		t.Fatal("snapshot not checked twice against counts or timestamp invalid")
	}
}

func TestFriendsCompleteEmptyRequiresLoadedSessionAndZeroCounts(t *testing.T) {
	c, f := newFriendsClient(t)
	f.list = "[]"
	f.counts = `{"numFriends":0}`
	s, err := c.Friends(context.Background(), fixtureIdentity)
	if err != nil || s.Status != "complete" || s.Friends == nil || len(s.Friends) != 0 || f.listCalls != 2 {
		t.Fatal("verified empty list rejected", err)
	}
}

func TestFriendsUnavailableNeverLooksLikeCompleteEmpty(t *testing.T) {
	cases := []struct {
		name, list, session, counts string
		status                      int
	}{
		{name: "unsupported", status: 404},
		{name: "initializing", session: `{"sessionState":"initializing"}`},
		{name: "connected_not_loaded", session: `{"sessionState":"connected"}`},
		{name: "missing_session", session: `{}`},
		{name: "null_list", list: `null`},
		{name: "wrapper_unknown", list: `{"friends":[]}`},
		{name: "truncated", list: `[`},
		{name: "count_mismatch", counts: `{"numFriends":2}`},
		{name: "missing_count", counts: `{}`},
		{name: "fraction_count", counts: `{"numFriends":1.5}`},
		{name: "missing_puuid", list: `[{"gameName":"X","gameTag":"Y","relationshipOnRiot":"friend"}]`},
		{name: "bad_puuid", list: `[{"puuid":"x/y","gameName":"X","gameTag":"Y","relationshipOnRiot":"friend"}]`},
		{name: "unresolved_name", list: `[{"puuid":"friend","gameName":"","gameTag":"Y","relationshipOnRiot":"friend"}]`},
		{name: "unknown_relationship", list: strings.Replace("["+friendRow+"]", `"relationshipOnRiot":"friend"`, `"relationshipOnRiot":"unknown"`, 1)},
		{name: "missing_relationship", list: `[{"puuid":"friend","gameName":"X","gameTag":"Y"}]`},
		{name: "duplicate", list: "[" + friendRow + "," + friendRow + "]", counts: `{"numFriends":2}`},
		{name: "self", list: strings.Replace("["+friendRow+"]", "fixture-friend", "fixture-owner", 1)},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			c, f := newFriendsClient(t)
			if tc.list != "" {
				f.list = tc.list
			}
			if tc.session != "" {
				f.session = tc.session
			}
			if tc.counts != "" {
				f.counts = tc.counts
			}
			if tc.status != 0 {
				f.status = tc.status
			}
			s, err := c.Friends(context.Background(), fixtureIdentity)
			if err != nil || s.Status != "unavailable" || len(s.Friends) != 0 || s.ObservedAt.IsZero() {
				t.Fatalf("unsafe incomplete snapshot: status=%s count=%d err=%v", s.Status, len(s.Friends), err)
			}
		})
	}
}

func TestFriendsRejectsChangedListAndAcceptsOrderOnlyChanges(t *testing.T) {
	second := strings.Replace(friendRow, "fixture-friend", "fixture-second", 1)
	for _, reorder := range []bool{false, true} {
		t.Run(fmt.Sprint(reorder), func(t *testing.T) {
			c, f := newFriendsClient(t)
			if reorder {
				f.list = "[" + friendRow + "," + second + "]"
				f.counts = `{"numFriends":2}`
			}
			f.onList = func(call int) {
				if call == 2 {
					if reorder {
						f.list = "[" + second + "," + friendRow + "]"
					} else {
						f.list = "[" + second + "]"
					}
				}
			}
			s, err := c.Friends(context.Background(), fixtureIdentity)
			if err != nil || (s.Status == "complete") != reorder {
				t.Fatal("unstable list accepted or reorder rejected", err)
			}
		})
	}
}

func TestFriendsStopsOnAccountSwitchAndCancellationIncludingFailedRead(t *testing.T) {
	for _, phase := range []string{"before", "during", "failed_read", "cancel_during"} {
		t.Run(phase, func(t *testing.T) {
			c, f := newFriendsClient(t)
			ctx, cancel := context.WithCancel(context.Background())
			defer cancel()
			if phase == "before" {
				f.state.owner.Store("changed-owner")
			}
			f.onList = func(int) {
				if phase == "cancel_during" {
					cancel()
				} else {
					f.state.owner.Store("changed-owner")
				}
				if phase == "failed_read" {
					f.status = 503
				}
			}
			s, err := c.Friends(ctx, fixtureIdentity)
			if err == nil || s.Status == "complete" || len(s.Friends) != 0 {
				t.Fatal("changed identity/cancellation accepted")
			}
			if phase == "cancel_during" && !errors.Is(err, context.Canceled) {
				t.Fatal("cancellation not propagated", err)
			}
			if phase == "before" && f.listCalls != 0 {
				t.Fatal("read friends for unexpected account")
			}
		})
	}
}

func TestFriendsRejectsOversizeRosterAndChangedCountDuringRead(t *testing.T) {
	for _, kind := range []string{"oversize", "count_change"} {
		t.Run(kind, func(t *testing.T) {
			c, f := newFriendsClient(t)
			if kind == "oversize" {
				f.counts = `{"numFriends":5001}`
				f.list = "[" + strings.Repeat(friendRow+",", 5000) + friendRow + "]"
			} else {
				f.onList = func(int) { f.counts = `{"numFriends":0}` }
			}
			s, err := c.Friends(context.Background(), fixtureIdentity)
			if err != nil || s.Status != "unavailable" || len(s.Friends) != 0 {
				t.Fatal("partial or oversized roster accepted")
			}
		})
	}
}

func TestFriendsDoesNotHideAnObservedAccountSwitchThatChangesBack(t *testing.T) {
	c, f := newFriendsClient(t)
	original := c.local.Transport
	identities := 0
	c.local.Transport = roundTripFunc(func(r *http.Request) (*http.Response, error) {
		if r.URL.Path == "/lol-summoner/v1/current-summoner" {
			identities++
			if identities == 3 {
				f.state.owner.Store("changed-owner")
				response, err := original.RoundTrip(r)
				f.state.owner.Store("fixture-owner")
				return response, err
			}
		}
		return original.RoundTrip(r)
	})
	snapshot, err := c.Friends(context.Background(), fixtureIdentity)
	if !errors.Is(err, ErrIdentityChanged) || snapshot.Status != "" {
		t.Fatal("an observed account change was downgraded to optional unavailability", err)
	}
}
