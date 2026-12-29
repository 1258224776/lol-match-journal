package backend

import (
	"fmt"
	"testing"
	"time"
)

func TestCompactResumeSlots(t *testing.T) {
	if !compactStorage {
		t.Skip("compact mode only")
	}
	s, ctx := passwordIntegrationStore(t)
	user := passwordIntegrationUser(t, s, "synthetic")
	a, e := s.BindAccount(ctx, user.ID, Identity{PlatformID: "HN1", PUUID: "resume-" + user.ID})
	if e != nil {
		t.Fatal(e)
	}
	u := databaseFixture(fmt.Sprint(time.Now().UnixNano()), 2400, "16.23.1")
	u.CollectorPUUID = a.PUUID
	u.Participants[0].PUUID = a.PUUID
	u.Participants[0].Augments = nil
	u.Participants[1].Augments = []Augment{}
	partial := u
	partial.Participants = append([]Participant(nil), u.Participants[:2]...)
	if r, e := s.Ingest(ctx, user.ID, a.ID, partial); e != nil || r.Added != 2 {
		t.Fatal(r, e)
	}
	u.Participants[0].Augments = []Augment{{Slot: 1, ID: 1001}, {Slot: 3, ID: 1001}, {Slot: 6, ID: 1002}}
	if r, e := s.Ingest(ctx, user.ID, a.ID, u); e != nil || r.Added != 8 {
		t.Fatal(r, e)
	}
	for _, retry := range []MatchUpload{partial, u} {
		if r, e := s.Ingest(ctx, user.ID, a.ID, retry); e != nil || !r.Duplicate {
			t.Fatal(r, e)
		}
	}
	var ok bool
	if e := s.Pool.QueryRow(ctx, `SELECT slots=ARRAY[1001,NULL,1001,NULL,NULL,1002] AND data_complete FROM capacity.participants JOIN capacity.players USING(player_id) WHERE game_id=$1 AND puuid=$2`, u.GameID(), a.PUUID).Scan(&ok); e != nil || !ok {
		t.Fatal(ok, e)
	}
	if e := s.Pool.QueryRow(ctx, `SELECT slots='{}' AND data_complete FROM capacity.participants JOIN capacity.players USING(player_id) WHERE game_id=$1 AND puuid=$2`, u.GameID(), u.Participants[1].PUUID).Scan(&ok); e != nil || !ok {
		t.Fatal(ok, e)
	}
}
