package syncer

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptrace"
	"strings"
	"sync"
	"testing"
	"time"

	"lol.local/arena/internal/backend"
)

func TestTimingHeadersPiggybackOnProgressAndTerminalReceipts(t *testing.T) {
	var headers []string
	c := &Cloud{base: "https://fixture.invalid", client: &http.Client{Transport: workRoundTripper(func(r *http.Request) (*http.Response, error) {
		headers = append(headers, r.Header.Get("X-Haidou-Sync-Timing"))
		return workHTTPResponse(200), nil
	})}}
	defer c.Close()
	const count = 20
	var wg sync.WaitGroup
	for i := 0; i < count; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			c.RecordPage(550 * time.Microsecond)
			c.RecordGuard(time.Millisecond)
		}()
	}
	wg.Wait()
	ctx := context.Background()
	if err := c.request(ctx, "POST", "/sync/diff", nil, nil, false); err != nil {
		t.Fatal(err)
	}
	if err := c.request(ctx, "POST", "/sync/progress", nil, nil, false); err != nil {
		t.Fatal(err)
	}
	if err := c.Progress(ctx, 2, 1, 0); err != nil {
		t.Fatal(err)
	}
	if err := c.Complete(ctx, "empty_page"); err != nil {
		t.Fatal(err)
	}
	if err := c.Fail(ctx, "network_error"); err != nil {
		t.Fatal(err)
	}
	if len(headers) != 5 || headers[0] != "" {
		t.Fatal("timing metrics added requests or were sent on a non-reporting endpoint", headers)
	}
	expected := backend.SyncTimings{PageCalls: count, PageMS: 11, GuardCalls: count, GuardMS: 20}
	for _, header := range headers[1:] {
		var actual backend.SyncTimings
		var numbers map[string]int64
		if json.Unmarshal([]byte(header), &actual) != nil || actual != expected || json.Unmarshal([]byte(header), &numbers) != nil {
			t.Fatalf("expected only aggregated numeric stages: %q", header)
		}
	}
}

func TestBatchTimingSeparatesWrittenBodyAndTimeToFirstByte(t *testing.T) {
	c := &Cloud{base: "https://fixture.invalid", client: &http.Client{Transport: workRoundTripper(func(r *http.Request) (*http.Response, error) {
		trace := httptrace.ContextClientTrace(r.Context())
		trace.WroteRequest(httptrace.WroteRequestInfo{})
		time.Sleep(10 * time.Millisecond)
		trace.GotFirstResponseByte()
		return workHTTPResponse(200), nil
	})}}
	defer c.Close()
	if err := c.request(context.Background(), "POST", "/sync/batch", "fixture", nil, false); err != nil {
		t.Fatal(err)
	}
	stats := c.TimingSnapshot()
	if stats.BatchAttempts != 1 || stats.WriteSamples != 1 || stats.ResponseSamples != 1 || stats.ResponseWaitMS < 10 || stats.WrittenBodyBytes != int64(len(`"fixture"`)) || stats.BatchHTTPMS < stats.WriteMS+stats.ResponseWaitMS {
		t.Fatalf("incorrect timing spans: %+v", stats)
	}
}

func TestBatchTimingCountsFailedAndInvalidAttempts(t *testing.T) {
	attempt := 0
	c := &Cloud{base: "https://fixture.invalid", client: &http.Client{Transport: workRoundTripper(func(r *http.Request) (*http.Response, error) {
		attempt++
		if attempt == 1 {
			return nil, errors.New("disconnected before writing")
		}
		resp := workHTTPResponse(200)
		resp.Body = io.NopCloser(strings.NewReader("invalid json"))
		return resp, nil
	})}}
	defer c.Close()
	var receipt interface{}
	for range 2 {
		if err := c.request(context.Background(), "POST", "/sync/batch", "fixture", &receipt, false); err == nil {
			t.Fatal("expected an error")
		}
	}
	stats := c.TimingSnapshot()
	if stats.BatchAttempts != 2 || stats.BatchRetries != 0 || stats.WriteSamples != 0 || stats.ResponseSamples != 0 || stats.WrittenBodyBytes != 0 {
		t.Fatalf("unobserved transport events must not count as successful writes: %+v", stats)
	}
}
