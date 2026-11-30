package syncer

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"testing/synctest"
	"time"

	"lol.local/arena/internal/backend"
)

func TestCollectionWaitBudgets(t *testing.T) {
	for _, scenario := range []string{"history running", "history ready", "near job deadline"} {
		t.Run(scenario, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				start := time.Now()
				task := StartCollection(t.Context(), func(ctx context.Context) error {
					<-ctx.Done()
					return ctx.Err()
				})
				synctest.Wait()
				var want time.Duration
				switch scenario {
				case "history running":
					want = collectionBudget
				case "history ready":
					want = collectionGrace
					task.beforeComplete(t.Context(), time.Time{})
				case "near job deadline":
					want = 12 * time.Millisecond
					task.beforeComplete(t.Context(), start.Add(want))
				}
				<-task.done
				if elapsed := time.Since(start); elapsed != want || task.Status() != "deferred" || t.Context().Err() != nil {
					t.Fatalf("elapsed=%v want=%v status=%s parent=%v", elapsed, want, task.Status(), t.Context().Err())
				}
			})
		})
	}
}

func TestCollectionJobPreservesSnapshotAndHistoryOnFailure(t *testing.T) {
	account := backend.Identity{PlatformID: "HN1", PUUID: "test-owner"}
	for _, scenario := range []string{"saved", "wrong owner", "wrong platform", "partial", "read error", "server busy", "unbound"} {
		t.Run(scenario, func(t *testing.T) {
			var uploads atomic.Int32
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				uploads.Add(1)
				if r.URL.Path != "/api/v2/sync/collection" || r.Header.Get("Authorization") != "Bearer test-session" {
					t.Error("invalid bound upload")
				}
				var got backend.CollectionUpload
				if err := json.NewDecoder(r.Body).Decode(&got); err != nil || got.OwnerPUUID != account.PUUID || got.PlatformID != account.PlatformID || len(got.SkinIDs) != 1 {
					t.Error("unexpected inventory payload", err)
				}
				if scenario == "server busy" {
					w.WriteHeader(http.StatusServiceUnavailable)
					return
				}
				fmt.Fprint(w, `{"saved":true}`)
			}))
			defer server.Close()
			cloud := &Cloud{base: server.URL, client: server.Client(), token: "test-session", ready: scenario != "unbound"}
			defer cloud.Close()
			collection := cloud.StartCollection(context.Background(), account, func(ctx context.Context, expected backend.Identity) (backend.CollectionUpload, error) {
				if scenario == "unbound" || expected != account {
					t.Error("inventory read before binding or with wrong identity")
				}
				now := time.Now().UTC()
				snapshot := backend.CollectionUpload{OwnerPUUID: expected.PUUID, PlatformID: expected.PlatformID,
					Collection: backend.Collection{Available: true, ObservedAt: &now, SkinIDs: []int32{1001}, ChampionIDs: []int32{1}}}
				switch scenario {
				case "wrong owner":
					snapshot.OwnerPUUID = "other-owner"
				case "wrong platform":
					snapshot.PlatformID = "HN10"
				case "partial":
					snapshot.Available = false
				case "read error":
					return snapshot, errors.New("read failed after champion IDs")
				}
				return snapshot, nil
			})
			history := &fakeCloud{}
			_, err := Run(context.Background(), history, func(context.Context, int, int) ([]backend.MatchUpload, int, error) {
				return nil, 0, nil
			}, resumeGuard, Options{MaxPages: 2, Collection: collection})
			if err != nil || history.reason != "empty_page" {
				t.Fatalf("history did not complete: %q %v", history.reason, err)
			}
			expectedUploads, expectedStatus := int32(0), "unavailable"
			if scenario == "saved" || scenario == "server busy" {
				expectedUploads = 1
			}
			if scenario == "saved" {
				expectedStatus = "saved"
			}
			if uploads.Load() != expectedUploads || collection.Status() != expectedStatus {
				t.Fatalf("uploads=%d status=%s", uploads.Load(), collection.Status())
			}
		})
	}
}

func TestCollectionCancelBeforeLateReadCannotSend(t *testing.T) {
	account := backend.Identity{PlatformID: "HN1", PUUID: "test-owner"}
	var uploads atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { uploads.Add(1) }))
	defer server.Close()
	cloud := &Cloud{base: server.URL, client: server.Client(), token: "test-session", ready: true}
	started, release := make(chan struct{}), make(chan struct{})
	task := cloud.StartCollection(context.Background(), account, func(context.Context, backend.Identity) (backend.CollectionUpload, error) {
		close(started)
		<-release
		return backend.CollectionUpload{PlatformID: account.PlatformID, OwnerPUUID: account.PUUID, Collection: backend.Collection{Available: true}}, nil
	})
	<-started
	historyErr := errors.New("history unavailable")
	_, err := Run(context.Background(), &fakeCloud{}, func(context.Context, int, int) ([]backend.MatchUpload, int, error) {
		return nil, 0, historyErr
	}, resumeGuard, Options{MaxPages: 2, Collection: task})
	cloud.Close()
	close(release)
	<-task.done
	if !errors.Is(err, historyErr) || uploads.Load() != 0 || task.Status() != "deferred" {
		t.Fatalf("history=%v uploads=%d collection=%s", err, uploads.Load(), task.Status())
	}
}

func TestCollectionGraceCancelsActualHTTPUpload(t *testing.T) {
	started, cancelled := make(chan struct{}), make(chan struct{})
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.Copy(io.Discard, r.Body)
		close(started)
		select {
		case <-r.Context().Done():
			close(cancelled)
		case <-time.After(3 * time.Second):
			t.Error("HTTP upload was never cancelled")
		}
	}))
	defer server.Close()
	cloud := &Cloud{base: server.URL, client: server.Client(), token: "test-session", ready: true}
	defer cloud.Close()
	account := backend.Identity{PlatformID: "HN1", PUUID: "test-owner"}
	task := cloud.StartCollection(context.Background(), account, func(ctx context.Context, owner backend.Identity) (backend.CollectionUpload, error) {
		if deadline, ok := ctx.Deadline(); !ok || time.Until(deadline) > collectionBudget {
			t.Error("missing independent collection timeout")
		}
		return backend.CollectionUpload{PlatformID: owner.PlatformID, OwnerPUUID: owner.PUUID, Collection: backend.Collection{Available: true}}, nil
	})
	<-started
	history := &fakeCloud{}
	_, err := Run(context.Background(), history, func(context.Context, int, int) ([]backend.MatchUpload, int, error) {
		return nil, 0, nil
	}, resumeGuard, Options{MaxPages: 2, Collection: task})
	select {
	case <-cancelled:
	case <-time.After(time.Second):
		t.Fatal("request remained open")
	}
	<-task.done
	if err != nil || history.reason != "empty_page" || task.Status() != "deferred" {
		t.Fatalf("history=%v collection=%s", err, task.Status())
	}
}
