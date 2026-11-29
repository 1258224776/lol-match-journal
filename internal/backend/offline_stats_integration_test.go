package backend

import (
	"encoding/json"
	"reflect"
	"sort"
	"testing"

	"lol.local/arena/deploy/offline"
)

// Execute the export itself against connection-local fixtures. Temporary tables
// shadow the migrated tables, so no retained account or match rows are touched.
func TestOfflineStatsCountsDistinctAugmentHolders(t *testing.T) {
	s, ctx := passwordIntegrationStore(t)
	conn, err := s.Pool.Acquire(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Release()
	_, err = conn.Exec(ctx, `
CREATE TEMP TABLE matches (
 game_id text PRIMARY KEY,platform_id text,queue_id integer,patch text,
 duration_seconds integer,game_created_at timestamptz,schema_version integer,data_complete boolean
);
CREATE TEMP TABLE match_participants (
 game_id text,puuid text,champion_id integer,is_win boolean,damage_to_champions bigint,
 damage_taken bigint,data_complete boolean,PRIMARY KEY(game_id,puuid)
);
CREATE TEMP TABLE match_augments (
 game_id text,puuid text,slot integer,champion_id integer,augment_id integer,is_win boolean,
 PRIMARY KEY(game_id,puuid,slot)
);
INSERT INTO matches
 SELECT 'fixture-'||g,'OFFLINE',2400,CASE WHEN g<=5 THEN '16.23' ELSE '16.24' END,
 600,'2026-11-01T00:00:00Z'::timestamptz,2,true FROM generate_series(1,7) g;
INSERT INTO match_participants
 SELECT game_id,'holder',1,CASE WHEN patch='16.24' THEN true ELSE right(game_id,1)::int%2=1 END,
 1000,2000,true FROM matches;
INSERT INTO match_augments
 SELECT p.game_id,p.puuid,slot,p.champion_id,CASE WHEN slot<=2 THEN 1001 ELSE 2002 END,p.is_win
 FROM match_participants p CROSS JOIN generate_series(1,4) slot;
-- A second holder in the same game contributes one additional A sample.
INSERT INTO match_participants VALUES ('fixture-1','peer',1,false,500,1000,true);
INSERT INTO match_augments VALUES
 ('fixture-1','peer',1,1,1001,false),('fixture-1','peer',2,1,1001,false);
-- These rows would change both singles and pairs if export filters regressed.
INSERT INTO matches VALUES
 ('incomplete','OFFLINE',2400,'16.23',600,now(),2,false),
 ('other-queue','OFFLINE',450,'16.23',600,now(),2,true),
 ('legacy','OFFLINE',2400,'16.23',600,now(),1,true);
INSERT INTO match_participants
 SELECT game_id,'holder',1,true,9000,9000,true FROM matches
 WHERE game_id IN ('incomplete','other-queue','legacy');
INSERT INTO match_augments
 SELECT p.game_id,p.puuid,slot,p.champion_id,CASE WHEN slot<=2 THEN 1001 ELSE 2002 END,true
 FROM match_participants p CROSS JOIN generate_series(1,4) slot
 WHERE p.game_id IN ('incomplete','other-queue','legacy');`)
	if err != nil {
		t.Fatal("create isolated offline statistics fixture:", err)
	}
	results, err := conn.Conn().PgConn().Exec(ctx, offline.StatsSQL).ReadAll()
	if err != nil {
		t.Fatal("execute unchanged offline export:", err)
	}
	var raw []byte
	for _, result := range results {
		if result.Err != nil {
			t.Fatal("offline export statement:", result.Err)
		}
		if len(result.FieldDescriptions) == 1 && len(result.Rows) == 1 {
			if raw != nil {
				t.Fatal("offline export produced multiple documents")
			}
			raw = result.Rows[0][0]
		}
	}
	var shape map[string]json.RawMessage
	if err = json.Unmarshal(raw, &shape); err != nil {
		t.Fatal("offline export did not produce a JSON document:", err)
	}
	keys := make([]string, 0, len(shape))
	for key := range shape {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	wantKeys := []string{"augment_pairs", "augments", "champions", "generated_at", "history", "queue_id", "replica_replay_lsn", "schema", "source"}
	if !reflect.DeepEqual(keys, wantKeys) {
		t.Fatal("offline export shape changed", keys)
	}
	type selection struct {
		Patch    string `json:"patch"`
		Champion int    `json:"champion_id"`
		Augment  int    `json:"augment_id"`
		First    int    `json:"first_augment"`
		Second   int    `json:"second_augment"`
		Picks    int    `json:"picks"`
		Wins     int    `json:"wins"`
	}
	var got struct {
		Schema   string `json:"schema"`
		Source   string `json:"source"`
		Queue    int    `json:"queue_id"`
		Augments []selection
		Pairs    []selection `json:"augment_pairs"`
		History  []struct {
			Patch string
			Games int
		}
		Champions []struct {
			Patch string
			Picks int
			Wins  int
		}
	}
	if err = json.Unmarshal(raw, &got); err != nil {
		t.Fatal(err)
	}
	if got.Schema != "haidou-offline-stats/v1" || got.Source != "uploaded_complete_matches" || got.Queue != 2400 {
		t.Fatal("offline export metadata changed")
	}
	wantSingles := []selection{
		{Patch: "16.23", Champion: 1, Augment: 1001, Picks: 6, Wins: 3},
		{Patch: "16.23", Champion: 1, Augment: 2002, Picks: 5, Wins: 3},
		{Patch: "16.24", Champion: 1, Augment: 1001, Picks: 2, Wins: 2},
		{Patch: "16.24", Champion: 1, Augment: 2002, Picks: 2, Wins: 2},
	}
	wantPairs := []selection{{Patch: "16.23", Champion: 1, First: 1001, Second: 2002, Picks: 5, Wins: 3}}
	if !reflect.DeepEqual(got.Augments, wantSingles) {
		t.Error("each game/player/augment must contribute one sample:", got.Augments)
	}
	if !reflect.DeepEqual(got.Pairs, wantPairs) {
		t.Error("each game/player/pair must contribute one sample; two real samples must remain below five:", got.Pairs)
	}
	if len(got.History) != 2 || got.History[0].Patch != "16.23" || got.History[0].Games != 5 || got.History[1].Games != 2 {
		t.Error("history counts or complete/queue/schema filters changed", got.History)
	}
	if len(got.Champions) != 2 || got.Champions[0].Picks != 6 || got.Champions[0].Wins != 3 || got.Champions[1].Picks != 2 || got.Champions[1].Wins != 2 {
		t.Error("champion counts changed", got.Champions)
	}
}
