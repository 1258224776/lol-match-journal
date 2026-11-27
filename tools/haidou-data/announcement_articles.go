package haidoudata

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

type articleData struct {
	Source  string
	Title   string
	Fetched time.Time
	File    string
	Summary string
	Patch   string
}

// Older webplat pages use GBK. Only the two version markers are needed to
// extract the ASCII public patch number from the release sentence.
var releaseLabel = regexp.MustCompile(`(?:发布|更新至|更新到)\s*(?:了\s*)?[vV]?\s*([0-9]{1,2}\.[0-9]{1,2}[a-c]?)\s*版本`)

func articlePatch(raw []byte) string {
	at := bytes.Index(raw, []byte(`class="article"`))
	if at < 0 {
		return ""
	}
	raw = raw[at:]
	if len(raw) > 12000 {
		raw = raw[:12000]
	}
	for _, v := range []struct {
		gbk  []byte
		text string
	}{
		{[]byte{0xb7, 0xa2, 0xb2, 0xbc}, "发布"}, {[]byte{0xb0, 0xe6, 0xb1, 0xbe}, "版本"},
	} {
		raw = bytes.ReplaceAll(raw, v.gbk, []byte(v.text))
	}
	if m := releaseLabel.FindStringSubmatch(PlainText(string(raw))); len(m) > 0 {
		return m[1]
	}
	return ""
}

func officialBody(raw []byte) (string, error) {
	var v struct {
		Status *int
		Msg    string
		Data   struct {
			Result struct {
				Content string `json:"sContent"`
			}
		}
	}
	if err := json.Unmarshal(raw, &v); err != nil {
		return "", err
	}
	if v.Status == nil {
		return "", errors.New("missing official article status")
	}
	if *v.Status != 1 {
		return "", fmt.Errorf("official article status %d: %s", *v.Status, v.Msg)
	}
	s := PlainText(v.Data.Result.Content)
	if strings.HasPrefix(s, "https://") || strings.HasPrefix(s, "http://") {
		return "", nil
	}
	return s, nil
}

func articleSummary(s string) string {
	for _, p := range strings.Split(s, "\n") {
		p = strings.TrimSpace(p)
		if len([]rune(p)) < 10 || strings.HasPrefix(p, "亲爱的召唤师") {
			continue
		}
		r := []rune(p)
		if len(r) > 160 {
			return string(r[:160]) + "…"
		}
		return p
	}
	return ""
}

func enrichMaintenance(ctx context.Context, c Config, out string, news []Notice) error {
	candidates := []int{}
	for i, n := range news {
		if n.Kind == "maintenance" {
			candidates = append(candidates, i)
		}
	}
	return parallel(ctx, len(candidates), c.Concurrency, func(ctx context.Context, j int) error {
		n := &news[candidates[j]]
		// Only Tencent's JSON article viewer and the release article template
		// have reviewed formats. Other destinations retain their official link.
		isViewer := strings.HasPrefix(n.SourceURL, "https://lol.qq.com/news/detail.shtml?")
		isRelease := strings.HasPrefix(n.SourceURL, "https://lol.qq.com/gicp/news/410/") && strings.Contains(n.Title, "版本")
		if !isViewer && !isRelease {
			return nil
		}
		path := filepath.Join(out, ".cache", "news-"+n.NewsID+".json")
		var a articleData
		exists, err := readOptional(path, &a)
		if err != nil {
			return err
		}
		// Revisit recent articles for two days, at six-hour intervals.
		published, _ := time.Parse(time.RFC3339, n.PublishedAt)
		if !exists || a.Source != n.SourceURL || a.Title != n.Title || time.Since(published) < 48*time.Hour && time.Since(a.Fetched) > 6*time.Hour {
			a = articleData{Source: n.SourceURL, Title: n.Title, Fetched: time.Now().UTC()}
			rawURL := n.SourceURL
			if isViewer {
				rawURL = query("https://apps.game.qq.com/cmc/zmMcnContentInfo", url.Values{"source": {"web_pc"}, "type": {"0"}, "docid": {n.NewsID}})
			}
			raw, err := c.Fetcher.announcementGet(ctx, rawURL, nil)
			if err != nil {
				return err
			}
			if isRelease {
				a.Patch = articlePatch(raw)
			} else {
				body, err := officialBody(raw)
				if err != nil {
					return fmt.Errorf("%s: %w", n.ID, err)
				}
				if body != "" {
					d := NoticeDetail{ID: n.ID, Sections: []NoticeSection{{Title: "公告正文", Mode: "all", Entries: []NoticeEntry{{Title: n.Title, Text: body}}}}}
					b, err := json.Marshal(d)
					if err != nil {
						return err
					}
					a.File = "details/" + hash(b) + ".json"
					if err = immutable(filepath.Join(out, filepath.FromSlash(a.File)), b); err != nil {
						return err
					}
					a.Summary = articleSummary(body)
				}
			}
			if err = writeJSON(path, a); err != nil {
				return err
			}
		}
		if a.File != "" {
			n.DetailFile = a.File
		}
		if a.Summary != "" {
			n.Summary = a.Summary
		}
		if a.Patch != "" {
			n.DisplayPatch = a.Patch
			n.Kind = "patch"
		}
		return nil
	})
}
