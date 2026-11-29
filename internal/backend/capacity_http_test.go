package backend

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"net/http"
	"net/url"
	"os"
	"sort"
	"strconv"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

type capacityResponse struct {
	Code       int
	Body       []byte
	Duration   time.Duration
	Err        error
	RetryAfter time.Duration
}

func capacityRequest(base string, u *capacityUser, path string, body any, token, csrf string, client int) capacityResponse {
	start := time.Now()
	method := "GET"
	var data []byte
	if body != nil {
		method = "POST"
		data, _ = json.Marshal(body)
	}
	encoding := ""
	if path == "/api/v2/sync/batch" && os.Getenv("CAPACITY_UPLOAD_GZIP") == "yes" {
		var err error
		data, encoding, err = EncodeSyncBatch(data)
		if err != nil {
			return capacityResponse{Err: err, Duration: time.Since(start)}
		}
	}
	r, err := http.NewRequest(method, base+path, bytes.NewReader(data))
	if err != nil {
		return capacityResponse{Err: err}
	}
	r.Header.Set("Content-Type", "application/json")
	if encoding != "" {
		r.Header.Set("Content-Encoding", encoding)
	}
	r.Header.Set("Origin", base)
	r.Header.Set("Sec-Fetch-Site", "same-origin")
	// This header is consumed ONLY by the disposable test proxy, never production.
	// It simulates separate edge clients for login/anonymous quota tests.
	r.Header.Set("X-Capacity-Client", fmt.Sprintf("198.18.0.%d", client%240+1))
	if u != nil {
		r.AddCookie(&http.Cookie{Name: sessionCookie, Value: u.Token})
		r.Header.Set("X-CSRF-Token", u.CSRF)
	}
	if csrf != "" {
		r.Header.Set("X-CSRF-Token", csrf)
	}
	if token != "" {
		r.Header.Set("Authorization", "Bearer "+token)
	}
	httpClient := capacityHTTP
	if path == "/api/v2/sync/batch" {
		batchClient := *httpClient
		batchClient.Timeout = 80 * time.Second
		httpClient = &batchClient
	}
	response, err := httpClient.Do(r)
	result := capacityResponse{Err: err, Duration: time.Since(start)}
	if err != nil {
		return result
	}
	defer response.Body.Close()
	result.Code = response.StatusCode
	if seconds, _ := strconv.Atoi(response.Header.Get("Retry-After")); seconds > 0 && seconds <= 60 {
		result.RetryAfter = time.Duration(seconds) * time.Second
	}
	result.Body, result.Err = io.ReadAll(io.LimitReader(response.Body, 4*1024*1024))
	result.Duration = time.Since(start)
	return result
}
func capacityExpect(t *testing.T, r capacityResponse, code int, label string) {
	t.Helper()
	if r.Err != nil || r.Code != code {
		t.Fatalf("%s: status=%d error=%v", label, r.Code, r.Err)
	}
}
func capacitySyncStart(t *testing.T, base string, u capacityUser, client int, unbound bool) (string, string) {
	t.Helper()
	body := map[string]any{"queue_id": 2400}
	if !unbound {
		body["account_id"] = u.Account.ID
	}
	r := capacityRequest(base, &u, "/api/v2/sync/tickets", body, "", "", client)
	capacityExpect(t, r, 201, "ticket")
	var ticket Ticket
	if err := json.Unmarshal(r.Body, &ticket); err != nil {
		t.Fatal(err)
	}
	claim := map[string]string{"ticket": ticket.Ticket, "client_version": MinimumSyncerVersion}
	r = capacityRequest(base, nil, "/api/v2/sync/claim", claim, "", "", client)
	capacityExpect(t, r, 200, "claim")
	var claimed struct {
		Token string  `json:"sync_token"`
		Job   SyncJob `json:"job"`
	}
	if err := json.Unmarshal(r.Body, &claimed); err != nil || claimed.Token == "" {
		t.Fatal("missing sync receipt")
	}
	capacityExpect(t, capacityRequest(base, nil, "/api/v2/sync/claim", claim, "", "", client), 410, "ticket replay")
	identity := u.Account.Identity
	if unbound {
		identity.PUUID += "-" + strconv.FormatInt(time.Now().UnixNano(), 10)
	}
	r = capacityRequest(base, nil, "/api/v2/sync/identity", identity, claimed.Token, "", client)
	capacityExpect(t, r, 200, "identity")
	if unbound {
		var j SyncJob
		_ = json.Unmarshal(r.Body, &j)
		if j.State != "needs_binding" {
			t.Fatal("unbound identity skipped confirmation")
		}
		r = capacityRequest(base, &u, "/api/v2/sync/"+claimed.Job.ID+"/confirm", map[string]any{}, "", "", client)
		capacityExpect(t, r, 200, "binding confirmation")
	}
	return claimed.Token, claimed.Job.ID
}
func TestCapacitySmoke(t *testing.T) {
	_, base := capacityConfig(t)
	f := capacityLoad(t)
	u := f.Users[180]
	// Each smoke run has its own browser session and match, so it can be repeated.
	store, cache := capacityStore(t)
	var err error
	u.User, err = store.UserByID(context.Background(), u.User.ID)
	if err != nil {
		t.Fatal(err)
	}
	u.Token, _, err = NewSessions(cache, "lol:v2:"+os.Getenv("TEST_DATABASE")).NewBrowserSession(context.Background(), u.User.ID, u.User.AuthVersion)
	if err != nil {
		t.Fatal(err)
	}
	session, err := NewSessions(cache, "lol:v2:"+os.Getenv("TEST_DATABASE")).BrowserSession(context.Background(), u.Token)
	if err != nil {
		t.Fatal(err)
	}
	u.CSRF = session.CSRF
	client := 180
	capacityExpect(t, capacityRequest(base, nil, "/readyz", nil, "", "", client), 200, "readiness")
	capacityExpect(t, capacityRequest(base, nil, "/api/v2/auth/me", nil, "", "", client), 401, "anonymous account")
	capacityExpect(t, capacityRequest(base, &u, "/api/v2/auth/me", nil, "", "", client), 200, "account session")
	capacityExpect(t, capacityRequest(base, &u, "/api/v2/admin/users", nil, "", "", client), 403, "regular user admin rejection")
	capacityExpect(t, capacityRequest(base, &u, "/api/v2/sync/tickets", map[string]any{"queue_id": 2400}, "", "wrong-csrf", client), 403, "CSRF rejection")
	capacityExpect(t, capacityRequest(base, &u, "/api/v2/matches?account_id="+f.Users[181].Account.ID+"&queue_id=2400", nil, "", "", client), 404, "cross-account isolation")
	login := map[string]string{"username": u.User.Username, "password": u.Password}
	capacityExpect(t, capacityRequest(base, nil, "/api/v2/auth/login", login, "", "", client), 200, "password login")
	login["password"] = "incorrect-test-password"
	capacityExpect(t, capacityRequest(base, nil, "/api/v2/auth/login", login, "", "", client), 401, "incorrect password")
	token, job := capacitySyncStart(t, base, u, client, false)
	id := strconv.FormatInt(time.Now().UnixNano(), 10)
	payload := map[string]any{"matches": []MatchUpload{capacityMatch(u, id)}}
	r := capacityRequest(base, nil, "/api/v2/sync/diff", map[string]any{"game_ids": []string{id}}, token, "", client)
	capacityExpect(t, r, 200, "diff")
	if !bytes.Contains(r.Body, []byte(id)) {
		t.Fatal("new match not identified")
	}
	r = capacityRequest(base, nil, "/api/v2/sync/batch", payload, token, "", client)
	capacityExpect(t, r, 200, "upload")
	if capacityBatchFailed(r) {
		t.Fatal("upload item failed")
	}
	r = capacityRequest(base, nil, "/api/v2/sync/batch", payload, token, "", client)
	capacityExpect(t, r, 200, "duplicate upload")
	if !bytes.Contains(r.Body, []byte(`"duplicate"`)) {
		t.Fatal("upload not idempotent")
	}
	capacityExpect(t, capacityRequest(base, &u, "/api/v2/matches/LOAD:"+id, nil, "", "", client), 200, "new match readable")
	capacityExpect(t, capacityRequest(base, nil, "/api/v2/sync/complete", map[string]any{}, token, "", client), 200, "complete")
	capacityExpect(t, capacityRequest(base, &u, "/api/v2/sync/"+job, nil, "", "", client), 200, "browser receipt")
	capacitySyncStart(t, base, f.Users[182], 182, true)
	// Exhaust one valid user's budget; another user at exactly the same edge IP survives.
	exhausted := f.Users[198]
	other := f.Users[199]
	seen429 := false
	for n := 0; n < 241; n++ {
		r = capacityRequest(base, &exhausted, "/api/v2/accounts", nil, "", "", 198)
		if r.Code == 429 {
			seen429 = true
			break
		}
		capacityExpect(t, r, 200, "same-IP quota probe")
	}
	if !seen429 {
		t.Fatal("authenticated budget not enforced")
	}
	capacityExpect(t, capacityRequest(base, &other, "/api/v2/accounts", nil, "", "", 198), 200, "same-IP different account")
	capacityExpect(t, capacityRequest(base, &u, "/api/v2/auth/logout", map[string]any{}, "", "", client), 200, "logout")
	capacityExpect(t, capacityRequest(base, &u, "/api/v2/auth/me", nil, "", "", client), 401, "logout invalidation")
	t.Log("PASS: login, bad password, CSRF, account isolation, admin rejection, ticket replay, binding, diff, upload, duplicate, detail, completion, per-user quota and logout")
}

type capacitySample struct {
	Endpoint string
	Code     int
	MS       float64
	Failed   bool
}
type capacityLatency struct {
	P50 float64 `json:"p50"`
	P95 float64 `json:"p95"`
	P99 float64 `json:"p99"`
	Max float64 `json:"max"`
}
type capacitySummary struct {
	Name              string                     `json:"name"`
	VirtualUsers      int                        `json:"virtual_users"`
	Uploaders         int                        `json:"uploaders"`
	IntervalMS        int                        `json:"interval_ms"`
	Seconds           float64                    `json:"seconds"`
	Requests          int                        `json:"requests"`
	RequestsPerSecond float64                    `json:"requests_per_second"`
	Errors            int                        `json:"errors"`
	StatusCodes       map[int]int                `json:"status_codes"`
	Latency           capacityLatency            `json:"latency_ms"`
	Endpoints         map[string]capacityLatency `json:"endpoint_latency_ms"`
}

func capacityPercentiles(values []float64) capacityLatency {
	if len(values) == 0 {
		return capacityLatency{}
	}
	sort.Float64s(values)
	pick := func(p float64) float64 { return math.Round(values[int(math.Ceil(p*float64(len(values))))-1]*100) / 100 }
	return capacityLatency{pick(.5), pick(.95), pick(.99), pick(1)}
}
func capacityFinish(t *testing.T, name string, users, uploaders, interval int, start time.Time, samples []capacitySample) {
	t.Helper()
	report := capacitySummary{Name: name, VirtualUsers: users, Uploaders: uploaders, IntervalMS: interval, Seconds: time.Since(start).Seconds(), Requests: len(samples), StatusCodes: map[int]int{}, Endpoints: map[string]capacityLatency{}}
	perEndpoint := map[string][]float64{}
	all := make([]float64, 0, len(samples))
	for _, s := range samples {
		report.StatusCodes[s.Code]++
		if s.Failed {
			report.Errors++
		}
		all = append(all, s.MS)
		perEndpoint[s.Endpoint] = append(perEndpoint[s.Endpoint], s.MS)
	}
	report.RequestsPerSecond = float64(report.Requests) / report.Seconds
	report.Latency = capacityPercentiles(all)
	for key, values := range perEndpoint {
		report.Endpoints[key] = capacityPercentiles(values)
	}
	raw, err := json.Marshal(report)
	if err != nil {
		t.Fatal(err)
	}
	file, err := os.OpenFile("/results/rounds.jsonl", os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0600)
	if err != nil {
		t.Fatal(err)
	}
	defer file.Close()
	if _, err = file.Write(append(raw, '\n')); err != nil {
		t.Fatal(err)
	}
	t.Log(string(raw))
	if report.Errors > 0 {
		t.Errorf("%d of %d requests failed; see isolated report", report.Errors, report.Requests)
	}
}
func capacityReadPath(u capacityUser, user, step int) (string, string) {
	query := "?account_id=" + url.QueryEscape(u.Account.ID) + "&queue_id=2400"
	switch step % 10 {
	case 0, 1, 2, 3:
		return "matches", "/api/v2/matches" + query + "&limit=20"
	case 4, 5:
		return "profile", "/api/v2/profile" + query
	case 6:
		return "detail", "/api/v2/matches/LOAD:" + strconv.Itoa(1000000+user*200+1)
	case 7:
		return "insights", "/api/v2/insights" + query
	case 8:
		return "rankings", "/api/v2/member-rankings?metric=games&period=all"
	default:
		return "augments", "/api/v2/augments" + query
	}
}
func capacityBatchFailed(r capacityResponse) bool {
	var payload struct {
		Results []struct {
			Status string `json:"status"`
		} `json:"results"`
	}
	if json.Unmarshal(r.Body, &payload) != nil || len(payload.Results) == 0 {
		return true
	}
	for _, item := range payload.Results {
		if item.Status != "stored" && item.Status != "duplicate" {
			return true
		}
	}
	return false
}
func TestCapacityReadRound(t *testing.T) { capacityRound(t, 0) }
func TestCapacityMixedRound(t *testing.T) {
	capacityRound(t, capacityInt(t, "CAPACITY_UPLOADERS", 5, 1, 10))
}
func capacityRound(t *testing.T, uploaders int) {
	_, base := capacityConfig(t)
	f := capacityLoad(t)
	users := capacityInt(t, "CAPACITY_USERS", 20, 1, 150)
	seconds := capacityInt(t, "CAPACITY_SECONDS", 30, 5, 300)
	interval := capacityInt(t, "CAPACITY_INTERVAL_MS", 2000, 500, 10000)
	var tokens []string
	for i := 0; i < uploaders; i++ {
		token, _ := capacitySyncStart(t, base, f.Users[160+i], 160+i, false)
		tokens = append(tokens, token)
	}
	start := time.Now()
	deadline := start.Add(time.Duration(seconds) * time.Second)
	var wg sync.WaitGroup
	var lock sync.Mutex
	var samples []capacitySample
	record := func(endpoint string, r capacityResponse, extra bool) {
		lock.Lock()
		samples = append(samples, capacitySample{endpoint, r.Code, float64(r.Duration.Microseconds()) / 1000, r.Err != nil || r.Code != 200 || extra})
		lock.Unlock()
	}
	for i := 0; i < users; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			time.Sleep(time.Duration(i*interval/users) * time.Millisecond)
			for step := i; time.Now().Before(deadline); step++ {
				tick := time.Now()
				name, path := capacityReadPath(f.Users[i], i, step)
				r := capacityRequest(base, &f.Users[i], path, nil, "", "", i)
				record(name, r, false)
				if remaining := time.Duration(interval)*time.Millisecond - time.Since(tick); remaining > 0 {
					time.Sleep(remaining)
				}
			}
		}(i)
	}
	var counter atomic.Int64
	counter.Store(time.Now().UnixMilli() * 1000)
	for i := 0; i < uploaders; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			u := f.Users[160+i]
			for time.Now().Before(deadline) {
				tick := time.Now()
				batch := make([]MatchUpload, 10)
				ids := make([]string, 10)
				for n := range batch {
					ids[n] = strconv.FormatInt(counter.Add(1), 10)
					batch[n] = capacityMatch(u, ids[n])
				}
				r := capacityRequest(base, nil, "/api/v2/sync/diff", map[string]any{"game_ids": ids}, tokens[i], "", 160+i)
				record("sync_diff", r, false)
				r = capacityRequest(base, nil, "/api/v2/sync/batch", map[string]any{"matches": batch}, tokens[i], "", 160+i)
				record("sync_batch", r, capacityBatchFailed(r))
				if remaining := 2*time.Second - time.Since(tick); remaining > 0 {
					time.Sleep(remaining)
				}
			}
		}(i)
	}
	wg.Wait()
	label := os.Getenv("CAPACITY_LABEL")
	if label == "" {
		label = "read"
	}
	capacityFinish(t, label, users, uploaders, interval, start, samples)
	for i, token := range tokens {
		capacityExpect(t, capacityRequest(base, nil, "/api/v2/sync/complete", map[string]any{}, token, "", 160+i), 200, "mixed completion")
	}
}
func TestCapacityLoginBurst(t *testing.T) {
	_, base := capacityConfig(t)
	f := capacityLoad(t)
	concurrency := capacityInt(t, "CAPACITY_LOGIN_CONCURRENCY", 20, 1, 50)
	start := time.Now()
	var lock sync.Mutex
	var samples []capacitySample
	var wg sync.WaitGroup
	for i := 0; i < concurrency; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			u := f.Users[50+i]
			r := capacityRequest(base, nil, "/api/v2/auth/login", map[string]string{"username": u.User.Username, "password": u.Password}, "", "", 50+i)
			lock.Lock()
			samples = append(samples, capacitySample{"login", r.Code, float64(r.Duration.Microseconds()) / 1000, r.Err != nil || r.Code != 200})
			lock.Unlock()
		}(i)
	}
	wg.Wait()
	capacityFinish(t, "login-burst", concurrency, 0, 0, start, samples)
}

func TestCapacityEdgeHeaders(t *testing.T) {
	capacityConfig(t)
	// Port 8082 mirrors production: caller-supplied proxy headers are overwritten.
	for n := 0; n < 241; n++ {
		r, err := http.NewRequest("GET", "http://nginx:8082/api/v2/accounts", nil)
		if err != nil {
			t.Fatal(err)
		}
		r.Header.Set("X-Real-IP", fmt.Sprintf("198.51.100.%d", n%240+1))
		r.Header.Set("X-Forwarded-For", fmt.Sprintf("203.0.113.%d", n%240+1))
		r.Header.Set("Forwarded", fmt.Sprintf("for=203.0.113.%d", n%240+1))
		response, err := capacityHTTP.Do(r)
		if err != nil {
			t.Fatal(err)
		}
		io.Copy(io.Discard, response.Body)
		response.Body.Close()
		want := 401
		if n == 240 {
			want = 429
		}
		if response.StatusCode != want {
			t.Fatalf("forged header request %d: got %d want %d", n, response.StatusCode, want)
		}
	}
	t.Log("edge overwrites forged headers; rotating headers cannot bypass anonymous quota")
}
