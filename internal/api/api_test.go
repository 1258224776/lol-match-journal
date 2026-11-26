package api

import (
	"context"
	"encoding/json"
	"lol.local/arena/internal/match"
	"lol.local/arena/internal/store"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

type fakeStore struct{}

func (fakeStore) Ingest(context.Context, match.Upload) (store.IngestResult, error) {
	return store.IngestResult{}, nil
}
func (fakeStore) List(context.Context, store.Filter) (store.Page, error) {
	return store.Page{Items: []json.RawMessage{}}, nil
}
func (fakeStore) Detail(context.Context, string) (json.RawMessage, error) {
	return nil, store.ErrNotFound
}
func (fakeStore) Profile(context.Context, store.Filter) (json.RawMessage, error) {
	return json.RawMessage(`{}`), nil
}
func (fakeStore) Augments(context.Context, store.Filter) ([]json.RawMessage, error) {
	return []json.RawMessage{}, nil
}
func (fakeStore) Summary(context.Context) (json.RawMessage, error) {
	return json.RawMessage(`{"matches":0}`), nil
}
func TestAuthenticationAndInputBoundaries(t *testing.T) {
	h := New(fakeStore{}, strings.Repeat("s", 64), func(context.Context) error { return nil }, nil)
	for _, tc := range []struct {
		method, path, body, token string
		status                    int
	}{
		{"GET", "/api/v1/summary", "", "", 401},
		{"GET", "/api/v1/summary", "", "wrong", 401},
		{"GET", "/api/v1/summary", "", strings.Repeat("s", 64), 200},
		{"GET", "/api/v1/matches?limit=-1", "", strings.Repeat("s", 64), 400},
		{"GET", "/api/v1/matches?cursor=invalid", "", strings.Repeat("s", 64), 400},
		{"POST", "/api/v1/matches", `{"unknown":true}`, strings.Repeat("s", 64), 400},
		{"POST", "/api/v1/matches", strings.Repeat("x", 2*1024*1024+1), strings.Repeat("s", 64), 413},
		{"GET", "/healthz", "", "", 200},
		{"GET", "/api/v1/matches/missing", "", strings.Repeat("s", 64), 404},
	} {
		t.Run(tc.method+tc.path+tc.token[:min(3, len(tc.token))], func(t *testing.T) {
			r := httptest.NewRequest(tc.method, tc.path, strings.NewReader(tc.body))
			r.Header.Set("Authorization", "Bearer "+tc.token)
			r.Header.Set("Content-Type", "application/json")
			w := httptest.NewRecorder()
			h.ServeHTTP(w, r)
			if w.Code != tc.status {
				t.Fatalf("got %d want %d: %s", w.Code, tc.status, w.Body.String())
			}
		})
	}
}
func TestRateLimit(t *testing.T) {
	h := New(fakeStore{}, strings.Repeat("s", 64), func(context.Context) error { return nil }, func(context.Context) (bool, error) { return false, nil })
	r := httptest.NewRequest(http.MethodGet, "/api/v1/summary", nil)
	r.Header.Set("Authorization", "Bearer "+strings.Repeat("s", 64))
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != 429 {
		t.Fatal(w.Code)
	}
}
