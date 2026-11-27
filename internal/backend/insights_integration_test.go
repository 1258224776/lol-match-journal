package backend

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/jackc/pgx/v5/pgxpool"
	"os"
	"strings"
	"testing"
	"time"
)

func TestInsightsDatabaseIsolationAndSamples(t *testing.T) {
	db := os.Getenv("TEST_DATABASE")
	if db == "" {
		t.Skip("isolated database required")
	}
	if !strings.HasPrefix(db, "lol_verify_") {
		t.Fatal("non-test database")
	}
	cfg, e := pgxpool.ParseConfig("host=postgres user=lol_app dbname=" + db + " sslmode=disable")
	if e != nil {
		t.Fatal(e)
	}
	pw, e := os.ReadFile("/run/secrets/postgres_app")
	if e != nil {
		t.Fatal(e)
	}
	cfg.ConnConfig.Password = strings.TrimSpace(string(pw))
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
	user, e := s.CreateUser(ctx, "insightuser", "test-only")
	if e != nil {
		t.Fatal(e)
	}
	account, e := s.BindAccount(ctx, user.ID, Identity{PlatformID: "HN5", PUUID: "insight-owner"})
	if e != nil {
		t.Fatal(e)
	}
	for i := 0; i < 7; i++ {
		u := databaseFixture(fmt.Sprintf("88%d", i), 2400, "16.23.1")
		u.PlatformID = "HN5"
		u.CollectorPUUID = "insight-owner"
		u.Participants[0].PUUID = "insight-owner"
		u.StartedAt = u.StartedAt.Add(time.Duration(i) * time.Hour)
		if i == 6 {
			u.GameVersionRaw = "16.22.1"
		}
		if _, e = s.Ingest(ctx, user.ID, account.ID, u); e != nil {
			t.Fatal(e)
		}
	}
	f := MatchFilter{UserID: user.ID, AccountID: account.ID, QueueID: 2400, Patch: "16.23", Limit: 20}
	raw, e := s.Insights(ctx, f)
	if e != nil {
		t.Fatal(e)
	}
	var d struct {
		Games      int                        `json:"games"`
		Peers      []companion                `json:"companions"`
		Records    map[string][]insightPlayer `json:"records"`
		Highlights struct {
			Most, Carry, Rough *companion
			Confirmed          bool `json:"confirmed_only"`
		} `json:"highlights"`
	}
	if e = json.Unmarshal(raw, &d); e != nil {
		t.Fatal(e)
	}
	if d.Games != 6 || len(d.Peers) != 4 || len(d.Records["longest"]) != 3 {
		t.Fatal("scoped records", d.Games, len(d.Peers))
	}
	for _, p := range d.Peers {
		if p.Games != 6 || p.ScoreGames != 6 || p.Score == nil || p.PUUID == "insight-owner" {
			t.Fatal("peer scoring")
		}
	}
	if d.Highlights.Carry == nil || d.Highlights.Carry.PUUID != "player-4" || d.Highlights.Rough == nil || d.Highlights.Rough.PUUID != "player-1" {
		t.Fatal("same team rank")
	}
	if e = s.MarkCompanion(ctx, user.ID, account.ID, "player-5", true); !errors.Is(e, ErrNotFound) {
		t.Fatal("opponent allowed", e)
	}
	if e = s.MarkCompanion(ctx, "foreign-user", account.ID, "player-1", true); !errors.Is(e, ErrNotFound) {
		t.Fatal("foreign mark", e)
	}
	if e = s.MarkCompanion(ctx, user.ID, account.ID, "player-2", true); e != nil {
		t.Fatal(e)
	}
	raw, e = s.Insights(ctx, f)
	if e != nil {
		t.Fatal(e)
	}
	if e = json.Unmarshal(raw, &d); e != nil {
		t.Fatal(e)
	}
	if d.Highlights.Confirmed || d.Highlights.Most.PUUID != "player-1" || d.Highlights.Carry.PUUID != "player-4" || d.Highlights.Rough.PUUID != "player-1" {
		t.Fatal("manual friend changed same-team awards")
	}
	for _, scope := range []string{"personal", "observed"} {
		raw, e = s.AugmentStats(ctx, f, 0, scope)
		if e != nil {
			t.Fatal(e)
		}
		var a struct {
			Items []struct {
				Games int `json:"games"`
			} `json:"items"`
			Patch string `json:"patch"`
		}
		json.Unmarshal(raw, &a)
		n := 6
		if scope == "observed" {
			n = 60
		}
		if len(a.Items) != 1 || a.Items[0].Games != n {
			t.Fatal("augment scope", scope, string(raw))
		}
	}
	f.Patch = ""
	raw, e = s.AugmentStats(ctx, f, 0, "personal")
	if e != nil {
		t.Fatal(e)
	}
	var a map[string]any
	json.Unmarshal(raw, &a)
	if a["patch"] != "16.23" {
		t.Fatal("latest patch")
	}
	f.UserID = "foreign-user"
	if _, e = s.Insights(ctx, f); !errors.Is(e, ErrNotFound) {
		t.Fatal("foreign insights", e)
	}
	if _, e = s.AugmentStats(ctx, f, 0, "personal"); !errors.Is(e, ErrNotFound) {
		t.Fatal("foreign augments", e)
	}
}
