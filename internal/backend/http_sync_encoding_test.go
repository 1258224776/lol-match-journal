package backend

import (
	"bytes"
	"compress/gzip"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func testGzip(t *testing.T, body []byte) []byte {
	t.Helper()
	var wire bytes.Buffer
	writer := gzip.NewWriter(&wire)
	if _, err := writer.Write(body); err != nil {
		t.Fatal(err)
	}
	if err := writer.Close(); err != nil {
		t.Fatal(err)
	}
	return wire.Bytes()
}
func encodedBatchRequest(h http.Handler, path, encoding string, wire []byte) *httptest.ResponseRecorder {
	r := httptest.NewRequest("POST", path, bytes.NewReader(wire))
	r.Header.Set("Content-Type", "application/json")
	r.Header.Set("Authorization", "Bearer sync1")
	r.Header.Set("Content-Encoding", encoding)
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}

func TestBatchAcceptsGzipAndLegacyJSONWithIdenticalValidation(t *testing.T) {
	body := []byte(`{"matches":[{"schema_version":2,"platform_id":"HN1","raw_game_id":"1","started_at":"2026-11-25T10:00:00Z","duration_seconds":600,"queue_id":2400,"map_id":12,"game_mode":"KIWI","game_type":"MATCHED_GAME","game_version_raw":"16.23.1","collector_puuid":"player-a","participants":[{"puuid":"player-a","champion_id":1,"is_win":true,"kills":1,"deaths":0,"assists":2,"damage_to_champions":500,"damage_taken":400,"gold_earned":1000,"items":[1001,0,0,0,0,0,0],"augments":[{"slot":1,"augment_id":123}]}]}]}`)
	for _, encoding := range []string{"", "identity", "gzip"} {
		h, repo, sessions := newHTTPFixture()
		wire := body
		if encoding == "gzip" {
			wire = testGzip(t, body)
		}
		w := encodedBatchRequest(h, "/api/v2/sync/batch", encoding, wire)
		if w.Code != 200 || repo.ingests != 1 || sessions.job.Uploaded != 1 {
			t.Fatalf("%q batch failed: %d %s", encoding, w.Code, w.Body)
		}
	}
	h, repo, _ := newHTTPFixture()
	wrongIdentity := bytes.ReplaceAll(body, []byte("player-a"), []byte("other-player"))
	if w := encodedBatchRequest(h, "/api/v2/sync/batch", "gzip", testGzip(t, wrongIdentity)); w.Code != 400 || repo.ingests != 0 {
		t.Fatal("compression bypassed identity validation", w.Code)
	}
	if w := encodedBatchRequest(h, "/api/v2/sync/diff", "gzip", testGzip(t, []byte(`{"game_ids":["1"]}`))); w.Code == 200 {
		t.Fatal("gzip enabled outside upload endpoint")
	}
}

func TestBatchRejectsInvalidEncodingAndBoundedExpansion(t *testing.T) {
	valid := testGzip(t, []byte(`{"matches":[]}`))
	corrupt := append([]byte{}, valid...)
	corrupt[len(corrupt)-5] ^= 0xff
	oversized := append([]byte(`{"matches":[]}`), bytes.Repeat([]byte(" "), 2*1024*1024)...)
	for _, tc := range []struct {
		name, encoding string
		wire           []byte
		want           int
	}{
		{"unknown", "br", []byte(`{"matches":[]}`), 415},
		{"stacked", "gzip, gzip", valid, 415},
		{"bad-header", "gzip", []byte("not-gzip"), 400},
		{"truncated", "gzip", valid[:len(valid)-4], 400},
		{"checksum", "gzip", corrupt, 400},
		{"expanded-limit", "gzip", testGzip(t, oversized), 413},
		{"plain-limit", "", oversized, 413},
		{"wire-limit", "gzip", bytes.Repeat([]byte("x"), 2*1024*1024+1), 413},
	} {
		t.Run(tc.name, func(t *testing.T) {
			h, repo, _ := newHTTPFixture()
			w := encodedBatchRequest(h, "/api/v2/sync/batch", tc.encoding, tc.wire)
			if w.Code != tc.want || repo.ingests != 0 {
				t.Fatalf("got %d want %d; ingested=%d", w.Code, tc.want, repo.ingests)
			}
		})
	}
}

func TestCapacityGzipUsesRepresentativeBoundedPayload(t *testing.T) {
	t.Setenv("CAPACITY_UPLOAD_GZIP", "yes")
	u := capacityUser{Account: Account{Identity: Identity{PUUID: "load-player-100"}}}
	var matches []MatchUpload
	for i := 0; i < 10; i++ {
		matches = append(matches, capacityFullMatch(u, fmt.Sprint(1234+i), nil))
	}
	body := map[string]any{"matches": matches}
	plain, _ := json.Marshal(body)
	var wireBytes int
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		wire, _ := io.ReadAll(r.Body)
		wireBytes = len(wire)
		if r.Header.Get("Content-Encoding") != "gzip" {
			t.Error("capacity upload did not use gzip")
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
		if err != nil || !bytes.Equal(decoded, plain) {
			t.Error("representative compression changed normalized matches", err)
		}
		fmt.Fprint(w, `{}`)
	}))
	defer server.Close()
	response := capacityRequest(server.URL, nil, "/api/v2/sync/batch", body, "", "", 1)
	if response.Err != nil || response.Code != 200 || wireBytes >= len(plain) {
		t.Fatal("representative upload failed", response.Code, response.Err, wireBytes, len(plain))
	}
	var fast bytes.Buffer
	former, err := gzip.NewWriterLevel(&fast, gzip.BestSpeed)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = former.Write(plain); err != nil {
		t.Fatal(err)
	}
	if err = former.Close(); err != nil {
		t.Fatal(err)
	}
	if wireBytes >= fast.Len() {
		t.Fatalf("representative batch did not improve on fastest gzip: %d >= %d", wireBytes, fast.Len())
	}
	t.Logf("representative ten-match batch: plain=%d fastest=%d current=%d", len(plain), fast.Len(), wireBytes)
}

func TestChunkedGzipWireLimitIsIndependentOfExpandedLimit(t *testing.T) {
	plain := append([]byte(`{"matches":[]}`), bytes.Repeat([]byte(" "), maxSyncBatchBytes-len(`{"matches":[]}`))...)
	var wire bytes.Buffer
	writer, err := gzip.NewWriterLevel(&wire, gzip.NoCompression)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = writer.Write(plain); err != nil {
		t.Fatal(err)
	}
	if err = writer.Close(); err != nil {
		t.Fatal(err)
	}
	if wire.Len() <= maxSyncBatchBytes {
		t.Fatal("fixture does not exceed wire budget")
	}
	h, repo, _ := newHTTPFixture()
	r := httptest.NewRequest("POST", "/api/v2/sync/batch", bytes.NewReader(wire.Bytes()))
	r.ContentLength = -1
	r.Header.Set("Content-Type", "application/json")
	r.Header.Set("Content-Encoding", "gzip")
	r.Header.Set("Authorization", "Bearer sync1")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != 413 || repo.ingests != 0 {
		t.Fatal("chunked wire bypassed its own bound", w.Code)
	}
}

type neverDecodeBody struct{ t *testing.T }

func (b neverDecodeBody) Read([]byte) (int, error) {
	b.t.Error("compressed body read before upload admission")
	return 0, io.EOF
}
func (b neverDecodeBody) Close() error { return nil }
func TestGzipDecodeOccursOnlyAfterUploadAdmission(t *testing.T) {
	h := &httpHandler{uploadSlots: make(chan struct{}, 1), uploadWaiters: make(chan struct{}, 1)}
	h.uploadSlots <- struct{}{}
	h.uploadWaiters <- struct{}{}
	r := httptest.NewRequest("POST", "/api/v2/sync/batch", nil)
	r.Body = neverDecodeBody{t}
	r.Header.Set("Content-Encoding", "gzip")
	w := httptest.NewRecorder()
	h.batch(w, r, SyncJob{})
	if w.Code != 503 {
		t.Fatal("saturated upload did not wait/reject before gzip", w.Code)
	}
}

func TestEncodeSyncBatchBoundsAndSmallPayloadFallback(t *testing.T) {
	for _, plain := range [][]byte{[]byte(`{}`), bytes.Repeat([]byte("z"), maxSyncBatchBytes)} {
		wire, encoding, err := EncodeSyncBatch(plain)
		if err != nil || len(wire) > maxSyncBatchBytes {
			t.Fatal("wire limit failed", len(wire), err)
		}
		if len(plain) == 2 {
			if encoding != "" || !bytes.Equal(wire, plain) {
				t.Fatal("tiny payload expanded")
			}
			continue
		}
		if encoding != "gzip" {
			t.Fatal("large compressible batch not encoded")
		}
		reader, err := gzip.NewReader(bytes.NewReader(wire))
		if err != nil {
			t.Fatal(err)
		}
		decoded, err := io.ReadAll(reader)
		reader.Close()
		if err != nil || !bytes.Equal(decoded, plain) {
			t.Fatal("boundary payload changed", err)
		}
	}
	if _, _, err := EncodeSyncBatch(bytes.Repeat([]byte("z"), maxSyncBatchBytes+1)); err == nil {
		t.Fatal("uncompressed bound bypassed")
	}
}

func TestCapacityGzipFlagDoesNotCompressOtherEndpointsOrLegacyMode(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Content-Encoding") != "" {
			t.Error("compressed non-batch or legacy payload")
		}
		var body map[string]string
		if json.NewDecoder(r.Body).Decode(&body) != nil || len(body["sample"]) != 10000 {
			t.Error("plain payload changed")
		}
		fmt.Fprint(w, `{}`)
	}))
	defer server.Close()
	body := map[string]string{"sample": strings.Repeat("x", 10000)}
	for _, tc := range []struct{ flag, path string }{{"", "/api/v2/sync/batch"}, {"yes", "/api/v2/sync/progress"}} {
		t.Setenv("CAPACITY_UPLOAD_GZIP", tc.flag)
		result := capacityRequest(server.URL, nil, tc.path, body, "", "", 1)
		if result.Err != nil || result.Code != 200 {
			t.Fatal(result.Err, result.Code)
		}
	}
}
