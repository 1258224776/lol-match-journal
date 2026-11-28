package haidoudata

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
)

const HistorySchema = "haidou-data-history/v1"

type HistorySnapshot struct {
	Snapshot
	InputSHA256 string `json:"input_sha256"`
	Ruleset     string `json:"ruleset"`
}
type HistoryIndex struct {
	Schema      string            `json:"schema"`
	GeneratedAt string            `json:"generated_at"`
	Snapshots   []HistorySnapshot `json:"snapshots"`
}

// AggregateCommunity weights by end-of-game holders, not by hero win percentages.
// One player can hold several augments; this denominator is not a match count.
func AggregateCommunity(heroes map[string][]CommunityRate) ([]CommunityRate, error) {
	totals := map[int]CommunityRate{}
	var scope *Provenance
	for _, rows := range heroes {
		seen := map[int]bool{}
		for _, r := range rows {
			if r.ID <= 0 || seen[r.ID] {
				return nil, errors.New("invalid or duplicate augment")
			}
			seen[r.ID] = true
			if _, err := counts(r.Games, r.Wins); err != nil {
				return nil, err
			}
			if scope == nil {
				p := r.Provenance
				scope = &p
			}
			if r.Provenance.GamePatch != scope.GamePatch || r.Provenance.Mode != scope.Mode {
				return nil, errors.New("mixed community scope")
			}
			t := totals[r.ID]
			if r.Games > math.MaxInt64-t.Games || r.Wins > math.MaxInt64-t.Wins {
				return nil, errors.New("count overflow")
			}
			t.ID = r.ID
			t.Games += r.Games
			t.Wins += r.Wins
			t.Provenance = r.Provenance
			totals[r.ID] = t
		}
	}
	out := make([]CommunityRate, 0, len(totals))
	for _, r := range totals {
		r.WinRate, _ = counts(r.Games, r.Wins)
		r.LowSample = r.Games < 100
		out = append(out, r)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	if len(out) == 0 {
		return nil, errors.New("empty community totals")
	}
	return out, nil
}

var historyFiles = []string{"meta.json", "hero_augments.json", "augments.json", "heroes.json"}
var historyPatch = regexp.MustCompile(`^[0-9]{1,2}\.[0-9]{1,2}$`)
var historyHash = regexp.MustCompile(`^[a-f0-9]{64}$`)

// RefreshHistory uses its own index, so the current Tencent updater cannot erase
// community history. Every release is pinned and verified before the index moves.
// Unchanged datasets reuse immutable snapshots; missing upstream versions survive.
func RefreshHistory(ctx context.Context, out string, f *Fetcher, progress func(string)) (*HistoryIndex, error) {
	if err := os.MkdirAll(out, 0755); err != nil {
		return nil, err
	}
	lock := filepath.Join(out, ".update.lock")
	lf, err := os.OpenFile(lock, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return nil, fmt.Errorf("history lock: %w", err)
	}
	fmt.Fprintln(lf, os.Getpid())
	lf.Close()
	defer os.Remove(lock)
	old := HistoryIndex{Schema: HistorySchema}
	if raw, e := os.ReadFile(filepath.Join(out, "index.json")); e == nil {
		if e = json.Unmarshal(raw, &old); e != nil || old.Schema != HistorySchema {
			return nil, errors.New("invalid history index")
		}
	} else if !os.IsNotExist(e) {
		return nil, e
	}
	entries := map[string]HistorySnapshot{}
	for _, e := range old.Snapshots {
		if !historyPatch.MatchString(e.GamePatch) || e.Ruleset != "normal" || !historyHash.MatchString(e.SHA256) || e.File != "snapshots/"+e.SHA256+".json" {
			return nil, errors.New("invalid historical snapshot reference")
		}
		entries[e.GamePatch] = e
	}
	base := communityBase
	if f.TestBaseURL != "" {
		base = strings.TrimRight(f.TestBaseURL, "/") + "/"
	}
	raw, _, err := f.Get(ctx, base+"commits/main")
	if err != nil {
		return nil, err
	}
	var head struct {
		SHA string `json:"sha"`
	}
	if err = json.Unmarshal(raw, &head); err != nil {
		return nil, err
	}
	if !regexp.MustCompile(`^[a-f0-9]{40}$`).MatchString(head.SHA) {
		return nil, errors.New("invalid history commit")
	}
	remote := func(path string) string { return query(base+"contents/"+path, url.Values{"ref": {head.SHA}}) }
	raw, indexSource, err := f.Get(ctx, remote("index.json"))
	if err != nil {
		return nil, err
	}
	indexSource.License = "CC-BY-NC-4.0"
	var index struct {
		Datasets []communityDataset `json:"datasets"`
	}
	if err = json.Unmarshal(raw, &index); err != nil {
		return nil, err
	}
	selected := map[string]communityDataset{}
	for _, d := range index.Datasets {
		if d.Mode != "normal" || !historyPatch.MatchString(d.Patch) || d.Path != "patches/"+d.Patch+"/normal" {
			continue
		}
		if _, ok := selected[d.Patch]; ok {
			return nil, errors.New("duplicate canonical history dataset")
		}
		selected[d.Patch] = d
	}
	if len(selected) == 0 {
		return nil, errors.New("no historical normal datasets")
	}
	for _, patch := range sortedKeys(selected) {
		d := selected[patch]
		inputs := map[string]ManifestFile{}
		for _, name := range historyFiles {
			expected, ok := d.Files[name]
			if !ok || !historyHash.MatchString(expected.SHA256) || expected.Size <= 0 {
				return nil, fmt.Errorf("%s missing valid manifest for %s", patch, name)
			}
			inputs[name] = expected
		}
		fingerprint, _ := json.Marshal(inputs)
		inputHash := hash(fingerprint)
		if prev, ok := entries[patch]; ok && prev.InputSHA256 == inputHash {
			if b, e := os.ReadFile(filepath.Join(out, filepath.FromSlash(prev.File))); e == nil && hash(b) == prev.SHA256 {
				if progress != nil {
					progress(patch + " unchanged")
				}
				continue
			}
		}
		if progress != nil {
			progress(patch + " fetching verified historical statistics")
		}
		files := map[string][]byte{}
		sources := map[string]Source{"aramhex.index": indexSource}
		for _, name := range historyFiles {
			if progress != nil {
				progress(patch + " / " + name)
			}
			cachePath := filepath.Join(out, ".cache", inputs[name].SHA256+".json")
			if cached, e := os.ReadFile(cachePath); e == nil && VerifyFile(cached, inputs[name]) == nil {
				info, e := os.Stat(cachePath)
				if e != nil {
					return nil, e
				}
				files[name] = cached
				sources["aramhex."+name] = Source{URL: remote(d.Path + "/" + name), FetchedAt: info.ModTime().UTC().Format(time.RFC3339), SHA256: inputs[name].SHA256, License: "CC-BY-NC-4.0"}
				continue
			}
			cdn := "https://raw.githubusercontent.com/czgreat/aramhex-data/" + head.SHA + "/" + d.Path + "/" + name
			if f.TestBaseURL != "" {
				cdn = remote(d.Path + "/" + name)
			}
			data, source, e := FetchVerified(ctx, f, cdn, remote(d.Path+"/"+name), inputs[name])
			if e != nil {
				return nil, fmt.Errorf("%s %s: %w", patch, name, e)
			}
			files[name] = data
			if e = immutable(cachePath, data); e != nil {
				return nil, e
			}
			source.License = "CC-BY-NC-4.0"
			sources["aramhex."+name] = source
		}
		b, e := buildHistoryBundle(d, head.SHA, files, sources)
		if e != nil {
			return nil, fmt.Errorf("%s: %w", patch, e)
		}
		data, e := json.Marshal(b)
		if e != nil {
			return nil, e
		}
		digest := hash(data)
		file := "snapshots/" + digest + ".json"
		if e = immutable(filepath.Join(out, filepath.FromSlash(file)), data); e != nil {
			return nil, e
		}
		entries[patch] = HistorySnapshot{Snapshot: Snapshot{File: file, SHA256: digest, GeneratedAt: b.GeneratedAt, GamePatch: patch, StatDate: b.Community.SnapshotAt}, InputSHA256: inputHash, Ruleset: "normal"}
	}
	if err = ctx.Err(); err != nil {
		return nil, err
	}
	result := &HistoryIndex{Schema: HistorySchema, GeneratedAt: time.Now().UTC().Format(time.RFC3339), Snapshots: []HistorySnapshot{}}
	for _, e := range entries {
		result.Snapshots = append(result.Snapshots, e)
	}
	sort.Slice(result.Snapshots, func(i, j int) bool {
		return historyPatchNumber(result.Snapshots[i].GamePatch) > historyPatchNumber(result.Snapshots[j].GamePatch)
	})
	raw, err = json.MarshalIndent(result, "", "  ")
	if err != nil {
		return nil, err
	}
	if err = immutable(filepath.Join(out, "indices", hash(raw)+".json"), raw); err != nil {
		return nil, err
	}
	if err = atomicWrite(filepath.Join(out, "index.json"), raw); err != nil {
		return nil, err
	}
	return result, nil
}

func historyPatchNumber(p string) int {
	bits := strings.Split(p, ".")
	a, _ := strconv.Atoi(bits[0])
	b, _ := strconv.Atoi(bits[1])
	return a*100 + b
}

func buildHistoryBundle(d communityDataset, commit string, files map[string][]byte, sources map[string]Source) (*Bundle, error) {
	var meta struct {
		CommunityMeta
		Matches struct {
			Valid int64 `json:"valid"`
		} `json:"matches"`
	}
	if err := json.Unmarshal(files["meta.json"], &meta); err != nil {
		return nil, err
	}
	if meta.Patch != d.Patch || meta.Mode != "normal" || meta.License != "CC BY-NC 4.0" || meta.Matches.Valid <= 0 {
		return nil, errors.New("historical metadata scope mismatch")
	}
	snapshot, err := time.Parse(time.RFC3339, meta.SnapshotAt)
	if err != nil {
		return nil, err
	}
	start, err := time.Parse(time.RFC3339, meta.Window.Start)
	if err != nil {
		return nil, err
	}
	end, err := time.Parse(time.RFC3339, meta.Window.End)
	if err != nil || !end.After(start) || snapshot.Before(end) {
		return nil, errors.New("invalid historical sample window")
	}
	p := Provenance{SourceID: "aramhex.hero_augments.json", GamePatch: d.Patch, Mode: "normal", StatDate: meta.SnapshotAt}
	heroes, err := ParseCommunityAugments(files["hero_augments.json"], p)
	if err != nil {
		return nil, err
	}
	totals, err := AggregateCommunity(heroes)
	if err != nil {
		return nil, err
	}
	var names map[string]struct {
		Name   string `json:"name"`
		Rarity string `json:"rarity"`
	}
	if err = json.Unmarshal(files["augments.json"], &names); err != nil {
		return nil, err
	}
	catalogue := Catalogue{Augments: map[string]Augment{}, Champions: map[string]Champion{}, Items: map[string]Item{}}
	for id, v := range names {
		n, e := positive(id)
		if e != nil || v.Name == "" {
			return nil, errors.New("invalid historical augment name")
		}
		if v.Rarity != "silver" && v.Rarity != "gold" && v.Rarity != "prismatic" {
			return nil, errors.New("unknown historical augment rarity")
		}
		ap := p
		ap.SourceID = "aramhex.augments.json"
		catalogue.Augments[id] = Augment{ID: n, Name: v.Name, Tier: v.Rarity, Mode: "normal", Provenance: ap, DescriptionMissing: true}
	}
	for _, r := range totals {
		if _, ok := catalogue.Augments[strconv.Itoa(r.ID)]; !ok {
			return nil, errors.New("historical augment metadata missing")
		}
	}
	var champions map[string]struct {
		Name  string `json:"name"`
		Title string `json:"title"`
	}
	if err = json.Unmarshal(files["heroes.json"], &champions); err != nil {
		return nil, err
	}
	for id, v := range champions {
		n, e := positive(id)
		if e != nil || v.Name == "" {
			return nil, errors.New("invalid historical champion")
		}
		cp := p
		cp.SourceID = "aramhex.heroes.json"
		catalogue.Champions[id] = Champion{ID: n, Name: v.Name, Title: v.Title, Provenance: cp}
	}
	for id := range heroes {
		if _, ok := catalogue.Champions[id]; !ok {
			return nil, errors.New("historical champion metadata missing")
		}
	}
	c := &Community{Source: "aramhex", License: "CC-BY-NC-4.0", GamePatch: d.Patch, Ruleset: "normal", ChampionAugments: heroes, Augments: totals, Matches: meta.Matches.Valid, SnapshotAt: meta.SnapshotAt, WindowStart: meta.Window.Start, WindowEnd: meta.Window.End, GameBuilds: meta.Builds, Regions: meta.Regions, Notes: append(meta.Notes, meta.Limitations...), SourceURL: "https://github.com/czgreat/aramhex-data", Commit: commit, Sequence: d.Sequence}
	return &Bundle{Schema: Schema, GeneratedAt: time.Now().UTC().Format(time.RFC3339), GamePatch: d.Patch, Catalogue: catalogue, Official: Official{}, Patches: []Patch{}, Community: c, Sources: sources, Warnings: []string{}}, nil
}
