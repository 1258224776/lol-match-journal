package backend

import (
	"encoding/json"
	"errors"
	"fmt"
	"reflect"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
	legacy "lol.local/arena/internal/store"
)

func TestAugmentSlotMigrationPreservesRowsAndSlotKey(t *testing.T) {
	s, ctx := passwordIntegrationStore(t)
	var uniqueIDs, slotKeys int
	if err := s.Pool.QueryRow(ctx, `SELECT count(*) FILTER(WHERE conname='match_augments_game_id_puuid_augment_id_key'),count(*) FILTER(WHERE contype='p' AND pg_get_constraintdef(oid)='PRIMARY KEY (game_id, puuid, slot)') FROM pg_constraint WHERE conrelid='public.match_augments'::regclass`).Scan(&uniqueIDs, &slotKeys); err != nil || uniqueIDs != 0 || slotKeys != 1 {
		t.Fatal("fresh/current schema must retain only the source-slot uniqueness", uniqueIDs, slotKeys, err)
	}
	if err := s.Migrate(ctx); err != nil {
		t.Fatal("migration ledger replay", err)
	}
	body, err := migrations.ReadFile("migrations/018_repeated_augment_ids.sql")
	if err != nil {
		t.Fatal(err)
	}
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	// Shadow only this transaction's table: exercise the exact old constraint
	// without altering the shared integration database or its migration ledger.
	_, err = tx.Exec(ctx, `CREATE TEMP TABLE match_augments(game_id text,puuid text,slot int,augment_id int CHECK(augment_id>0),PRIMARY KEY(game_id,puuid,slot),UNIQUE(game_id,puuid,augment_id)) ON COMMIT DROP;
INSERT INTO match_augments VALUES('fixture-game','fixture-player',1,123),('fixture-game','fixture-player',3,456)`)
	if err != nil {
		t.Fatal(err)
	}
	var before, after []byte
	read := `SELECT jsonb_agg(to_jsonb(a) ORDER BY slot) FROM match_augments a`
	if err = tx.QueryRow(ctx, read).Scan(&before); err != nil {
		t.Fatal(err)
	}
	if _, err = tx.Exec(ctx, string(body)); err != nil {
		t.Fatal("upgrade existing rows", err)
	}
	if err = tx.QueryRow(ctx, read).Scan(&after); err != nil || string(before) != string(after) {
		t.Fatal("migration changed source rows", err)
	}
	if _, err = tx.Exec(ctx, `INSERT INTO match_augments VALUES('fixture-game','fixture-player',6,123)`); err != nil {
		t.Fatal("same ID in another source slot", err)
	}
	_, err = tx.Exec(ctx, `INSERT INTO match_augments VALUES('fixture-game','fixture-player',6,456)`)
	var pg *pgconn.PgError
	if !errors.As(err, &pg) || pg.Code != "23505" || pg.ConstraintName != "match_augments_pkey" {
		t.Fatal("duplicate source slot escaped the primary key", err)
	}
}

func TestRepeatedAugmentSlotsRoundTripAndSampleCounts(t *testing.T) {
	s, ctx := passwordIntegrationStore(t)
	user := passwordIntegrationUser(t, s, "synthetic")
	account, err := s.BindAccount(ctx, user.ID, Identity{PlatformID: "DUPA", PUUID: "duplicate-slots-" + user.ID})
	if err != nil {
		t.Fatal(err)
	}
	const first, second = 9012345, 9012346
	want := []Augment{{Slot: 1, ID: first}, {Slot: 2, ID: second}, {Slot: 4, ID: second}, {Slot: 6, ID: first}}
	base := time.Now().UnixNano()
	for i, path := range []string{"single COPY", "batch COPY", "existing merge", "batch COPY retry", "single COPY retry"} {
		t.Run(path, func(t *testing.T) {
			u := databaseFixture(fmt.Sprint(base+int64(i)), 2400, "97.81.1")
			u.PlatformID, u.CollectorPUUID = account.PlatformID, account.PUUID
			for n := range u.Participants {
				u.Participants[n].PUUID = fmt.Sprintf("peer-%s-%d", user.ID, n)
				u.Participants[n].Augments = []Augment{}
			}
			u.Participants[0].PUUID = account.PUUID
			win := i%2 == 0
			u.Participants[0].Win = &win
			u.Participants[0].Augments = append([]Augment(nil), want...)
			for _, a := range want {
				u.Participants[0].Details[fmt.Sprint("playerAugment", a.Slot)] = a.ID
			}
			u.Participants[1].Augments = []Augment{{Slot: 1, ID: first}, {Slot: 5, ID: first}}
			if i == 2 {
				partial := u
				partial.Participants = append([]Participant(nil), u.Participants...)
				partial.Participants[0].Augments = nil
				partial.Participants[0].Details = nil
				partial.Participants[0].DetailVersion = 0
				if _, err := s.Ingest(ctx, user.ID, account.ID, partial); err != nil {
					t.Fatal("seed merge", err)
				}
			}
			if err := u.Normalize(); err != nil {
				t.Fatal("normalize repeated slots", err)
			}
			if i == 1 || i == 3 {
				result, used, err := s.ingestFreshBatch(ctx, user.ID, account.ID, []MatchUpload{u})
				if err != nil || !used || len(result) != 1 || result[0].Added != 10 {
					t.Fatal("batch COPY", result, used, err)
				}
			} else if _, err := s.Ingest(ctx, user.ID, account.ID, u); err != nil {
				t.Fatal("single/merge", err)
			}
			retry, err := s.Ingest(ctx, user.ID, account.ID, u)
			if err != nil || !retry.Duplicate || retry.Added != 0 {
				t.Fatal("retry must remain idempotent", retry, err)
			}
			assertBulkMatchComplete(t, ctx, s, u)
			raw, err := s.MatchDetail(ctx, user.ID, u.GameID())
			if err != nil {
				t.Fatal(err)
			}
			var detail struct {
				Participants []Participant `json:"participants"`
			}
			if err = json.Unmarshal(raw, &detail); err != nil {
				t.Fatal(err)
			}
			found := false
			for _, p := range detail.Participants {
				if p.PUUID == account.PUUID {
					found = true
					if !reflect.DeepEqual(p.Augments, want) {
						t.Fatal("detail lost source slots", p.Augments)
					}
				}
			}
			if !found {
				t.Fatal("owned participant missing")
			}
		})
	}
	type count struct {
		ID    int     `json:"augment_id"`
		Games int     `json:"games"`
		Wins  int     `json:"wins"`
		Rate  float64 `json:"win_rate"`
	}
	for _, tc := range []struct {
		scope                 string
		champion, games, wins int
	}{{"personal", 0, 5, 3}, {"observed", 0, 10, 8}, {"observed", 2, 5, 5}} {
		raw, err := s.AugmentStats(ctx, MatchFilter{UserID: user.ID, AccountID: account.ID, QueueID: 2400, Patch: "97.81", Limit: 20}, tc.champion, tc.scope)
		if err != nil {
			t.Fatal(err)
		}
		var result struct {
			Items []count `json:"items"`
		}
		if err = json.Unmarshal(raw, &result); err != nil {
			t.Fatal(err)
		}
		found := false
		for _, c := range result.Items {
			if c.ID == first {
				found = true
				if c.Games != tc.games || c.Wins != tc.wins || c.Rate != float64(tc.wins)*100/float64(tc.games) {
					t.Fatal("one sample per game/player/ID required", tc, c)
				}
			}
		}
		if !found {
			t.Fatal("missing scoped augment statistic", tc)
		}
	}
	rows, err := (&legacy.Store{Pool: s.Pool}).Augments(ctx, legacy.Filter{Patch: "97.81", Champion: 1, MinSamples: 1})
	if err != nil {
		t.Fatal(err)
	}
	if len(rows) != 2 {
		t.Fatal("legacy sample IDs changed", len(rows))
	}
	for _, row := range rows {
		var c count
		if err = json.Unmarshal(row, &c); err != nil || c.Games != 5 || c.Wins != 3 || c.Rate != 60 {
			t.Fatal("legacy stats double-counted slots", c, err)
		}
	}
}
