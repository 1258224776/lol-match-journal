package syncer

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestCloudRetainsOnlyRecognizedFailureCodes(t *testing.T) {
	for _, tc := range []struct{ body, want string }{
		{`{"error":"match does not belong to sync identity and queue"}`, "identity_changed"},
		{`{"error":"invalid normalized match"}`, "invalid_data"},
		{`{"error":"raw-secret-player-id"}`, "invalid_data"},
	} {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(400); fmt.Fprint(w, tc.body) }))
		c := &Cloud{base: server.URL, client: server.Client()}
		err := c.request(context.Background(), "POST", "/sync/batch", nil, nil, false)
		var api *APIError
		if !errors.As(err, &api) || api.FailureCode() != tc.want {
			t.Fatalf("unexpected safe error: %v", err)
		}
		if strings.Contains(err.Error(), "raw-secret") {
			t.Fatal("untrusted error text leaked")
		}
		server.Close()
	}
}

func TestCloudCancellationKeepsContextCause(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	c := &Cloud{base: "http://127.0.0.1:1", client: &http.Client{Timeout: time.Second}}
	if err := c.request(ctx, "POST", "/sync/batch", nil, nil, false); !errors.Is(err, context.Canceled) {
		t.Fatalf("cancellation replaced by network message: %v", err)
	}
}

func TestBatchAllowsQueueWaitWithoutExtendingOrdinaryCalls(t *testing.T) {
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		time.Sleep(60 * time.Millisecond)
		fmt.Fprint(w, `{"results":[],"missing":[]}`)
	}))
	defer s.Close()
	c := &Cloud{base: s.URL, client: s.Client()}
	c.client.Timeout = 10 * time.Millisecond
	if _, err := c.Batch(context.Background(), nil); err != nil {
		t.Fatalf("batch queue budget not extended: %v", err)
	}
	if c.client.Timeout != 10*time.Millisecond {
		t.Fatal("batch modified shared timeout")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Millisecond)
	defer cancel()
	if _, err := c.Diff(ctx, nil); err == nil {
		t.Fatal("ordinary request unexpectedly waited for slow response")
	}
}

func TestDiffRequiresExplicitArray(t *testing.T) {
	for _, body := range []string{`{}`, `null`, `{"missing":null}`, `{"missing":[]}`} {
		t.Run(body, func(t *testing.T) {
			s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { fmt.Fprint(w, body) }))
			defer s.Close()
			c := &Cloud{base: s.URL, client: s.Client()}
			_, err := c.Diff(context.Background(), []string{"1"})
			if (err == nil) != (body == `{"missing":[]}`) {
				t.Fatal("wrong diff validation", err)
			}
		})
	}
}
func TestCompleteRecoversLostAcknowledgement(t *testing.T) {
	calls := 0
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api/v2/sync/complete" {
			calls++
			w.WriteHeader(502)
			return
		}
		fmt.Fprint(w, `{"state":"completed","stop_reason":"empty_page"}`)
	}))
	defer s.Close()
	c := &Cloud{base: s.URL, client: s.Client()}
	if err := c.Complete(context.Background(), "empty_page"); err != nil {
		t.Fatal(err)
	}
	if calls != 1 {
		t.Fatal("unexpected completion writes", calls)
	}
}
