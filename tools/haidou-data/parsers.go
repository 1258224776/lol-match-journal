package haidoudata

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"io"
	"math"
	"net/url"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
)

var tags = regexp.MustCompile(`<[^>]*>`)
var breaks = regexp.MustCompile(`(?i)<(?:br\s*/?|/p|/div|/li)>`)
var activeContent = regexp.MustCompile(`(?is)<(script|style)[^>]*>.*?</(?:script|style)>`)
var variable = regexp.MustCompile(`@[^@]+@|%i:[^%]+%`)

// PlainText is for text rendering, never for assigning innerHTML.
func PlainText(s string) string {
	s = activeContent.ReplaceAllString(s, "")
	s = breaks.ReplaceAllString(s, "\n")
	s = tags.ReplaceAllString(s, "")
	s = html.UnescapeString(s)
	return strings.TrimSpace(strings.ReplaceAll(s, "\r\n", "\n"))
}
func safeURL(s string) string {
	u, e := url.Parse(s)
	if e != nil || u.Scheme != "https" || u.Host == "" || u.User != nil {
		return ""
	}
	return u.String()
}
func positive(s string) (int, error) {
	n, e := strconv.Atoi(s)
	if e != nil || n <= 0 {
		return 0, fmt.Errorf("invalid positive ID %q", s)
	}
	return n, nil
}
func percent(s string, denominator float64) (float64, error) {
	n, e := strconv.ParseFloat(s, 64)
	if e != nil || math.IsNaN(n) || math.IsInf(n, 0) || n < 0 || n > denominator {
		return 0, fmt.Errorf("invalid rate %q (denominator %g)", s, denominator)
	}
	return math.Round(n/denominator*100*1e6) / 1e6, nil
}
func date(s string) (string, error) {
	layout := "20060102"
	if strings.Contains(s, "-") {
		layout = "2006-01-02"
	}
	v, e := time.Parse(layout, s)
	if e != nil {
		return "", fmt.Errorf("invalid statistics date %q", s)
	}
	return v.Format("2006-01-02"), nil
}
func decode(data []byte, dst any) error {
	d := json.NewDecoder(bytes.NewReader(data))
	d.UseNumber()
	if e := d.Decode(dst); e != nil {
		return e
	}
	var extra any
	if e := d.Decode(&extra); e != io.EOF {
		return errors.New("trailing content after JSON document")
	}
	return nil
}
func envelope(data []byte) (json.RawMessage, error) {
	var v struct {
		Code *int            `json:"code"`
		Data json.RawMessage `json:"data"`
	}
	if e := json.Unmarshal(data, &v); e != nil {
		return nil, e
	}
	if v.Code == nil || *v.Code != 0 || len(v.Data) == 0 {
		return nil, errors.New("missing data or unsuccessful Tencent business code")
	}
	return v.Data, nil
}
func odp(data []byte, required string) (map[string]string, error) {
	b, e := envelope(data)
	if e != nil {
		return nil, e
	}
	var v struct {
		Fields map[string]string `json:"_fieldValues"`
	}
	if e = json.Unmarshal(b, &v); e != nil {
		return nil, e
	}
	var found map[string]string
	for _, s := range v.Fields {
		var fields map[string]string
		if e = json.Unmarshal([]byte(s), &fields); e != nil {
			return nil, e
		}
		if fields[required] != "" {
			if found != nil {
				return nil, errors.New("ambiguous ODP fields")
			}
			found = fields
		}
	}
	if found == nil {
		return nil, fmt.Errorf("missing ODP field %s", required)
	}
	return found, nil
}
func unique(seen map[int]bool, id int) error {
	if seen[id] {
		return fmt.Errorf("duplicate ID %d", id)
	}
	seen[id] = true
	return nil
}

func ParseAugments(data []byte, p Provenance) (map[string]Augment, error) {
	var in []struct {
		ID      int    `json:"augmentID"`
		Name    string `json:"name_cn"`
		Mode    string `json:"mode"`
		Tier    string `json:"level"`
		Desc    string `json:"desc"`
		Tooltip string `json:"tooltip"`
		Icon    string `json:"large_Icon"`
		PBE     int    `json:"isPBE"`
	}
	if e := json.Unmarshal(data, &in); e != nil {
		return nil, e
	}
	out := map[string]Augment{}
	seen := map[int]bool{}
	for _, a := range in {
		if a.PBE != 0 {
			continue
		}
		if a.ID <= 0 || a.Name == "" || !strings.Contains(a.Mode, "KIWI") {
			return nil, errors.New("invalid Mayhem augment")
		}
		if e := unique(seen, a.ID); e != nil {
			return nil, e
		}
		pr := p
		pr.Mode = a.Mode
		out[strconv.Itoa(a.ID)] = Augment{ID: a.ID, Name: PlainText(a.Name), Description: PlainText(a.Desc), Tooltip: PlainText(a.Tooltip), UnresolvedValues: variable.MatchString(a.Desc), DescriptionMissing: strings.TrimSpace(a.Desc+a.Tooltip) == "", Icon: safeURL(a.Icon), Tier: a.Tier, Mode: a.Mode, Provenance: pr}
	}
	if len(out) == 0 {
		return nil, errors.New("empty augments")
	}
	return out, nil
}
func ParseChampions(data []byte, p Provenance) (map[string]Champion, error) {
	var v struct {
		Heroes []struct {
			ID    string `json:"heroId"`
			Name  string `json:"name"`
			Title string `json:"title"`
			Alias string `json:"alias"`
		} `json:"hero"`
	}
	if e := json.Unmarshal(data, &v); e != nil {
		return nil, e
	}
	out := map[string]Champion{}
	for _, h := range v.Heroes {
		id, e := positive(h.ID)
		if e != nil {
			return nil, e
		}
		if _, ok := out[h.ID]; ok {
			return nil, errors.New("duplicate champion")
		}
		if h.Title == "" || !regexp.MustCompile(`^[A-Za-z0-9]+$`).MatchString(h.Alias) {
			return nil, errors.New("invalid champion")
		}
		out[h.ID] = Champion{ID: id, Name: PlainText(h.Title), Title: PlainText(h.Name), Alias: h.Alias, Icon: "https://game.gtimg.cn/images/lol/act/img/champion/" + h.Alias + ".png", Provenance: p}
	}
	if len(out) == 0 {
		return nil, errors.New("empty champions")
	}
	return out, nil
}
func ParseItems(data []byte, p Provenance) (map[string]Item, error) {
	var v struct {
		Items []struct {
			ID          string `json:"itemId"`
			Name        string `json:"name"`
			Description string `json:"description"`
			Icon        string `json:"iconPath"`
		} `json:"items"`
	}
	if e := json.Unmarshal(data, &v); e != nil {
		return nil, e
	}
	out := map[string]Item{}
	for _, a := range v.Items {
		id, e := positive(a.ID)
		if e != nil {
			return nil, e
		}
		if _, ok := out[a.ID]; ok {
			return nil, errors.New("duplicate item")
		}
		if a.Name == "" {
			return nil, errors.New("missing item name")
		}
		out[a.ID] = Item{ID: id, Name: PlainText(a.Name), Description: PlainText(a.Description), Icon: safeURL(a.Icon), Provenance: p}
	}
	if len(out) == 0 {
		return nil, errors.New("empty items")
	}
	return out, nil
}
func ParseAugmentRates(data []byte, p Provenance) ([]Rate, string, error) {
	v, e := odp(data, "augmentlist")
	if e != nil {
		return nil, "", e
	}
	dt, e := date(v["dtstatdate"])
	if e != nil {
		return nil, "", e
	}
	p.StatDate = dt
	out := []Rate{}
	seen := map[int]bool{}
	for _, s := range strings.Split(v["augmentlist"], "#") {
		f := strings.Split(s, "_")
		if len(f) < 6 {
			return nil, "", errors.New("short augment rank")
		}
		id, e := positive(f[0])
		if e != nil {
			return nil, "", e
		}
		if e = unique(seen, id); e != nil {
			return nil, "", e
		}
		pick, e := percent(f[2], 1)
		if e != nil {
			return nil, "", e
		}
		win, e := percent(f[5], 1)
		if e != nil {
			return nil, "", e
		}
		var heroes []int
		if len(f) > 8 && f[8] != "" {
			heroes, e = ids(f[8], ",")
			if e != nil {
				return nil, "", e
			}
		}
		out = append(out, Rate{ID: id, PickRate: pick, WinRate: win, RecommendedHeroes: heroes, Provenance: p})
	}
	return out, dt, nil
}
func ParseHeroRates(data []byte, p Provenance) ([]Rate, error) {
	v, e := odp(data, "listcollect")
	if e != nil {
		return nil, e
	}
	p.StatDate = ""
	p.GamePatch = ""
	p.PatchInferred = false
	if v["dtstatdate"] != "" {
		p.StatDate, e = date(v["dtstatdate"])
		if e != nil {
			return nil, e
		}
	}
	out := []Rate{}
	seen := map[int]bool{}
	for _, s := range strings.Split(v["listcollect"], "#") {
		f := strings.Split(s, "_")
		if len(f) < 5 {
			return nil, errors.New("short hero rank")
		}
		id, e := positive(f[0])
		if e != nil {
			return nil, e
		}
		if e = unique(seen, id); e != nil {
			return nil, e
		}
		rank, e := positive(f[1])
		if e != nil {
			return nil, e
		}
		win, e := percent(f[3], 1)
		if e != nil {
			return nil, e
		}
		pick, e := percent(f[4], 1)
		if e != nil {
			return nil, e
		}
		out = append(out, Rate{ID: id, Rank: rank, WinRate: win, PickRate: pick, Provenance: p})
	}
	return out, nil
}

func nestedJSON(s string, dst any) error {
	if s == "" {
		return nil
	}
	if json.Valid([]byte(s)) {
		return decode([]byte(s), dst)
	}
	s = strings.ReplaceAll(s, `\"`, `"`)
	return decode([]byte(s), dst)
}
func number(v any) string {
	switch n := v.(type) {
	case json.Number:
		return n.String()
	case string:
		return n
	default:
		return ""
	}
}
func ids(s, sep string) ([]int, error) {
	out := []int{}
	for _, v := range strings.Split(s, sep) {
		id, e := positive(v)
		if e != nil {
			return nil, e
		}
		out = append(out, id)
	}
	return out, nil
}
func sortedKeys[V any](m map[string]V) []string {
	keys := make([]string, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	sort.Slice(keys, func(i, j int) bool {
		a, ae := strconv.Atoi(keys[i])
		b, be := strconv.Atoi(keys[j])
		if ae == nil && be == nil {
			return a < b
		}
		return keys[i] < keys[j]
	})
	return keys
}
func ParseChampionDetail(data []byte, id int, p Provenance) (ChampionDetail, error) {
	d := ChampionDetail{ID: id, Augments: []ChampionAugment{}, Builds: []Build{}, SkillOrders: []SkillOrder{}, Synergies: []Rate{}}
	v, e := odp(data, "dtstatdate")
	if e != nil {
		return d, e
	}
	for _, key := range []string{"augment_json_irank", "itemcore_json", "itemone_json", "itemout", "itemshoes", "itemover_rec", "skill_json", "championid_json"} {
		if _, ok := v[key]; !ok {
			return d, fmt.Errorf("missing champion response category %s", key)
		}
	}
	p.StatDate, e = date(v["dtstatdate"])
	if e != nil {
		return d, e
	}
	d.Provenance = p
	tiers := map[string]string{}
	for _, group := range strings.Split(v["augment_json_irank"], "&") {
		label, list, ok := strings.Cut(group, ":")
		if ok && (label == "kGold" || label == "kSilver" || label == "kPrismatic") {
			for _, row := range strings.Split(list, "#") {
				fields := strings.Split(row, "|")
				if len(fields) == 6 {
					tiers[fields[2]] = label
				}
			}
		}
	}
	seen := map[int]bool{}
	for _, group := range strings.Split(v["augment_json_irank"], "&") {
		if group == "" {
			continue
		}
		label, list, ok := strings.Cut(group, ":")
		if !ok {
			return d, errors.New("invalid augment group")
		}
		if label != "255" {
			continue
		}
		for _, s := range strings.Split(list, "#") {
			f := strings.Split(s, "|")
			if len(f) != 6 {
				return d, errors.New("invalid champion augment")
			}
			hero, e := positive(f[1])
			if e != nil || hero != id {
				return d, errors.New("champion ID mismatch")
			}
			aid, e := positive(f[2])
			if e != nil {
				return d, e
			}
			if e = unique(seen, aid); e != nil {
				return d, e
			}
			rank, e := positive(f[0])
			if e != nil {
				return d, e
			}
			pick, e := percent(f[4], 1)
			if e != nil {
				return d, e
			}
			d.Augments = append(d.Augments, ChampionAugment{ID: aid, PickRate: pick, Tier: tiers[f[2]], Rating: PlainText(f[5]), Rank: rank, Provenance: p})
		}
	}
	for _, spec := range []struct{ field, kind, itemKey string }{{"itemcore_json", "core", "itemcore"}, {"itemone_json", "item", "itemone"}} {
		var rows map[string]map[string]any
		if e = nestedJSON(v[spec.field], &rows); e != nil {
			return d, fmt.Errorf("%s: %w", spec.field, e)
		}
		for _, k := range sortedKeys(rows) {
			r := rows[k]
			ii, e := ids(number(r[spec.itemKey]), "&")
			if e != nil {
				return d, e
			}
			pick, e := percent(number(r["showrate"]), 10000)
			if e != nil {
				return d, e
			}
			win, e := percent(number(r["winrate"]), 10000)
			if e != nil {
				return d, e
			}
			d.Builds = append(d.Builds, Build{Kind: spec.kind, Items: ii, PickRate: pick, WinRate: win, Provenance: p})
		}
	}
	for _, spec := range []struct{ field, kind string }{{"itemout", "starting"}, {"itemshoes", "boots"}} {
		if v[spec.field] == "" {
			continue
		}
		for _, s := range strings.Split(v[spec.field], "#") {
			f := strings.Split(s, "$")
			if len(f) != 3 {
				return d, errors.New("invalid item row")
			}
			ii, e := ids(f[0], ",")
			if e != nil {
				return d, e
			}
			pick, e := percent(f[1], 1)
			if e != nil {
				return d, e
			}
			win, e := percent(f[2], 1)
			if e != nil {
				return d, e
			}
			d.Builds = append(d.Builds, Build{Kind: spec.kind, Items: ii, PickRate: pick, WinRate: win, Provenance: p})
		}
	}
	if v["itemover_rec"] != "" {
		for _, s := range strings.Split(v["itemover_rec"], ";") {
			f := strings.Split(s, "_")
			if len(f) != 4 {
				return d, errors.New("invalid completed build")
			}
			ii, e := ids(f[1], ",")
			if e != nil {
				return d, e
			}
			pick, e := percent(f[2], 1)
			if e != nil {
				return d, e
			}
			win, e := percent(f[3], 1)
			if e != nil {
				return d, e
			}
			d.Builds = append(d.Builds, Build{Kind: "completed", Items: ii, PickRate: pick, WinRate: win, Provenance: p})
		}
	}
	if v["championid_json"] != "" {
		for _, s := range strings.Split(v["championid_json"], "#") {
			f := strings.Split(s, "|")
			if len(f) != 4 {
				return d, errors.New("invalid synergy")
			}
			sid, e := positive(f[0])
			if e != nil {
				return d, e
			}
			win, e := percent(f[1], 1)
			if e != nil {
				return d, e
			}
			pick, e := percent(f[2], 1)
			if e != nil {
				return d, e
			}
			d.Synergies = append(d.Synergies, Rate{ID: sid, WinRate: win, PickRate: pick, Provenance: p})
		}
	}
	var skills map[string]map[string]any
	if e = nestedJSON(v["skill_json"], &skills); e != nil {
		return d, e
	}
	for _, k := range sortedKeys(skills) {
		r := skills[k]
		order, e := ids(number(r["qwe"]), "&")
		if e != nil {
			d.Warnings = append(d.Warnings, "Omitted incomplete skill order "+k+": "+e.Error())
			continue
		}
		for _, i := range order {
			if i > 4 {
				return d, errors.New("invalid skill ID")
			}
		}
		pick, e := percent(number(r["qwe_s"]), 10000)
		if e != nil {
			return d, e
		}
		win, e := percent(number(r["qwe_w"]), 10000)
		if e != nil {
			return d, e
		}
		d.SkillOrders = append(d.SkillOrders, SkillOrder{Order: order, PickRate: pick, WinRate: win, Provenance: p})
	}
	if len(d.Augments)+len(d.Builds)+len(d.Synergies) == 0 {
		return d, errors.New("champion response contains no usable augment, build or synergy data")
	}
	return d, nil
}

type Version struct {
	Patch      string
	Key        string
	ReleasedAt string
	Title      string
}
type VersionTab struct {
	Key      string
	Title    string
	FetchKey string
}

func patchNumber(s string) (int, error) {
	f := strings.Split(s, ".")
	if len(f) != 2 {
		return 0, errors.New("invalid patch")
	}
	a, e := positive(f[0])
	if e != nil {
		return 0, e
	}
	b, e := positive(f[1])
	if e != nil || b > 99 {
		return 0, errors.New("invalid patch")
	}
	return a*100 + b, nil
}
func ParseVersions(data []byte, minPatch string) ([]Version, error) {
	b, e := envelope(data)
	if e != nil {
		return nil, e
	}
	var in []struct {
		Name  string `json:"name"`
		Key   string `json:"key"`
		Date  string `json:"public_date"`
		Title string `json:"title"`
	}
	if e = json.Unmarshal(b, &in); e != nil {
		return nil, e
	}
	min, e := patchNumber(minPatch)
	if e != nil {
		return nil, e
	}
	out := []Version{}
	seen := map[string]bool{}
	for _, v := range in {
		n, e := patchNumber(v.Name)
		if e != nil {
			continue
		}
		if n < min {
			continue
		}
		dt, e := date(v.Date)
		if e != nil {
			return nil, e
		}
		if v.Key == "" || seen[v.Name] {
			return nil, errors.New("invalid or duplicate version")
		}
		seen[v.Name] = true
		out = append(out, Version{Patch: v.Name, Key: v.Key, ReleasedAt: dt, Title: PlainText(v.Title)})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ReleasedAt > out[j].ReleasedAt })
	if len(out) == 0 {
		return nil, errors.New("no requested versions")
	}
	return out, nil
}
func InferPatch(versions []Version, statDate string) string {
	for _, v := range versions {
		if v.ReleasedAt <= statDate {
			return v.Patch
		}
	}
	return ""
}
func ParseVersionInfo(data []byte, v Version, p Provenance) (Patch, []VersionTab, error) {
	out := Patch{Patch: v.Patch, DisplayName: v.Title, ReleasedAt: v.ReleasedAt, Sections: []PatchSection{}, Provenance: p}
	b, e := envelope(data)
	if e != nil {
		return out, nil, e
	}
	var in struct {
		Mode string `json:"mode"`
		Tabs []struct {
			Key   string `json:"key"`
			Title string `json:"title"`
			URL   string `json:"schemeUrl"`
		} `json:"tabs"`
		Comment struct {
			URL string `json:"detail_url"`
		} `json:"comment_info"`
		Version struct {
			Title string `json:"title"`
			Date  string `json:"public_date"`
		} `json:"version"`
	}
	if e = json.Unmarshal(b, &in); e != nil {
		return out, nil, e
	}
	if in.Mode == "" {
		return out, nil, errors.New("missing returned patch mode")
	}
	out.ReturnedMode = in.Mode
	out.Provenance.Mode = in.Mode
	out.SourceURL = safeURL(in.Comment.URL)
	if in.Version.Title != "" {
		out.DisplayName = PlainText(in.Version.Title)
	}
	tabs := []VersionTab{}
	for _, tab := range in.Tabs {
		u, e := url.Parse(tab.URL)
		if e != nil || u.Scheme != "qtpage" {
			return out, nil, errors.New("invalid patch section reference")
		}
		if u.Path != "/detail/list" {
			continue
		}
		key := u.Query().Get("key")
		if key == "" {
			return out, nil, errors.New("missing patch section key")
		}
		tabs = append(tabs, VersionTab{Key: tab.Key, Title: PlainText(tab.Title), FetchKey: key})
	}
	return out, tabs, nil
}
func ParseVersionDetail(data []byte) ([]PatchEntry, error) {
	b, e := envelope(data)
	if e != nil {
		return nil, e
	}
	var in struct {
		List []struct {
			ID          json.Number `json:"item_id"`
			Title       string      `json:"title"`
			Content     string      `json:"content"`
			Description string      `json:"descirbe"`
			Text        string      `json:"attach_content"`
			Icon        string      `json:"img_url"`
		} `json:"list"`
	}
	if e = decode(b, &in); e != nil {
		return nil, e
	}
	if in.List == nil {
		return nil, errors.New("missing version detail list")
	}
	out := []PatchEntry{}
	for _, v := range in.List {
		out = append(out, PatchEntry{ID: v.ID.String(), Title: PlainText(v.Title), Text: PlainText(strings.Join([]string{v.Content, v.Description, v.Text}, "\n")), Icon: safeURL(v.Icon)})
	}
	return out, nil
}
