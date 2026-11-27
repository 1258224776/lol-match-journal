package haidoudata

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"sync/atomic"
	"time"
)

type announcementState struct {
	Format                          int
	LastFull                        time.Time
	Reviewed                        time.Time
	SourceDigest                    string
	NewsValidator, VersionValidator validators
	News                            []Notice
	Versions                        []Version
}
type archiveRef struct {
	File, SourceURL string
	Fetched         time.Time
}
type archiveRelease struct {
	ref    archiveRef
	detail NoticeDetail
}

func readOptional(path string, dst any) (bool, error) {
	raw, err := os.ReadFile(path)
	if os.IsNotExist(err) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	return true, json.Unmarshal(raw, dst)
}
func writeJSON(path string, value any) error {
	b, err := json.Marshal(value)
	if err != nil {
		return err
	}
	return atomicWrite(path, b)
}

// A small independent dictionary lets match selectors use the official article
// labels without downloading the news archive. Omit unverified labels.
func writePatchLabels(out string, notices []Notice) error {
	labels := map[string]string{}
	for _, n := range notices {
		if n.ClientPatch != "" && n.DisplayPatch != "" {
			labels[n.ClientPatch] = n.DisplayPatch
		}
	}
	raw, err := json.Marshal(labels)
	if err != nil {
		return err
	}
	path := filepath.Join(out, "patches.json")
	prev, err := os.ReadFile(path)
	if err == nil && bytes.Equal(raw, prev) {
		return nil
	}
	if err != nil && !os.IsNotExist(err) {
		return err
	}
	return atomicWrite(path, raw)
}

func refreshNews(ctx context.Context, f *Fetcher, state *announcementState, full bool) error {
	old := map[string]Notice{}
	for _, n := range state.News {
		old[n.ID] = n
	}
	seen := map[string]bool{}
	for page := 1; ; page++ {
		var validator *validators
		if page == 1 {
			validator = &state.NewsValidator
		}
		raw, err := f.announcementGet(ctx, newsPageURL(page), validator)
		if err != nil {
			return err
		}
		if raw == nil {
			return nil
		}
		rows, total, err := parseNewsPage(raw, page)
		if err != nil {
			return err
		}
		expected := total - (page-1)*newsPageSize
		if expected > newsPageSize {
			expected = newsPageSize
		}
		if len(rows) != expected {
			return fmt.Errorf("page %d returned %d announcements, expected %d", page, len(rows), expected)
		}
		reachedOldest := false
		if len(rows) > 0 {
			_, reachedOldest = old[rows[len(rows)-1].ID]
		}
		for _, n := range rows {
			if seen[n.ID] {
				continue
			}
			seen[n.ID] = true
			old[n.ID] = n
		}
		// Pinned articles repeat at the front. Continue when the last item is
		// new so an outage spanning several pages still catches every release.
		if !full && reachedOldest {
			break
		}
		if page*newsPageSize >= total {
			if full && len(seen) != total {
				return errors.New("official archive changed during pagination; retry")
			}
			break
		}
	}
	state.News = make([]Notice, 0, len(old))
	for _, n := range old {
		state.News = append(state.News, n)
	}
	sort.Slice(state.News, func(i, j int) bool { return state.News[i].ID < state.News[j].ID })
	return nil
}

func fetchArchiveRelease(ctx context.Context, f *Fetcher, out string, v Version, refresh bool) (archiveRelease, error) {
	var r archiveRelease
	p := filepath.Join(out, ".cache", v.Key+".json")
	found, err := readOptional(p, &r.ref)
	if err != nil {
		return r, err
	}
	if found && (!refresh || time.Since(r.ref.Fetched) < 6*time.Hour) {
		if len(r.ref.File) != len("details/")+64+len(".json") || filepath.Dir(filepath.FromSlash(r.ref.File)) != "details" {
			return r, errors.New("invalid cached version path")
		}
		body, err := os.ReadFile(filepath.Join(out, filepath.FromSlash(r.ref.File)))
		if err == nil && "details/"+hash(body)+".json" == r.ref.File {
			if err = json.Unmarshal(body, &r.detail); err != nil {
				return r, err
			}
			return r, nil
		}
	}
	d, source, err := f.versionDetail(ctx, v)
	if err != nil {
		return r, err
	}
	r.detail = d
	b, err := json.Marshal(d)
	if err != nil {
		return r, err
	}
	r.ref = archiveRef{File: "details/" + hash(b) + ".json", SourceURL: source, Fetched: time.Now().UTC()}
	if err = immutable(filepath.Join(out, filepath.FromSlash(r.ref.File)), b); err != nil {
		return r, err
	}
	return r, writeJSON(p, r.ref)
}

// RefreshAnnouncements publishes Tencent's complete news directory plus its older
// structured version archive, independently of the statistics snapshot writer.
func RefreshAnnouncements(ctx context.Context, out string, c Config, forceFull bool) (*AnnouncementIndex, error) {
	if c.Fetcher == nil || c.Concurrency < 1 || c.Concurrency > 8 {
		return nil, errors.New("invalid announcement fetch configuration")
	}
	cache := filepath.Join(out, ".cache")
	if err := os.MkdirAll(cache, 0755); err != nil {
		return nil, err
	}
	lock := filepath.Join(cache, ".lock")
	unlock, err := announcementLock(lock)
	if err != nil {
		return nil, fmt.Errorf("announcement update lock: %w", err)
	}
	defer unlock()
	now := time.Now().UTC()
	var state announcementState
	statePath := filepath.Join(cache, "state.json")
	hasState, err := readOptional(statePath, &state)
	if err != nil {
		return nil, err
	}
	const stateFormat = 2
	full := forceFull || !hasState || state.Format != stateFormat || now.Sub(state.LastFull) > 7*24*time.Hour
	if full {
		state.NewsValidator = validators{}
	}
	if err = refreshNews(ctx, c.Fetcher, &state, full); err != nil {
		return nil, fmt.Errorf("official news list: %w", err)
	}
	if full {
		state.LastFull = now
	}
	raw, err := c.Fetcher.announcementGet(ctx, databaseBase+"versionlist?zone=lol&from=h5", &state.VersionValidator)
	if err != nil {
		return nil, err
	}
	if raw != nil {
		vs, err := readArchiveVersions(raw)
		if err != nil {
			return nil, err
		}
		keys := map[string]bool{}
		for _, v := range vs {
			keys[v.Key] = true
		}
		for _, v := range state.Versions {
			if !keys[v.Key] {
				vs = append(vs, v)
			}
		}
		sort.SliceStable(vs, func(i, j int) bool { return vs[i].ReleasedAt > vs[j].ReleasedAt })
		state.Versions = vs
	}
	if len(state.Versions) == 0 || len(state.News) == 0 {
		return nil, errors.New("empty announcement sources")
	}
	catalog, err := json.Marshal(struct {
		News     []Notice
		Versions []Version
	}{state.News, state.Versions})
	if err != nil {
		return nil, err
	}
	digest := hash(catalog)
	var previous AnnouncementIndex
	indexPath := filepath.Join(out, "index.json")
	hasIndex, err := readOptional(indexPath, &previous)
	if err != nil {
		return nil, err
	}
	if hasIndex && previous.Schema != "haidou-announcements/v1" {
		return nil, errors.New("unsupported existing announcement index")
	}
	if hasIndex && !full && state.SourceDigest == digest && now.Sub(state.Reviewed) < 6*time.Hour {
		previous.CheckedAt = now.Format(time.RFC3339)
		if err = writePatchLabels(out, previous.Notices); err != nil {
			return nil, err
		}
		if err = writeJSON(indexPath, &previous); err != nil {
			return nil, err
		}
		return &previous, writeJSON(statePath, &state)
	}
	if c.Progress != nil {
		c.Progress(fmt.Sprintf("%d official news articles, %d structured releases", len(state.News), len(state.Versions)))
	}
	idx := AnnouncementIndex{Schema: "haidou-announcements/v1", Champions: map[string][]ChampionChange{}}
	news := append([]Notice(nil), state.News...)
	if err = enrichMaintenance(ctx, c, out, news); err != nil {
		return nil, fmt.Errorf("maintenance details: %w", err)
	}
	// Load in small batches so a lightweight host holds only a few historical
	// articles at a time. Champion lookups keep the latest release in each mode.
	var completed atomic.Int32
	latest := map[string]string{}
	for start := 0; start < len(state.Versions); start += c.Concurrency {
		end := start + c.Concurrency
		if end > len(state.Versions) {
			end = len(state.Versions)
		}
		batch := make([]archiveRelease, end-start)
		err = parallel(ctx, len(batch), c.Concurrency, func(ctx context.Context, i int) error {
			v := state.Versions[start+i]
			r, err := fetchArchiveRelease(ctx, c.Fetcher, out, v, forceFull || start+i == 0)
			if err != nil {
				return fmt.Errorf("official release %s: %w", v.Patch, err)
			}
			batch[i] = r
			if count := completed.Add(1); count%25 == 0 && c.Progress != nil {
				c.Progress(fmt.Sprintf("Processed %d/%d releases", count, len(state.Versions)))
			}
			return nil
		})
		if err != nil {
			return nil, err
		}
		for i, r := range batch {
			v := state.Versions[start+i]
			n := Notice{Title: v.Title, PublishedAt: v.ReleasedAt, SourceURL: r.ref.SourceURL, Kind: "patch"}
			if pos := matchingNotice(v, news); pos >= 0 {
				n = news[pos]
				news[pos].Kind = ""
			}
			n.ID = r.detail.ID
			n.ClientPatch = v.Patch
			n.VersionKey = v.Key
			n.DetailFile = r.ref.File
			n.ReleasedAt = v.ReleasedAt
			idx.Notices = append(idx.Notices, n)
			for _, s := range r.detail.Sections {
				for _, e := range s.Entries {
					if e.ChampionID == "" {
						continue
					}
					key := e.ChampionID + "/" + s.Mode
					if prev := latest[key]; prev != "" && prev != n.ID {
						continue
					}
					latest[key] = n.ID
					idx.Champions[e.ChampionID] = append(idx.Champions[e.ChampionID], ChampionChange{NoticeID: n.ID, Mode: s.Mode, Title: e.Title, Text: e.Text})
				}
			}
		}
	}
	for _, n := range news {
		if n.Kind != "" {
			idx.Notices = append(idx.Notices, n)
		}
	}
	sort.Slice(idx.Notices, func(i, j int) bool {
		a, b := idx.Notices[i], idx.Notices[j]
		if a.PublishedAt == b.PublishedAt {
			return a.ID < b.ID
		}
		return a.PublishedAt > b.PublishedAt
	})
	prevCheck, prevUpdate := previous.CheckedAt, previous.UpdatedAt
	previous.CheckedAt = ""
	previous.UpdatedAt = ""
	before, err := json.Marshal(previous)
	if err != nil {
		return nil, err
	}
	after, err := json.Marshal(idx)
	if err != nil {
		return nil, err
	}
	idx.CheckedAt = time.Now().UTC().Format(time.RFC3339)
	idx.UpdatedAt = idx.CheckedAt
	if prevCheck != "" && hash(before) == hash(after) {
		idx.UpdatedAt = prevUpdate
	}
	if err = ctx.Err(); err != nil {
		return nil, err
	}
	if err = writePatchLabels(out, idx.Notices); err != nil {
		return nil, err
	}
	if err = writeJSON(indexPath, &idx); err != nil {
		return nil, err
	}
	state.SourceDigest = digest
	state.Reviewed = now
	state.Format = stateFormat
	if err = writeJSON(statePath, &state); err != nil {
		return nil, err
	}
	return &idx, nil
}
