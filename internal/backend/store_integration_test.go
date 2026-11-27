package backend

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	legacy "lol.local/arena/internal/store"
)

func TestV2DatabaseIntegration(t *testing.T) {
	name := os.Getenv("TEST_DATABASE")
	if name == "" {
		t.Skip("TEST_DATABASE not supplied; run in isolated cloud DB")
	}
	if !strings.HasPrefix(name, "lol_verify_") {
		t.Fatal("refusing non-test database")
	}
	cfg, err := pgxpool.ParseConfig("host=postgres user=lol_app dbname=" + name + " sslmode=disable")
	if err != nil {
		t.Fatal(err)
	}
	password, err := os.ReadFile("/run/secrets/postgres_app")
	if err != nil {
		t.Fatal(err)
	}
	cfg.ConnConfig.Password = strings.TrimSpace(string(password))
	cfg.MaxConns = 4
	ctx := context.Background()
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	old := &legacy.Store{Pool: pool}
	if err = old.Migrate(ctx); err != nil {
		t.Fatal(err)
	}
	_, err = pool.Exec(ctx, `INSERT INTO matches(game_id,platform_id,raw_game_id,game_created_at,duration_seconds,mode,patch,fingerprint) VALUES('TEST:1','TEST','1',now(),600,'legacy','old','old'); INSERT INTO match_timelines(game_id) VALUES('TEST:1')`)
	if err != nil {
		t.Fatal(err)
	}
	s := &Store{Pool: pool}
	if err = s.Migrate(ctx); err != nil {
		t.Fatal(err)
	}
	verifyRadarProjectionMigration(t, ctx, pool)
	if err = s.Migrate(ctx); err != nil {
		t.Fatal(err)
	}
	var n int
	if err = pool.QueryRow(ctx, "SELECT count(*) FROM match_timelines WHERE game_id='TEST:1'").Scan(&n); err != nil || n != 1 {
		t.Fatal("v1 preservation", n, err)
	}
	a, err := s.CreateUser(ctx, "alice", "synthetic-hash")
	if err != nil {
		t.Fatal(err)
	}
	b, err := s.CreateUser(ctx, "bob", "synthetic-hash")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = s.CreateUser(ctx, "alice", "other"); !errors.Is(err, ErrConflict) {
		t.Fatal("duplicate user", err)
	}
	if found, err := s.UserByName(ctx, "alice"); err != nil || found.ID != a.ID {
		t.Fatal("lookup", err)
	}
	identity := Identity{PlatformID: "HN1", PUUID: "owner-a", GameName: "fixture", TagLine: "test"}
	account, err := s.BindAccount(ctx, a.ID, identity)
	if err != nil {
		t.Fatal(err)
	}
	same, err := s.BindAccount(ctx, a.ID, identity)
	if err != nil || same.ID != account.ID {
		t.Fatal("repeat binding", err)
	}
	if _, err = s.BindAccount(ctx, b.ID, identity); !errors.Is(err, ErrConflict) {
		t.Fatal("hijack", err)
	}
	if _, err = s.Account(ctx, b.ID, account.ID); !errors.Is(err, ErrNotFound) {
		t.Fatal("account isolation", err)
	}
	if _, err = s.FindAccount(ctx, b.ID, identity); !errors.Is(err, ErrNotFound) {
		t.Fatal("identity isolation", err)
	}
	if bound, err := s.GameAccountBound(ctx, identity); err != nil || !bound {
		t.Fatal("bound detection", bound, err)
	}
	if bound, err := s.GameAccountBound(ctx, Identity{PlatformID: "HN2", PUUID: identity.PUUID}); err != nil || bound {
		t.Fatal("region identity crossed", bound, err)
	}
	if list, err := s.ListAccounts(ctx, b.ID); err != nil || len(list) != 0 {
		t.Fatal("account list isolation", err)
	}
	u := databaseFixture("100", 2400, "16.23.1")
	partial := u
	partial.Participants = append([]Participant(nil), u.Participants[:1]...)
	partial.Participants[0].Damage = nil
	partial.DetailVersion, partial.Details = 0, nil
	partial.Participants[0].DetailVersion, partial.Participants[0].Details = 0, nil
	if result, err := s.Ingest(ctx, a.ID, account.ID, partial); err != nil || result.Added != 1 {
		t.Fatal("partial", result, err)
	}
	if d, err := s.Diff(ctx, a.ID, account.ID, 2400, []string{"100", "101"}); err != nil || len(d) != 2 {
		t.Fatal("incomplete diff", d, err)
	}
	legacyCore := u
	legacyCore.DetailVersion, legacyCore.Details = 0, nil
	legacyCore.Participants = append([]Participant(nil), u.Participants...)
	for n := range legacyCore.Participants {
		legacyCore.Participants[n].DetailVersion, legacyCore.Participants[n].Details = 0, nil
	}
	if result, err := s.Ingest(ctx, a.ID, account.ID, legacyCore); err != nil || result.Added != 9 {
		t.Fatal("completion", result, err)
	}
	if d, err := s.Diff(ctx, a.ID, account.ID, 2400, []string{"100"}); err != nil || len(d) != 1 || d[0].Reason != "details_upgrade" {
		t.Fatal("old completed records not scheduled for enrichment", d, err)
	}
	if result, err := s.Ingest(ctx, a.ID, account.ID, u); err != nil || result.Added != 0 || result.Duplicate {
		t.Fatal("old record enrichment", result, err)
	}
	if d, err := s.Diff(ctx, a.ID, account.ID, 2400, []string{"100"}); err != nil || len(d) != 0 {
		t.Fatal("complete diff", d, err)
	}
	var wg sync.WaitGroup
	failures := make(chan error, 4)
	for range 4 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			r, e := s.Ingest(ctx, a.ID, account.ID, u)
			if e != nil {
				failures <- e
			} else if !r.Duplicate {
				failures <- errors.New("repeat not duplicate")
			}
		}()
	}
	wg.Wait()
	close(failures)
	for e := range failures {
		t.Error(e)
	}
	if _, err = s.Ingest(ctx, b.ID, account.ID, u); !errors.Is(err, ErrNotFound) {
		t.Fatal("upload isolation", err)
	}
	changedDetails := u
	changedDetails.Participants = append([]Participant(nil), u.Participants...)
	changedDetails.Participants[0].Details = cloneDetailValue(u.Participants[0].Details).(map[string]any)
	changedDetails.Participants[0].Details["riotIdGameName"] = "Conflicting fixture name"
	if _, err = s.Ingest(ctx, a.ID, account.ID, changedDetails); !errors.Is(err, ErrConflict) {
		t.Fatal("known settlement detail overwritten", err)
	}
	changedMatch := u
	changedMatch.Details = map[string]any{"endOfGameResult": "Conflicting fixture result"}
	if _, err = s.Ingest(ctx, a.ID, account.ID, changedMatch); !errors.Is(err, ErrConflict) {
		t.Fatal("known match detail overwritten", err)
	}
	if result, err := s.Ingest(ctx, a.ID, account.ID, legacyCore); err != nil || !result.Duplicate {
		t.Fatal("legacy retry erased enriched detail", result, err)
	}
	var participation, friendHealing, friendShield, control *float64
	if err = pool.QueryRow(ctx, `SELECT kill_participation,healing_to_teammates,shielding_to_teammates,crowd_control_seconds FROM match_participants WHERE game_id=$1 AND puuid=$2`, u.GameID(), identity.PUUID).Scan(&participation, &friendHealing, &friendShield, &control); err != nil {
		t.Fatal(err)
	}
	if participation == nil || *participation != 0.5 || friendHealing == nil || *friendHealing != 500 || friendShield == nil || *friendShield != 100 || control == nil || *control != 0 {
		t.Fatal("persisted radar projection differs from merged details")
	}
	bad := u
	bad.DurationSeconds++
	if _, err = s.Ingest(ctx, a.ID, account.ID, bad); !errors.Is(err, ErrConflict) {
		t.Fatal("metadata conflict", err)
	}
	bad = u
	bad.Participants = append([]Participant(nil), u.Participants...)
	bad.Participants[0].ChampionID++
	if _, err = s.Ingest(ctx, a.ID, account.ID, bad); !errors.Is(err, ErrConflict) {
		t.Fatal("player conflict", err)
	}
	// Adding an eleventh identity must roll back even if each request is bounded.
	bad = u
	bad.Participants = append([]Participant(nil), u.Participants[:2]...)
	bad.Participants[1].PUUID = "eleventh-player"
	if _, err = s.Ingest(ctx, a.ID, account.ID, bad); !errors.Is(err, ErrConflict) {
		t.Fatal("more than ten players accepted", err)
	}
	if err = pool.QueryRow(ctx, "SELECT count(*) FROM match_participants WHERE game_id=$1", u.GameID()).Scan(&n); err != nil || n != 10 {
		t.Fatal("overfull transaction was not rolled back", n, err)
	}
	for _, extra := range []MatchUpload{databaseFixture("101", 450, "16.23.1"), databaseFixture("102", 2400, "16.22.1"), databaseFixture("103", 2400, "16.23.1")} {
		if _, err = s.Ingest(ctx, a.ID, account.ID, extra); err != nil {
			t.Fatal(err)
		}
	}
	f := MatchFilter{UserID: a.ID, AccountID: account.ID, QueueID: 2400, Patch: "16.23", Limit: 1}
	page, err := s.ListMatches(ctx, f)
	if err != nil || len(page.Items) != 1 || page.Next == "" {
		t.Fatal("first page", page, err)
	}
	f.Cursor = page.Next
	next, err := s.ListMatches(ctx, f)
	if err != nil || len(next.Items) != 1 || next.Next != "" || string(page.Items[0]) == string(next.Items[0]) {
		t.Fatal("next page", next, err)
	}
	f.Cursor = ""
	f.UserID = b.ID
	if _, err = s.ListMatches(ctx, f); !errors.Is(err, ErrNotFound) {
		t.Fatal("history isolation", err)
	}
	if _, err = s.MatchDetail(ctx, b.ID, u.GameID()); !errors.Is(err, ErrNotFound) {
		t.Fatal("detail isolation", err)
	}
	if detail, err := s.MatchDetail(ctx, a.ID, u.GameID()); err != nil || !json.Valid(detail) {
		t.Fatal("detail", err)
	} else {
		var body struct {
			DetailVersion int            `json:"detail_version"`
			Details       map[string]any `json:"details"`
			Participants  []Participant  `json:"participants"`
		}
		if json.Unmarshal(detail, &body) != nil || body.DetailVersion != 1 || len(body.Participants) != 10 || body.Participants[0].Details == nil {
			t.Fatal("enrichment absent from detail")
		}
	}
	f.UserID = a.ID
	profile, err := s.Profile(ctx, f)
	if err != nil {
		t.Fatal(err)
	}
	var stats map[string]any
	json.Unmarshal(profile, &stats)
	if stats["games"] != float64(2) {
		t.Fatal("mixed queue/patch", string(profile))
	}
	var enriched struct {
		Radar    RadarProfile `json:"radar"`
		Favorite *struct {
			ChampionID int `json:"champion_id"`
			Games      int `json:"games"`
		} `json:"favorite_champion"`
	}
	if json.Unmarshal(profile, &enriched) != nil || enriched.Favorite == nil || enriched.Favorite.ChampionID != 1 || enriched.Favorite.Games != 2 {
		t.Fatal("favorite champion not scoped to current filters")
	}
	if len(enriched.Radar.Dimensions) != 6 || enriched.Radar.Dimensions[0].Samples != 2 || enriched.Radar.Dimensions[0].Score == nil {
		t.Fatal("radar missing same-match comparison")
	}
	f.UserID = b.ID
	if _, err = s.Profile(ctx, f); !errors.Is(err, ErrNotFound) {
		t.Fatal("profile/radar account isolation", err)
	}
	f.UserID = a.ID
	f.Patch = "99.99"
	emptyProfile, err := s.Profile(ctx, f)
	if err != nil {
		t.Fatal(err)
	}
	if json.Unmarshal(emptyProfile, &enriched) != nil || enriched.Favorite != nil {
		t.Fatal("empty favorite is not null")
	}
	for _, dim := range enriched.Radar.Dimensions {
		if dim.Score != nil || dim.Samples != 0 {
			t.Fatal("empty radar fabricated scores")
		}
	}
	f.Patch = "16.23"
	patches, err := s.Patches(ctx, a.ID, account.ID, 2400)
	if err != nil || strings.Join(patches, ",") != "16.23,16.22" {
		t.Fatal("patches", patches, err)
	}
	if _, err = s.Diff(ctx, b.ID, account.ID, 2400, []string{"100"}); !errors.Is(err, ErrNotFound) {
		t.Fatal("diff isolation", err)
	}
	// A known game under another queue must never be accepted as this queue's complete game.
	if _, err = s.Diff(ctx, a.ID, account.ID, 2400, []string{"101"}); !errors.Is(err, ErrConflict) {
		t.Fatal("queue mismatch", err)
	}
	// Favorite tie-breaking is scoped to another platform/account and does not
	// change the first account's statistics.
	tieAccount, err := s.BindAccount(ctx, a.ID, Identity{PlatformID: "HN10", PUUID: "owner-tie"})
	if err != nil {
		t.Fatal(err)
	}
	tieFilter := MatchFilter{UserID: a.ID, AccountID: tieAccount.ID, QueueID: 2400, Patch: "16.23", Limit: 20}
	checkFavorite := func(expected int) {
		t.Helper()
		body, e := s.Profile(ctx, tieFilter)
		if e != nil {
			t.Fatal(e)
		}
		var data struct {
			Favorite struct {
				ID int `json:"champion_id"`
			} `json:"favorite_champion"`
		}
		if json.Unmarshal(body, &data) != nil || data.Favorite.ID != expected {
			t.Fatal("favorite tie-breaking failed")
		}
	}
	for index, champion := range []int{7, 9, 7, 9} {
		match := databaseFixture(fmt.Sprint(200+index), 2400, "16.23.1")
		match.PlatformID = "HN10"
		match.CollectorPUUID = "owner-tie"
		match.Participants[0].PUUID = "owner-tie"
		match.Participants[0].ChampionID = champion
		if index > 0 {
			match.StartedAt = match.StartedAt.Add(24 * time.Hour)
		}
		if _, err = s.Ingest(ctx, a.ID, tieAccount.ID, match); err != nil {
			t.Fatal(err)
		}
		if index == 1 {
			checkFavorite(9)
		} // Same count, most recent wins.
		if index == 2 {
			checkFavorite(7)
		} // Highest count wins.
		if index == 3 {
			checkFavorite(7)
		} // Same count and time, smaller ID wins.
	}
}

func verifyRadarProjectionMigration(t *testing.T, ctx context.Context, pool *pgxpool.Pool) {
	t.Helper()
	tx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	// A session-local table shadows the production table. This exercises the
	// additive backfill on realistic pre-004 rows without touching other data.
	_, err = tx.Exec(ctx, `CREATE TEMP TABLE match_participants(game_id text,puuid text,payload jsonb) ON COMMIT DROP;
 INSERT INTO match_participants VALUES
 ('fixture-1','fixture-player','{"details":{"challenges":{"killParticipation":0.75},"totalHealsOnTeammates":0,"totalDamageShieldedOnTeammates":50,"timeCCingOthers":12}}'),
 ('fixture-2','fixture-player','{"details":null}'),
 ('fixture-3','fixture-player','{"details":{"challenges":{"killParticipation":"unknown"},"totalHealsOnTeammates":null,"totalDamageShieldedOnTeammates":false,"timeCCingOthers":0}}');`)
	if err != nil {
		t.Fatal(err)
	}
	var before string
	if err = tx.QueryRow(ctx, "SELECT md5(string_agg(payload::text,',' ORDER BY game_id)) FROM match_participants").Scan(&before); err != nil {
		t.Fatal(err)
	}
	sql, err := migrations.ReadFile("migrations/004_radar_scalar_projection.sql")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = tx.Exec(ctx, string(sql)); err != nil {
		t.Fatal("radar migration backfill", err)
	}
	var after string
	if err = tx.QueryRow(ctx, "SELECT md5(string_agg(payload::text,',' ORDER BY game_id)) FROM match_participants").Scan(&after); err != nil || before != after {
		t.Fatal("radar migration changed source payload", err)
	}
	for _, fixture := range []struct {
		id       string
		expected [4]*float64
	}{
		{"fixture-1", [4]*float64{numberPointer(.75), numberPointer(0), numberPointer(50), numberPointer(12)}},
		{"fixture-2", [4]*float64{}},
		{"fixture-3", [4]*float64{nil, nil, nil, numberPointer(0)}},
	} {
		var got [4]*float64
		if err = tx.QueryRow(ctx, "SELECT kill_participation,healing_to_teammates,shielding_to_teammates,crowd_control_seconds FROM match_participants WHERE game_id=$1", fixture.id).Scan(&got[0], &got[1], &got[2], &got[3]); err != nil {
			t.Fatal(err)
		}
		for n := range got {
			if (got[n] == nil) != (fixture.expected[n] == nil) || (got[n] != nil && *got[n] != *fixture.expected[n]) {
				t.Fatal("radar migration unknown/zero projection mismatch")
			}
		}
	}
}

func databaseFixture(id string, queue int, version string) MatchUpload {
	yes := true
	k, d, a, damage, taken, gold, heal := 5, 2, 10, 10000, 11000, 9000, 500
	u := MatchUpload{SchemaVersion: 2, PlatformID: "HN1", RawGameID: id, GameMode: "KIWI", GameType: "MATCHED_GAME", GameVersionRaw: version, CollectorPUUID: "owner-a", StartedAt: time.Date(2026, 11, 20, 10, 0, 0, 0, time.UTC), DurationSeconds: 600, QueueID: queue, MapID: 12}
	u.DetailVersion = 1
	u.Details = map[string]any{"endOfGameResult": "GameComplete", "teams": []any{map[string]any{"teamId": 100, "win": true, "bans": []any{}}, map[string]any{"teamId": 200, "win": false, "bans": []any{}}}}
	if queue == 450 {
		u.GameMode = "ARAM"
	}
	for i := 0; i < 10; i++ {
		puuid := fmt.Sprintf("player-%d", i)
		if i == 0 {
			puuid = "owner-a"
		}
		p := Participant{PUUID: puuid, ChampionID: i + 1, Win: &yes, Kills: &k, Deaths: &d, Assists: &a, Damage: &damage, DamageTaken: &taken, Gold: &gold, Healing: &heal, Items: []int{1001, 0, 0, 0, 0, 0, 0}, Augments: []Augment{}}
		p.DetailVersion = 1
		p.Details = map[string]any{"riotIdGameName": "Synthetic fixture", "teamId": 100 + 100*(i/5), "champLevel": 18, "timeCCingOthers": i * 10, "totalHealsOnTeammates": 500, "totalDamageShieldedOnTeammates": 100, "challenges": map[string]any{"killParticipation": 0.5}}
		if queue == 2400 {
			p.Augments = []Augment{{Slot: 1, ID: 1001}}
		}
		u.Participants = append(u.Participants, p)
	}
	return u
}
