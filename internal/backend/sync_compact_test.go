package backend

import (
	"bytes"
	"compress/gzip"
	"encoding/json"
	"fmt"
	"io"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"
)

func TestCompactSyncBatchRoundTrip(t *testing.T) {
	u := capacityUser{Account: Account{Identity: Identity{PUUID: "load-player-100"}}}
	m := capacityFullMatch(u, "1230", nil)
	m.Participants[0].Details["missions"] = map[string]any{"huge": json.Number("9007199254740993"), "fraction": json.Number("0.1234567890123456789")}
	plain, _ := json.Marshal(map[string]any{"matches": []MatchUpload{m, m}})
	wire, encoding, err := EncodeCompactSyncBatch(plain)
	if err != nil {
		t.Fatal(err)
	}
	if encoding == "gzip" {
		r, e := gzip.NewReader(bytes.NewReader(wire))
		if e != nil {
			t.Fatal(e)
		}
		wire, e = io.ReadAll(r)
		r.Close()
		if e != nil {
			t.Fatal(e)
		}
	}
	restored, err := DecodeCompactSyncBatch(wire)
	if err != nil {
		t.Fatal(err)
	}
	var a, b any
	compactJSON(plain, &a)
	compactJSON(restored, &b)
	if !reflect.DeepEqual(a, b) {
		t.Fatal("JSON semantic roundtrip lost data")
	}
	for _, enc := range []string{"", "gzip"} {
		body := wire
		if enc == "gzip" {
			body = testGzip(t, body)
		}
		req := httptest.NewRequest("POST", "/", bytes.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-Haidou-Batch-Format", CompactSyncBatchFormat)
		req.Header.Set("Content-Encoding", enc)
		w := httptest.NewRecorder()
		var target struct {
			Matches []MatchUpload `json:"matches"`
		}
		if !decodeSyncBatch(w, req, &target) || len(target.Matches) != 2 {
			t.Fatalf("HTTP decode: %d %s", w.Code, w.Body)
		}
	}
}

func TestCompactSyncBatchMalformed(t *testing.T) {
	for _, raw := range []string{
		`{}`, `null`, `{"matches":[],"layouts":[]}`, `{"matches":[{}],"layouts":[],"extra":1}`,
		`{"matches":[{}],"layouts":[["a","a"]]}`,
		`{"matches":[{}],"layouts":[]} {}`,
	} {
		if _, err := DecodeCompactSyncBatch([]byte(raw)); err == nil {
			t.Errorf("accepted %s", raw)
		}
	}
	for _, detail := range []string{`{}`, `[]`, `{"s":-1,"v":[]}`, `{"s":1,"v":[]}`, `{"s":0.5,"v":[]}`, `{"s":9007199254740993,"v":[]}`, `{"s":0,"v":null}`, `{"s":0,"v":[]}`, `{"s":0,"v":[1],"x":1}`} {
		raw := `{"layouts":[["a"]],"matches":[{"participants":[{"details":` + detail + `}]}]}`
		if _, err := DecodeCompactSyncBatch([]byte(raw)); err == nil {
			t.Errorf("accepted %s", detail)
		}
	}
	big := bytes.Repeat([]byte("x"), maxSyncBatchBytes+1)
	if _, _, err := EncodeCompactSyncBatch(big); err == nil {
		t.Fatal("oversized source accepted")
	}
	if _, err := DecodeCompactSyncBatch(big); err == nil {
		t.Fatal("oversized compact accepted")
	}
}

func TestCompactSyncBatchExpansionAndHTTPValidation(t *testing.T) {
	keys := make([]string, 1024)
	vals := make([]int, 1024)
	for i := range keys {
		keys[i] = fmt.Sprintf("%04d%s", i, strings.Repeat("x", 1020))
	}
	packed := map[string]any{"s": 0, "v": vals}
	participants := []any{map[string]any{"details": packed}, map[string]any{"details": packed}, map[string]any{"details": packed}}
	raw, _ := json.Marshal(map[string]any{"layouts": [][]string{keys}, "matches": []any{map[string]any{"participants": participants}}})
	if _, err := DecodeCompactSyncBatch(raw); err != errCompactTooLarge {
		t.Fatalf("expansion: %v", err)
	}
	for _, tc := range []struct {
		format, body string
		status       int
	}{
		{"future", `{}`, 415},
		{CompactSyncBatchFormat, `{"layouts":[],"matches":[{"unknown":true}]}`, 400},
		{CompactSyncBatchFormat, string(raw), 413},
	} {
		r := httptest.NewRequest("POST", "/", strings.NewReader(tc.body))
		r.Header.Set("Content-Type", "application/json")
		r.Header.Set("X-Haidou-Batch-Format", tc.format)
		w := httptest.NewRecorder()
		var target struct {
			Matches []MatchUpload `json:"matches"`
		}
		if decodeSyncBatch(w, r, &target) || w.Code != tc.status {
			t.Fatalf("want %d got %d", tc.status, w.Code)
		}
	}
}

func TestCompactSyncBatchEmptyAndDepthBounds(t *testing.T) {
	plain := []byte(`{"matches":[{"participants":[{"details":{}},{"details":{"challenges":{},"missions":{},"empty":null}}]}]}`)
	wire, enc, err := EncodeCompactSyncBatch(plain)
	if err != nil {
		t.Fatal(err)
	}
	if enc == "gzip" {
		r, e := gzip.NewReader(bytes.NewReader(wire))
		if e != nil {
			t.Fatal(e)
		}
		wire, e = io.ReadAll(r)
		r.Close()
		if e != nil {
			t.Fatal(e)
		}
	}
	restored, err := DecodeCompactSyncBatch(wire)
	if err != nil {
		t.Fatal(err)
	}
	var a, b any
	compactJSON(plain, &a)
	compactJSON(restored, &b)
	if !reflect.DeepEqual(a, b) {
		t.Fatal("empty objects lost")
	}
	tooDeep := `{"layouts":[["a"]],"matches":[{"participants":[{"details":{"s":0,"v":[` + strings.Repeat("[", 10001) + `0` + strings.Repeat("]", 10001) + `]}}]}]}`
	if _, err := DecodeCompactSyncBatch([]byte(tooDeep)); err == nil {
		t.Fatal("excessive nesting accepted")
	}
	tooMany := `{"layouts":[],"matches":[` + strings.Repeat(`{},`, 10) + `{}]}`
	if _, err := DecodeCompactSyncBatch([]byte(tooMany)); err == nil {
		t.Fatal("11 matches accepted")
	}
}
