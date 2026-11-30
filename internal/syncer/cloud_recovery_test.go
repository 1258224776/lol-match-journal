package syncer

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"lol.local/arena/internal/backend"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"
	"time"
)

func TestBatchAmbiguousResponseRecovery(t *testing.T) {
	for _, fault := range []string{"partial-json", "partial-body", "gateway", "disconnect", "normal", "validation", "auth", "diff-auth", "incomplete", "diff-invalid", "scope", "scope-platform", "scope-queue"} {
		t.Run(fault, func(t *testing.T) {
			posts, diffs := 0, 0
			var bodies [][]byte
			s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.Header.Get("Authorization") != "Bearer scoped-token" {
					t.Error("missing scoped authorization")
				}
				switch r.URL.Path {
				case "/api/v2/sync/diff":
					diffs++
					var b struct {
						IDs []string `json:"game_ids"`
					}
					json.NewDecoder(r.Body).Decode(&b)
					if !reflect.DeepEqual(b.IDs, []string{"123", "456"}) {
						t.Errorf("wrong verification IDs: %v", b.IDs)
					}
					if fault == "diff-auth" {
						w.WriteHeader(401)
						return
					}
					if fault == "diff-invalid" {
						fmt.Fprint(w, `{}`)
						return
					}
					if fault == "incomplete" {
						fmt.Fprint(w, `{"missing":[{"raw_game_id":"456","reason":"incomplete"}]}`)
						return
					}
					fmt.Fprint(w, `{"missing":[]}`)
				case "/api/v2/sync/batch":
					posts++
					b, _ := io.ReadAll(r.Body)
					bodies = append(bodies, b)
					if posts > 1 || fault == "normal" {
						fmt.Fprint(w, `{"results":[{"game_id":"NA1:123","status":"inserted"},{"game_id":"NA1:456","status":"inserted"}]}`)
						return
					}
					switch fault {
					case "auth":
						w.WriteHeader(401)
					case "validation":
						w.WriteHeader(400)
					case "gateway":
						w.WriteHeader(502)
					case "disconnect":
						conn, _, _ := w.(http.Hijacker).Hijack()
						conn.Close()
					case "partial-body":
						w.Header().Set("Content-Length", "999")
						fmt.Fprint(w, `{"results":[`)
					default:
						fmt.Fprint(w, `{"results":[`)
					}
				default:
					t.Error("unexpected request", r.URL.Path)
				}
			}))
			defer s.Close()
			c := &Cloud{base: s.URL, client: s.Client(), token: "scoped-token", identity: &backend.Identity{PlatformID: "NA1", PUUID: "player"}, queueID: 2400}
			matches := []backend.MatchUpload{{PlatformID: "NA1", CollectorPUUID: "player", QueueID: 2400, RawGameID: "123"}, {PlatformID: "NA1", CollectorPUUID: "player", QueueID: 2400, RawGameID: "456"}}
			if fault == "scope" {
				matches[0].CollectorPUUID = "other"
			}
			if fault == "scope-platform" {
				matches[0].PlatformID = "EUW1"
			}
			if fault == "scope-queue" {
				matches[0].QueueID = 450
			}
			result, err := c.Batch(context.Background(), matches)
			if fault == "auth" || fault == "validation" || fault == "diff-auth" {
				var api *APIError
				if !errors.As(err, &api) {
					t.Fatalf("expected explicit API error, got %v", err)
				}
				if posts != 1 {
					t.Fatalf("explicit error retried %d times", posts)
				}
				if fault != "diff-auth" && diffs != 0 {
					t.Fatal("explicit error suppressed by lookup")
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			if len(result) != 2 || result[0].GameID != "NA1:123" || result[1].GameID != "NA1:456" {
				t.Fatalf("bad recovery results: %+v", result)
			}
			if fault == "normal" {
				if posts != 1 || diffs != 0 {
					t.Fatal("healthy batch made extra requests")
				}
				return
			}
			if fault == "incomplete" || fault == "diff-invalid" || strings.HasPrefix(fault, "scope") {
				if posts != 2 || !reflect.DeepEqual(bodies[0], bodies[1]) {
					t.Fatal("fallback must resend identical batch")
				}
				if strings.HasPrefix(fault, "scope") && diffs != 0 {
					t.Fatal("wrong identity used for recovery")
				}
			} else if posts != 1 || diffs != 1 || result[0].Status != "skipped" {
				t.Fatalf("did not recover: posts=%d diffs=%d result=%v", posts, diffs, result)
			}
		})
	}
}

func TestBatchRecoveryCancellation(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 100*time.Millisecond)
	defer cancel()
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(r.URL.Path, "/diff") {
			io.Copy(io.Discard, r.Body)
			<-r.Context().Done()
			return
		}
		fmt.Fprint(w, `{"results":[`)
	}))
	defer s.Close()
	c := &Cloud{base: s.URL, client: s.Client(), identity: &backend.Identity{PlatformID: "NA1", PUUID: "p"}, queueID: 2400}
	_, err := c.Batch(ctx, []backend.MatchUpload{{PlatformID: "NA1", CollectorPUUID: "p", QueueID: 2400, RawGameID: "1"}})
	if !errors.Is(err, context.DeadlineExceeded) {
		t.Fatalf("lost cancellation: %v", err)
	}
}
func TestClaimNegotiatesCompactBatches(t *testing.T) {
	for _, format := range []string{"", "unknown", "fields-v1"} {
		t.Run(format, func(t *testing.T) {
			s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if strings.HasSuffix(r.URL.Path, "/claim") {
					json.NewEncoder(w).Encode(map[string]any{"sync_token": strings.Repeat("s", 43), "batch_format": format, "job": map[string]any{"id": strings.Repeat("j", 43), "queue_id": 2400, "state": "needs_binding"}})
					return
				}
				want := ""
				if format == "fields-v1" {
					want = format
				}
				if r.Header.Get("X-Haidou-Batch-Format") != want {
					t.Error("wrong negotiated format header")
				}
				fmt.Fprint(w, `{"results":[]}`)
			}))
			defer s.Close()
			c := &Cloud{base: s.URL, client: s.Client()}
			if _, err := c.Claim(context.Background(), strings.Repeat("t", 43)); err != nil {
				t.Fatal(err)
			}
			if c.compactBatches != (format == "fields-v1") {
				t.Fatal("wrong capability")
			}
			if _, err := c.Batch(context.Background(), []backend.MatchUpload{{RawGameID: "1"}}); err != nil {
				t.Fatal(err)
			}
		})
	}
}

func TestBatchRecoveryKeepsFourAttemptBound(t *testing.T) {
	posts, diffs := 0, 0
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(r.URL.Path, "/diff") {
			diffs++
			fmt.Fprint(w, `{"missing":[{"raw_game_id":"1","reason":"incomplete"}]}`)
			return
		}
		posts++
		fmt.Fprint(w, `{"results":[`)
	}))
	defer s.Close()
	c := &Cloud{base: s.URL, client: s.Client(), identity: &backend.Identity{PlatformID: "NA1", PUUID: "p"}, queueID: 2400}
	_, err := c.Batch(context.Background(), []backend.MatchUpload{{PlatformID: "NA1", CollectorPUUID: "p", QueueID: 2400, RawGameID: "1"}})
	if err == nil || posts != 4 || diffs != 4 {
		t.Fatalf("retry bounds: posts=%d diffs=%d err=%v", posts, diffs, err)
	}
}
