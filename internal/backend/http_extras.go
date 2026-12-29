package backend

import (
	"context"
	"encoding/json"
	"net/http"
	"strconv"
	"time"
)

type insightsRepository interface {
	Insights(context.Context, MatchFilter) (json.RawMessage, error)
	StrangerHonor(context.Context, MatchFilter) (json.RawMessage, error)
	AugmentStats(context.Context, MatchFilter, int, string) (json.RawMessage, error)
	MarkCompanion(context.Context, string, string, string, bool) error
}

func (h *httpHandler) registerExtras(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/v2/site-config", func(w http.ResponseWriter, r *http.Request) {
		startAt := time.Date(2026, 12, 28, 0, 0, 0, 0, beijingZone)
		endAt := time.Date(2027, 1, 11, 23, 59, 59, 0, beijingZone)
		now := time.Now().In(beijingZone)
		enabled := !now.Before(startAt) && !now.After(endAt)
		httpJSON(w, 200, map[string]any{
			"annual_summary": map[string]any{
				"enabled":  enabled,
				"year":     2026,
				"start_at": startAt.Format(time.RFC3339),
				"end_at":   endAt.Format(time.RFC3339),
				"url":      "/annual/2026.html",
			},
		})
	})
	mux.HandleFunc("GET /api/v2/annual/2026", h.browser(false, h.annual2026))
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
