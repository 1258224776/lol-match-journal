package haidoudata

import (
	"context"
	"fmt"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"
)

const catalogueBase = "https://game.gtimg.cn/images/lol/act/img/js/"
const databaseBase = "https://mlol.qt.qq.com/go/database/"
const statsBase = "https://mlol.qt.qq.com/go/battle_info/odp_proxy/"
const mayhemMode = "海克斯大乱斗"

type Config struct {
	Fetcher     *Fetcher
	MinPatch    string
	Concurrency int
	HeroIDs     []int // nil fetches every hero in the official ranking.
	AramHex     bool
	Progress    func(string)
}

func DefaultConfig() Config                  { return Config{Fetcher: NewFetcher(), MinPatch: "15.21", Concurrency: 3} }
func query(base string, v url.Values) string { return base + "?" + v.Encode() }
func parallel(ctx context.Context, n, workers int, fn func(context.Context, int) error) error {
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	jobs := make(chan int)
	var wg sync.WaitGroup
	var once sync.Once
	var first error
	for i := 0; i < workers; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for j := range jobs {
				if ctx.Err() != nil {
					continue
				}
				if e := fn(ctx, j); e != nil {
					once.Do(func() { first = e; cancel() })
				}
			}
		}()
	}
	for i := 0; i < n; i++ {
		select {
		case jobs <- i:
		case <-ctx.Done():
			break
		}
	}
	close(jobs)
	wg.Wait()
	if first != nil {
		return first
	}
	return ctx.Err()
}

// BuildBundle downloads a complete candidate. No output files change on failure.
func BuildBundle(ctx context.Context, c Config) (*Bundle, error) {
	if c.Fetcher == nil || c.Concurrency < 1 || c.Concurrency > 8 {
		return nil, fmt.Errorf("invalid fetcher or concurrency (1..8)")
	}
	b := &Bundle{Schema: Schema, GeneratedAt: time.Now().UTC().Format(time.RFC3339), Sources: map[string]Source{}, Warnings: []string{"Tencent does not disclose per-row games, full population coverage or statistical window.", "Hero-augment Tencent rates are pick rates only.", "Current catalogue entries do not establish historical descriptions or exact source game builds."}}
	b.Official = Official{Source: "tencent", ChampionDetails: map[string]ChampionDetail{}}
	var mu sync.Mutex
	get := func(ctx context.Context, key, raw string) ([]byte, Provenance, error) {
		if c.Fetcher.TestBaseURL != "" {
			u, _ := url.Parse(raw)
			raw = c.Fetcher.TestBaseURL + u.RequestURI()
		}
		data, src, e := c.Fetcher.Get(ctx, raw)
		if e != nil {
			return nil, Provenance{}, fmt.Errorf("%s: %w", key, e)
		}
		mu.Lock()
		b.Sources[key] = src
		mu.Unlock()
		return data, Provenance{SourceID: key, Mode: mayhemMode}, nil
	}
	progress := func(s string) {
		if c.Progress != nil {
			c.Progress(s)
		}
	}
	progress("Fetching Tencent catalogue and version directory")
	var versions []Version
	jobs := []func(context.Context) error{
		func(ctx context.Context) error {
			d, p, e := get(ctx, "tencent.catalogue.augments", catalogueBase+"kiwi/kiwi_augments.json")
			if e != nil {
				return e
			}
			b.Catalogue.Augments, e = ParseAugments(d, p)
			return e
		},
		func(ctx context.Context) error {
			d, p, e := get(ctx, "tencent.catalogue.champions", catalogueBase+"heroList/hero_list.js")
			if e != nil {
				return e
			}
			p.Mode = "all"
			b.Catalogue.Champions, e = ParseChampions(d, p)
			return e
		},
		func(ctx context.Context) error {
			d, p, e := get(ctx, "tencent.catalogue.items", catalogueBase+"items/items.js")
			if e != nil {
				return e
			}
			p.Mode = "all"
			b.Catalogue.Items, e = ParseItems(d, p)
			return e
		},
		func(ctx context.Context) error {
			d, _, e := get(ctx, "tencent.versions", databaseBase+"versionlist?zone=lol&from=h5")
			if e != nil {
				return e
			}
			versions, e = ParseVersions(d, c.MinPatch)
			return e
		},
	}
	if e := parallel(ctx, len(jobs), c.Concurrency, func(ctx context.Context, i int) error { return jobs[i](ctx) }); e != nil {
		return nil, e
	}
	d, p, e := get(ctx, "tencent.augment-rates", statsBase+"fuwen_aram_rune_rank_v2?augmentid_level=255")
	if e != nil {
		return nil, e
	}
	b.Official.Augments, b.Official.StatDate, e = ParseAugmentRates(d, p)
	if e != nil {
		return nil, e
	}
	b.GamePatch = InferPatch(versions, b.Official.StatDate)
	b.Official.GamePatch = b.GamePatch
	b.Official.PatchInferred = b.GamePatch != ""
	b.DisplayPatch = b.GamePatch
	// This single mapping was checked against the official 26.23 announcement.
	// No arithmetic mapping is applied to any other version.
	if b.GamePatch == "16.23" {
		b.DisplayPatch = "26.23"
		b.Warnings = append(b.Warnings, "Display patch 26.23 maps to directory/client patch 16.23: https://lol.qq.com/gicp/news/410/37102797.html")
	}
	for i := range b.Official.Augments {
		b.Official.Augments[i].Provenance.GamePatch = b.GamePatch
		b.Official.Augments[i].Provenance.PatchInferred = b.Official.PatchInferred
	}
	d, p, e = get(ctx, "tencent.hero-rates", query(statsBase+"fuwen_aram_hero_rank_v2", url.Values{"dtstatdate": {strings.ReplaceAll(b.Official.StatDate, "-", "")}}))
	if e != nil {
		return nil, e
	}
	p.RequestedStatDate = b.Official.StatDate
	b.Official.Heroes, e = ParseHeroRates(d, p)
	if e != nil {
		return nil, e
	}
	heroIDs := c.HeroIDs
	if len(heroIDs) == 0 {
		for _, h := range b.Official.Heroes {
			heroIDs = append(heroIDs, h.ID)
		}
	} else {
		b.Warnings = append(b.Warnings, "Champion detail coverage explicitly limited by -heroes")
	}
	progress(fmt.Sprintf("Fetching %d champion details and %d patch notes", len(heroIDs), len(versions)))
	if e = parallel(ctx, len(heroIDs), c.Concurrency, func(ctx context.Context, i int) error {
		id := heroIDs[i]
		if id <= 0 {
			return fmt.Errorf("invalid champion ID %d", id)
		}
		key := strconv.Itoa(id)
		d, p, e := get(ctx, "tencent.hero."+key, query(statsBase+"fuwen_hero_rank", url.Values{"championid": {key}}))
		if e != nil {
			return e
		}
		detail, e := ParseChampionDetail(d, id, p)
		if e != nil {
			return fmt.Errorf("champion %d: %w", id, e)
		}
		pr := detail.Provenance
		pr.GamePatch = InferPatch(versions, pr.StatDate)
		pr.PatchInferred = pr.GamePatch != ""
		detail.Provenance = pr
		for i := range detail.Augments {
			detail.Augments[i].Provenance = pr
		}
		for i := range detail.Builds {
			detail.Builds[i].Provenance = pr
		}
		for i := range detail.SkillOrders {
			detail.SkillOrders[i].Provenance = pr
		}
		for i := range detail.Synergies {
			detail.Synergies[i].Provenance = pr
		}
		mu.Lock()
		b.Official.ChampionDetails[key] = detail
		count := len(b.Official.ChampionDetails)
		mu.Unlock()
		if count%30 == 0 {
			progress(fmt.Sprintf("Fetched %d/%d champion details", count, len(heroIDs)))
		}
		return nil
	}); e != nil {
		return nil, e
	}
	b.Patches = make([]Patch, len(versions))
	if e = parallel(ctx, len(versions), c.Concurrency, func(ctx context.Context, i int) error {
		v := versions[i]
		key := "tencent.patch." + v.Patch
		d, p, e := get(ctx, key, query(databaseBase+"versioninfo", url.Values{"key": {v.Key}, "mode": {mayhemMode}}))
		if e != nil {
			return e
		}
		p.GamePatch = v.Patch
		patch, tabs, e := ParseVersionInfo(d, v, p)
		if e != nil {
			return fmt.Errorf("version %s: %w", v.Patch, e)
		}
		for _, tab := range tabs {
			d, pr, e := get(ctx, key+"."+tab.Key, query(databaseBase+"versiondetail", url.Values{"key": {tab.FetchKey}, "mode": {patch.ReturnedMode}}))
			if e != nil {
				return e
			}
			entries, e := ParseVersionDetail(d)
			if e != nil {
				return fmt.Errorf("section %s %s: %w", v.Patch, tab.Key, e)
			}
			pr.GamePatch = v.Patch
			pr.Mode = patch.ReturnedMode
			patch.Sections = append(patch.Sections, PatchSection{Key: tab.Key, Title: tab.Title, Entries: entries, Provenance: pr})
		}
		b.Patches[i] = patch
		return nil
	}); e != nil {
		return nil, e
	}
	if c.AramHex {
		progress("Fetching and verifying AramHex published dataset")
		community, sources, err := FetchAramHex(ctx, c.Fetcher)
		if err != nil {
			return nil, fmt.Errorf("AramHex: %w", err)
		}
		b.Community = community
		for key, source := range sources {
			b.Sources[key] = source
		}
	}
	b.GeneratedAt = time.Now().UTC().Format(time.RFC3339)
	return b, nil
}
