package backend

import (
	"context"
	"net/http"
	"strconv"
	"time"
)

type memberRepository interface {
	UpdateMember(context.Context, string, string, *[]byte) (User, error)
	MemberAvatar(context.Context, string) ([]byte, error)
	RevokeMemberSessions(context.Context, string, int64) error
	MemberRankings(context.Context, string, RankingFilter) (MemberRanking, error)
}

func (h *httpHandler) registerMembers(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/v2/members/me", h.browser(false, func(w http.ResponseWriter, r *http.Request, s BrowserSession) {
		if s.User.ID != "" {
			httpJSON(w, 200, map[string]any{"user": s.User})
			return
		}
		u, e := h.repo.UserByID(r.Context(), s.UserID)
		httpRespond(w, map[string]any{"user": u}, e)
	}))
	mux.HandleFunc("POST /api/v2/members/me", h.browser(true, h.updateMember))
	mux.HandleFunc("GET /api/v2/members/{id}/avatar", h.browser(false, h.memberAvatar))
	mux.HandleFunc("GET /api/v2/member-rankings", h.browser(false, h.memberRankings))
	mux.HandleFunc("POST /api/v2/auth/logout-all", h.browser(true, h.logoutAll))
}
func (h *httpHandler) memberRepo(w http.ResponseWriter) memberRepository {
	r, ok := h.repo.(memberRepository)
	if !ok {
		httpFail(w, 503, "member profiles unavailable")
		return nil
	}
	return r
}
func (h *httpHandler) updateMember(w http.ResponseWriter, r *http.Request, s BrowserSession) {
	repo := h.memberRepo(w)
	if repo == nil {
		return
	}
	if !h.rate(w, r, "member-profile:"+s.UserID, 30, time.Hour) {
		return
	}
	var b struct {
		Nickname    string  `json:"nickname"`
		AvatarPNG   *[]byte `json:"avatar_png"`
		ClearAvatar bool    `json:"clear_avatar"`
	}
	if !decodeHTTP(w, r, &b, 192*1024) {
		return
	}
	name, e := normalizeNickname(b.Nickname)
	if e != nil {
		httpError(w, e)
		return
	}
	if b.ClearAvatar && b.AvatarPNG != nil {
		httpFail(w, 400, "conflicting avatar action")
		return
	}
	if b.AvatarPNG != nil {
		raw, e := normalizeAvatar(*b.AvatarPNG)
		if e != nil {
			httpError(w, e)
			return
		}
		b.AvatarPNG = &raw
	}
	if b.ClearAvatar {
		empty := []byte{}
		b.AvatarPNG = &empty
	}
	u, e := repo.UpdateMember(r.Context(), s.UserID, name, b.AvatarPNG)
	if e == nil {
		h.accel.InvalidateUser(r.Context(), s.UserID)
	}
	httpRespond(w, map[string]any{"user": u}, e)
}
func (h *httpHandler) memberAvatar(w http.ResponseWriter, r *http.Request, s BrowserSession) {
	repo := h.memberRepo(w)
	if repo == nil {
		return
	}
	id := r.PathValue("id")
	if !identityPattern.MatchString(id) {
		httpFail(w, 400, "invalid user id")
		return
	}
	raw, e := repo.MemberAvatar(r.Context(), id)
	if e != nil {
		httpError(w, e)
		return
	}
	if len(raw) == 0 {
		httpFail(w, 404, "avatar not set")
		return
	}
	w.Header().Set("Content-Type", "image/png")
	w.Header().Set("Content-Length", strconv.Itoa(len(raw)))
	w.WriteHeader(200)
	_, _ = w.Write(raw)
}
func (h *httpHandler) memberRankings(w http.ResponseWriter, r *http.Request, s BrowserSession) {
	repo := h.memberRepo(w)
	if repo == nil {
		return
	}
	if !h.rate(w, r, "member-rankings:"+s.UserID, 60, time.Minute) {
		return
	}
	q := r.URL.Query()
	f := RankingFilter{Metric: q.Get("metric"), Period: q.Get("period"), Patch: q.Get("patch"), Page: 1}
	if f.Metric == "" {
		f.Metric = "games"
	}
	if f.Period == "" {
		f.Period = "all"
	}
	if q.Has("page") {
		n, e := strconv.Atoi(q.Get("page"))
		if e != nil {
			httpFail(w, 400, "invalid page")
			return
		}
		f.Page = n
	}
	if !validRanking(f) {
		httpFail(w, 400, "invalid ranking filter")
		return
	}
	v, e := repo.MemberRankings(r.Context(), s.UserID, f)
	httpRespond(w, v, e)
}
func (h *httpHandler) logoutAll(w http.ResponseWriter, r *http.Request, s BrowserSession) {
	repo := h.memberRepo(w)
	if repo == nil {
		return
	}
	if !h.rate(w, r, "logout-all:"+s.UserID, 10, time.Hour) {
		return
	}
	if e := repo.RevokeMemberSessions(r.Context(), s.UserID, s.AuthVersion); e != nil {
		httpError(w, e)
		return
	}
	h.accel.InvalidateUser(r.Context(), s.UserID)
	c, _ := r.Cookie(sessionCookie)
	h.accel.InvalidateBrowserSession(c.Value)
	_ = h.sessions.DeleteBrowserSession(r.Context(), c.Value)
	h.clearBrowserCookie(w)
	httpJSON(w, 200, map[string]bool{"logged_out": true, "all_devices": true})
}
