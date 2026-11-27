package gameclient

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
	"time"

	"lol.local/arena/internal/backend"
)

// This opt-in test reads user-provided private fixtures in place. Its output
// contains aggregate counts only; identities and source payloads stay in memory.
func TestPrivateHistoryCompatibility(t *testing.T) {
	directory := os.Getenv("LOL_PRIVATE_FIXTURE_DIR")
	if directory == "" {
		t.Skip("set LOL_PRIVATE_FIXTURE_DIR to verify private samples locally")
	}
	files, err := filepath.Glob(filepath.Join(directory, "page-*.json"))
	if err != nil || len(files) == 0 {
		t.Fatal("private page files unavailable")
	}
	var common map[string]bool
	for _, path := range files {
		raw, err := os.ReadFile(path)
		if err != nil {
			t.Fatal("cannot read private page")
		}
		root, err := decodeObject(raw)
		if err != nil {
			t.Fatal("private page is not valid source JSON")
		}
		rows, ok := root["games"].([]any)
		if !ok {
			t.Fatal("private page has no games array")
		}
		for _, row := range rows {
			entry, ok := row.(map[string]any)
			if !ok {
				t.Fatal("private entry has unknown structure")
			}
			game, ok := entry["json"].(map[string]any)
			if !ok {
				t.Fatal("private entry has no game object")
			}
			if id, ok := game["gameId"].(json.Number); ok && id.String() == "0" {
				continue
			}
			players, ok := game["participants"].([]any)
			if !ok {
				t.Fatal("private game has no participants")
			}
			present := map[string]bool{}
			for _, value := range players {
				p, ok := value.(map[string]any)
				if !ok {
					t.Fatal("private participant has unknown structure")
				}
				owner, ok := p["puuid"].(string)
				if !ok || owner == "" {
					t.Fatal("private participant has missing identity")
				}
				present[owner] = true
			}
			if common == nil {
				common = present
			} else {
				for owner := range common {
					if !present[owner] {
						delete(common, owner)
					}
				}
			}
		}
	}
	if len(common) != 1 {
		t.Fatal("private pages do not identify exactly one common account")
	}
	identity := backend.Identity{PlatformID: "HN1"}
	for owner := range common {
		identity.PUUID = owner
	}
	total, rawCount, participants, emptyPages, knownEmptyAugments := 0, 0, 0, 0, 0
	versions, unique := map[string]bool{}, map[string]bool{}
	missing := map[string]int{"win": 0, "kills": 0, "deaths": 0, "assists": 0, "damage": 0, "damage_taken": 0, "gold": 0, "healing": 0, "items": 0, "augments": 0}
	var earliest, latest time.Time
	maxParticipantBytes, maxMatchBytes, missingParticipation := 0, 0, 0
	ignoredPlayer := map[string]bool{"puuid": true, "summonerId": true, "PlayerBehavior": true, "eligibleForProgression": true, "causedGameEndFromIGNBSurrender": true, "gameEndedInIGNBSurrender": true, "teamIGNBSurrendered": true, "wasPremadeWithIGNBGameEndCauser": true, "wasPremadeWithSevereTransgressor": true, "wasSevereTransgressor": true}
	for pageNumber, path := range files {
		raw, err := os.ReadFile(path)
		if err != nil {
			t.Fatal("cannot read private page")
		}
		page, err := DecodePage(raw, identity, 2400)
		if err != nil {
			t.Fatalf("private page %d rejected: %v", pageNumber, err)
		}
		rawCount += page.RawCount
		if page.RawCount == 0 {
			emptyPages++
		}
		source, _ := decodeObject(raw)
		sourceGames := map[string]map[string]any{}
		for _, entry := range source["games"].([]any) {
			game := entry.(map[string]any)["json"].(map[string]any)
			id := game["gameId"].(json.Number).String()
			sourceGames[id] = game
		}
		for _, game := range page.Games {
			if err := game.Normalize(); err != nil {
				t.Fatal("private game failed normalization")
			}
			total++
			if game.DetailVersion != backend.SettlementDetailVersion || game.Details == nil {
				t.Fatal("private game settlement projection missing")
			}
			encoded, _ := json.Marshal(game)
			if len(encoded) > maxMatchBytes {
				maxMatchBytes = len(encoded)
			}
			original := sourceGames[game.RawGameID]
			for key, value := range original {
				if key == "participants" || key == "gameId" || key == "tournamentCode" {
					continue
				}
				left, _ := json.Marshal(value)
				right, _ := json.Marshal(game.Details[key])
				if !bytes.Equal(left, right) {
					t.Fatalf("private match field lost or changed: %s", key)
				}
			}
			sourcePlayers := map[string]map[string]any{}
			for _, value := range original["participants"].([]any) {
				p := value.(map[string]any)
				sourcePlayers[p["puuid"].(string)] = p
			}
			unique[game.GameID()] = true
			versions[game.GameVersionRaw] = true
			if earliest.IsZero() || game.StartedAt.Before(earliest) {
				earliest = game.StartedAt
			}
			if latest.IsZero() || game.StartedAt.After(latest) {
				latest = game.StartedAt
			}
			for _, p := range game.Participants {
				participants++
				if p.DetailVersion != backend.SettlementDetailVersion || p.Details == nil {
					t.Fatal("private participant settlement projection missing")
				}
				encoded, _ := json.Marshal(p.Details)
				if len(encoded) > maxParticipantBytes {
					maxParticipantBytes = len(encoded)
				}
				for key, value := range sourcePlayers[p.PUUID] {
					if ignoredPlayer[key] {
						if _, present := p.Details[key]; present {
							t.Fatal("excluded private source field retained")
						}
						continue
					}
					left, _ := json.Marshal(value)
					right, _ := json.Marshal(p.Details[key])
					if !bytes.Equal(left, right) {
						t.Fatalf("private participant field lost or changed: %s", key)
					}
				}
				challenges, _ := p.Details["challenges"].(map[string]any)
				if challenges["killParticipation"] == nil {
					missingParticipation++
				}
				if p.Win == nil {
					missing["win"]++
				}
				for key, value := range map[string]*int{"kills": p.Kills, "deaths": p.Deaths, "assists": p.Assists, "damage": p.Damage, "damage_taken": p.DamageTaken, "gold": p.Gold, "healing": p.Healing} {
					if value == nil {
						missing[key]++
					}
				}
				if p.Items == nil {
					missing["items"]++
				}
				if p.Augments == nil {
					missing["augments"]++
				} else if len(p.Augments) == 0 {
					knownEmptyAugments++
				}
			}
		}
	}
	t.Logf("pages=%d empty_pages=%d raw_rows=%d decoded_games=%d unique_games=%d participants=%d raw_versions=%d", len(files), emptyPages, rawCount, total, len(unique), participants, len(versions))
	zone := time.FixedZone("Asia/Shanghai", 8*60*60)
	t.Logf("earliest_shanghai=%s latest_shanghai=%s", earliest.In(zone).Format(time.RFC3339), latest.In(zone).Format(time.RFC3339))
	t.Logf("missing=%v known_empty_augments=%d", missing, knownEmptyAugments)
	t.Logf("details_preserved=true max_participant_details_bytes=%d max_match_upload_bytes=%d missing_kill_participation=%d", maxParticipantBytes, maxMatchBytes, missingParticipation)
}
