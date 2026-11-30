package backend

import (
	"encoding/json"
	"errors"
	"fmt"
	"testing"
)

func TestChampionHistoryDatabaseScopes(t *testing.T) {
	s, ctx := passwordIntegrationStore(t)
	u := passwordIntegrationUser(t, s, "test-only")
	a, err := s.BindAccount(ctx, u.ID, Identity{PlatformID: "HN8", PUUID: "champion-history-owner"})
	if err != nil {
		t.Fatal(err)
	}
	b, err := s.BindAccount(ctx, u.ID, Identity{PlatformID: "HN8", PUUID: "champion-history-other"})
	if err != nil {
		t.Fatal(err)
	}
	// Equal timestamps exercise the game_id tie-breaker. More than 20 champions
	// verifies that ranking counts do not depend on the dashboard's first page.
	for i := 0; i < 31; i++ {
		owner := a
		version, queue, champion := "16.23.1", 2400, i+1
		if i < 3 || i >= 28 {
			champion = 136
		}
		if i == 30 {
			version = "16.22.1"
		}
		if i == 25 {
			version, champion = "15.24.1", 136
		}
		if i == 26 {
			queue, champion = 450, 136
		}
		if i == 27 {
			owner, champion = b, 136
		}
		m := databaseFixture(fmt.Sprint(919100+i), queue, version)
		m.PlatformID, m.CollectorPUUID, m.Participants[0].PUUID = owner.PlatformID, owner.PUUID, owner.PUUID
		m.Participants[0].ChampionID = champion
		won := i != 0 && i != 30
		m.Participants[0].Win = &won
		if _, err = s.Ingest(ctx, u.ID, owner.ID, m); err != nil {
			t.Fatal(i, err)
		}
	}
	f := MatchFilter{UserID: u.ID, AccountID: a.ID, QueueID: 2400, Patch: "16.*", Limit: 1, ChampionID: 136}
	page, err := s.ListMatches(ctx, f)
	if err != nil || len(page.Items) != 1 || page.Next == "" {
		t.Fatal("first page", err, page)
	}
	seen := map[string]bool{}
	for {
		for _, raw := range page.Items {
			var m struct {
				ID       string `json:"game_id"`
				Champion int    `json:"champion_id"`
				Patch    string `json:"patch"`
			}
			if err = json.Unmarshal(raw, &m); err != nil {
				t.Fatal(err)
			}
			if m.Champion != 136 || (m.Patch != "16.23" && m.Patch != "16.22") || seen[m.ID] {
				t.Fatal("scope or pagination", m)
			}
			seen[m.ID] = true
		}
		if page.Next == "" {
			break
		}
		for _, wrong := range []MatchFilter{
			{UserID: u.ID, AccountID: a.ID, QueueID: 2400, Patch: "16.*", Limit: 1, ChampionID: 14},
			{UserID: u.ID, AccountID: a.ID, QueueID: 2400, Patch: "16.*", Limit: 1},
			{UserID: u.ID, AccountID: b.ID, QueueID: 2400, Patch: "16.*", Limit: 1, ChampionID: 136},
			{UserID: u.ID, AccountID: a.ID, QueueID: 2400, Patch: "15.*", Limit: 1, ChampionID: 136},
		} {
			wrong.Cursor = page.Next
			if _, err = s.ListMatches(ctx, wrong); !errors.Is(err, ErrInvalid) {
				t.Fatal("cursor leaked scope", wrong, err)
			}
		}
		f.Cursor = page.Next
		page, err = s.ListMatches(ctx, f)
		if err != nil {
			t.Fatal(err)
		}
		if len(seen) > 6 {
			t.Fatal("cursor loop")
		}
	}
	if len(seen) != 6 {
		t.Fatal("expected 6 champion games", len(seen))
	}
	f.Cursor, f.ChampionID = "", 0
	raw, err := s.Profile(ctx, f)
	if err != nil {
		t.Fatal(err)
	}
	var profile struct {
		Games     int `json:"games"`
		Champions []struct {
			Champion int `json:"champion_id"`
			Games    int `json:"games"`
			Wins     int `json:"wins"`
			Decided  int `json:"decided_games"`
		} `json:"champions"`
	}
	if err = json.Unmarshal(raw, &profile); err != nil {
		t.Fatal(err)
	}
	total := 0
	for _, c := range profile.Champions {
		total += c.Games
	}
	if profile.Games != 28 || total != 28 || len(profile.Champions) != 23 || profile.Champions[0].Champion != 136 || profile.Champions[0].Games != 6 || profile.Champions[0].Wins != 4 || profile.Champions[0].Decided != 6 {
		t.Fatal("full ranking", string(raw))
	}
	patchFilter := f
	patchFilter.Patch = "16.23"
	raw, err = s.Profile(ctx, patchFilter)
	if err != nil {
		t.Fatal(err)
	}
	if err = json.Unmarshal(raw, &profile); err != nil {
		t.Fatal(err)
	}
	if len(profile.Champions) != 23 || profile.Champions[0].Champion != 136 || profile.Champions[0].Games != 5 || profile.Champions[0].Decided != 5 || profile.Champions[0].Wins != 4 {
		t.Fatal("champion crossed six-game threshold outside selected patch", string(raw))
	}
	f.ChampionID = 99999
	page, err = s.ListMatches(ctx, f)
	if err != nil || len(page.Items) != 0 || page.Next != "" {
		t.Fatal("unplayed champion", err, page)
	}
	f.UserID = "other-user"
	if _, err = s.ListMatches(ctx, f); !errors.Is(err, ErrNotFound) {
		t.Fatal("ownership", err)
	}
}
