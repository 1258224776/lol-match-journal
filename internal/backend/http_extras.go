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
		h.analysis(w, r, analysisCacheKey{Filter: f, Endpoint: "insights"}, func(ctx context.Context) (json.RawMessage, error) {
			return repo.Insights(ctx, f)
		})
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
		if c < 0 || c > 10000 || (scope != "personal" && scope != "observed") {
			httpError(w, ErrInvalid)
			return
		}
		repo, ok := h.repo.(insightsRepository)
		if !ok {
			httpFail(w, 503, "unavailable")
			return
		}
		h.analysis(w, r, analysisCacheKey{Filter: f, Endpoint: "augments", Champion: c, Scope: scope}, func(ctx context.Context) (json.RawMessage, error) {
			return repo.AugmentStats(ctx, f, c, scope)
		})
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
		if e == nil {
			h.analysisCache.invalidate(session.UserID, b.AccountID)
		}
		httpRespond(w, map[string]bool{"saved": e == nil}, e)
	}))
}
