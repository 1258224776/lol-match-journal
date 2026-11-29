package backend

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"reflect"
	"strconv"
	"strings"
	"testing"
	"time"
)

func TestScopedCoveringIndexesContainOnlyRequiredScalars(t *testing.T) {
	s, ctx := passwordIntegrationStore(t)
	for _, tc := range []struct {
		name    string
		keys    int
		columns []string
	}{
		{"participants_radar_cover_idx", 2, []string{"game_id", "puuid", "damage_to_champions", "damage_taken", "gold_earned", "kill_participation", "healing_to_teammates", "shielding_to_teammates", "crowd_control_seconds"}},
		{"augments_game_cover_idx", 3, []string{"game_id", "puuid", "augment_id", "champion_id", "is_win"}},
	} {
		var keys int
		var valid bool
		var columns []string
		err := s.Pool.QueryRow(ctx, `SELECT i.indnkeyatts,i.indisvalid,
 ARRAY(SELECT a.attname::text FROM pg_attribute a WHERE a.attrelid=i.indexrelid AND a.attnum>0 ORDER BY a.attnum)
 FROM pg_index i WHERE i.indexrelid=to_regclass($1)`, tc.name).Scan(&keys, &valid, &columns)
		if err != nil || !valid || keys != tc.keys || !reflect.DeepEqual(columns, tc.columns) {
			t.Fatalf("covering index %s differs from bounded scalar projection: %v", tc.name, err)
		}
	}
	var options string
	if err := s.Pool.QueryRow(ctx, `SELECT array_to_string(reloptions,',') FROM pg_class WHERE oid='match_augments'::regclass`).Scan(&options); err != nil {
		t.Fatal(err)
	}
	for _, option := range []string{"autovacuum_vacuum_threshold=1000", "autovacuum_vacuum_scale_factor=0.01", "autovacuum_vacuum_insert_threshold=1000", "autovacuum_vacuum_insert_scale_factor=0.01", "autovacuum_analyze_threshold=500", "autovacuum_analyze_scale_factor=0.02"} {
		if !strings.Contains(options, option) {
			t.Fatalf("missing augment maintenance setting %s", option)
		}
	}
}

// Kept independently from the aggregate SQL: the previous query and Go
// accumulator are the oracle for nulls, floating-point ties and per-game weight.
const radarRowsReferenceSQL = `SELECT m.game_id,p.puuid=$2,
 p.damage_to_champions*60.0/m.duration_seconds,
 p.damage_taken*60.0/m.duration_seconds,
 p.kill_participation*100,
 p.gold_earned*60.0/m.duration_seconds,
 (p.healing_to_teammates+p.shielding_to_teammates)*60/m.duration_seconds,
 p.crowd_control_seconds*60/m.duration_seconds
 FROM (SELECT game_id FROM match_participants WHERE puuid=$2 ORDER BY game_id) own
 CROSS JOIN LATERAL (
  SELECT game_id,duration_seconds FROM matches
  WHERE game_id=own.game_id AND schema_version=2 AND platform_id=$1 AND queue_id=$3
   AND ($4='' OR patch LIKE replace($4,'*','%')) OFFSET 0
 ) m
 CROSS JOIN LATERAL (
  SELECT puuid,damage_to_champions,damage_taken,kill_participation,gold_earned,
   healing_to_teammates,shielding_to_teammates,crowd_control_seconds
  FROM match_participants WHERE game_id=m.game_id ORDER BY puuid OFFSET 0
 ) p
 ORDER BY own.game_id`

func referenceRadar(t *testing.T, ctx context.Context, s *Store, a Account, f MatchFilter) RadarProfile {
	t.Helper()
	rows, err := s.Pool.Query(ctx, radarRowsReferenceSQL, a.PlatformID, a.PUUID, f.QueueID, f.Patch)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	acc := newRadarAccumulator()
	current := ""
	group := make([]radarRow, 0, 10)
	for rows.Next() {
		var id string
		var row radarRow
		if err := rows.Scan(&id, &row.Owner, &row.Values[0], &row.Values[1], &row.Values[2], &row.Values[3], &row.Values[4], &row.Values[5]); err != nil {
			t.Fatal(err)
		}
		if id != current {
			if current != "" {
				acc.addMatch(group)
			}
			current, group = id, group[:0]
		}
		group = append(group, row)
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	if current != "" {
		acc.addMatch(group)
	}
	return acc.result()
}

func TestRadarDatabaseAggregationMatchesRowAccumulator(t *testing.T) {
	s, ctx := passwordIntegrationStore(t)
	key, err := newID()
	if err != nil {
		t.Fatal(err)
	}
	user := passwordIntegrationUser(t, s, "test-only")
	bind := func(platform, puuid string) Account {
		t.Helper()
		a, err := s.BindAccount(ctx, user.ID, Identity{PlatformID: platform, PUUID: puuid})
		if err != nil {
			t.Fatal(err)
		}
		return a
	}
	a := bind("RADAR", "radar-"+key)
	other := bind("RADAR", "other-"+key)
	region := bind("RADAR2", a.PUUID)
	empty := bind("RADAR", "empty-"+key)
	seq := time.Now().UnixNano()
	add := func(account Account, patch string, queue, variant int, mutate func(*MatchUpload)) string {
		t.Helper()
		seq++
		m := databaseFixture(strconv.FormatInt(seq, 10), queue, patch)
		m.PlatformID, m.CollectorPUUID = account.PlatformID, account.PUUID
		m.DurationSeconds = []int{61, 600, 977, 14400}[variant%4]
		for i := range m.Participants {
			p := &m.Participants[i]
			p.PUUID = fmt.Sprintf("radar-peer-%s-%d", key, i)
			if i == 0 {
				p.PUUID = account.PUUID
			}
			rank := (i + variant) % 10
			if variant%3 == 0 {
				rank = 0
			} // all zero: every score must be 50
			if variant%3 == 1 {
				rank /= 3
			} // tie groups containing the owner
			damage, taken, gold := rank*12345, (9-rank)*54321, rank*900
			p.Damage, p.DamageTaken, p.Gold = &damage, &taken, &gold
			p.Details = map[string]any{
				"challenges":                     map[string]any{"killParticipation": json.Number(fmt.Sprintf("%.15f", float64(rank)/9))},
				"totalHealsOnTeammates":          rank * 100,
				"totalDamageShieldedOnTeammates": (9 - rank) * 20,
				"timeCCingOthers":                rank * 12,
			}
		}
		if mutate != nil {
			mutate(&m)
		}
		if _, err := s.Ingest(ctx, user.ID, account.ID, m); err != nil {
			t.Fatal(err)
		}
		return m.GameID()
	}
	for i := 0; i < 9; i++ {
		add(a, "16.1.1", 2400, i, nil)
	}
	// Null at the owner or one peer excludes only that dimension, never all
	// dimensions, and never substitutes zero for a missing value.
	for dimension := 0; dimension < 6; dimension++ {
		for _, missing := range []int{0, 4} {
			add(a, "16.2.1", 2400, dimension+missing, func(m *MatchUpload) {
				p := &m.Participants[missing]
				switch dimension {
				case 0:
					p.Damage = nil
				case 1:
					p.DamageTaken = nil
				case 2:
					p.Details["challenges"] = map[string]any{}
				case 3:
					p.Gold = nil
				case 4:
					delete(p.Details, "totalDamageShieldedOnTeammates")
				case 5:
					delete(p.Details, "timeCCingOthers")
				}
			})
		}
	}
	add(a, "16.2.1", 2400, 2, func(m *MatchUpload) { m.Participants = m.Participants[:9] })
	add(a, "15.24.1", 2400, 4, nil)
	add(a, "", 2400, 5, nil)
	add(a, "16.2.1", 450, 6, nil)
	add(other, "16.1.1", 2400, 7, nil)
	add(region, "16.1.1", 2400, 8, nil)
	// A finite value may round to a tie after per-minute scaling. SQL must
	// compare the same float64 value read by the original Go implementation.
	near := add(a, "14.1.1", 2400, 2, nil)
	if _, err := s.Pool.Exec(ctx, `UPDATE match_participants SET healing_to_teammates=1e15,
  shielding_to_teammates=CASE WHEN puuid=$2 THEN 0.125 ELSE 0 END,
  crowd_control_seconds=CASE WHEN puuid=$2 THEN 999999999999999.875 ELSE 1e15 END
  WHERE game_id=$1`, near, a.PUUID); err != nil {
		t.Fatal(err)
	}
	// Defensive parity for preexisting invalid scalar data: neither NaN nor
	// infinities count as a complete dimension, as in addMatch.
	bad := add(a, "14.2.1", 2400, 2, nil)
	if _, err := s.Pool.Exec(ctx, `UPDATE match_participants SET kill_participation='NaN'::double precision,
  crowd_control_seconds='Infinity'::double precision WHERE game_id=$1 AND puuid=$2`, bad, a.PUUID); err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		name, patch string
		queue       int
		account     Account
	}{
		{"all", "", 2400, a}, {"major", "16.*", 2400, a}, {"ties", "16.1", 2400, a},
		{"missing", "16.2", 2400, a}, {"old", "15.*", 2400, a}, {"unknown", "unknown", 2400, a},
		{"near ties", "14.1", 2400, a}, {"nonfinite", "14.2", 2400, a},
		{"no patch", "99.*", 2400, a}, {"queue", "", 450, a}, {"other account", "", 2400, other},
		{"other region", "", 2400, region}, {"empty account", "", 2400, empty},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := MatchFilter{UserID: user.ID, AccountID: tc.account.ID, QueueID: tc.queue, Patch: tc.patch}
			want := referenceRadar(t, ctx, s, tc.account, f)
			got, err := s.profileRadar(ctx, tc.account, f)
			if err != nil {
				t.Fatal(err)
			}
			if got.Version != want.Version || got.Method != want.Method || got.Scale != want.Scale || got.Official != want.Official || len(got.Dimensions) != len(want.Dimensions) {
				t.Fatal("radar metadata changed")
			}
			for i, w := range want.Dimensions {
				g := got.Dimensions[i]
				if g.Key != w.Key || g.Samples != w.Samples {
					t.Fatalf("dimension %d sample scope changed", i)
				}
				for j, pair := range [][2]*float64{{g.Score, w.Score}, {g.RawMean, w.RawMean}} {
					if (pair[0] == nil) != (pair[1] == nil) {
						t.Fatalf("dimension %d statistic %d null changed", i, j)
					}
					if pair[0] != nil && math.Abs(*pair[0]-*pair[1]) > 1e-12*math.Max(1, math.Abs(*pair[1])) {
						t.Fatalf("dimension %d statistic %d differs: got %.16g want %.16g", i, j, *pair[0], *pair[1])
					}
				}
			}
		})
	}
}
