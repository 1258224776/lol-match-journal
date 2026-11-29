package backend

import (
	"bytes"
	"encoding/json"
	"strconv"
	"strings"
	"testing"
	"time"
)

func TestMembersDatabaseIntegration(t *testing.T) {
	s, ctx := passwordIntegrationStore(t)
	a := passwordIntegrationUser(t, s, "a-hash")
	b := passwordIntegrationUser(t, s, "b-hash")
	c := passwordIntegrationUser(t, s, "c-hash")
	pa, pb, pa2 := "members-"+a.ID, "members-"+b.ID, "members-alt-"+a.ID
	aa, e := s.BindAccount(ctx, a.ID, Identity{PlatformID: "HN1", PUUID: pa})
	if e != nil {
		t.Fatal(e)
	}
	if _, e = s.BindAccount(ctx, a.ID, Identity{PlatformID: "HN1", PUUID: pa2}); e != nil {
		t.Fatal(e)
	}
	if _, e = s.BindAccount(ctx, b.ID, Identity{PlatformID: "HN1", PUUID: pb}); e != nil {
		t.Fatal(e)
	}
	ca, e := s.BindAccount(ctx, c.ID, Identity{PlatformID: "HN2", PUUID: pa})
	if e != nil {
		t.Fatal(e)
	}
	png := memberPNG(t, 128)
	u, e := s.UpdateMember(ctx, a.ID, "测试昵称甲", &png)
	if e != nil || u.Nickname != "测试昵称甲" || len(u.AvatarVersion) != 64 {
		t.Fatal(u, e)
	}
	_, e = s.UpdateMember(ctx, b.ID, "测试昵称乙", nil)
	if e != nil {
		t.Fatal(e)
	}
	saved, e := s.MemberAvatar(ctx, a.ID)
	if e != nil || !bytes.Equal(saved, png) {
		t.Fatal("avatar persistence", e)
	}
	counter := time.Now().UnixNano()
	upload := func(platform, player string, queue int, patch string, damage int, at time.Time, seconds int, withB, duplicate bool) MatchUpload {
		counter++
		v := databaseFixture(strconv.FormatInt(counter, 10), queue, patch)
		v.PlatformID = platform
		v.CollectorPUUID = player
		v.StartedAt = at
		v.DurationSeconds = seconds
		v.Participants[0].PUUID = player
		v.Participants[0].Damage = &damage
		taken := 200
		v.Participants[0].DamageTaken = &taken
		if withB {
			v.Participants[2].PUUID = pb
			v.Participants[2].Damage = &damage
			v.Participants[2].DamageTaken = &taken
		}
		if duplicate {
			v.Participants[1].PUUID = pa2
			big := 99999
			v.Participants[1].Damage = &big
		}
		return v
	}
	ingest := func(user, account string, v MatchUpload) {
		t.Helper()
		if _, e = s.Ingest(ctx, user, account, v); e != nil {
			t.Fatal(e)
		}
	}
	now := time.Now().Add(-time.Hour)
	for i := 0; i < 5; i++ {
		ingest(a.ID, aa.ID, upload("HN1", pa, 2400, "16.99.1", 100, now, 600, true, i == 0))
	}
	ingest(a.ID, aa.ID, upload("HN1", pa, 2400, "16.99.1", 500, now.Add(-40*24*time.Hour), 600, false, false))
	ingest(a.ID, aa.ID, upload("HN1", pa, 450, "16.99.1", 999999, now, 600, false, false))
	ingest(a.ID, aa.ID, upload("HN1", pa, 2400, "16.99.1", 999999, now, 100, false, false))
	ingest(a.ID, aa.ID, upload("HN1", pa, 2400, "16.98.1", 999999, now, 600, false, false))
	ingest(c.ID, ca.ID, upload("HN2", pa, 2400, "16.99.1", 700, now, 600, false, false))
	f := RankingFilter{Metric: "damage_total", Period: "all", Patch: "16.99", Page: 1}
	r, e := s.MemberRankings(ctx, a.ID, f)
	if e != nil {
		t.Fatal(e)
	}
	if r.Total != 3 || r.Mine.Games != 6 || r.Mine.Value == nil || *r.Mine.Value != 1000 || *r.Mine.Rank != 1 {
		t.Fatalf("dedup/scope: %+v mine=%+v", r, r.Mine)
	}
	raw, _ := json.Marshal(r)
	for _, secret := range []string{a.Username, b.Username, pa, pb, "password_hash", "email_verified"} {
		if strings.Contains(string(raw), secret) {
			t.Fatalf("private data leaked: %s", secret)
		}
	}
	f.Period = "30d"
	r, e = s.MemberRankings(ctx, a.ID, f)
	if e != nil {
		t.Fatal(e)
	}
	if r.Total != 3 || r.Mine.Games != 5 || *r.Mine.Value != 500 || *r.Mine.Rank != 2 {
		t.Fatalf("time filter: %+v %+v", r, r.Mine)
	}
	for _, row := range r.Items {
		if row.ID == b.ID && *row.Rank != 2 {
			t.Fatal("tie not shared", row)
		}
	}
	f.Metric = "damage_avg"
	r, e = s.MemberRankings(ctx, c.ID, f)
	if e != nil {
		t.Fatal(e)
	}
	if r.Total != 2 || r.MinimumGames != 5 || r.Mine.Rank != nil || r.Mine.Samples != 1 || *r.Items[0].Value != 100 {
		t.Fatalf("sample gate: %+v", r)
	}
	// A missing per-player measure is excluded from that measure's denominator.
	_, e = s.Pool.Exec(ctx, `UPDATE match_participants SET damage_taken=NULL WHERE puuid=$1 AND game_id=(SELECT min(game_id) FROM match_participants WHERE puuid=$1)`, pb)
	if e != nil {
		t.Fatal(e)
	}
	f.Metric = "taken_avg"
	r, e = s.MemberRankings(ctx, b.ID, f)
	if e != nil {
		t.Fatal(e)
	}
	if r.Total != 1 || r.Mine.Rank != nil || r.Mine.Samples != 4 {
		t.Fatalf("missing value gate %+v", r)
	}
	f.Patch = "16.97"
	r, e = s.MemberRankings(ctx, a.ID, f)
	if e != nil || r.Total != 0 || len(r.Items) != 0 {
		t.Fatal("empty scope", r, e)
	}
	empty := []byte{}
	u, e = s.UpdateMember(ctx, a.ID, "更新后昵称", &empty)
	if e != nil || u.AvatarVersion != "" {
		t.Fatal(e)
	}
	if _, e = s.MemberAvatar(ctx, a.ID); e != ErrNotFound {
		t.Fatal("avatar not cleared", e)
	}
	before := u.AuthVersion
	if e = s.RevokeMemberSessions(ctx, a.ID, before); e != nil {
		t.Fatal(e)
	}
	u, e = s.UserByID(ctx, a.ID)
	if e != nil || u.AuthVersion != before+1 || u.PasswordHash != "a-hash" || u.Nickname != "更新后昵称" {
		t.Fatal("logout mutated data", u, e)
	}
	// Shared leaderboard snapshots must preserve each caller's own row, including
	// when that row is not on the requested page. Private fields remain excluded.
	s.EnableRankingCache()
	uncached := &Store{Pool: s.Pool}
	for _, id := range []string{a.ID, b.ID, c.ID} {
		for _, page := range []int{1, 2} {
			filter := RankingFilter{Metric: "damage_total", Period: "all", Patch: "16.99", Page: page}
			got, err := s.MemberRankings(ctx, id, filter)
			if err != nil {
				t.Fatal(err)
			}
			want, err := uncached.MemberRankings(ctx, id, filter)
			if err != nil {
				t.Fatal(err)
			}
			gb, _ := json.Marshal(got)
			wb, _ := json.Marshal(want)
			if !bytes.Equal(gb, wb) {
				t.Fatal("cached leaderboard changed caller identity or paging")
			}
		}
	}
	if len(s.rankCache.entries) != 1 {
		t.Fatal("leaderboard cache did not share filter across members and pages")
	}
}
