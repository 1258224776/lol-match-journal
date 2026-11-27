package haidoudata

import (
	"context"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func testFetcher(t *testing.T, h http.HandlerFunc) *Fetcher {
	t.Helper()
	s := httptest.NewServer(h)
	t.Cleanup(s.Close)
	u, _ := url.Parse(s.URL)
	f := NewFetcher()
	f.AllowedHosts = map[string]bool{u.Host: true}
	f.AllowHTTP = true
	f.RetryDelay = time.Millisecond
	f.MinInterval = 0
	f.TestBaseURL = s.URL
	return f
}
func TestFetchRetriesAndBounds(t *testing.T) {
	var calls atomic.Int32
	f := testFetcher(t, func(w http.ResponseWriter, r *http.Request) {
		if calls.Add(1) < 3 {
			w.WriteHeader(429)
			return
		}
		w.Write([]byte(`{"ok":true}`))
	})
	b, _, e := f.Get(context.Background(), f.TestBaseURL)
	if e != nil || string(b) != `{"ok":true}` || calls.Load() != 3 {
		t.Fatalf("%s %v %d", b, e, calls.Load())
	}
	f.MaxBytes = 2
	if _, _, e = f.Get(context.Background(), f.TestBaseURL); e == nil {
		t.Fatal("unbounded response")
	}
}
func TestFetchTimeoutAndRedirectAllowlist(t *testing.T) {
	f := testFetcher(t, func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/redirect" {
			http.Redirect(w, r, "https://example.invalid/", 302)
			return
		}
		select {
		case <-r.Context().Done():
		case <-time.After(time.Second):
		}
	})
	f.Timeout = 10 * time.Millisecond
	f.Attempts = 1
	if _, _, e := f.Get(context.Background(), f.TestBaseURL); e == nil {
		t.Fatal("missing timeout")
	}
	if _, _, e := f.Get(context.Background(), f.TestBaseURL+"/redirect"); e == nil || !strings.Contains(e.Error(), "host") {
		t.Fatalf("redirect allowed: %v", e)
	}
}
