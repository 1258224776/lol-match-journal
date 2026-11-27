package syncer

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"lol.local/arena/internal/backend"
)

func testFriendSnapshot() backend.FriendSnapshot {
	return backend.FriendSnapshot{PlatformID: "HN1", OwnerPUUID: "fixture-owner", ObservedAt: time.Now().UTC(), Status: "complete", Friends: []backend.FriendIdentity{{PUUID: "fixture-friend", GameName: "Friend", TagLine: "TEST"}}}
}

func TestCloudFriendsRequiresReadyBearerAndValidReceipt(t *testing.T) {
	snapshot := testFriendSnapshot()
	calls := 0
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		if r.Method != http.MethodPost || r.URL.Path != "/api/v2/sync/friends" || r.Header.Get("Authorization") != "Bearer "+strings.Repeat("x", 43) {
			t.Error("incorrect friend upload authentication or route")
		}
		var got backend.FriendSnapshot
		if json.NewDecoder(r.Body).Decode(&got) != nil || got.OwnerPUUID != snapshot.OwnerPUUID || len(got.Friends) != 1 || got.Friends[0] != snapshot.Friends[0] {
			t.Error("friend upload changed snapshot")
		}
		json.NewEncoder(w).Encode(backend.FriendSyncReceipt{Status: got.Status, ObservedAt: got.ObservedAt, FriendCount: len(got.Friends)})
	}))
	defer s.Close()
	c := &Cloud{base: s.URL, client: s.Client()}
	if err := c.Friends(context.Background(), snapshot); err == nil || calls != 0 {
		t.Fatal("friend upload accepted without bearer")
	}
	c.token = strings.Repeat("x", 43)
	if err := c.Friends(context.Background(), snapshot); err == nil || calls != 0 {
		t.Fatal("friend upload accepted before binding ready")
	}
	c.ready = true
	if err := c.Friends(context.Background(), snapshot); err != nil || calls != 1 {
		t.Fatal("ready friend upload failed", err)
	}
}

func TestCloudFriendsRejectsInvalidReceiptAndDoesNotRetryOptionalStage(t *testing.T) {
	for _, body := range []string{`{}`, `{"status":"complete","friend_count":1}`, `{"status":"unavailable","friend_count":0}`} {
		t.Run(body, func(t *testing.T) {
			s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { fmt.Fprint(w, body) }))
			defer s.Close()
			c := &Cloud{base: s.URL, client: s.Client(), token: strings.Repeat("x", 43), ready: true}
			if err := c.Friends(context.Background(), testFriendSnapshot()); err == nil {
				t.Fatal("invalid receipt accepted")
			}
		})
	}
	calls := 0
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { calls++; w.WriteHeader(503) }))
	defer s.Close()
	c := &Cloud{base: s.URL, client: s.Client(), token: strings.Repeat("x", 43), ready: true}
	if err := c.Friends(context.Background(), testFriendSnapshot()); err == nil || calls != 1 {
		t.Fatal("friend stage retried or hid upload failure")
	}
}

func TestCloudFriendsReceiptUsesDatabaseTimestampPrecision(t *testing.T) {
	snapshot := testFriendSnapshot()
	snapshot.ObservedAt = time.Unix(1_800_000_000, 123456789).UTC()
	for _, different := range []bool{false, true} {
		t.Run(fmt.Sprint(different), func(t *testing.T) {
			s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				observed := snapshot.ObservedAt.Truncate(time.Microsecond)
				if different {
					observed = observed.Add(time.Microsecond)
				}
				json.NewEncoder(w).Encode(backend.FriendSyncReceipt{Status: snapshot.Status, ObservedAt: observed, FriendCount: len(snapshot.Friends)})
			}))
			defer s.Close()
			c := &Cloud{base: s.URL, client: s.Client(), token: strings.Repeat("x", 43), ready: true}
			err := c.Friends(context.Background(), snapshot)
			if (err != nil) != different {
				t.Fatal("receipt timestamp precision mismatch", err)
			}
		})
	}
}

type friendCloud struct {
	snapshots []backend.FriendSnapshot
	err       error
}

func (c *friendCloud) Friends(_ context.Context, s backend.FriendSnapshot) error {
	c.snapshots = append(c.snapshots, s)
	return c.err
}

func TestSyncFriendsUnavailableAndOrdinaryCloudFailureDoNotBlockHistory(t *testing.T) {
	for _, uploadErr := range []error{nil, errors.New("network unavailable"), &APIError{Status: 503}, &APIError{Status: 404}, &APIError{Status: 400}} {
		cloud := &friendCloud{err: uploadErr}
		snapshot := testFriendSnapshot()
		snapshot.Status = "unavailable"
		snapshot.Friends = nil
		checks := 0
		err := SyncFriends(context.Background(), cloud, func(context.Context) (backend.FriendSnapshot, error) { return snapshot, nil }, func(context.Context) error { checks++; return nil })
		if err != nil || len(cloud.snapshots) != 1 || cloud.snapshots[0].Status != "unavailable" || checks != 2 {
			t.Fatal("optional friend stage blocked normal history", err)
		}
	}
}

func TestSyncFriendsStopsOnAccountChangeCancellationOrAuthorizationFailure(t *testing.T) {
	changed := errors.New("account changed")
	for _, phase := range []string{"read", "before_upload", "after_upload", "cancel", "authorization", "ownership"} {
		t.Run(phase, func(t *testing.T) {
			ctx, cancel := context.WithCancel(context.Background())
			defer cancel()
			cloud := &friendCloud{}
			if phase == "authorization" {
				cloud.err = &APIError{Status: 401}
			}
			if phase == "ownership" {
				cloud.err = &APIError{Status: 403}
			}
			if phase == "cancel" {
				cancel()
			}
			checks := 0
			err := SyncFriends(ctx, cloud, func(context.Context) (backend.FriendSnapshot, error) {
				if phase == "read" {
					return backend.FriendSnapshot{}, changed
				}
				return testFriendSnapshot(), nil
			}, func(context.Context) error {
				checks++
				if phase == "before_upload" && checks == 1 || phase == "after_upload" && checks == 2 {
					return changed
				}
				return nil
			})
			if err == nil {
				t.Fatal("unsafe continuation to history")
			}
			if (phase == "read" || phase == "before_upload" || phase == "cancel") && len(cloud.snapshots) != 0 {
				t.Fatal("uploaded after failed identity guard")
			}
		})
	}
}
