package store

import (
	"context"
	"encoding/json"
	"errors"
	"github.com/jackc/pgx/v5/pgxpool"
	"lol.local/arena/internal/match"
	"os"
	"strings"
	"sync"
	"testing"
	"time"
)

func TestDatabaseIntegration(t *testing.T) {
	name := os.Getenv("TEST_DATABASE")
	if name == "" {
		t.Skip("TEST_DATABASE not supplied; run compiled test in isolated cloud DB")
	}
	if !strings.HasPrefix(name, "lol_verify_") {
		t.Fatal("refusing non-test database")
	}
	cfg, e := pgxpool.ParseConfig("host=postgres user=lol_app dbname=" + name + " sslmode=disable")
	if e != nil {
		t.Fatal(e)
	}
	password, e := os.ReadFile("/run/secrets/postgres_app")
	if e != nil {
		t.Fatal(e)
	}
	cfg.ConnConfig.Password = strings.TrimSpace(string(password))
	cfg.MaxConns = 4
	ctx := context.Background()
	pool, e := pgxpool.NewWithConfig(ctx, cfg)
	if e != nil {
		t.Fatal(e)
	}
	defer pool.Close()
	s := &Store{Pool: pool}
	if e = s.Migrate(ctx); e != nil {
		t.Fatal(e)
	}
	if e = s.Migrate(ctx); e != nil {
		t.Fatal("second migration", e)
	}
	win := true
	kills := 8
	gold := 15000
	u := match.Upload{Version: 1, PlatformID: "TEST", RawGameID: "9007199254740993", StartedAt: time.Date(2026, 11, 20, 10, 0, 0, 0, time.UTC), Duration: 600, Mode: "test-arena", Patch: "test", CollectorPUUID: "player-a", Participants: []match.Participant{{PUUID: "player-a", ChampionID: 1, Win: &win, Kills: &kills, Gold: &gold, Augments: []match.Augment{{Slot: 1, ID: 101}}}}, Timeline: []match.Sample{{Second: 0}, {Second: 5}}}
	r, e := s.Ingest(ctx, u)
	if e != nil || r.Added != 1 || r.Duplicate {
		t.Fatalf("insert %+v %v", r, e)
	}
	var wg sync.WaitGroup
	errs := make(chan error, 8)
	for range 8 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			r, e := s.Ingest(ctx, u)
			if e != nil {
				errs <- e
			} else if !r.Duplicate {
				errs <- errors.New("concurrent repeat was not duplicate")
			}
		}()
	}
	wg.Wait()
	close(errs)
	for e := range errs {
		t.Error(e)
	}
	var count int
	pool.QueryRow(ctx, "SELECT count(*) FROM match_augments").Scan(&count)
	if count != 1 {
		t.Fatal("duplicate augments", count)
	}
	u2 := u
	u2.CollectorPUUID = "player-b"
	u2.Participants = []match.Participant{{PUUID: "player-b", ChampionID: 2, Win: &win, Augments: []match.Augment{{Slot: 1, ID: 101}}}}
	if r, e = s.Ingest(ctx, u2); e != nil || r.Added != 1 {
		t.Fatalf("merge %+v %v", r, e)
	}
	conflict := u
	conflict.Duration = 601
	if _, e = s.Ingest(ctx, conflict); !errors.Is(e, ErrConflict) {
		t.Fatal("metadata conflict", e)
	}
	// Insert a new player before a conflicting existing one: all writes must roll back.
	bad := u.Participants[0]
	bad.ChampionID = 3
	conflict = u
	conflict.Participants = []match.Participant{{PUUID: "player-c", ChampionID: 4, Win: &win}, bad}
	if _, e = s.Ingest(ctx, conflict); !errors.Is(e, ErrConflict) {
		t.Fatal("participant conflict", e)
	}
	pool.QueryRow(ctx, "SELECT count(*) FROM match_participants").Scan(&count)
	if count != 2 {
		t.Fatal("partial transaction was committed", count)
	}
	conflict = u
	conflict.Timeline = []match.Sample{{Second: 1}}
	if _, e = s.Ingest(ctx, conflict); !errors.Is(e, ErrConflict) {
		t.Fatal("timeline conflict", e)
	}
	u3 := u
	u3.RawGameID = "9007199254740994"
	if _, e = s.Ingest(ctx, u3); e != nil {
		t.Fatal(e)
	}
	f := Filter{Limit: 1, MinSamples: 1}
	page, e := s.List(ctx, f)
	if e != nil || len(page.Items) != 1 || page.Next == "" {
		t.Fatalf("page %+v %v", page, e)
	}
	f.Before, f.BeforeID, e = ParseCursor(page.Next)
	if e != nil {
		t.Fatal(e)
	}
	next, e := s.List(ctx, f)
	if e != nil || len(next.Items) != 1 || next.Next != "" || string(next.Items[0]) == string(page.Items[0]) {
		t.Fatalf("next %+v %v", next, e)
	}
	f = Filter{PUUID: "player-a", Limit: 20, MinSamples: 1}
	profile, e := s.Profile(ctx, f)
	if e != nil {
		t.Fatal(e)
	}
	var p map[string]any
	json.Unmarshal(profile, &p)
	if p["games"] != float64(2) || p["kills"] != float64(8) {
		t.Fatal(string(profile))
	}
	a, e := s.Augments(ctx, f)
	if e != nil || len(a) != 1 {
		t.Fatalf("augments %v %v", a, e)
	}
	json.Unmarshal(a[0], &p)
	if p["games"] != float64(3) {
		t.Fatal("augment denominator", string(a[0]))
	}
	detail, e := s.Detail(ctx, u.GameID())
	if e != nil {
		t.Fatal(e)
	}
	var d struct {
		Participants []any          `json:"participants"`
		Timelines    map[string]any `json:"timelines"`
	}
	if e = json.Unmarshal(detail, &d); e != nil || len(d.Participants) != 2 || len(d.Timelines) != 2 {
		t.Fatal("detail", string(detail), e)
	}
	if _, e = s.Detail(ctx, "missing"); !errors.Is(e, ErrNotFound) {
		t.Fatal(e)
	}
}
