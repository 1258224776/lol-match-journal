package backend

import (
	"context"
	"net/http"
	"strconv"
	"strings"
	"time"
)

type feedbackRepository interface {
	CreateFeedback(context.Context, string, FeedbackInput) (FeedbackReport, error)
	ListFeedback(context.Context, string, string, int, bool) (FeedbackPage, error)
	UpdateFeedback(context.Context, string, string) error
}

func (h *httpHandler) registerFeedback(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/v2/feedback", h.browser(true, h.createFeedback))
	mux.HandleFunc("GET /api/v2/feedback", h.browser(false, h.listFeedback))
	mux.HandleFunc("GET /api/v2/admin/feedback", h.browser(false, h.listFeedback))
	mux.HandleFunc("POST /api/v2/admin/feedback/{id}", h.browser(true, h.updateFeedback))
}
func (h *httpHandler) feedbackRepo(w http.ResponseWriter) feedbackRepository {
	v, ok := h.repo.(feedbackRepository)
	if !ok {
		httpFail(w, 503, "feedback unavailable")
		return nil
	}
	return v
}
func (h *httpHandler) createFeedback(w http.ResponseWriter, r *http.Request, s BrowserSession) {
	repo := h.feedbackRepo(w)
	if repo == nil {
		return
	}
	if !h.rate(w, r, "feedback:"+s.UserID, 5, time.Hour) || !h.rate(w, r, "feedback-day:"+s.UserID, 20, 24*time.Hour) {
		return
	}
	var v FeedbackInput
	if !decodeHTTP(w, r, &v, 24*1024) {
		return
	}
	v, e := normalizeFeedback(v)
	if e != nil {
		httpError(w, e)
		return
	}
	f, e := repo.CreateFeedback(r.Context(), s.UserID, v)
	if e != nil {
		httpError(w, e)
		return
	}
	httpJSON(w, 201, map[string]any{"report": f})
}
func (h *httpHandler) feedbackAdmin(w http.ResponseWriter, r *http.Request, s BrowserSession) bool {
	u, e := h.repo.UserByID(r.Context(), s.UserID)
	if e != nil {
		httpError(w, e)
		return false
	}
	if !u.IsAdmin {
		httpFail(w, 403, "administrator required")
		return false
	}
	return true
}
func (h *httpHandler) listFeedback(w http.ResponseWriter, r *http.Request, s BrowserSession) {
	admin := strings.HasPrefix(r.URL.Path, "/api/v2/admin/")
	if admin && !h.feedbackAdmin(w, r, s) {
		return
	}
	repo := h.feedbackRepo(w)
	if repo == nil {
		return
	}
	q := r.URL.Query()
	status := q.Get("status")
	if status == "" {
		status = "all"
	}
	page := 1
	if q.Has("page") {
		var e error
		page, e = strconv.Atoi(q.Get("page"))
		if e != nil {
			httpFail(w, 400, "invalid page")
			return
		}
	}
	if page < 1 || page > 10000 || (status != "all" && status != "open" && status != "resolved") {
		httpFail(w, 400, "invalid feedback filter")
		return
	}
	v, e := repo.ListFeedback(r.Context(), s.UserID, status, page, admin)
	httpRespond(w, v, e)
}
func (h *httpHandler) updateFeedback(w http.ResponseWriter, r *http.Request, s BrowserSession) {
	if !h.feedbackAdmin(w, r, s) {
		return
	}
	repo := h.feedbackRepo(w)
	if repo == nil {
		return
	}
	if !h.rate(w, r, "feedback-admin:"+s.UserID, 60, time.Minute) {
		return
	}
	var b struct {
		Action string `json:"action"`
	}
	if !decodeHTTP(w, r, &b, 1024) {
		return
	}
	if b.Action != "resolve" && b.Action != "reopen" && b.Action != "retry" {
		httpFail(w, 400, "invalid feedback action")
		return
	}
	id := r.PathValue("id")
	if !identityPattern.MatchString(id) {
		httpFail(w, 400, "invalid feedback id")
		return
	}
	e := repo.UpdateFeedback(r.Context(), id, b.Action)
	httpRespond(w, map[string]bool{"updated": e == nil}, e)
}
