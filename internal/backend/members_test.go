package backend

import (
	"bytes"
	"context"
	"encoding/json"
	"image"
	"image/png"
	"net/http"
	"strings"
	"testing"
)

func memberPNG(t *testing.T, size int) []byte {
	t.Helper()
	var b bytes.Buffer
	if e := png.Encode(&b, image.NewRGBA(image.Rect(0, 0, size, size))); e != nil {
		t.Fatal(e)
	}
	return b.Bytes()
}

func TestMemberProfileValidation(t *testing.T) {
	for _, s := range []string{"a", "\n名字", "名字\u202e", strings.Repeat("人", 25)} {
		if _, e := normalizeNickname(s); e == nil {
			t.Fatalf("accepted %q", s)
		}
	}
	if s, e := normalizeNickname("  海斗玩家  "); e != nil || s != "海斗玩家" {
		t.Fatal(s, e)
	}
	for _, b := range [][]byte{[]byte(`<svg onload="alert(1)">`), memberPNG(t, 513), make([]byte, MaxAvatarBytes+1)} {
		if _, e := normalizeAvatar(b); e == nil {
			t.Fatal("invalid image accepted")
		}
	}
	if b, e := normalizeAvatar(memberPNG(t, 128)); e != nil || len(b) == 0 {
		t.Fatal(e)
	}
}

type memberFixture struct {
	*httpRepo
	saved  string
	image  []byte
	filter RankingFilter
}

func (r *memberFixture) UpdateMember(_ context.Context, id, nick string, b *[]byte) (User, error) {
	u, e := r.UserByID(context.Background(), id)
	if e != nil {
		return User{}, e
	}
	u.Nickname = nick
	r.saved = id
	if b != nil {
		r.image = *b
		u.AvatarVersion = "test-version"
	}
	r.users[u.Username] = u
	return u, nil
}
func (r *memberFixture) MemberAvatar(context.Context, string) ([]byte, error) { return r.image, nil }
func (r *memberFixture) RevokeMemberSessions(_ context.Context, id string, version int64) error {
	u, e := r.UserByID(context.Background(), id)
	if e != nil {
		return e
	}
	if u.AuthVersion != version {
		return ErrConflict
	}
	u.AuthVersion++
	r.users[u.Username] = u
	return nil
}
func (r *memberFixture) MemberRankings(_ context.Context, user string, f RankingFilter) (MemberRanking, error) {
	r.filter = f
	return MemberRanking{Items: []MemberRank{}, Metric: f.Metric, Period: f.Period, Page: f.Page, MinimumGames: 1}, nil
}

func TestMemberHTTPBoundaries(t *testing.T) {
	_, repo, sessions := newHTTPFixture()
	r := &memberFixture{httpRepo: repo}
	h := NewHandler(r, sessions, strings.Repeat("a", 32), nil, false)
	for _, path := range []string{"/api/v2/members/me", "/api/v2/member-rankings", "/api/v2/members/u1/avatar"} {
		if w := httpRequest(h, "GET", path, "", "", "", ""); w.Code != 401 {
			t.Fatal(path, w.Code)
		}
	}
	body := `{"nickname":"测试昵称"}`
	if w := httpRequest(h, "POST", "/api/v2/members/me", body, "browser1", "", ""); w.Code != 403 {
		t.Fatal(w.Code)
	}
	if w := httpRequest(h, "POST", "/api/v2/members/me", `{"nickname":"测试昵称","user_id":"u2"}`, "browser1", "", "csrf1"); w.Code != 400 {
		t.Fatal("owner injection", w.Code)
	}
	w := httpRequest(h, "POST", "/api/v2/members/me", body, "browser1", "", "csrf1")
	if w.Code != 200 || r.saved != "u1" {
		t.Fatal(w.Code, w.Body.String(), r.saved)
	}
	avatar := memberPNG(t, 128)
	raw, _ := json.Marshal(map[string]any{"nickname": "有图玩家", "avatar_png": avatar})
	if w = httpRequest(h, "POST", "/api/v2/members/me", string(raw), "browser1", "", "csrf1"); w.Code != 200 {
		t.Fatal(w.Body.String())
	}
	w = httpRequest(h, "GET", "/api/v2/members/u1/avatar", "", "browser2", "", "")
	if w.Code != 200 || w.Header().Get("Content-Type") != "image/png" {
		t.Fatal(w.Code)
	}
	for _, q := range []string{"metric=password_hash", "period=forever", "patch=16.23%27", "page=0", "metric=skin_count&patch=16.23", "metric=skin_value&period=30d"} {
		if w = httpRequest(h, "GET", "/api/v2/member-rankings?"+q, "", "browser1", "", ""); w.Code != 400 {
			t.Fatal(q, w.Code)
		}
	}
	if w = httpRequest(h, "GET", "/api/v2/member-rankings?metric=damage_avg&period=30d&patch=16.23&page=2", "", "browser1", "", ""); w.Code != 200 || r.filter.Metric != "damage_avg" || r.filter.Page != 2 {
		t.Fatal(w.Code, r.filter)
	}
	for _, metric := range []string{"skin_count", "skin_value"} {
		path := "/api/v2/member-rankings?metric=" + metric
		if w = httpRequest(h, "GET", path, "", "", "", ""); w.Code != http.StatusUnauthorized {
			t.Fatal(metric, w.Code)
		}
		if w = httpRequest(h, "GET", path, "", "browser1", "", ""); w.Code != http.StatusOK || r.filter.Metric != metric {
			t.Fatal(metric, w.Code, r.filter)
		}
	}
	if w = httpRequest(h, "POST", "/api/v2/auth/logout-all", `{}`, "browser1", "", ""); w.Code != 403 {
		t.Fatal(w.Code)
	}
	if w = httpRequest(h, "POST", "/api/v2/auth/logout-all", `{}`, "browser1", "", "csrf1"); w.Code != 200 {
		t.Fatal(w.Body.String())
	}
	if w = httpRequest(h, "GET", "/api/v2/auth/me", "", "browser1", "", ""); w.Code != 401 {
		t.Fatal("old session remained", w.Code)
	}
	if w = httpRequest(h, "GET", "/api/v2/auth/me", "", "browser2", "", ""); w.Code != 200 {
		t.Fatal("other user invalidated", w.Code)
	}
}
