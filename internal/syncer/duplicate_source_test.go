package syncer

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"reflect"
	"sync"
	"testing"

	"lol.local/arena/internal/backend"
	"lol.local/arena/internal/gameclient"
)

// Decode source pages, serialize real upload payloads and normalize them again
// before acknowledging. This exercises the client/server validation boundary
// while keeping all identities, source rows and cloud storage synthetic.
type duplicateSourceCloud struct {
	resumeCloud
	writes          map[string]int
	batches, diffs  int
	repeatedGameID  string
	repeatedSlots   []backend.Augment
	completionCodes []string
}

func (c *duplicateSourceCloud) Diff(ctx context.Context, ids []string) ([]backend.DiffItem, error) {
	c.diffs++
	return c.resumeCloud.Diff(ctx, ids)
}

func (c *duplicateSourceCloud) Batch(ctx context.Context, matches []backend.MatchUpload) ([]BatchItem, error) {
	c.batches++
	if len(matches) < 1 || len(matches) > 10 {
		return nil, fmt.Errorf("unbounded batch: %d", len(matches))
	}
	raw, err := json.Marshal(matches)
	if err != nil {
		return nil, err
	}
	var uploaded []backend.MatchUpload
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.UseNumber()
	if err = decoder.Decode(&uploaded); err != nil {
		return nil, err
	}
	for i := range uploaded {
		if err = uploaded[i].Normalize(); err != nil {
			return nil, fmt.Errorf("wire normalization: %w", err)
		}
		id := uploaded[i].RawGameID
		c.writes[id]++
		if c.writes[id] != 1 {
			return nil, fmt.Errorf("game retransmitted: %s", id)
		}
		if id == c.repeatedGameID {
			for _, p := range uploaded[i].Participants {
				if p.PUUID == uploaded[i].CollectorPUUID {
					c.repeatedSlots = append([]backend.Augment(nil), p.Augments...)
				}
			}
		}
	}
	return c.resumeCloud.Batch(ctx, uploaded)
}

func (c *duplicateSourceCloud) Complete(_ context.Context, reason string) error {
	c.completionCodes = append(c.completionCodes, reason)
	return nil
}

func TestDecodedRepeatedAugmentSourceCompletes987AndResumesWithoutUpload(t *testing.T) {
	const total, pageSize, failurePage, failureRow = 987, 200, 800, 125
	identity := backend.Identity{PlatformID: "HN1", PUUID: "duplicate-source-owner"}
	ids := resumeGames(50000, total)
	want := []backend.Augment{{Slot: 1, ID: 1234}, {Slot: 3, ID: 5678}, {Slot: 6, ID: 1234}}
	rows := make([]json.RawMessage, total)
	for i, id := range ids {
		participants := make([]map[string]any, 10)
		for n := range participants {
			p := map[string]any{"puuid": fmt.Sprint("duplicate-source-peer-", n), "championId": n + 1, "win": n < 5, "kills": 3, "deaths": 2, "assists": 5, "totalDamageDealtToChampions": 12000, "totalDamageTaken": 9000, "goldEarned": 8000, "totalHeal": 500, "teamId": 100 + 100*(n/5)}
			if n == 0 {
				p["puuid"] = identity.PUUID
			}
			for slot := 0; slot < 7; slot++ {
				p[fmt.Sprint("item", slot)] = 0
			}
			for slot := 1; slot <= 6; slot++ {
				p[fmt.Sprint("playerAugment", slot)] = 0
			}
			if i == failurePage+failureRow && n == 0 {
				for _, augment := range want {
					p[fmt.Sprint("playerAugment", augment.Slot)] = augment.ID
				}
			}
			participants[n] = p
		}
		game := map[string]any{"gameId": json.Number(id.RawGameID), "gameCreation": int64(1767225600123), "gameDuration": 900, "queueId": 2400, "gameMode": "KIWI", "mapId": 12, "gameType": "MATCHED_GAME", "gameVersion": "16.1.123.456", "platformId": identity.PlatformID, "participants": participants}
		var err error
		rows[i], err = json.Marshal(map[string]any{"json": game})
		if err != nil {
			t.Fatal(err)
		}
	}
	var mu sync.Mutex
	var requests [][2]int
	fetch := func(_ context.Context, start, count int) ([]backend.MatchUpload, int, error) {
		mu.Lock()
		requests = append(requests, [2]int{start, count})
		mu.Unlock()
		selected := []json.RawMessage{}
		if start < len(rows) {
			selected = rows[start:min(start+count, len(rows))]
		}
		raw, err := json.Marshal(map[string]any{"games": selected})
		if err != nil {
			return nil, 0, err
		}
		page, err := gameclient.DecodePage(raw, identity, 2400)
		if err != nil {
			return nil, 0, err
		}
		return page.Games, page.RawCount, nil
	}
	store := resumeStore(t, t.TempDir(), "https://site.test", "duplicate-source-account", identity.PUUID)
	cloud := &duplicateSourceCloud{resumeCloud: resumeCloud{saved: map[string]bool{}}, writes: map[string]int{}, repeatedGameID: ids[failurePage+failureRow].RawGameID}
	options := Options{MaxPages: 5000, PageSize: pageSize, Prefetch: true, Resume: store}
	first, err := Run(context.Background(), cloud, fetch, resumeGuard, options)
	if err != nil || first.Stored != total || first.Scanned != total || first.Skipped != 0 || first.StopReason != "empty_page" || first.Pages != 7 {
		t.Fatalf("full decoded source import: %+v, %v", first, err)
	}
	if len(cloud.saved) != total || len(cloud.writes) != total || cloud.batches != 99 || cloud.diffs != 5 {
		t.Fatal("missing, duplicated or unbounded cloud work", len(cloud.saved), len(cloud.writes), cloud.batches, cloud.diffs)
	}
	for _, id := range ids {
		if !cloud.saved[id.RawGameID] || cloud.writes[id.RawGameID] != 1 {
			t.Fatal("source game missing or duplicated")
		}
	}
	if !reflect.DeepEqual(cloud.repeatedSlots, want) {
		t.Fatal("source slots changed across decode/upload/ack", cloud.repeatedSlots)
	}
	wantRequests := [][2]int{{0, 200}, {200, 200}, {400, 200}, {600, 200}, {800, 200}, {987, 200}, {987, 1}}
	if !reflect.DeepEqual(requests, wantRequests) {
		t.Fatal("source offsets changed", requests)
	}
	checkpoint, err := store.Load()
	if err != nil || checkpoint == nil || !checkpoint.Complete || checkpoint.NextOffset != total || checkpoint.AnchorOffset != 800 || checkpoint.AnchorCount != 187 || checkpoint.HeadID != ids[0].RawGameID {
		t.Fatal("completed checkpoint does not cover the full source", checkpoint, err)
	}
	beforeBatches, beforeDiffs := cloud.batches, cloud.diffs
	requests = nil
	second, err := Run(context.Background(), cloud, fetch, resumeGuard, options)
	if err != nil || second.StopReason != "caught_up" || second.Pages != 1 || second.Scanned != 20 || second.Skipped != 20 || second.Stored != 0 {
		t.Fatal("completed history should only check the recent prefix", second, err)
	}
	if cloud.batches != beforeBatches || cloud.diffs-beforeDiffs != 1 || len(cloud.saved) != total || !reflect.DeepEqual(requests, [][2]int{{0, 20}}) {
		t.Fatal("incremental import re-uploaded history", requests, cloud.batches, cloud.diffs)
	}
	if !reflect.DeepEqual(cloud.completionCodes, []string{"empty_page", "caught_up"}) {
		t.Fatal("completion was not acknowledged", cloud.completionCodes)
	}
	checkpoint, err = store.Load()
	if err != nil || checkpoint == nil || !checkpoint.Complete || checkpoint.NextOffset != total {
		t.Fatal("incremental check lost complete history", checkpoint, err)
	}
	t.Log("987 decoded source rows, repeated ID at page 800 row 125, 99 wire-validated upload batches, all slots preserved; second run: one 20-row page, zero uploads")
}
