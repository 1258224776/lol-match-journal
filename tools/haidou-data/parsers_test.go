package haidoudata

import (
	"encoding/json"
	"strings"
	"testing"
)

// Synthetic fixtures describe the wire format; no upstream payloads are distributed.
func wrapODP(fields map[string]string) []byte {
	b, _ := json.Marshal(fields)
	r, _ := json.Marshal(map[string]any{"code": 0, "data": map[string]any{"_fieldValues": map[string]string{"R1": string(b)}}})
	return r
}
func wrapDetail(fields map[string]string) []byte {
	for _, key := range []string{"augment_json_irank", "itemcore_json", "itemone_json", "itemout", "itemshoes", "itemover_rec", "skill_json", "championid_json"} {
		if _, ok := fields[key]; !ok {
			fields[key] = ""
		}
	}
	return wrapODP(fields)
}
func TestAugmentRatesUnitsAndReturnedDate(t *testing.T) {
	r, date, err := ParseAugmentRates(wrapODP(map[string]string{"dtstatdate": "20261126", "augmentlist": "1001_255_0.1963_77_-2_0.51_138_3_14,36"}), Provenance{})
	if err != nil || date != "2026-11-26" || len(r) != 1 || r[0].PickRate != 19.63 || r[0].WinRate != 51 || r[0].Games != nil {
		t.Fatalf("got %+v %s %v", r, date, err)
	}
	if len(r[0].RecommendedHeroes) != 2 || r[0].RecommendedHeroes[0] != 14 {
		t.Fatal("missing recommended heroes")
	}
}
func TestAugmentRatesRejectMalformedAndDuplicate(t *testing.T) {
	for _, raw := range []string{"1001_255_2_77_-2_0.51", "1001_255_0.2", "1001_255_0.2_1_0_0.5#1001_255_0.2_1_0_0.5", "1001_255_NaN_1_0_0.5"} {
		if _, _, err := ParseAugmentRates(wrapODP(map[string]string{"dtstatdate": "20261126", "augmentlist": raw}), Provenance{}); err == nil {
			t.Fatalf("accepted %s", raw)
		}
	}
}
func TestChampionAugmentsArePickRatesAndBuildsUseBasisPoints(t *testing.T) {
	r, err := ParseChampionDetail(wrapDetail(map[string]string{"dtstatdate": "20261126", "augment_json_irank": "255:1|14|1001|255|0.1812|S", "itemcore_json": `{\"1\":{\"itemcore\":\"3084&2502&3083\",\"winrate\":5399,\"showrate\":1358}}`}), 14, Provenance{})
	if err != nil {
		t.Fatal(err)
	}
	if r.Augments[0].PickRate != 18.12 || r.Builds[0].WinRate != 53.99 || r.Builds[0].PickRate != 13.58 {
		t.Fatalf("bad units %+v", r)
	}
	b, _ := json.Marshal(r.Augments[0])
	if strings.Contains(string(b), "win_rate") {
		t.Fatal("invented hero augment win rate")
	}
	if r.Provenance.StatDate != "2026-11-26" {
		t.Fatal("missing returned date")
	}
}

func TestChampionAugmentTierGroupsDoNotDuplicateOverallRows(t *testing.T) {
	r, err := ParseChampionDetail(wrapDetail(map[string]string{"dtstatdate": "20261126", "augment_json_irank": "255:1|14|1001|255|0.1812|S&kGold:1|14|1001|kGold|0.1812|S"}), 14, Provenance{})
	if err != nil || len(r.Augments) != 1 || r.Augments[0].Tier != "kGold" {
		t.Fatalf("tier groups: %+v %v", r, err)
	}
}
func TestIncompleteSkillOrderIsOmittedWithWarning(t *testing.T) {
	r, e := ParseChampionDetail(wrapDetail(map[string]string{"dtstatdate": "20261126", "skill_json": `{"1":{"qwe":"&2&3","qwe_s":"177","qwe_w":"5254"}}`, "augment_json_irank": "255:1|77|1001|255|0.2|S"}), 77, Provenance{})
	if e != nil || len(r.SkillOrders) != 0 || len(r.Warnings) != 1 {
		t.Fatalf("%+v %v", r, e)
	}
}
func TestAugmentDescriptionsKeepUnknownsAndMode(t *testing.T) {
	r, err := ParseAugments([]byte(`[{"augmentID":1,"name_cn":"test","mode":"KIWI","level":"kGold","desc":"Gain <b>@Value@</b><br>power","tooltip":"Gain power","large_Icon":"javascript:bad"},{"augmentID":2,"name_cn":"missing","mode":"KIWI","desc":""}]`), Provenance{})
	if err != nil {
		t.Fatal(err)
	}
	if !r["1"].UnresolvedValues || strings.Contains(r["1"].Description, "<") || r["1"].Icon != "" || !r["2"].DescriptionMissing {
		t.Fatalf("bad catalogue %+v", r)
	}
}
func TestOldPatchPreservesAllAndUsesReturnedKeys(t *testing.T) {
	p, tabs, err := ParseVersionInfo([]byte(`{"code":0,"data":{"mode":"all","version":{"title":"15.21版本","public_date":"2025-10-23"},"tabs":[{"key":"hero","title":"英雄","schemeUrl":"qtpage://version/detail/list?key=opaque-key&textColor=red"}],"comment_info":{"detail_url":"https://mlol.qt.qq.com/example"}}}`), Version{Patch: "15.21", Key: "v"}, Provenance{})
	if err != nil || p.ReturnedMode != "all" || tabs[0].FetchKey != "opaque-key" {
		t.Fatalf("%+v %+v %v", p, tabs, err)
	}
	vs, err := ParseVersions([]byte(`{"code":0,"data":[{"name":"16.2","key":"new","public_date":"2026-01-20"},{"name":"15.21","key":"old","public_date":"2025-10-23"},{"name":"15.20","key":"too-old","public_date":"2025-10-01"}]}`), "15.21")
	if err != nil || len(vs) != 2 {
		t.Fatalf("%+v %v", vs, err)
	}
	if InferPatch(vs, "2025-01-01") != "" {
		t.Fatal("guessed unavailable historical patch")
	}
}

func TestRejectsTrailingJSONAndUnsafeSourceLinks(t *testing.T) {
	if _, e := ParseVersionDetail([]byte(`{"code":0,"data":{"list":[]}} {"extra":true}`)); e == nil {
		t.Fatal("accepted trailing JSON")
	}
	var v map[string]any
	if e := decode([]byte(`{} {}`), &v); e == nil {
		t.Fatal("decoder accepted two documents")
	}
	if got := safeURL("javascript:alert(1)"); got != "" {
		t.Fatal("unsafe URL retained")
	}
}
