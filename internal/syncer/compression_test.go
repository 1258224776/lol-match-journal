package syncer

import (
	"bytes"
	"compress/gzip"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestBatchGzipPreservesPayloadAcrossRetryAndLeavesOtherRequestsPlain(t *testing.T) {
	body := map[string]any{"matches": []string{strings.Repeat("synthetic-detail-", 10000)}}
	want, _ := json.Marshal(body)
	var first []byte
	calls := 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		wire, _ := io.ReadAll(r.Body)
		if r.URL.Path != "/api/v2/sync/batch" {
			if r.Header.Get("Content-Encoding") != "" || !bytes.Equal(wire, want) {
				t.Error("ordinary endpoint compressed or changed")
			}
			fmt.Fprint(w, `{}`)
			return
		}
		calls++
		if r.Header.Get("Content-Encoding") != "gzip" {
			t.Error("batch was not compressed")
			fmt.Fprint(w, `{}`)
			return
		}
		reader, err := gzip.NewReader(bytes.NewReader(wire))
		if err != nil {
			t.Error(err)
			return
		}
		decoded, err := io.ReadAll(reader)
		reader.Close()
		if err != nil || !bytes.Equal(decoded, want) || len(wire) >= len(want) {
			t.Error("batch gzip corrupted or expanded payload", err)
		}
		if calls == 1 {
			first = append([]byte{}, wire...)
			w.Header().Set("Retry-After", "1")
			w.WriteHeader(503)
			return
		}
		if !bytes.Equal(first, wire) {
			t.Error("retry changed compressed request")
		}
		fmt.Fprint(w, `{}`)
	}))
	defer server.Close()
	c := &Cloud{base: server.URL, client: server.Client()}
	defer c.Close()
	if err := c.request(context.Background(), "POST", "/sync/batch", body, nil, true); err != nil {
		t.Fatal(err)
	}
	if calls != 2 {
		t.Fatal("bounded retry not exercised", calls)
	}
	stats := c.TimingSnapshot()
	if stats.BatchAttempts != 2 || stats.BatchRetries != 1 || stats.WriteSamples != 2 || stats.ResponseSamples > 2 || stats.WrittenBodyBytes != int64(2*len(first)) {
		t.Fatalf("retry timings did not reflect both wire attempts: %+v", stats)
	}
	if err := c.request(context.Background(), "POST", "/sync/progress", body, nil, false); err != nil {
		t.Fatal(err)
	}
}

func TestBatchRejectsOversizedUncompressedInputBeforeNetwork(t *testing.T) {
	calls := 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { calls++; fmt.Fprint(w, `{}`) }))
	defer server.Close()
	c := &Cloud{base: server.URL, client: server.Client()}
	defer c.Close()
	if err := c.request(context.Background(), "POST", "/sync/batch", map[string]string{"data": strings.Repeat("x", 2*1024*1024)}, nil, false); err == nil || calls != 0 {
		t.Fatal("compressible oversized payload bypassed limit", err, calls)
	}
}
