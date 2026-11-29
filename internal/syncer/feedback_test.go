package syncer

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"
)

func TestFeedbackReportsObservedRetryAndRecoveryWithoutBlockingUploads(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 12*time.Second)
	defer cancel()
	phases := make(chan string, 10)
	finishBatch := make(chan struct{})
	var mu sync.Mutex
	batchCalls := 0
	var reports []time.Time
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/v2/sync/progress":
			var body map[string]any
			if json.NewDecoder(r.Body).Decode(&body) != nil || len(body) != 1 {
				t.Error("telemetry should not write counts")
			}
			mu.Lock()
			reports = append(reports, time.Now())
			mu.Unlock()
			phases <- fmt.Sprint(body["phase"])
			// Losing a nonessential phase signal must not abort the upload.
			w.WriteHeader(503)
		case "/api/v2/sync/batch":
			batchCalls++
			if batchCalls == 1 {
				w.Header().Set("Retry-After", "3")
				w.WriteHeader(503)
				return
			}
			select {
			case <-finishBatch:
			case <-r.Context().Done():
				return
			}
			fmt.Fprint(w, `{"results":[]}`)
		case "/api/v2/sync/complete":
			fmt.Fprint(w, `{}`)
		default:
			t.Errorf("unexpected request %s", r.URL.Path)
			w.WriteHeader(404)
		}
	}))
	defer server.Close()
	cloud := &Cloud{base: server.URL, client: server.Client(), ready: true}
	defer cloud.Close()
	done := make(chan error, 1)
	go func() { _, err := cloud.Batch(ctx, nil); done <- err }()
	for _, expected := range []string{"retry_busy", "uploading"} {
		select {
		case phase := <-phases:
			if phase != expected {
				t.Fatalf("phase %q, want %q", phase, expected)
			}
		case <-ctx.Done():
			t.Fatal("missing observed phase", expected)
		}
	}
	close(finishBatch)
	if err := <-done; err != nil {
		t.Fatal("optional telemetry aborted upload", err)
	}
	if err := cloud.Complete(ctx, "empty_page"); err != nil {
		t.Fatal(err)
	}
	cloud.Phase(ctx, "reading")
	select {
	case <-cloud.feedbackDone:
	default:
		t.Fatal("terminal completion left reporter running")
	}
	mu.Lock()
	defer mu.Unlock()
	if len(reports) != 2 || reports[1].Sub(reports[0]) < 1500*time.Millisecond {
		t.Fatal("unbounded phase reporting", reports)
	}
	if batchCalls != 2 {
		t.Fatal("unexpected retry count", batchCalls)
	}
}

func TestCounterReceiptRetryReportsObservedFailureAndRecoversWithoutRecursiveTelemetry(t *testing.T) {
	for _, status := range []int{429, 503} {
		t.Run(fmt.Sprint(status), func(t *testing.T) {
			ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
			defer cancel()
			phases := make(chan string, 10)
			finish := make(chan struct{})
			counterCalls := 0
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				var body map[string]any
				if r.URL.Path != "/api/v2/sync/progress" || json.NewDecoder(r.Body).Decode(&body) != nil {
					t.Error("unexpected request")
				}
				if phase, ok := body["phase"].(string); ok {
					phases <- phase
					// The telemetry endpoint itself can fail, but must not recursively
					// change the observed stage or start its own retry loop.
					w.Header().Set("Retry-After", "60")
					w.WriteHeader(503)
					return
				}
				counterCalls++
				if counterCalls == 1 {
					w.Header().Set("Retry-After", "3")
					w.WriteHeader(status)
					return
				}
				select {
				case <-finish:
				case <-r.Context().Done():
					return
				}
				fmt.Fprint(w, `{}`)
			}))
			defer server.Close()
			cloud := &Cloud{base: server.URL, client: server.Client(), ready: true}
			defer cloud.Close()
			cloud.Phase(ctx, "finalizing")
			done := make(chan error, 1)
			go func() { done <- cloud.Progress(ctx, 20, 1, 10) }()
			want := "retry_busy"
			if status == 429 {
				want = "retry_rate"
			}
			for _, expected := range []string{want, "finalizing"} {
				select {
				case phase := <-phases:
					if phase != expected {
						t.Fatalf("phase %s, want %s", phase, expected)
					}
				case <-ctx.Done():
					t.Fatal("missing phase", expected)
				}
			}
			close(finish)
			if err := <-done; err != nil {
				t.Fatal(err)
			}
			cloud.Close()
			if counterCalls != 2 || len(phases) != 0 {
				t.Fatal("unexpected recursive retries", counterCalls, len(phases))
			}
		})
	}
}
