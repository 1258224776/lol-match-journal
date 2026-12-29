package backend

import (
	"encoding/json"
	"slices"
	"strings"
	"testing"
	"time"
)

func TestSkinRankingScores(t *testing.T) {
	catalog := skinRankingCatalog{
		ids:        map[int32]int32{1000: 0, 1001: 1001, 60001001: 0, 60001301: 0, 1002: 1002, 1003: 1003, 1014: 0},
		priceCents: map[int32]int64{1001: 1250, 1003: 0},
		scoring:    skinScoreSheet{BasePoints: 1, Scores: map[int32]int{1001: 2, 1003: 5}},
	}
	for _, test := range []struct {
		name, metric           string
		ids                    []int32
		skins, priced, unknown int
		want                   float64 // -1 means unranked
		reference              float64 // -1 means no price known
	}{
		{"classic skins, chroma, base and repeats ignored", "skin_count", []int32{1000, 1001, 1001, 1002, 1014, 60001001, 60001301, 999, 999}, 2, 1, 1, 2, 12.5},
		{"classic-only skin never counts or marks unknown", "skin_count", []int32{60001001, 60001301}, 0, 0, 0, 0, 0},
		{"sum distinct scores independently of price", "skin_value", []int32{60001001, 1001, 1002, 1003, 999}, 3, 2, 1, 8, 12.5},
		{"missing quality and price earns base score", "skin_value", []int32{1002}, 1, 0, 0, 1, -1},
		{"explicit free earns collection score", "skin_value", []int32{1003}, 1, 1, 0, 5, 0},
		{"only unknown count", "skin_count", []int32{999}, 0, 0, 1, -1, -1},
		{"only unknown value", "skin_value", []int32{999}, 0, 0, 1, -1, -1},
		{"no permanent skins", "skin_count", []int32{1000, 1014}, 0, 0, 0, 0, 0},
		{"empty synced inventory", "skin_value", nil, 0, 0, 0, 0, 0},
	} {
		t.Run(test.name, func(t *testing.T) {
			now := time.Now().UTC()
			c, v := catalog.score(test.ids, now, test.metric)
			if c.SkinCount != test.skins || c.PricedCount != test.priced || c.UnknownCount != test.unknown || c.ObservedAt != now {
				t.Fatal(c)
			}
			if (test.want < 0) != (v == nil) || v != nil && *v != test.want {
				t.Fatal(v)
			}
			if (test.reference < 0) != (c.MarketValue == nil) || c.MarketValue != nil && *c.MarketValue != test.reference {
				t.Fatal(c.MarketValue)
			}
		})
	}
	for input, want := range map[string]int64{"12.34": 1234, "9.9": 990, "12": 1200, "0": 0, "-1": -1, "0.123": -1, "NaN": -1} {
		v, ok := skinPriceCents(json.Number(input))
		if ok != (want >= 0) || ok && v != want {
			t.Fatal(input, v, ok)
		}
	}
}

func TestSkinRankingDatabase(t *testing.T) {
	s, ctx := passwordIntegrationStore(t)
	catalog, err := loadSkinRankingCatalog()
	if err != nil {
		t.Fatal(err)
	}
	if catalog.ids[60001001] != 0 || catalog.ids[60001301] != 0 || catalog.ids[1000] != 0 || catalog.ids[1014] != 0 {
		t.Fatal("wardrobe classification mismatch")
	}
	var pricedSkin, unpricedSkin int32
	for id, target := range catalog.ids {
		if id != target {
			continue
		}
		if price, known := catalog.priceCents[id]; known && price > 0 {
			pricedSkin = id
		} else if !known {
			unpricedSkin = id
		}
	}
	if pricedSkin == 0 || unpricedSkin == 0 {
		t.Fatal("missing catalog samples")
	}
	a := passwordIntegrationUser(t, s, "skin-test")
	b := passwordIntegrationUser(t, s, "skin-test")
	type bound struct{ user, id, puuid, platform string }
	bind := func(user, name, platform string) bound {
		t.Helper()
		puuid, err := newID()
		if err != nil {
			t.Fatal(err)
		}
		identity := Identity{PUUID: "test-skin-" + puuid, PlatformID: platform, GameName: name, TagLine: "T"}
		link, e := s.BindAccount(ctx, user, identity)
		if e != nil {
			t.Fatal(e)
		}
		return bound{user, link.ID, identity.PUUID, platform}
	}
	at := time.Now().UTC().Add(-time.Minute)
	save := func(acct bound, ids ...int32) {
		t.Helper()
		skins := append([]int32{}, ids...)
		slices.Sort(skins)
		v := CollectionUpload{OwnerPUUID: acct.puuid, PlatformID: acct.platform, Collection: Collection{Available: true, ObservedAt: &at, ChampionIDs: []int32{}, SkinIDs: skins}}
		if e := s.SaveCollection(ctx, acct.user, acct.id, v); e != nil {
			t.Fatal(e)
		}
	}
	first := bind(a.ID, "双皮肤", "HN1")
	unknown := bind(a.ID, "未收价", "HN2")
	unsynced := bind(a.ID, "未同步", "HN2")
	empty := bind(b.ID, "无皮肤", "HN1")
	other := bind(b.ID, "双皮肤", "HN2")
	save(first, pricedSkin, unpricedSkin)
	save(unknown, unpricedSkin)
	save(empty)
	save(other, pricedSkin, unpricedSkin)
	s.EnableRankingCache()
	read := func(user, metric string) MemberRanking {
		t.Helper()
		out, e := s.MemberRankings(ctx, user, RankingFilter{Metric: metric, Period: "all", Page: 1})
		if e != nil {
			t.Fatal(e)
		}
		return out
	}
	own := func(out MemberRanking, name string) MemberRank {
		t.Helper()
		for _, r := range out.MyAccounts {
			if r.GameName == name {
				return r
			}
		}
		t.Fatalf("missing own rank %s", name)
		return MemberRank{}
	}
	count := read(a.ID, "skin_count")
	r := own(count, "双皮肤")
	if r.Value == nil || *r.Value != 2 || r.Rank == nil || r.Collection.SkinCount != 2 || r.Collection.PricedCount != 1 || len(count.MyAccounts) != 3 {
		t.Fatal(r)
	}
	if r := own(count, "未同步"); r.Rank != nil || r.Collection != nil || r.Value != nil {
		t.Fatal(r)
	}
	value := read(a.ID, "skin_value")
	r = own(value, "双皮肤")
	if r.Value == nil || *r.Value < 2 || r.Collection.MarketValue == nil || *r.Collection.MarketValue != float64(catalog.priceCents[pricedSkin])/100 || value.PriceUnit != "Q币" || value.PriceAsOf == "" || len(value.ScoreTiers) == 0 || value.ScoreBasis == "" {
		t.Fatal(r)
	}
	if r := own(value, "未收价"); r.Collection == nil || r.Rank == nil || r.Value == nil || *r.Value < 1 || r.Collection.MarketValue != nil {
		t.Fatal(r)
	}
	others := read(b.ID, "skin_value")
	if r := own(others, "无皮肤"); r.Value == nil || *r.Value != 0 || r.Rank == nil {
		t.Fatal(r)
	}
	if r := own(others, "双皮肤"); r.Rank == nil || *r.Rank != *own(value, "双皮肤").Rank || !r.IsSelf {
		t.Fatal(r)
	}
	if len(others.MyAccounts) != 2 || len(value.MyAccounts) != 3 {
		t.Fatal("session cache leakage")
	}
	raw, _ := json.Marshal(value)
	for _, secret := range []string{a.ID, b.ID, first.id, unsynced.puuid, "skin_ids", "owner_id"} {
		if strings.Contains(string(raw), secret) {
			t.Fatal("sensitive collection data in leaderboard")
		}
	}
	for _, f := range []RankingFilter{{Metric: "skin_value", Period: "30d", Page: 1}, {Metric: "skin_count", Period: "all", Patch: "16.23", Page: 1}} {
		if _, e := s.MemberRankings(ctx, a.ID, f); e != ErrInvalid {
			t.Fatal(f, e)
		}
	}
	// Upload every known inventory ID, including all classic aliases and chromas.
	// The account should score once per wearable canonical skin.
	all := bind(a.ID, "全图鉴", "HN1")
	ids := make([]int32, 0, len(catalog.ids))
	totalPoints, totalCents, countSkins := 0, int64(0), 0
	for id, canonical := range catalog.ids {
		ids = append(ids, id)
		if canonical == id {
			countSkins++
			points, ok := catalog.scoring.Scores[id]
			if !ok {
				t.Fatal("shipped catalog lacks score for skin", id)
			}
			totalPoints += points
			totalCents += catalog.priceCents[id]
		}
	}
	save(all, ids...)
	uncached := &Store{Pool: s.Pool}
	full, e := uncached.MemberRankings(ctx, a.ID, RankingFilter{Metric: "skin_value", Period: "all", Page: 1})
	if e != nil {
		t.Fatal(e)
	}
	top := own(full, "全图鉴")
	if top.Rank == nil || *top.Rank != 1 || top.Value == nil || *top.Value != float64(totalPoints) || top.Collection.SkinCount != countSkins || top.Collection.PricedCount != len(catalog.priceCents) || top.Collection.MarketValue == nil || *top.Collection.MarketValue != float64(totalCents)/100 || top.Collection.UnknownCount != 0 {
		t.Fatal("full skin inventory aggregate", top)
	}
	t.Logf("all %d inventory IDs resolved to %d skins, %d points, %d priced", len(ids), countSkins, totalPoints, top.Collection.PricedCount)
}
