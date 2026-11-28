package haidoudata

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestHistoryWeightedHolders(t *testing.T) {
	p := Provenance{GamePatch: "16.19", Mode: "normal"}
	rows, err := AggregateCommunity(map[string][]CommunityRate{
		"1": {{ID: 1001, Games: 10, Wins: 9, Provenance: p}},
		"2": {{ID: 1001, Games: 90, Wins: 9, Provenance: p}},
	})
	if err != nil || len(rows) != 1 || rows[0].WinRate != 18 || rows[0].Games != 100 || rows[0].Wins != 18 || rows[0].PickRate != nil {
		t.Fatalf("weighted result: %+v %v", rows, err)
	}
	_, err = AggregateCommunity(map[string][]CommunityRate{"1": {{ID: 1001, Games: 10, Wins: 11, Provenance: p}}})
	if err == nil {
		t.Fatal("invalid counts accepted")
	}
	other := p
	other.GamePatch = "16.20"
	_, err = AggregateCommunity(map[string][]CommunityRate{"1": {{ID: 1001, Games: 10, Wins: 5, Provenance: p}}, "2": {{ID: 1001, Games: 10, Wins: 5, Provenance: other}}})
	if err == nil {
		t.Fatal("mixed versions accepted")
	}
}

func TestHistoryPinnedVerifiedAtomicAndIncremental(t *testing.T) {
	files := map[string][]byte{
		"meta.json":          []byte(`{"patch":"16.19","mode":"normal","license":"CC BY-NC 4.0","snapshot_at":"2026-10-08T20:56:19+08:00","window":{"start":"2026-09-23T07:33:39+08:00","end_exclusive":"2026-09-30T15:00:00+08:00"},"matches":{"valid":100}}`),
		"hero_augments.json": []byte(`{"1":{"1001":{"games":10,"wins":9,"win_rate":0.9}},"2":{"1001":{"games":90,"wins":9,"win_rate":0.1}}}`),
		"augments.json":      []byte(`{"1001":{"name":"测试强化","rarity":"gold"}}`),
		"heroes.json":        []byte(`{"1":{"name":"安妮"},"2":{"name":"奥拉夫"}}`),
	}
	d := communityDataset{Patch: "16.19", Mode: "normal", Path: "patches/16.19/normal", Files: map[string]ManifestFile{}}
	for n, b := range files {
		d.Files[n] = ManifestFile{SHA256: hash(b), Size: int64(len(b))}
	}
	// Ignore event rules, pre-hotfix releases and the PBE alias even when they have a higher sequence.
	alias := d
	alias.Path = "patches/16.21-pbe/normal"
	alias.Sequence = 999
	event := d
	event.Mode = "first-prismatic"
	event.Path = "patches/16.19/first-prismatic"
	hotfix := d
	hotfix.Path = "patches/16.19-prehotfix/normal"
	commit := strings.Repeat("a", 40)
	calls := 0
	corrupt := false
	f := testFetcher(t, func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/commits/main" {
			fmt.Fprintf(w, `{"sha":%q}`, commit)
			return
		}
		if r.URL.Path == "/contents/index.json" && r.URL.Query().Get("ref") != commit {
			t.Error("request not pinned")
		}
		if r.URL.Path == "/contents/index.json" {
			json.NewEncoder(w).Encode(map[string]any{"datasets": []communityDataset{alias, event, hotfix, d}})
			return
		}
		name := strings.TrimPrefix(r.URL.Path, "/contents/patches/16.19/normal/")
		if b, ok := files[name]; ok {
			calls++
			if corrupt {
				w.Write([]byte("corrupt"))
			} else {
				w.Write(b)
			}
			return
		}
		http.NotFound(w, r)
	})
	out := t.TempDir()
	idx, err := RefreshHistory(context.Background(), out, f, nil)
	if err != nil {
		t.Fatal(err)
	}
	if len(idx.Snapshots) != 1 || calls != 4 {
		t.Fatalf("selection: %+v requests=%d", idx, calls)
	}
	raw, err := os.ReadFile(filepath.Join(out, filepath.FromSlash(idx.Snapshots[0].File)))
	if err != nil {
		t.Fatal(err)
	}
	var b Bundle
	json.Unmarshal(raw, &b)
	if b.Community.Augments[0].WinRate != 18 || b.Community.Matches != 100 || len(b.Official.Augments) != 0 || b.Catalogue.Augments["1001"].Tier != "gold" {
		t.Fatalf("wrong bundle: %+v", b.Community)
	}
	first := idx.Snapshots[0].SHA256
	idx, err = RefreshHistory(context.Background(), out, f, nil)
	if err != nil || calls != 4 || idx.Snapshots[0].SHA256 != first {
		t.Fatalf("unchanged inputs redownloaded: %v requests=%d", err, calls)
	}
	before, _ := os.ReadFile(filepath.Join(out, "index.json"))
	// A newer remote manifest whose actual bytes fail integrity must leave the entire index intact.
	files["heroes.json"] = []byte(`{"1":{"name":"changed"},"2":{"name":"奥拉夫"}}`)
	d.Files["heroes.json"] = ManifestFile{SHA256: hash(files["heroes.json"]), Size: int64(len(files["heroes.json"]))}
	corrupt = true
	if _, err = RefreshHistory(context.Background(), out, f, nil); err == nil {
		t.Fatal("corrupt input published")
	}
	after, _ := os.ReadFile(filepath.Join(out, "index.json"))
	if string(before) != string(after) {
		t.Fatal("failed refresh replaced index")
	}
}
