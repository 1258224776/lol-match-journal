package backend

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"
)

// These opt-in tests only use a disposable database and synthetic identities.
// The controller creates an isolated stack; production database names are refused.
type capacityUser struct {
	User     User
	Account  Account
	Token    string
	CSRF     string
	Password string
}
type capacityFixture struct {
	Users          []capacityUser
	MatchesPerUser int
}

func capacityConfig(t *testing.T) (string, string) {
	t.Helper()
	if os.Getenv("CAPACITY_TEST") != "yes" {
		t.Skip("opt-in capacity fixture")
	}
	database := os.Getenv("TEST_DATABASE")
	if !strings.HasPrefix(database, "lol_verify_capacity_") || !identityPattern.MatchString(database) {
		t.Fatal("refusing non-capacity database")
	}
	base := os.Getenv("CAPACITY_BASE_URL")
	if base != "http://nginx:8081" {
		t.Fatal("capacity requests require isolated nginx service")
	}
	return database, base
}
func capacityStore(t *testing.T) (*Store, *redis.Client) {
	t.Helper()
	database, _ := capacityConfig(t)
	secret, err := os.ReadFile("/run/secrets/postgres_app")
	if err != nil {
		t.Fatal(err)
	}
	config, err := pgxpool.ParseConfig("host=postgres user=lol_app dbname=" + database + " sslmode=disable")
	if err != nil {
		t.Fatal(err)
	}
	config.ConnConfig.Password = strings.TrimSpace(string(secret))
	config.MaxConns = 4
	pool, err := pgxpool.NewWithConfig(context.Background(), config)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	secret, err = os.ReadFile("/run/secrets/redis_password")
	if err != nil {
		t.Fatal(err)
	}
	cache := redis.NewClient(&redis.Options{Addr: "redis:6379", Password: strings.TrimSpace(string(secret)), PoolSize: 4})
	t.Cleanup(func() { cache.Close() })
	return &Store{Pool: pool}, cache
}
func capacityLoad(t *testing.T) capacityFixture {
	t.Helper()
	capacityConfig(t)
	raw, err := os.ReadFile("/results/fixture.json")
	if err != nil {
		t.Fatal(err)
	}
	var f capacityFixture
	if err = json.Unmarshal(raw, &f); err != nil || len(f.Users) < 200 {
		t.Fatal("invalid synthetic fixture")
	}
	return f
}
func capacityMatch(user capacityUser, id string) MatchUpload {
	u := databaseFixture(id, 2400, "16.23.1")
	u.PlatformID = "LOAD"
	u.CollectorPUUID = user.Account.PUUID
	u.StartedAt = time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC)
	u.Participants[0].PUUID = u.CollectorPUUID
	for n := range u.Participants {
		win := n < 5
		u.Participants[n].Win = &win
		u.Participants[n].Augments = []Augment{{Slot: 1, ID: 1001}, {Slot: 2, ID: 1002}, {Slot: 3, ID: 1003}, {Slot: 4, ID: 1004}}
	}
	return u
}

// Recreate only synthetic browser sessions after restarting the disposable Redis.
// The existing matches and accounts are preserved for repeatable load rounds.
func TestCapacityRefreshSessions(t *testing.T) {
	f := capacityLoad(t)
	store, cache := capacityStore(t)
	sessions := NewSessions(cache, "lol:v2:"+os.Getenv("TEST_DATABASE"))
	for n := range f.Users {
		u, err := store.UserByID(context.Background(), f.Users[n].User.ID)
		if err != nil {
			t.Fatal(err)
		}
		token, session, err := sessions.NewBrowserSession(context.Background(), u.ID, u.AuthVersion)
		if err != nil {
			t.Fatal(err)
		}
		f.Users[n].Token, f.Users[n].CSRF = token, session.CSRF
	}
	raw, err := json.Marshal(f)
	if err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile("/results/fixture.json", raw, 0600); err != nil {
		t.Fatal(err)
	}
	t.Log("Refreshed 200 synthetic sessions; retained all test matches")
}
func TestCapacitySeed(t *testing.T) {
	database, _ := capacityConfig(t)
	store, cache := capacityStore(t)
	ctx := context.Background()
	var count int
	if err := store.Pool.QueryRow(ctx, "SELECT count(*) FROM users").Scan(&count); err != nil || count != 0 {
		t.Fatal("seed requires empty isolated database", err)
	}
	hash, err := HashPassword("Synthetic-capacity-only-2026!")
	if err != nil {
		t.Fatal(err)
	}
	f := capacityFixture{MatchesPerUser: 200}
	sessions := NewSessions(cache, "lol:v2:"+database)
	for n := 0; n < 200; n++ {
		u, e := store.CreateUser(ctx, fmt.Sprintf("load_user_%03d", n), hash)
		if e != nil {
			t.Fatal(e)
		}
		a, e := store.BindAccount(ctx, u.ID, Identity{PlatformID: "LOAD", PUUID: fmt.Sprintf("load-player-%03d", n), GameName: fmt.Sprintf("Synthetic %03d", n), TagLine: "TEST"})
		if e != nil {
			t.Fatal(e)
		}
		token, s, e := sessions.NewBrowserSession(ctx, u.ID, u.AuthVersion)
		if e != nil {
			t.Fatal(e)
		}
		f.Users = append(f.Users, capacityUser{User: u, Account: a, Token: token, CSRF: s.CSRF, Password: "Synthetic-capacity-only-2026!"})
	}
	sample := capacityMatch(f.Users[0], "1")
	if err = sample.Normalize(); err != nil {
		t.Fatal(err)
	}
	if _, err = store.Ingest(ctx, f.Users[0].User.ID, f.Users[0].Account.ID, sample); err != nil {
		t.Fatal(err)
	}
	// Clone a validated normalized record, varying identity, date, version and winner.
	// Seeding is excluded from the timed HTTP rounds.
	conn, err := store.Pool.Acquire(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Release()
	statements := []string{
		`CREATE TEMP TABLE capacity_games AS SELECT (1000000+u*200+n)::text raw_id, 'LOAD:'||(1000000+u*200+n)::text game_id, 'load-player-'||lpad(u::text,3,'0') owner, n seq, now()-n*interval '30 minutes' created, CASE WHEN n%3=0 THEN '15.24' WHEN n%3=1 THEN '16.22' ELSE '16.23' END patch FROM generate_series(0,199) u CROSS JOIN generate_series(1,200) n`,
		`INSERT INTO patch_versions(patch) VALUES('15.24'),('16.22'),('16.23') ON CONFLICT DO NOTHING`,
		`INSERT INTO matches SELECT cloned.* FROM matches m CROSS JOIN capacity_games g CROSS JOIN LATERAL jsonb_populate_record(NULL::matches,to_jsonb(m)||jsonb_build_object('game_id',g.game_id,'raw_game_id',g.raw_id,'game_created_at',g.created,'patch',g.patch,'game_version_raw',g.patch||'.1')) cloned WHERE m.game_id='LOAD:1'`,
		`INSERT INTO match_participants SELECT cloned.* FROM match_participants p CROSS JOIN capacity_games g CROSS JOIN LATERAL jsonb_populate_record(NULL::match_participants,to_jsonb(p)||jsonb_build_object('game_id',g.game_id,'puuid',CASE WHEN p.puuid='load-player-000' THEN g.owner ELSE 'load-peer-'||((g.raw_id::bigint*13+p.champion_id)%1000)::text END,'game_created_at',g.created,'patch',g.patch,'is_win',(p.champion_id<=5)=(g.seq%2=0),'payload',p.payload||jsonb_build_object('puuid',CASE WHEN p.puuid='load-player-000' THEN g.owner ELSE 'load-peer-'||((g.raw_id::bigint*13+p.champion_id)%1000)::text END,'is_win',(p.champion_id<=5)=(g.seq%2=0)))) cloned WHERE p.game_id='LOAD:1'`,
		`INSERT INTO match_augments SELECT cloned.* FROM match_augments a CROSS JOIN capacity_games g CROSS JOIN LATERAL jsonb_populate_record(NULL::match_augments,to_jsonb(a)||jsonb_build_object('game_id',g.game_id,'puuid',CASE WHEN a.puuid='load-player-000' THEN g.owner ELSE 'load-peer-'||((g.raw_id::bigint*13+a.champion_id)%1000)::text END,'patch',g.patch,'is_win',(a.champion_id<=5)=(g.seq%2=0))) cloned WHERE a.game_id='LOAD:1'`,
		`DELETE FROM matches WHERE game_id='LOAD:1'`,
		`ANALYZE`,
	}
	for n, sql := range statements {
		if _, err = conn.Exec(ctx, sql); err != nil {
			t.Fatalf("seed step %d: %v", n, err)
		}
	}
	raw, err := json.Marshal(f)
	if err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile("/results/fixture.json", raw, 0600); err != nil {
		t.Fatal(err)
	}
	var games, players, augments int64
	if err = conn.QueryRow(ctx, "SELECT (SELECT count(*) FROM matches),(SELECT count(*) FROM match_participants),(SELECT count(*) FROM match_augments)").Scan(&games, &players, &augments); err != nil {
		t.Fatal(err)
	}
	if games != 40000 || players != 400000 || augments != 1600000 {
		t.Fatal("unexpected fixture counts", games, players, augments)
	}
	t.Logf("synthetic fixture: 200 users, %d matches, %d participants, %d augment selections", games, players, augments)
}
func capacityInt(t *testing.T, name string, def, min, max int) int {
	t.Helper()
	if os.Getenv(name) == "" {
		return def
	}
	n, e := strconv.Atoi(os.Getenv(name))
	if e != nil || n < min || n > max {
		t.Fatal("invalid capacity parameter", name)
	}
	return n
}

var capacityHTTP = &http.Client{Timeout: 18 * time.Second, Transport: &http.Transport{MaxIdleConns: 250, MaxIdleConnsPerHost: 220, MaxConnsPerHost: 220, IdleConnTimeout: 30 * time.Second}}
