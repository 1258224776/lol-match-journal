package backend

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

func TestMajorPatchDatabaseScopes(t *testing.T) {
	db := os.Getenv("TEST_DATABASE")
	if db == "" {
		t.Skip("isolated database required")
	}
	if !strings.HasPrefix(db, "lol_verify_") {
		t.Fatal("non-test database")
	}
	cfg, err := pgxpool.ParseConfig("host=postgres user=lol_app dbname=" + db + " sslmode=disable")
	if err != nil {
		t.Fatal(err)
	}
	pw, err := os.ReadFile("/run/secrets/postgres_app")
	if err != nil {
		t.Fatal(err)
	}
	cfg.ConnConfig.Password = strings.TrimSpace(string(pw))
	ctx := context.Background()
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	s := &Store{Pool: pool}
	if err = s.Migrate(ctx); err != nil {
		t.Fatal(err)
	}
	u, err := s.CreateUser(ctx, "patchscopeuser", "test-only")
	if err != nil {
		t.Fatal(err)
	}
	a, err := s.BindAccount(ctx, u.ID, Identity{PlatformID: "HN8", PUUID: "patch-scope-owner"})
	if err != nil {
		t.Fatal(err)
	}
	versions := []string{"15.1.1", "15.24.1", "16.1.1", "16.1.2", "16.9.1", "16.10.1", "1.1.1", ""}
	for i, version := range versions {
		m := databaseFixture(fmt.Sprintf("7770%d", i), 2400, version)
		m.PlatformID, m.CollectorPUUID, m.Participants[0].PUUID = a.PlatformID, a.PUUID, a.PUUID
		m.StartedAt = m.StartedAt.Add(time.Duration(i) * time.Hour)
		if strings.HasPrefix(version, "16.") {
			m.Participants[0].ChampionID = 136
		}
		if _, err = s.Ingest(ctx, u.ID, a.ID, m); err != nil {
			t.Fatal(version, err)
		}
	}
	for _, tc := range []struct {
		patch           string
		games, champion int
	}{{"", 8, 1}, {"15.*", 2, 1}, {"16.*", 4, 136}, {"16.1", 2, 136}, {"16.10", 1, 136}, {"1.*", 1, 1}, {"unknown", 1, 1}, {"17.*", 0, 0}} {
		t.Run(tc.patch, func(t *testing.T) {
			f := MatchFilter{UserID: u.ID, AccountID: a.ID, QueueID: 2400, Patch: tc.patch, Limit: 1}
			seen := map[string]bool{}
			for {
				page, e := s.ListMatches(ctx, f)
				if e != nil {
					t.Fatal(e)
				}
				for _, raw := range page.Items {
					var m struct {
						ID    string `json:"game_id"`
						Patch string `json:"patch"`
					}
					if e = json.Unmarshal(raw, &m); e != nil {
						t.Fatal(e)
					}
					if seen[m.ID] {
						t.Fatal("duplicate cursor item")
					}
					seen[m.ID] = true
					if tc.patch != "" && m.Patch != tc.patch && !(strings.HasSuffix(tc.patch, ".*") && strings.HasPrefix(m.Patch, strings.TrimSuffix(tc.patch, "*"))) {
						t.Fatal("patch leakage", m.Patch)
					}
				}
				if page.Next == "" {
					break
				}
				if len(seen) > len(versions) {
					t.Fatal("cursor loop")
				}
				f.Cursor = page.Next
			}
			if len(seen) != tc.games {
				t.Fatal("history count", len(seen), tc.games)
			}
			f.Cursor = ""
			raw, e := s.Profile(ctx, f)
			if e != nil {
				t.Fatal(e)
			}
			var p struct {
				Games    int          `json:"games"`
				Radar    RadarProfile `json:"radar"`
				Favorite *struct {
					ID    int `json:"champion_id"`
					Games int `json:"games"`
				} `json:"favorite_champion"`
			}
			if e = json.Unmarshal(raw, &p); e != nil {
				t.Fatal(e)
			}
			if p.Games != tc.games {
				t.Fatal("profile scope", p.Games)
			}
			if tc.games > 0 && (p.Favorite == nil || p.Favorite.ID != tc.champion) {
				t.Fatal("favorite scope", string(raw))
			}
			for _, dimension := range p.Radar.Dimensions {
				if dimension.Samples != tc.games {
					t.Fatal("radar scope", dimension)
				}
			}
			raw, e = s.Insights(ctx, f)
			if e != nil {
				t.Fatal(e)
			}
			var insights struct {
				Games int `json:"games"`
			}
			if e = json.Unmarshal(raw, &insights); e != nil {
				t.Fatal(e)
			}
			if insights.Games != tc.games {
				t.Fatal("insights scope", insights.Games)
			}
		})
	}
	f := MatchFilter{UserID: u.ID, AccountID: a.ID, QueueID: 2400, Patch: "16.*", Limit: 1}
	page, err := s.ListMatches(ctx, f)
	if err != nil || page.Next == "" {
		t.Fatal("cursor setup", err)
	}
	for _, patch := range []string{"15.*", "16.1", ""} {
		f.Patch = patch
		f.Cursor = page.Next
		if _, err = s.ListMatches(ctx, f); !errors.Is(err, ErrInvalid) {
			t.Fatal("cross-scope cursor", patch, err)
		}
	}
	f.Cursor = ""
	for _, tc := range []struct {
		scope, resolved string
		games           int
	}{{"16.*", "16.10", 1}, {"15.*", "15.24", 1}, {"16.1", "16.1", 2}, {"17.*", "17.*", 0}, {"unknown", "unknown", 1}} {
		f.Patch = tc.scope
		raw, e := s.AugmentStats(ctx, f, 0, "personal")
		if e != nil {
			t.Fatal(e)
		}
		var stats struct {
			Patch string `json:"patch"`
			Items []struct {
				Games int `json:"games"`
			} `json:"items"`
		}
		if e = json.Unmarshal(raw, &stats); e != nil {
			t.Fatal(e)
		}
		count := 0
		for _, v := range stats.Items {
			count += v.Games
		}
		if stats.Patch != tc.resolved || count != tc.games {
			t.Fatal("augment minor resolution", tc, string(raw))
		}
	}
	f.UserID = "another-user"
	if _, err = s.Profile(ctx, f); !errors.Is(err, ErrNotFound) {
		t.Fatal("ownership", err)
	}
}
