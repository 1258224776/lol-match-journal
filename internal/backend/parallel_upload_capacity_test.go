package backend

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strconv"
	"strings"
	"testing"
	"time"
)

// Exercise two simultaneous batches per job through the HTTP handler, real
// PostgreSQL and real Redis. Only explicitly enabled disposable databases run it.
func TestParallelUploadCapacityIntegration(t *testing.T) {
	if os.Getenv("CAPACITY_TEST") != "yes" {
		t.Skip("opt-in upload capacity test")
	}
	t.Run("local_network", func(t *testing.T) { parallelUploadCapacity(t, 3, 200, 0) })
	t.Run("delayed_ack", func(t *testing.T) { parallelUploadCapacity(t, 3, 200, 500*time.Millisecond) })
	t.Run("single_3000", func(t *testing.T) { parallelUploadCapacity(t, 1, 3000, 0) })
}

func parallelUploadCapacity(t *testing.T, users, games int, ackDelay time.Duration) {
	sessions, _, ctx := integrationSessions(t)
	store, _ := passwordIntegrationStore(t)
	t.Setenv("CAPACITY_UPLOAD_GZIP", "yes")
	handler := NewHandler(store, sessions, strings.Repeat("a", 32), nil, false)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if ackDelay == 0 || r.URL.Path != "/api/v2/sync/batch" {
			handler.ServeHTTP(w, r)
			return
		}
		reply := httptest.NewRecorder()
		handler.ServeHTTP(reply, r)
		time.Sleep(ackDelay)
		for key, values := range reply.Header() {
			w.Header()[key] = values
		}
		w.WriteHeader(reply.Code)
		_, _ = w.Write(reply.Body.Bytes())
	}))
	defer server.Close()

	const lanes, batchSize = 2, 10
	type uploader struct {
		user  capacityUser
		token string
		job   string
	}
	uploaders := make([]uploader, users)
	for i := range uploaders {
		user := passwordIntegrationUser(t, store, "synthetic-hash")
		account, err := store.BindAccount(ctx, user.ID, Identity{PlatformID: "LOAD", PUUID: "parallel-" + user.ID})
		if err != nil {
			t.Fatal(err)
		}
		token, browser, err := sessions.NewBrowserSession(ctx, user.ID, user.AuthVersion)
		if err != nil {
			t.Fatal(err)
		}
		u := capacityUser{User: user, Account: account, Token: token, CSRF: browser.CSRF}
		syncToken, job := capacitySyncStart(t, server.URL, u, i, false)
		uploaders[i] = uploader{u, syncToken, job}
	}

	first := time.Now().UnixMilli() * 1000
	submit := func(i, offset int, want string) error {
		u := uploaders[i]
		batch := make([]MatchUpload, batchSize)
		for k := range batch {
			id := strconv.FormatInt(first+int64(i*games+offset+k), 10)
			batch[k] = capacityFullMatch(u.user, id, nil)
		}
		r := capacityRequest(server.URL, nil, "/api/v2/sync/batch", map[string]any{"matches": batch}, u.token, "", i)
		if r.Err != nil || r.Code != 200 {
			return fmt.Errorf("batch HTTP %d: %v", r.Code, r.Err)
		}
		var data struct{ Results []struct{ Status string } }
		if err := json.Unmarshal(r.Body, &data); err != nil || len(data.Results) != batchSize {
			return fmt.Errorf("invalid batch receipt: length=%d, error=%v", len(data.Results), err)
		}
		for _, item := range data.Results {
			if item.Status != want {
				return fmt.Errorf("expected %s, received %s", want, item.Status)
			}
		}
		return nil
	}
	start := time.Now()
	errors := make(chan error, users*lanes)
	for i := range uploaders {
		for lane := 0; lane < lanes; lane++ {
			go func(i, lane int) {
				for n := lane * batchSize; n < games; n += lanes * batchSize {
					if err := submit(i, n, "stored"); err != nil {
						errors <- err
						return
					}
				}
				errors <- nil
			}(i, lane)
		}
	}
	for n := 0; n < users*lanes; n++ {
		if err := <-errors; err != nil {
			t.Error(err)
		}
	}
	if t.Failed() {
		return
	}
	for i, u := range uploaders {
		if err := submit(i, 0, "duplicate"); err != nil {
			t.Fatal(err)
		}
		r := capacityRequest(server.URL, nil, "/api/v2/sync/complete", map[string]string{"stop_reason": "empty_page"}, u.token, "", i)
		capacityExpect(t, r, 200, "complete")
		j, err := sessions.Job(ctx, u.user.User.ID, u.job)
		if err != nil || j.State != "completed" || j.Uploaded != games {
			t.Fatalf("expected %d committed games, got %d and state %q: %v", games, j.Uploaded, j.State, err)
		}
		var matches, players, augments int
		ids := make([]string, games)
		for k := range ids {
			ids[k] = "LOAD:" + strconv.FormatInt(first+int64(i*games+k), 10)
		}
		err = store.Pool.QueryRow(ctx, `SELECT
			(SELECT count(*) FROM matches WHERE game_id = ANY($1) AND data_complete),
			(SELECT count(*) FROM match_participants WHERE game_id = ANY($1) AND data_complete),
			(SELECT count(*) FROM match_augments WHERE game_id = ANY($1))`, ids).Scan(&matches, &players, &augments)
		if err != nil || matches != games || players != games*10 || augments != games*40 {
			t.Fatalf("database totals: matches=%d players=%d augments=%d err=%v", matches, players, augments, err)
		}
	}
	t.Logf("%d users x %d simultaneous lanes x %d games/user; %d unique, %d duplicate acknowledgements in %.2fs",
		users, lanes, games, users*games, users*batchSize, time.Since(start).Seconds())
}
