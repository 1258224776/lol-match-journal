package backend

import (
	"bytes"
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

const sessionCookie = "lol_session"

type httpHandler struct {
	repo          Repository
	sessions      SessionStore
	admin         [32]byte
	secure        bool
	hashSlots     chan struct{}
	loginWaiters  chan struct{}
	uploadSlots   chan struct{}
	uploadWaiters chan struct{}
	annualSlots   chan struct{}
	mailer        MailSender
	mailSlots     chan struct{}
	analysisCache *analysisCache
	accel         *RedisAccel
	telemetry     *TrafficTelemetry
}

type HandlerOptions struct {
	HashSlots     int
	LoginWaiters  int
	UploadSlots   int
	UploadWaiters int
	Accel         *RedisAccel
	Telemetry     *TrafficTelemetry
}

func NewHandler(repo Repository, sessions SessionStore, adminToken string, ready func(context.Context) error, secureCookies bool, mailers ...MailSender) http.Handler {
	return NewHandlerWithOptions(repo, sessions, adminToken, ready, secureCookies, HandlerOptions{}, mailers...)
}

func NewHandlerWithOptions(repo Repository, sessions SessionStore, adminToken string, ready func(context.Context) error, secureCookies bool, opts HandlerOptions, mailers ...MailSender) http.Handler {
	if len(adminToken) < 32 {
		panic("admin token requires at least 32 characters")
	}
	if opts.HashSlots <= 0 {
		opts.HashSlots = 2
	}
	if opts.LoginWaiters <= 0 {
		opts.LoginWaiters = 20
	}
	if opts.UploadSlots <= 0 {
		opts.UploadSlots = 4
	}
	if opts.UploadWaiters <= 0 {
		opts.UploadWaiters = 100
	}
	h := &httpHandler{
		repo:          repo,
		sessions:      sessions,
		admin:         sha256.Sum256([]byte(adminToken)),
		secure:        secureCookies,
		hashSlots:     make(chan struct{}, opts.HashSlots),
		loginWaiters:  make(chan struct{}, opts.LoginWaiters),
		uploadSlots:   make(chan struct{}, opts.UploadSlots),
		uploadWaiters: make(chan struct{}, opts.UploadWaiters),
		annualSlots:   make(chan struct{}, 4),
		mailSlots:     make(chan struct{}, 4),
		analysisCache: newAnalysisCache(),
		accel:         opts.Accel,
		telemetry:     opts.Telemetry,
	}
	h.analysisCache.accel = opts.Accel
	if opts.Accel != nil {
		h.analysisCache.maxEntries = 2048
		h.analysisCache.maxBytes = 16 * 1024 * 1024
		h.analysisCache.maxFlights = 256
	}
	if len(mailers) > 0 {
		h.mailer = mailers[0]
	}
	mux := http.NewServeMux()
	h.registerMembers(mux)
	h.registerFeedback(mux)
	mux.HandleFunc("POST /api/v2/auth/recovery/request", h.anonymous(h.recoveryRequest))
	mux.HandleFunc("POST /api/v2/auth/recovery/confirm", h.anonymous(h.recoveryConfirm))
	h.registerExtras(mux)
	mux.HandleFunc("POST /api/v2/admin/invites", func(w http.ResponseWriter, r *http.Request) { httpFail(w, 410, "accounts are issued by administrator") })
	mux.HandleFunc("GET /api/v2/admin/users", h.browser(false, h.websiteUsers))
	mux.HandleFunc("GET /api/v2/admin/overview", h.browser(false, h.adminOverview))
	mux.HandleFunc("GET /api/v2/admin/usage", h.browser(false, h.adminUsage))
	mux.HandleFunc("GET /api/v2/admin/traffic", h.browser(false, h.adminTraffic))
	mux.HandleFunc("POST /api/v2/admin/users/{id}/reset-password", h.browser(true, h.adminResetPassword))
	mux.HandleFunc("POST /api/v2/admin/users", h.browser(true, h.websiteUsers))
	h.registerPublicAccounts(mux)
	mux.HandleFunc("POST /api/v2/auth/login", h.anonymous(h.login))
	mux.HandleFunc("POST /api/v2/auth/logout", h.browser(true, h.logout))
	mux.HandleFunc("POST /api/v2/auth/password", h.browser(true, h.changePassword))
	mux.HandleFunc("GET /api/v2/auth/me", h.browser(false, func(w http.ResponseWriter, r *http.Request, s BrowserSession) {
		u := s.User
		if u.ID == "" {
			var ok bool
			u, ok = h.authenticatedUser(w, r, s.UserID, s.AuthVersion)
			if !ok {
				return
			}
		}
		httpJSON(w, 200, map[string]any{"user_id": u.ID, "username": u.Username, "csrf": s.CSRF, "user": u})
	}))
	mux.HandleFunc("GET /api/v2/accounts", h.browser(false, func(w http.ResponseWriter, r *http.Request, s BrowserSession) {
		v, e := h.repo.ListAccounts(r.Context(), s.UserID)
		httpRespond(w, map[string]any{"items": v}, e)
	}))
	mux.HandleFunc("POST /api/v2/sync/tickets", h.browser(true, h.ticket))
	mux.HandleFunc("POST /api/v2/sync/claim", h.anonymous(h.claim))
	mux.HandleFunc("GET /api/v2/sync/status", h.sync(false, func(w http.ResponseWriter, r *http.Request, j SyncJob) { httpJSON(w, 200, j) }))
	mux.HandleFunc("POST /api/v2/sync/progress", h.sync(true, h.progress))
	mux.HandleFunc("POST /api/v2/sync/fail", h.sync(false, h.failSync))
	mux.HandleFunc("POST /api/v2/sync/identity", h.sync(false, h.identity))
	mux.HandleFunc("POST /api/v2/sync/diff", h.sync(true, h.diff))
	mux.HandleFunc("POST /api/v2/sync/batch", h.sync(true, h.batch))
	mux.HandleFunc("POST /api/v2/sync/friends", h.sync(true, h.friends))
	mux.HandleFunc("POST /api/v2/sync/collection", h.sync(true, h.saveCollection))
	mux.HandleFunc("GET /api/v2/collection", h.browser(false, h.readCollection))
	mux.HandleFunc("POST /api/v2/sync/complete", h.sync(false, h.complete))
	mux.HandleFunc("POST /api/v2/sync/{id}/confirm", h.browser(true, h.confirm))
	mux.HandleFunc("GET /api/v2/sync/{id}", h.browser(false, func(w http.ResponseWriter, r *http.Request, s BrowserSession) {
		v, e := h.sessions.Job(r.Context(), s.UserID, r.PathValue("id"))
		httpRespond(w, v, e)
	}))
	mux.HandleFunc("GET /api/v2/matches", h.browser(false, h.matches))
	mux.HandleFunc("GET /api/v2/matches/{id}", h.browser(false, func(w http.ResponseWriter, r *http.Request, s BrowserSession) {
		if len(r.PathValue("id")) > 100 {
			httpFail(w, 400, "invalid match id")
			return
		}
		v, e := h.repo.MatchDetail(r.Context(), s.UserID, r.PathValue("id"))
		httpRespond(w, v, e)
	}))
	mux.HandleFunc("GET /api/v2/profile", h.browser(false, h.profile))
	mux.HandleFunc("GET /api/v2/patches", h.browser(false, h.patches))
	baseHandler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		budget := 12 * time.Second
		if r.Method == http.MethodPost && r.URL.Path == "/api/v2/sync/batch" {
			budget = 65 * time.Second
			// Only settlement batches can wait in the bounded upload queue.
			// Extend connection deadlines as well as context: waiting before body
			// decoding must not consume the ordinary server's read deadline.
			controller := http.NewResponseController(w)
			_ = controller.SetReadDeadline(time.Now().Add(70 * time.Second))
			_ = controller.SetWriteDeadline(time.Now().Add(70 * time.Second))
		}
		ctx, cancel := context.WithTimeout(r.Context(), budget)
		defer cancel()
		r = r.WithContext(ctx)
		if r.Method == "GET" && r.URL.Path == "/healthz" {
			httpJSON(w, 200, map[string]string{"status": "ok"})
			return
		}
		if r.Method == "GET" && r.URL.Path == "/readyz" {
			if ready != nil && ready(ctx) != nil {
				httpFail(w, 503, "dependencies unavailable")
			} else {
				httpJSON(w, 200, map[string]string{"status": "ready"})
			}
			return
		}
		if strings.HasPrefix(r.URL.Path, "/api/v1/") {
			httpFail(w, 410, "v1 API retired; use account-scoped v2 API")
			return
		}
		if r.Method != "GET" && r.Method != "HEAD" && !sameOriginRequest(r) {
			httpFail(w, 403, "cross-site request rejected")
			return
		}
		mux.ServeHTTP(w, r)
	})
	return h.telemetry.Wrap(baseHandler)
}

func sameOriginRequest(r *http.Request) bool {
	site := r.Header.Get("Sec-Fetch-Site")
	if site != "" && site != "same-origin" && site != "none" {
		return false
	}
	if origin := r.Header.Get("Origin"); origin != "" {
		u, e := url.Parse(origin)
		if e != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host != r.Host || u.User != nil || u.Path != "" || u.RawQuery != "" || u.Fragment != "" {
			return false
		}
	}
	return true
}
func remoteIP(r *http.Request) string {
	if address, ok := r.Context().Value(clientIPKey{}).(string); ok {
		return address
	}
	host, _, e := net.SplitHostPort(r.RemoteAddr)
	if e == nil {
		return host
	}
	return r.RemoteAddr
}
func (h *httpHandler) rate(w http.ResponseWriter, r *http.Request, key string, n int, window time.Duration) bool {
	sum := sha256.Sum256([]byte(key))
	ok, e := h.sessions.Allow(r.Context(), hex.EncodeToString(sum[:]), n, window)
	if e != nil {
		httpFail(w, 503, "rate limiter unavailable")
		return false
	}
	if !ok {
		w.Header().Set("Retry-After", strconv.Itoa(int(window.Seconds())))
		httpFail(w, 429, "request rate exceeded")
		return false
	}
	return true
}
func (h *httpHandler) browser(mutation bool, next func(http.ResponseWriter, *http.Request, BrowserSession)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		cookie, e := r.Cookie(sessionCookie)
		if e != nil || len(cookie.Value) > 256 {
			h.invalidCredential(w, r, "login required")
			return
		}
		var s BrowserSession
		if h.accel != nil {
			s, e = h.accel.GetBrowserSession(r.Context(), cookie.Value, h.sessions.BrowserSession)
		} else {
			s, e = h.sessions.BrowserSession(r.Context(), cookie.Value)
		}
		if e != nil || s.UserID == "" {
			if e != nil && !authError(e) {
				httpError(w, e)
			} else {
				h.invalidCredential(w, r, "login required")
			}
			return
		}
		if !h.rate(w, r, "requests:browser:"+s.UserID, 240, time.Minute) {
			return
		}
		user, ok := h.authenticatedUser(w, r, s.UserID, s.AuthVersion)
		if !ok {
			return
		}
		if !h.setupAllowed(w, r, user) {
			return
		}
		s.Username = user.Username
		s.User = user
		if mutation {
			provided := r.Header.Get("X-CSRF-Token")
			if provided == "" || s.CSRF == "" || subtle.ConstantTimeCompare([]byte(provided), []byte(s.CSRF)) != 1 {
				httpFail(w, 403, "valid CSRF token required")
				return
			}
		}
		next(w, r, s)
	}
}

// The database version is authoritative. Redis sessions carry the version from
// the password verification that created them, including in-flight old logins.
// Dependency errors must never fall back to accepting a Redis bearer alone.
func (h *httpHandler) authenticatedUser(w http.ResponseWriter, r *http.Request, id string, version int64) (User, bool) {
	if id == "" || version < 1 {
		httpFail(w, 401, "login required")
		return User{}, false
	}
	var u User
	var err error
	if h.accel != nil {
		u, err = h.accel.GetUser(r.Context(), id, h.repo.UserByID)
	} else {
		u, err = h.repo.UserByID(r.Context(), id)
	}
	if err != nil {
		if authError(err) {
			httpFail(w, 401, "login required")
		} else {
			httpError(w, err)
		}
		return User{}, false
	}
	if u.ID != id || u.AuthVersion != version {
		httpFail(w, 401, "login required")
		return User{}, false
	}
	return u, true
}

func (h *httpHandler) adminTraffic(w http.ResponseWriter, r *http.Request, s BrowserSession) {
	if _, ok := h.requireAdmin(w, r, s); !ok {
		return
	}
	if h.telemetry == nil {
		httpFail(w, 503, "traffic telemetry unavailable")
		return
	}
	httpJSON(w, 200, h.telemetry.Snapshot(r.Context()))
}
func bearer(r *http.Request) string {
	a := r.Header.Get("Authorization")
	if !strings.HasPrefix(a, "Bearer ") || len(a) > 512 {
		return ""
	}
	return strings.TrimPrefix(a, "Bearer ")
}
func (h *httpHandler) sync(ready bool, next func(http.ResponseWriter, *http.Request, SyncJob)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		token := bearer(r)
		if token == "" {
			h.invalidCredential(w, r, "sync token required")
			return
		}
		var j SyncJob
		var e error
		if (r.Method == "GET" && r.URL.Path == "/api/v2/sync/status") ||
			(r.Method == "POST" && r.URL.Path == "/api/v2/sync/fail") {
			j, e = h.sessions.SyncReceipt(r.Context(), token)
		} else {
			j, e = h.sessions.SyncSession(r.Context(), token)
		}
		if e != nil {
			if authError(e) {
				h.invalidCredential(w, r, "valid sync token required")
			} else {
				httpError(w, e)
			}
			return
		}
		if j.UserID == "" {
			h.invalidCredential(w, r, "valid sync token required")
			return
		}
		// Full-history imports use diff, two batches and progress per page;
		// the browser budget would throttle a correctly paced importer. Upload
		// memory/concurrency remain bounded separately before body decoding.
		if !h.rate(w, r, "requests:sync:"+j.UserID, 3600, time.Minute) {
			return
		}
		if u, ok := h.authenticatedUser(w, r, j.UserID, j.AuthVersion); !ok || !h.setupAllowed(w, r, u) {
			return
		}
		if !time.Now().Before(j.ExpiresAt) {
			httpFail(w, 410, "sync session expired")
			return
		}
		if ready && (j.State != "ready" || j.AccountID == "" || j.Identity == nil) {
			httpFail(w, 409, "sync is not ready")
			return
		}
		if ready {
			a, e := h.repo.Account(r.Context(), j.UserID, j.AccountID)
			if e != nil {
				httpError(w, e)
				return
			}
			if !sameIdentity(a.Identity, *j.Identity) {
				httpFail(w, 409, "bound account does not match sync")
				return
			}
		}
		next(w, r, j)
	}
}
func authError(e error) bool {
	return errors.Is(e, ErrUnauthorized) || errors.Is(e, ErrNotFound) || errors.Is(e, ErrExpired)
}

func decodeHTTP(w http.ResponseWriter, r *http.Request, v any, max int64) bool {
	media, _, e := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if e != nil || media != "application/json" {
		httpFail(w, 415, "Content-Type must be application/json")
		return false
	}
	body, e := io.ReadAll(http.MaxBytesReader(w, r.Body, max))
	if e != nil {
		var big *http.MaxBytesError
		if errors.As(e, &big) {
			httpFail(w, 413, "request too large")
		} else {
			httpFail(w, 400, "cannot read request")
		}
		return false
	}
	d := json.NewDecoder(bytes.NewReader(body))
	d.UseNumber()
	d.DisallowUnknownFields()
	if d.Decode(v) != nil || d.Decode(new(any)) != io.EOF {
		httpFail(w, 400, "invalid request JSON")
		return false
	}
	return true
}
func httpJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}
func httpFail(w http.ResponseWriter, status int, message string) {
	httpJSON(w, status, map[string]string{"error": message})
}
func httpRespond(w http.ResponseWriter, v any, e error) {
	if e != nil {
		httpError(w, e)
	} else {
		httpJSON(w, 200, v)
	}
}
func httpError(w http.ResponseWriter, e error) {
	switch {
	case errors.Is(e, ErrNotFound):
		httpFail(w, 404, "not found")
	case errors.Is(e, ErrConflict):
		httpFail(w, 409, "conflict")
	case errors.Is(e, ErrUnauthorized):
		httpFail(w, 401, "unauthorized")
	case errors.Is(e, ErrExpired):
		httpFail(w, 410, "expired or already used")
	case errors.Is(e, ErrInvalid):
		httpFail(w, 400, "invalid request")
	default:
		httpFail(w, 503, "service unavailable")
	}
}

var httpUsernamePattern = regexp.MustCompile(`^[a-zA-Z0-9_]{3,32}$`)
var httpIdentityPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{1,128}$`)
var httpPlatformPattern = regexp.MustCompile(`^[A-Z0-9_-]{2,20}$`)
var httpRawGamePattern = regexp.MustCompile(`^[1-9][0-9]{0,23}$`)
var httpPatchPattern = regexp.MustCompile(`^[0-9]{1,3}\.([0-9]{1,3}|\*)$`)

func (h *httpHandler) authRate(w http.ResponseWriter, r *http.Request, username string) bool {
	return h.rate(w, r, "auth-ip:"+remoteIP(r), 20, time.Minute) && h.rate(w, r, "auth-user:"+username, 10, time.Minute)
}
func (h *httpHandler) acquireHash(w http.ResponseWriter) bool {
	select {
	case h.hashSlots <- struct{}{}:
		return true
	default:
		w.Header().Set("Retry-After", "1")
		httpFail(w, 429, "authentication busy")
		return false
	}
}

var dummyPasswordOnce sync.Once
var dummyPasswordHash string

func (h *httpHandler) login(w http.ResponseWriter, r *http.Request) {
	var c struct {
		Username string `json:"username"`
		Password string `json:"password"`
		Remember bool   `json:"remember"`
	}
	if !decodeHTTP(w, r, &c, 16*1024) {
		return
	}
	c.Username = strings.ToLower(strings.TrimSpace(c.Username))
	if !httpUsernamePattern.MatchString(c.Username) || len(c.Password) < 3 || len(c.Password) > 128 {
		httpFail(w, 401, "invalid credentials")
		return
	}
	if !h.authRate(w, r, c.Username) || !h.acquireLoginHash(w, r) {
		return
	}
	defer func() { <-h.hashSlots }()
	user, e := h.repo.UserByName(r.Context(), c.Username)
	if e != nil && !errors.Is(e, ErrNotFound) {
		httpError(w, e)
		return
	}
	hash := user.PasswordHash
	if errors.Is(e, ErrNotFound) {
		dummyPasswordOnce.Do(func() { dummyPasswordHash, _ = HashPassword("dummy-password-do-not-use-123") })
		hash = dummyPasswordHash
	}
	user.PasswordHash = hash
	valid := verifyUserPassword(user, c.Password)
	if e != nil || !valid {
		httpFail(w, 401, "invalid credentials")
		return
	}
	h.loginResponse(w, r, user, 200, c.Remember)
}

type rememberedSessionStore interface {
	NewRememberedBrowserSession(context.Context, string, int64) (string, BrowserSession, error)
}

func (h *httpHandler) loginResponse(w http.ResponseWriter, r *http.Request, user User, status int, remember ...bool) {
	create := h.sessions.NewBrowserSession
	maxAge := 0
	if len(remember) > 0 && remember[0] && !user.SetupRequired {
		persistent, ok := h.sessions.(rememberedSessionStore)
		if !ok {
			httpFail(w, 503, "remembered login unavailable")
			return
		}
		create = persistent.NewRememberedBrowserSession
		maxAge = 30 * 24 * 60 * 60
	}
	token, s, e := create(r.Context(), user.ID, user.AuthVersion)
	if e != nil {
		httpError(w, e)
		return
	}
	if _, ok := h.authenticatedUser(w, r, user.ID, user.AuthVersion); !ok {
		_ = h.sessions.DeleteBrowserSession(r.Context(), token)
		return
	}
	// Rotate any browser session already present after successful authentication.
	if old, e := r.Cookie(sessionCookie); e == nil {
		h.accel.InvalidateBrowserSession(old.Value)
		_ = h.sessions.DeleteBrowserSession(r.Context(), old.Value)
	}
	http.SetCookie(w, &http.Cookie{Name: sessionCookie, Value: token, Path: "/api/v2", HttpOnly: true, Secure: h.secure, SameSite: http.SameSiteStrictMode, MaxAge: maxAge})
	h.recordActivity(r.Context(), user.ID, user.AuthVersion, "login")
	httpJSON(w, status, map[string]any{"user": user, "csrf": s.CSRF})
}
func (h *httpHandler) logout(w http.ResponseWriter, r *http.Request, _ BrowserSession) {
	c, _ := r.Cookie(sessionCookie)
	h.accel.InvalidateBrowserSession(c.Value)
	if e := h.sessions.DeleteBrowserSession(r.Context(), c.Value); e != nil {
		httpError(w, e)
		return
	}
	h.clearBrowserCookie(w)
	httpJSON(w, 200, map[string]bool{"logged_out": true})
}
func (h *httpHandler) clearBrowserCookie(w http.ResponseWriter) {
	http.SetCookie(w, &http.Cookie{Name: sessionCookie, Path: "/api/v2", HttpOnly: true, Secure: h.secure, SameSite: http.SameSiteStrictMode, MaxAge: -1})
}
