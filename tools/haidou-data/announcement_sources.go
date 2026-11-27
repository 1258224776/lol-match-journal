package haidoudata

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
)

const newsAPI = "https://apps.game.qq.com/cmc/zmMcnTargetContentList"
const newsPageSize = 100

type Notice struct {
	ID           string `json:"id"`
	NewsID       string `json:"news_id,omitempty"`
	Title        string `json:"title"`
	PublishedAt  string `json:"published_at"`
	Kind         string `json:"kind"`
	SourceURL    string `json:"source_url"`
	Summary      string `json:"summary,omitempty"`
	DisplayPatch string `json:"display_patch,omitempty"`
	ClientPatch  string `json:"client_patch,omitempty"`
	VersionKey   string `json:"version_key,omitempty"`
	ReleasedAt   string `json:"released_at,omitempty"`
	DetailFile   string `json:"detail_file,omitempty"`
}
type NoticeEntry struct {
	ID         string `json:"id,omitempty"`
	ChampionID string `json:"champion_id,omitempty"`
	Title      string `json:"title"`
	Text       string `json:"text"`
}
type NoticeSection struct {
	Title   string        `json:"title"`
	Mode    string        `json:"mode"`
	Entries []NoticeEntry `json:"entries"`
}
type NoticeDetail struct {
	ID       string          `json:"id"`
	Sections []NoticeSection `json:"sections"`
}
type ChampionChange struct {
	NoticeID string `json:"notice_id"`
	Mode     string `json:"mode"`
	Title    string `json:"title"`
	Text     string `json:"text"`
}
type AnnouncementIndex struct {
	Schema    string                      `json:"schema"`
	CheckedAt string                      `json:"checked_at"`
	UpdatedAt string                      `json:"updated_at"`
	Notices   []Notice                    `json:"notices"`
	Champions map[string][]ChampionChange `json:"champions"`
}

var newsPatch = regexp.MustCompile(`(?i)([0-9]{1,2}\.[0-9]{1,2}[a-c]?(?:\s*[&＆和]\s*[0-9]{1,2}\.[0-9]{1,2})?)\s*版本\s*(?:公告|更新|不停机|内平衡|平衡)`)
var maintenance = regexp.MustCompile(`停机|维护|临时停用|维护结束|开服|停服|故障|临时关闭|暂时关闭|暂时下线|紧急修复|不停服`)
var decimalID = regexp.MustCompile(`^[0-9]{1,20}$`)
var versionKey = regexp.MustCompile(`^[A-Za-z0-9_-]{1,80}$`)

func officialArticle(raw, id string) string {
	if strings.HasPrefix(raw, "//") {
		raw = "https:" + raw
	}
	u, err := url.Parse(raw)
	if err == nil && u.User == nil && u.Port() == "" && (u.Scheme == "http" || u.Scheme == "https") && (u.Host == "lol.qq.com" || u.Host == "101.qq.com" || u.Host == "mlol.qt.qq.com") {
		u.Scheme = "https"
		return u.String()
	}
	return "https://lol.qq.com/news/detail.shtml?docid=" + id
}

func parseNewsPage(raw []byte, page int) ([]Notice, int, error) {
	var v struct {
		Status int `json:"status"`
		Data   struct {
			Page  int `json:"resultPage"`
			Total int `json:"resultTotal"`
			Rows  []struct {
				ID       string `json:"iDocID"`
				Title    string `json:"sTitle"`
				Date     string `json:"sIdxTime"`
				Redirect string `json:"sRedirectURL"`
				Summary  string `json:"sDesc"`
			} `json:"result"`
		} `json:"data"`
	}
	if err := json.Unmarshal(raw, &v); err != nil {
		return nil, 0, err
	}
	if v.Status != 1 || v.Data.Page != page || v.Data.Total <= 0 || v.Data.Rows == nil || len(v.Data.Rows) > newsPageSize {
		return nil, 0, fmt.Errorf("invalid Tencent announcements page %d", page)
	}
	rows := make([]Notice, 0, len(v.Data.Rows))
	for _, r := range v.Data.Rows {
		title := PlainText(r.Title)
		at, err := time.ParseInLocation("2006-01-02 15:04:05", r.Date, time.FixedZone("CST", 8*3600))
		if err != nil || title == "" || !decimalID.MatchString(r.ID) {
			return nil, 0, fmt.Errorf("invalid announcement on page %d", page)
		}
		n := Notice{ID: "news-" + r.ID, NewsID: r.ID, Title: title, PublishedAt: at.Format(time.RFC3339), Kind: "notice", Summary: PlainText(r.Summary), SourceURL: officialArticle(r.Redirect, r.ID)}
		if p := newsPatch.FindStringSubmatch(title); len(p) > 0 && !strings.Contains(title, "云顶") && !strings.Contains(title, "金铲铲") {
			n.Kind = "patch"
			n.DisplayPatch = p[1]
		} else if maintenance.MatchString(title) {
			n.Kind = "maintenance"
		}
		rows = append(rows, n)
	}
	return rows, v.Data.Total, nil
}

// Unlike the statistics cutoff, the announcement archive keeps combined and lettered releases.
func readArchiveVersions(raw []byte) ([]Version, error) {
	b, err := envelope(raw)
	if err != nil {
		return nil, err
	}
	var rows []struct {
		Name, Key, Title string
		Date             string `json:"public_date"`
	}
	if err = json.Unmarshal(b, &rows); err != nil {
		return nil, err
	}
	if len(rows) == 0 {
		return nil, errors.New("empty official version archive")
	}
	vs := make([]Version, 0, len(rows))
	keys := map[string]bool{}
	for _, r := range rows {
		d, err := date(r.Date)
		if err != nil || r.Name == "" || r.Title == "" || !versionKey.MatchString(r.Key) || keys[r.Key] {
			return nil, errors.New("invalid official version record")
		}
		keys[r.Key] = true
		vs = append(vs, Version{Patch: r.Name, Key: r.Key, Title: PlainText(r.Title), ReleasedAt: d})
	}
	sort.SliceStable(vs, func(i, j int) bool { return vs[i].ReleasedAt > vs[j].ReleasedAt })
	return vs, nil
}

// Join only an unambiguous numbered LoL article near its official release date.
// The title supplies the public patch label. Never calculate it from the year.
func matchingNotice(v Version, news []Notice) int {
	d, _ := time.Parse("2006-01-02", v.ReleasedAt)
	_, vMinor, _ := strings.Cut(v.Patch, ".")
	match, best := -1, 0
	for i, n := range news {
		if n.Kind != "patch" || n.DisplayPatch == "" {
			continue
		}
		t, err := time.Parse("2006-01-02", n.PublishedAt[:10])
		if err != nil {
			continue
		}
		days := d.Sub(t).Hours() / 24
		label := strings.NewReplacer("＆", "&", "和", "&", " ", "").Replace(n.DisplayPatch)
		_, minor, _ := strings.Cut(label, ".")
		if days < -1 || days > 4 || !(label == v.Patch || minor != "" && minor == vMinor) {
			continue
		}
		score := 1
		if strings.HasPrefix(n.SourceURL, "https://lol.qq.com/gicp/news/410/") {
			score = 2
		}
		if score > best {
			match, best = i, score
		} else if score == best {
			match = -1
		}
	}
	return match
}

func archiveEntries(raw []byte, hero bool) ([]NoticeEntry, error) {
	b, err := envelope(raw)
	if err != nil {
		return nil, err
	}
	var data struct {
		Count json.Number `json:"change_count"`
		List  []struct {
			ID             json.Number `json:"item_id"`
			Champion       string      `json:"heroId"`
			Title, Content string
			Desc           string                            `json:"descirbe"`
			Attach         string                            `json:"attach_content"`
			Skills         []struct{ Title, Content string } `json:"list"`
		} `json:"list"`
	}
	if err = decode(b, &data); err != nil {
		return nil, err
	}
	if data.List == nil && data.Count.String() != "0" {
		return nil, errors.New("missing version detail list")
	}
	rows := make([]NoticeEntry, 0, len(data.List))
	for _, r := range data.List {
		row := NoticeEntry{ID: r.ID.String(), Title: PlainText(r.Title)}
		if hero && decimalID.MatchString(r.Champion) && r.Champion != "0" {
			row.ChampionID = r.Champion
		}
		parts := []string{}
		seen := map[string]bool{row.Title: true}
		add := func(s string) {
			if s = PlainText(s); s != "" && !seen[s] {
				seen[s] = true
				parts = append(parts, s)
			}
		}
		add(r.Content)
		add(r.Desc)
		add(r.Attach)
		for _, s := range r.Skills {
			add(strings.TrimSpace(PlainText(s.Title) + " " + PlainText(s.Content)))
		}
		row.Text = strings.Join(parts, "\n")
		rows = append(rows, row)
	}
	return rows, nil
}

func (f *Fetcher) announcementGet(ctx context.Context, raw string, v *validators) ([]byte, error) {
	if f.TestBaseURL != "" {
		u, _ := url.Parse(raw)
		raw = f.TestBaseURL + u.RequestURI()
	}
	b, _, err := f.get(ctx, raw, v)
	return b, err
}

func (f *Fetcher) versionDetail(ctx context.Context, v Version) (NoticeDetail, string, error) {
	d := NoticeDetail{ID: "version-" + v.Key, Sections: []NoticeSection{}}
	info, err := f.announcementGet(ctx, query(databaseBase+"versioninfo", url.Values{"key": {v.Key}, "mode": {"all"}}), nil)
	if err != nil {
		return d, "", err
	}
	patch, tabs, err := ParseVersionInfo(info, v, Provenance{})
	if err != nil {
		return d, "", err
	}
	b, err := envelope(info)
	if err != nil {
		return d, "", err
	}
	var meta struct{ Modes []string }
	if err = json.Unmarshal(b, &meta); err != nil {
		return d, "", err
	}
	for _, tab := range tabs {
		get := func(mode string) ([]NoticeEntry, error) {
			b, err := f.announcementGet(ctx, query(databaseBase+"versiondetail", url.Values{"key": {tab.FetchKey}, "mode": {mode}}), nil)
			if err != nil {
				return nil, err
			}
			return archiveEntries(b, tab.Key == "hero")
		}
		all, err := get(patch.ReturnedMode)
		if err != nil {
			return d, "", fmt.Errorf("%s/%s: %w", v.Key, tab.Key, err)
		}
		assigned := map[string]bool{}
		// Each explicit mode filters the same hero category key. Keep the union,
		// including entries Tencent did not attribute to a named mode.
		if tab.Key == "hero" {
			for _, mode := range meta.Modes {
				if mode == "" || mode == "all" {
					continue
				}
				entries, err := get(mode)
				if err != nil {
					return d, "", fmt.Errorf("%s/%s: %w", v.Key, mode, err)
				}
				if len(entries) > 0 {
					for _, r := range entries {
						assigned[r.ID] = true
					}
					d.Sections = append(d.Sections, NoticeSection{Title: "英雄", Mode: mode, Entries: entries})
				}
			}
		}
		remaining := all[:0]
		for _, r := range all {
			if !assigned[r.ID] {
				remaining = append(remaining, r)
			}
		}
		if len(remaining) > 0 {
			title, _, _ := strings.Cut(tab.Title, "(")
			d.Sections = append(d.Sections, NoticeSection{Title: title, Mode: patch.ReturnedMode, Entries: remaining})
		}
	}
	if patch.SourceURL == "" {
		return d, "", errors.New("missing official version source URL")
	}
	return d, patch.SourceURL, nil
}

func newsPageURL(page int) string {
	return query(newsAPI, url.Values{"target": {"24"}, "source": {"web_pc"}, "page": {strconv.Itoa(page)}, "num": {strconv.Itoa(newsPageSize)}})
}
