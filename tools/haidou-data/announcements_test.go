package haidoudata

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
)

func TestAnnouncementArchiveRefreshAndRecovery(t *testing.T) {
	var total atomic.Int32
	total.Store(104)
	var details, notModified atomic.Int32
	var fail atomic.Bool
	f := testFetcher(t, func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/cmc/zmMcnTargetContentList":
			if fail.Load() {
				http.Error(w, "temporary failure", 503)
				return
			}
			n := int(total.Load())
			page, _ := strconv.Atoi(r.URL.Query().Get("page"))
			tag := fmt.Sprintf("\"%d-%d\"", n, page)
			if r.Header.Get("If-None-Match") == tag {
				notModified.Add(1)
				w.WriteHeader(304)
				return
			}
			w.Header().Set("ETag", tag)
			ids := []int{1} // A pinned old article appears even after a long gap.
			for i := n; i > 1; i-- {
				ids = append(ids, i)
			}
			start := (page - 1) * newsPageSize
			end := start + newsPageSize
			if end > len(ids) {
				end = len(ids)
			}
			rows := []map[string]string{}
			for _, i := range ids[start:end] {
				title := fmt.Sprintf("公告 %d", i)
				if i == 2 {
					title = "26.23版本更新公告"
				}
				if i == 3 {
					title = "停机维护公告"
				}
				rows = append(rows, map[string]string{"iDocID": strconv.Itoa(i), "sTitle": title, "sIdxTime": "2026-11-18 12:30:00"})
			}
			json.NewEncoder(w).Encode(map[string]any{"status": 1, "data": map[string]any{"result": rows, "resultPage": page, "resultTotal": n}})
		case "/cmc/zmMcnContentInfo":
			details.Add(1)
			fmt.Fprint(w, `{"status":1,"data":{"result":{"sContent":"<p>本次停机维护预计两小时</p><script>hidden()</script>"}}}`)
		case "/go/database/versionlist":
			if r.Header.Get("If-None-Match") == `"v1"` {
				notModified.Add(1)
				w.WriteHeader(304)
				return
			}
			w.Header().Set("ETag", `"v1"`)
			fmt.Fprint(w, `{"code":0,"data":[{"name":"16.23","title":"16.23版本","public_date":"2026-11-19","key":"lol_20261119_232"}]}`)
		case "/go/database/versioninfo":
			details.Add(1)
			fmt.Fprint(w, `{"code":0,"data":{"mode":"all","modes":["海克斯大乱斗"],"comment_info":{"detail_url":"https://mlol.qt.qq.com/version/test"},"tabs":[{"key":"hero","title":"英雄(1)","schemeUrl":"qtpage://version/detail/list?key=h"}]}}`)
		case "/go/database/versiondetail":
			details.Add(1)
			fmt.Fprint(w, `{"code":0,"data":{"change_count":"1","list":[{"item_id":320,"heroId":"99","title":"拉克丝","content":"光辉女郎","attach_content":"<b>护盾提升</b>","list":[{"title":"W","content":"80% ⇒ 100%"}]}]}}`)
		default:
			t.Errorf("unexpected path %s", r.URL)
			w.WriteHeader(404)
		}
	})
	f.Attempts = 1
	out := t.TempDir()
	c := Config{Fetcher: f, Concurrency: 2}
	update := func() *AnnouncementIndex {
		idx, err := RefreshAnnouncements(context.Background(), out, c, false)
		if err != nil {
			t.Fatal(err)
		}
		return idx
	}
	one := update()
	if len(one.Notices) != 104 || len(one.Champions["99"]) != 1 {
		t.Fatalf("incorrect merged coverage %d, %v", len(one.Notices), one.Champions)
	}
	change := one.Champions["99"][0]
	if change.NoticeID != "version-lol_20261119_232" || change.Mode != "海克斯大乱斗" || change.Text != "光辉女郎\n护盾提升\nW 80% ⇒ 100%" {
		t.Fatalf("incorrect change %+v", change)
	}
	for _, n := range one.Notices {
		if n.ID == "news-3" {
			b, e := os.ReadFile(filepath.Join(out, n.DetailFile))
			if e != nil || strings.Contains(string(b), "hidden") {
				t.Fatalf("bad maintenance detail %s %v", b, e)
			}
		}
	}
	checkLabels := func() {
		t.Helper()
		b, err := os.ReadFile(filepath.Join(out, "patches.json"))
		if err != nil || string(b) != `{"16.23":"26.23"}` {
			t.Fatalf("display map %q %v", b, err)
		}
	}
	checkLabels()
	if err := os.Remove(filepath.Join(out, "patches.json")); err != nil {
		t.Fatal(err)
	}
	detailCount := details.Load()
	same := update()
	checkLabels()
	if details.Load() != detailCount || notModified.Load() != 2 || same.UpdatedAt != one.UpdatedAt {
		t.Fatal("unchanged poll refetched archive or changed content timestamp")
	}
	total.Store(332)
	afterGap := update()
	if len(afterGap.Notices) != 332 || details.Load() != detailCount {
		t.Fatalf("failed to page past pinned notices: %d", len(afterGap.Notices))
	}
	total.Store(100) // The retained archive survives an upstream retention cut.
	if n := len(update().Notices); n != 332 {
		t.Fatalf("removed archived notices: %d", n)
	}
	before, err := os.ReadFile(filepath.Join(out, "index.json"))
	if err != nil {
		t.Fatal(err)
	}
	fail.Store(true)
	if _, err := RefreshAnnouncements(context.Background(), out, c, false); err == nil {
		t.Fatal("published a failed update")
	}
	after, err := os.ReadFile(filepath.Join(out, "index.json"))
	if err != nil || string(after) != string(before) {
		t.Fatal("failure replaced last good archive")
	}
}

func TestPublicPatchAndLegacyReleases(t *testing.T) {
	label := articlePatch(append([]byte(`<div class="article">intro `), []byte{0xb7, 0xa2, 0xb2, 0xbc, '2', '6', '.', '1', '2', 0xb0, 0xe6, 0xb1, 0xbe}...))
	if label != "26.12" {
		t.Fatalf("GBK release label %q", label)
	}
	if articlePatch([]byte(`<div class="article"><p>回顾26.12版本</p>`)) != "" {
		t.Fatal("assigned a historical mention as the present release")
	}
	v, err := readArchiveVersions([]byte(`{"code":0,"data":[{"name":"7.2&7.3","key":"lol_20170214_9","title":"7.2&7.3版本","public_date":"2017-02-14"},{"name":"7.24balance","key":"lol_20171226","title":"7.24平衡补丁","public_date":"2017-12-26"}]}`))
	if err != nil || len(v) != 2 || v[1].Patch != "7.2&7.3" {
		t.Fatalf("lost nonnumeric versions: %v %v", v, err)
	}
	if _, err := archiveEntries([]byte(`{"code":0,"data":{"change_count":"0","list":null}}`), true); err != nil {
		t.Fatal(err)
	}
	if _, err := archiveEntries([]byte(`{"code":0,"data":{"change_count":"2","list":null}}`), true); err == nil {
		t.Fatal("accepted truncated section")
	}
}
