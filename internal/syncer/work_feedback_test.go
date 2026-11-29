package syncer

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"lol.local/arena/internal/backend"
)

type workRoundTripper func(*http.Request) (*http.Response, error)

func (f workRoundTripper) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func workHTTPResponse(status int) *http.Response {
	return &http.Response{StatusCode: status, Body: io.NopCloser(strings.NewReader(`{}`)), Header: make(http.Header)}
}

func TestCloudWorkCoalescesWithoutBlockingOrWritingAcknowledgedCounters(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()
	optional := make(chan map[string]json.RawMessage, 2)
	counters := make(chan map[string]json.RawMessage, 2)
	optionalStopped := make(chan struct{})
	var optionalCalls atomic.Int32
	cloud := &Cloud{base: "https://fixture.invalid", ready: true}
	cloud.client = &http.Client{Transport: workRoundTripper(func(r *http.Request) (*http.Response, error) {
		if r.URL.Path == "/api/v2/sync/complete" {
			return workHTTPResponse(200), nil
		}
		if r.URL.Path != "/api/v2/sync/progress" {
			t.Error("unexpected request path", r.URL.Path)
			return workHTTPResponse(400), nil
		}
		var body map[string]json.RawMessage
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			t.Error("invalid request body", err)
			return workHTTPResponse(400), nil
		}
		if _, found := body["scanned"]; found {
			counters <- body
			return workHTTPResponse(200), nil
		}
		optionalCalls.Add(1)
		optional <- body
		// A deliberately stuck telemetry request must not hold the Work mutex
		// or delay the authoritative counter receipt or terminal transition.
		<-r.Context().Done()
		close(optionalStopped)
		return nil, r.Context().Err()
	})}
	defer cloud.Close()
	for done := 1; done <= 100; done++ {
		cloud.Work(ctx, backend.SyncWorkProgress{PageTotal: 200, PageDone: done, Covered: done})
	}
	select {
	case <-optional:
		t.Fatal("work updates bypassed the reporting throttle")
	default:
	}
	var first map[string]json.RawMessage
	select {
	case first = <-optional:
	case <-ctx.Done():
		t.Fatal("coalesced work was never reported")
	}
	var firstWork backend.SyncWorkProgress
	if len(first) != 1 || json.Unmarshal(first["work"], &firstWork) != nil || firstWork.PageDone != 100 {
		t.Fatal("work did not coalesce or wrote authoritative counters", firstWork)
	}
	updated := make(chan struct{})
	go func() {
		for done := 101; done <= 150; done++ {
			cloud.Work(ctx, backend.SyncWorkProgress{PageTotal: 200, PageDone: done, Covered: done})
		}
		close(updated)
	}()
	select {
	case <-updated:
	case <-time.After(500 * time.Millisecond):
		t.Fatal("slow telemetry blocked synchronization work")
	}
	if err := cloud.Progress(ctx, 200, 1, 50); err != nil {
		t.Fatal("optional telemetry blocked counter receipt", err)
	}
	var receipt map[string]json.RawMessage
	select {
	case receipt = <-counters:
	default:
		t.Fatal("missing counter request")
	}
	var latest backend.SyncWorkProgress
	if len(receipt) != 4 || string(receipt["scanned"]) != "200" || string(receipt["pages"]) != "1" || string(receipt["skipped"]) != "50" || json.Unmarshal(receipt["work"], &latest) != nil || latest.PageDone != 150 {
		t.Fatal("counter receipt missed latest work or gained fabricated counts", latest)
	}
	if err := cloud.Complete(ctx, "empty_page"); err != nil {
		t.Fatal(err)
	}
	select {
	case <-optionalStopped:
	default:
		t.Fatal("completion did not join the in-flight telemetry request")
	}
	cloud.Work(ctx, backend.SyncWorkProgress{PageTotal: 200, PageDone: 200, Covered: 200})
	select {
	case <-cloud.feedbackDone:
	default:
		t.Fatal("terminal Work restarted the reporter")
	}
	cloud.feedbackMu.Lock()
	final := *cloud.feedbackWork
	cloud.feedbackMu.Unlock()
	if final.PageDone != 150 || optionalCalls.Load() != 1 {
		t.Fatal("terminal work mutated telemetry or optional requests retried", final, optionalCalls.Load())
	}
}

func TestCloudWorkStopsOnFailureAndClose(t *testing.T) {
	for _, terminal := range []string{"fail", "close"} {
		t.Run(terminal, func(t *testing.T) {
			var calls atomic.Int32
			cloud := &Cloud{base: "https://fixture.invalid", ready: true, client: &http.Client{Transport: workRoundTripper(func(r *http.Request) (*http.Response, error) {
				calls.Add(1)
				if r.URL.Path != "/api/v2/sync/fail" {
					t.Error("terminal telemetry escaped", r.URL.Path)
				}
				return workHTTPResponse(200), nil
			})}}
			defer cloud.Close()
			cloud.Work(context.Background(), backend.SyncWorkProgress{PageTotal: 200, PageDone: 10, Covered: 10})
			if terminal == "fail" {
				if err := cloud.Fail(context.Background(), "network_error"); err != nil {
					t.Fatal(err)
				}
			} else {
				cloud.Close()
			}
			cloud.Work(context.Background(), backend.SyncWorkProgress{PageTotal: 200, PageDone: 20, Covered: 20})
			select {
			case <-cloud.feedbackDone:
			default:
				t.Fatal("terminal reporter remained active")
			}
			want := int32(0)
			if terminal == "fail" {
				want = 1
			}
			if calls.Load() != want || cloud.feedbackWork.PageDone != 10 {
				t.Fatal("terminal Work published or mutated progress", calls.Load(), cloud.feedbackWork)
			}
		})
	}
}
