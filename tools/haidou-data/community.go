package haidoudata

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/url"
	"regexp"
	"strconv"
	"time"
)

const communityBase = "https://api.github.com/repos/czgreat/aramhex-data/"

type ManifestFile struct {
	SHA256 string `json:"sha256"`
	Size   int64  `json:"size"`
}
type communityDataset struct {
	Patch      string                  `json:"patch"`
	Mode       string                  `json:"mode"`
	Path       string                  `json:"path"`
	Sequence   int                     `json:"seq"`
	SnapshotAt string                  `json:"snapshot_at"`
	Files      map[string]ManifestFile `json:"files"`
}
type CommunityMeta struct {
	Patch       string   `json:"patch"`
	Mode        string   `json:"mode"`
	License     string   `json:"license"`
	SnapshotAt  string   `json:"snapshot_at"`
	Builds      []string `json:"builds"`
	Regions     []string `json:"regions"`
	Notes       []string `json:"notes"`
	Limitations []string `json:"limitations"`
	Window      struct {
		Start string `json:"start"`
		End   string `json:"end_exclusive"`
	} `json:"window"`
	Components struct {
		Core struct {
			ReusedFrom struct {
				Patch string `json:"patch"`
			} `json:"reused_from"`
			HeroOverrides map[string]struct {
				Patch string `json:"patch"`
			} `json:"hero_overrides"`
		} `json:"core"`
	} `json:"components"`
}

func VerifyFile(data []byte, f ManifestFile) error {
	if !regexp.MustCompile(`^[0-9a-f]{64}$`).MatchString(f.SHA256) || f.Size <= 0 || int64(len(data)) != f.Size || hash(data) != f.SHA256 {
		return errors.New("manifest file hash or size mismatch")
	}
	return nil
}

// FetchVerified accepts bytes only when they match the pinned release manifest.
// The mutable CDN URL is usually cached; the fixed commit URL is the fallback.
// Neither URL can substitute content from another release without failing SHA-256.
func FetchVerified(ctx context.Context, f *Fetcher, cached, pinned string, expected ManifestFile) ([]byte, Source, error) {
	var last error
	for _, raw := range []string{cached, pinned} {
		b, source, e := f.Get(ctx, raw)
		if e == nil {
			e = VerifyFile(b, expected)
		}
		if e == nil {
			return b, source, nil
		}
		last = e
		if ctx.Err() != nil {
			return nil, Source{}, ctx.Err()
		}
	}
	return nil, Source{}, last
}
func counts(games, wins int64) (float64, error) {
	if games <= 0 || wins < 0 || wins > games {
		return 0, errors.New("invalid sample counts")
	}
	return math.Round(float64(wins)/float64(games)*100*1e6) / 1e6, nil
}
func ParseCommunityAugments(data []byte, p Provenance) (map[string][]CommunityRate, error) {
	var in map[string]map[string]struct {
		Games     int64   `json:"games"`
		Wins      int64   `json:"wins"`
		WinRate   float64 `json:"win_rate"`
		LowSample bool    `json:"low_sample"`
	}
	if e := json.Unmarshal(data, &in); e != nil {
		return nil, e
	}
	out := map[string][]CommunityRate{}
	for hero, aa := range in {
		if _, e := positive(hero); e != nil {
			return nil, e
		}
		out[hero] = []CommunityRate{}
		for _, key := range sortedKeys(aa) {
			v := aa[key]
			id, e := positive(key)
			if e != nil {
				return nil, e
			}
			rate, e := counts(v.Games, v.Wins)
			if e != nil {
				return nil, e
			}
			if math.Abs(rate-v.WinRate*100) > 0.001 {
				return nil, errors.New("community win rate disagrees with counts")
			}
			out[hero] = append(out[hero], CommunityRate{ID: id, WinRate: rate, Games: v.Games, Wins: v.Wins, LowSample: v.LowSample, Provenance: p})
		}
	}
	if len(out) == 0 {
		return nil, errors.New("empty community augments")
	}
	return out, nil
}
func ParseCommunityBuilds(data []byte, p Provenance, meta CommunityMeta) (map[string][]Build, error) {
	var in map[string][]struct {
		Games int64       `json:"games"`
		Wins  int64       `json:"wins"`
		Items []string    `json:"items"`
		Pick  json.Number `json:"pick"`
		Win   float64     `json:"win"`
	}
	if e := decode(data, &in); e != nil {
		return nil, e
	}
	out := map[string][]Build{}
	for hero, rows := range in {
		if _, e := positive(hero); e != nil {
			return nil, e
		}
		pr := p
		pr.StatDate = ""
		if meta.Components.Core.ReusedFrom.Patch != "" {
			pr.GamePatch = meta.Components.Core.ReusedFrom.Patch
		}
		if over, ok := meta.Components.Core.HeroOverrides[hero]; ok {
			pr.GamePatch = over.Patch
		}
		for _, r := range rows {
			rate, e := counts(r.Games, r.Wins)
			if e != nil {
				return nil, e
			}
			if math.Abs(rate-r.Win*100) > 0.001 {
				return nil, errors.New("community build rate disagrees with counts")
			}
			pick, e := percent(r.Pick.String(), 1)
			if e != nil {
				return nil, e
			}
			ii := []int{}
			for _, s := range r.Items {
				id, e := positive(s)
				if e != nil {
					return nil, e
				}
				ii = append(ii, id)
			}
			if len(ii) == 0 {
				return nil, errors.New("empty community build")
			}
			games := r.Games
			out[hero] = append(out[hero], Build{Kind: "core", Items: ii, PickRate: pick, WinRate: rate, Games: &games, Provenance: pr})
		}
	}
	return out, nil
}

// FetchAramHex selects the latest normal dataset, pins its published data tag's
// commit, and verifies every consumed file against the index at that commit.
func FetchAramHex(ctx context.Context, f *Fetcher) (*Community, map[string]Source, error) {
	sources := map[string]Source{}
	get := func(key, raw string) ([]byte, error) {
		data, source, e := f.Get(ctx, raw)
		if e != nil {
			return nil, fmt.Errorf("%s (%s): %w", key, raw, e)
		}
		source.License = "CC-BY-NC-4.0"
		sources[key] = source
		return data, nil
	}
	d, e := get("aramhex.index", communityBase+"contents/index.json")
	if e != nil {
		return nil, nil, e
	}
	var index struct {
		Datasets []communityDataset `json:"datasets"`
	}
	if e = json.Unmarshal(d, &index); e != nil {
		return nil, nil, e
	}
	var selected communityDataset
	for _, v := range index.Datasets {
		if v.Mode == "normal" && v.Sequence > selected.Sequence {
			selected = v
		}
	}
	if selected.Sequence <= 0 {
		return nil, nil, errors.New("no normal AramHex dataset")
	}
	d, e = get("aramhex.tags", communityBase+"tags?per_page=100")
	if e != nil {
		return nil, nil, e
	}
	var tags []struct {
		Name   string `json:"name"`
		Commit struct {
			SHA string `json:"sha"`
		} `json:"commit"`
	}
	if e = json.Unmarshal(d, &tags); e != nil {
		return nil, nil, e
	}
	tag := "data-v" + strconv.Itoa(selected.Sequence)
	commit := ""
	for _, v := range tags {
		if v.Name == tag {
			commit = v.Commit.SHA
		}
	}
	if !regexp.MustCompile(`^[0-9a-f]{40}$`).MatchString(commit) {
		return nil, nil, errors.New("dataset published tag not found")
	}
	contents := func(path string) string { return query(communityBase+"contents/"+path, url.Values{"ref": {commit}}) }
	d, e = get("aramhex.pinned-index", contents("index.json"))
	if e != nil {
		return nil, nil, e
	}
	if e = json.Unmarshal(d, &index); e != nil {
		return nil, nil, e
	}
	var pinned communityDataset
	for _, v := range index.Datasets {
		if v.Sequence == selected.Sequence && v.Mode == selected.Mode && v.Patch == selected.Patch {
			pinned = v
		}
	}
	if pinned.Path == "" || !regexp.MustCompile(`^patches/[0-9]+\.[0-9]+/normal$`).MatchString(pinned.Path) {
		return nil, nil, errors.New("invalid pinned dataset path")
	}
	fetchFile := func(name string) ([]byte, error) {
		expected, ok := pinned.Files[name]
		if !ok {
			return nil, fmt.Errorf("manifest missing %s", name)
		}
		if old, ok := selected.Files[name]; !ok || old != expected {
			return nil, fmt.Errorf("mutable index differs from published tag for %s", name)
		}
		data, source, e := FetchVerified(ctx, f, communityBase+"contents/"+pinned.Path+"/"+name, contents(pinned.Path+"/"+name), expected)
		if e != nil {
			return nil, fmt.Errorf("%s: %w", name, e)
		}
		source.License = "CC-BY-NC-4.0"
		sources["aramhex."+name] = source
		return data, nil
	}
	d, e = fetchFile("meta.json")
	if e != nil {
		return nil, nil, e
	}
	var meta CommunityMeta
	if e = json.Unmarshal(d, &meta); e != nil {
		return nil, nil, e
	}
	if meta.Patch != pinned.Patch || meta.Mode != pinned.Mode || meta.License != "CC BY-NC 4.0" {
		return nil, nil, errors.New("community metadata mismatch")
	}
	if _, e = time.Parse(time.RFC3339, meta.SnapshotAt); e != nil {
		return nil, nil, e
	}
	out := &Community{Source: "aramhex", License: "CC-BY-NC-4.0", GamePatch: pinned.Patch, Ruleset: pinned.Mode, SnapshotAt: meta.SnapshotAt, WindowStart: meta.Window.Start, WindowEnd: meta.Window.End, GameBuilds: meta.Builds, Regions: meta.Regions, Notes: append(meta.Notes, meta.Limitations...), SourceURL: "https://github.com/czgreat/aramhex-data", Commit: commit, Tag: tag, Sequence: pinned.Sequence}
	p := Provenance{SourceID: "aramhex.hero_augments.json", GamePatch: meta.Patch, Mode: meta.Mode}
	d, e = fetchFile("hero_augments.json")
	if e != nil {
		return nil, nil, e
	}
	out.ChampionAugments, e = ParseCommunityAugments(d, p)
	if e != nil {
		return nil, nil, e
	}
	d, e = fetchFile("core_builds.json")
	if e != nil {
		return nil, nil, e
	}
	p.SourceID = "aramhex.core_builds.json"
	out.Builds, e = ParseCommunityBuilds(d, p, meta)
	if e != nil {
		return nil, nil, e
	}
	return out, sources, nil
}
