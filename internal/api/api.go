package api

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"lol.local/arena/internal/match"
	"lol.local/arena/internal/store"
	"mime"
	"net/http"
	"strconv"
	"strings"
	"time"
)

type Repository interface {
	Ingest(context.Context, match.Upload) (store.IngestResult, error)
	List(context.Context, store.Filter) (store.Page, error)
	Detail(context.Context, string) (json.RawMessage, error)
	Profile(context.Context, store.Filter) (json.RawMessage, error)
	Augments(context.Context, store.Filter) ([]json.RawMessage, error)
	Summary(context.Context) (json.RawMessage, error)
}
type handler struct{ repo Repository }

func New(repo Repository, token string, ready func(context.Context) error, limit func(context.Context) (bool, error)) http.Handler {
	if len(token) < 32 {
		panic("API token must contain at least 32 characters")
	}
	h := handler{repo}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/v1/summary", func(w http.ResponseWriter, r *http.Request) { v, e := repo.Summary(r.Context()); respond(w, v, e) })
	mux.HandleFunc("POST /api/v1/matches", h.upload)
	mux.HandleFunc("GET /api/v1/matches", func(w http.ResponseWriter, r *http.Request) {
		f, e := filter(r)
		if e != nil {
			fail(w, 400, e.Error())
			return
		}
		v, e := repo.List(r.Context(), f)
		respond(w, v, e)
	})
	mux.HandleFunc("GET /api/v1/matches/{id}", func(w http.ResponseWriter, r *http.Request) {
		v, e := repo.Detail(r.Context(), r.PathValue("id"))
		respond(w, v, e)
	})
	mux.HandleFunc("GET /api/v1/players/{puuid}/profile", func(w http.ResponseWriter, r *http.Request) {
		f, e := filter(r)
		if e != nil {
			fail(w, 400, e.Error())
			return
		}
		f.PUUID = r.PathValue("puuid")
		if len(f.PUUID) > 128 {
			fail(w, 400, "invalid puuid")
			return
		}
		v, e := repo.Profile(r.Context(), f)
		respond(w, v, e)
	})
	mux.HandleFunc("GET /api/v1/augments", func(w http.ResponseWriter, r *http.Request) {
		f, e := filter(r)
		if e != nil {
			fail(w, 400, e.Error())
			return
		}
		v, e := repo.Augments(r.Context(), f)
		respond(w, map[string]any{"items": v}, e)
	})
	expected := sha256.Sum256([]byte(token))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Cache-Control", "no-store")
		ctx, cancel := context.WithTimeout(r.Context(), 12*time.Second)
		defer cancel()
		r = r.WithContext(ctx)
		if r.Method == "GET" && r.URL.Path == "/healthz" {
			write(w, 200, map[string]string{"status": "ok"})
			return
		}
		if r.Method == "GET" && r.URL.Path == "/readyz" {
			if ready(ctx) != nil {
				fail(w, 503, "dependencies unavailable")
			} else {
				write(w, 200, map[string]string{"status": "ready"})
			}
			return
		}
		auth := r.Header.Get("Authorization")
		provided := sha256.Sum256([]byte(strings.TrimPrefix(auth, "Bearer ")))
		if !strings.HasPrefix(auth, "Bearer ") || subtle.ConstantTimeCompare(expected[:], provided[:]) != 1 {
			w.Header().Set("WWW-Authenticate", "Bearer")
			fail(w, 401, "valid Bearer token required")
			return
		}
		if limit != nil {
			ok, e := limit(ctx)
			if e != nil {
				fail(w, 503, "rate limiter unavailable")
				return
			}
			if !ok {
				w.Header().Set("Retry-After", "1")
				fail(w, 429, "request rate exceeded")
				return
			}
		}
		mux.ServeHTTP(w, r)
	})
}
func (h handler) upload(w http.ResponseWriter, r *http.Request) {
	media, _, e := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if e != nil || media != "application/json" {
		fail(w, 415, "Content-Type must be application/json")
		return
	}
	body, e := io.ReadAll(http.MaxBytesReader(w, r.Body, 2*1024*1024))
	if e != nil {
		var large *http.MaxBytesError
		if errors.As(e, &large) {
			fail(w, 413, "payload exceeds 2 MiB")
		} else {
			fail(w, 400, "cannot read request")
		}
		return
	}
	var u match.Upload
	dec := json.NewDecoder(strings.NewReader(string(body)))
	dec.DisallowUnknownFields()
	if e = dec.Decode(&u); e != nil {
		fail(w, 400, "invalid upload JSON: "+e.Error())
		return
	}
	if e = dec.Decode(new(any)); e != io.EOF {
		fail(w, 400, "exactly one JSON object required")
		return
	}
	if e = u.Validate(); e != nil {
		fail(w, 400, e.Error())
		return
	}
	v, e := h.repo.Ingest(r.Context(), u)
	respond(w, v, e)
}
func filter(r *http.Request) (store.Filter, error) {
	q := r.URL.Query()
	f := store.Filter{PUUID: q.Get("puuid"), Patch: q.Get("patch"), Mode: q.Get("mode"), Limit: 20, MinSamples: 1}
	for _, p := range []struct {
		key      string
		target   *int
		min, max int
	}{{"limit", &f.Limit, 1, 50}, {"champion_id", &f.Champion, 1, 100000}, {"min_samples", &f.MinSamples, 1, 1000000}} {
		if s := q.Get(p.key); s != "" {
			v, e := strconv.Atoi(s)
			if e != nil || v < p.min || v > p.max {
				return f, errors.New("invalid " + p.key)
			}
			*p.target = v
		}
	}
	if len(f.PUUID) > 128 || len(f.Patch) > 32 || len(f.Mode) > 64 {
		return f, errors.New("filter too long")
	}
	if s := q.Get("cursor"); s != "" {
		var e error
		f.Before, f.BeforeID, e = store.ParseCursor(s)
		if e != nil {
			return f, e
		}
	}
	return f, nil
}
func respond(w http.ResponseWriter, v any, e error) {
	if errors.Is(e, store.ErrConflict) {
		fail(w, 409, e.Error())
	} else if errors.Is(e, store.ErrNotFound) {
		fail(w, 404, e.Error())
	} else if e != nil {
		slog.Error("request failed", "error", e)
		fail(w, 500, "request failed")
	} else {
		write(w, 200, v)
	}
}
func fail(w http.ResponseWriter, status int, message string) {
	write(w, status, map[string]string{"error": message})
}
func write(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}
