package backend

import (
	"context"
	"encoding/json"
	"net/http"
	"strconv"
)

type insightsRepository interface {
	Insights(context.Context, MatchFilter) (json.RawMessage, error)
	StrangerHonor(context.Context, MatchFilter) (json.RawMessage, error)
	AugmentStats(context.Context, MatchFilter, int, string) (json.RawMessage, error)
	MarkCompanion(context.Context, string, string, string, bool) error
}

func (h *httpHandler) registerExtras(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/v2/insights", h.browser(false, func(w http.ResponseWriter, r *http.Request, session BrowserSession) {
		f, ok := h.readFilter(w, r, session)
		if !ok {
			return
		}
		repo, ok := h.repo.(insightsRepository)
		if !ok {
			httpFail(w, 503, "unavailable")
			return
		}
		v, e := repo.Insights(r.Context(), f)
		httpRespond(w, v, e)
	}))
	mux.HandleFunc("GET /api/v2/stranger-honor", h.browser(false, func(w http.ResponseWriter, r *http.Request, session BrowserSession) {
		f, ok := h.readFilter(w, r, session)
		if !ok {
			return
		}
		repo, ok := h.repo.(insightsRepository)
		if !ok {
			httpFail(w, 503, "unavailable")
			return
		}
		v, e := repo.StrangerHonor(r.Context(), f)
		httpRespond(w, v, e)
	}))
	mux.HandleFunc("GET /api/v2/augments", h.browser(false, func(w http.ResponseWriter, r *http.Request, session BrowserSession) {
		f, ok := h.readFilter(w, r, session)
		if !ok {
			return
		}
		c := 0
		var e error
		if raw := r.URL.Query().Get("champion_id"); raw != "" {
			c, e = strconv.Atoi(raw)
			if e != nil {
				httpError(w, ErrInvalid)
				return
			}
		}
		scope := r.URL.Query().Get("scope")
		if scope == "" {
			scope = "personal"
		}
		repo, ok := h.repo.(insightsRepository)
		if !ok {
			httpFail(w, 503, "unavailable")
			return
		}
		v, e := repo.AugmentStats(r.Context(), f, c, scope)
		httpRespond(w, v, e)
	}))
	mux.HandleFunc("POST /api/v2/companions", h.browser(true, func(w http.ResponseWriter, r *http.Request, session BrowserSession) {
		var b struct {
			AccountID string `json:"account_id"`
			PUUID     string `json:"puuid"`
			Friend    bool   `json:"is_friend"`
		}
		if !decodeHTTP(w, r, &b, 1024) {
			return
		}
		repo, ok := h.repo.(insightsRepository)
		if !ok {
			httpFail(w, 503, "unavailable")
			return
		}
		e := repo.MarkCompanion(r.Context(), session.UserID, b.AccountID, b.PUUID, b.Friend)
		httpRespond(w, map[string]bool{"saved": e == nil}, e)
	}))
}
