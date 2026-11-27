package haidoudata

import (
	"context"
	"net/http"
	"strings"
	"testing"
)

func TestBuildBundleSourceSemantics(t *testing.T) {
	f := testFetcher(t, func(w http.ResponseWriter, r *http.Request) {
		switch {
		case strings.Contains(r.URL.Path, "kiwi_augments"):
			w.Write([]byte(`[{"augmentID":1001,"name_cn":"Test","mode":"KIWI","desc":"@Value@","tooltip":"Gain power"}]`))
		case strings.Contains(r.URL.Path, "hero_list"):
			w.Write([]byte(`{"hero":[{"heroId":"14","name":"Title","title":"Name","alias":"Sion"}]}`))
		case strings.Contains(r.URL.Path, "items.js"):
			w.Write([]byte(`{"items":[{"itemId":"3084","name":"Test item"}]}`))
		case strings.HasSuffix(r.URL.Path, "versionlist"):
			w.Write([]byte(`{"code":0,"data":[{"name":"16.23","key":"version-key","public_date":"2026-11-19","title":"16.23版本"}]}`))
		case strings.HasSuffix(r.URL.Path, "versioninfo"):
			w.Write([]byte(`{"code":0,"data":{"mode":"all","tabs":[{"key":"hero","title":"Heroes","schemeUrl":"qtpage://version/detail/list?key=opaque-section"}]}}`))
		case strings.HasSuffix(r.URL.Path, "versiondetail"):
			if r.URL.Query().Get("key") != "opaque-section" {
				t.Error("guessed section key")
			}
			w.Write([]byte(`{"code":0,"data":{"list":[{"item_id":1,"title":"Hero","attach_content":"<b>Buff</b>"}]}}`))
		case strings.HasSuffix(r.URL.Path, "fuwen_aram_rune_rank_v2"):
			w.Write(wrapODP(map[string]string{"dtstatdate": "20261126", "augmentlist": "1001_255_0.2_1_0_0.51_1_0_14"}))
		case strings.HasSuffix(r.URL.Path, "fuwen_aram_hero_rank_v2"):
			w.Write(wrapODP(map[string]string{"listcollect": "14_1_unchanged_0.51_0.2"}))
		case strings.HasSuffix(r.URL.Path, "fuwen_hero_rank"):
			w.Write(wrapDetail(map[string]string{"dtstatdate": "20261125", "augment_json_irank": "255:1|14|1001|255|0.2|S"}))
		default:
			t.Errorf("unexpected path %s", r.URL)
			w.WriteHeader(404)
		}
	})
	c := DefaultConfig()
	c.Fetcher = f
	b, e := BuildBundle(context.Background(), c)
	if e != nil {
		t.Fatal(e)
	}
	if b.Official.StatDate != "2026-11-26" || b.GamePatch != "16.23" || !b.Official.PatchInferred {
		t.Fatalf("%+v", b.Official)
	}
	if b.Official.Heroes[0].Provenance.StatDate != "" {
		t.Fatal("invented hero rank date")
	}
	if b.Official.ChampionDetails["14"].Provenance.StatDate != "2026-11-25" {
		t.Fatal("overwrote actual hero date")
	}
	if b.Patches[0].ReturnedMode != "all" {
		t.Fatal("overwrote returned mode")
	}
}
