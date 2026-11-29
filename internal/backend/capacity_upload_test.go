package backend

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

// Approximate the observed payload size without copying anyone's match data.
// 300 synthetic challenge counters plus the reviewed settlement projection make
// each normalized participant about 12 KiB. These are deliberately not real stats.
func capacityFullMatch(u capacityUser, id string, party []capacityUser) MatchUpload {
	m := capacityMatch(u, id)
	numericID, _ := strconv.ParseInt(id, 10, 64)
	historicalEdge := numericID%10 == 0
	for n := range m.Participants {
		p := &m.Participants[n]
		if historicalEdge && n == 0 {
			p.Augments[1].ID = p.Augments[0].ID
		}
		if n < len(party) {
			p.PUUID = party[n].Account.PUUID
		}
		for key, kind := range participantDetailFields {
			if _, ok := p.Details[key]; ok {
				continue
			}
			switch kind {
			case 'n':
				p.Details[key] = 0
			case 's':
				p.Details[key] = "Synthetic"
			case 'b':
				p.Details[key] = false
			}
		}
		for k, v := range map[string]*int{"kills": p.Kills, "deaths": p.Deaths, "assists": p.Assists, "totalDamageDealtToChampions": p.Damage, "totalDamageTaken": p.DamageTaken, "goldEarned": p.Gold, "totalHeal": p.Healing} {
			p.Details[k] = *v
		}
		p.Details["championId"], p.Details["win"] = p.ChampionID, *p.Win
		for slot, id := range p.Items {
			p.Details["item"+strconv.Itoa(slot)] = id
		}
		for _, a := range p.Augments {
			p.Details["playerAugment"+strconv.Itoa(a.Slot)] = a.ID
		}
		challenges := map[string]any{"killParticipation": 0.5}
		for k := 0; k < 300; k++ {
			challenges[fmt.Sprintf("syntheticChallenge%03d", k)] = 100000 + k*37 + n
		}
		if historicalEdge && n == 0 {
			values := make([]any, 291)
			for k := range values {
				values[k] = json.Number(strconv.Itoa(1000 + k))
			}
			challenges["legendaryItemUsed"] = values
		}
		p.Details["challenges"] = challenges
	}
	return m
}

func TestCapacityFullPayloadShape(t *testing.T) {
	u := capacityUser{Account: Account{Identity: Identity{PUUID: "load-player-100"}}}
	m := capacityFullMatch(u, "1234", nil)
	if err := m.Normalize(); err != nil {
		t.Fatal(err)
	}
	p, _ := json.Marshal(m.Participants[0])
	raw, _ := json.Marshal(map[string]any{"matches": []MatchUpload{m, m, m, m, m, m, m, m, m, m}})
	if len(p) < 11000 || len(p) > 16000 || len(raw) > 2*1024*1024 {
		t.Fatalf("unexpected representative sizes: participant=%d batch=%d", len(p), len(raw))
	}
	t.Logf("synthetic participant=%d bytes; ten-match batch=%d bytes", len(p), len(raw))
}

func TestCapacityFullPayloadHistoricalEdges(t *testing.T) {
	u := capacityUser{Account: Account{Identity: Identity{PUUID: "load-player-100"}}}
	m := capacityFullMatch(u, "10", nil)
	if m.Participants[0].Augments[0].ID != m.Participants[0].Augments[1].ID {
		t.Fatal("historical edge fixture must repeat an augment ID in separate slots")
	}
	values, ok := m.Participants[0].Details["challenges"].(map[string]any)["legendaryItemUsed"].([]any)
	if !ok || len(values) != 291 {
		t.Fatal("historical edge fixture must contain all 291 array values")
	}
	if err := m.Normalize(); err != nil {
		t.Fatal(err)
	}
	wire, _ := json.Marshal(m)
	var decoded MatchUpload
	if err := json.Unmarshal(wire, &decoded); err != nil || decoded.Normalize() != nil {
		t.Fatal("ordinary HTTP JSON decoding must preserve the historical edge fixture", err)
	}
}

type uploadJobResult struct {
	Success   bool    `json:"success"`
	Stage     string  `json:"stage"`
	Seconds   float64 `json:"seconds"`
	Stored    int     `json:"stored"`
	Duplicate int     `json:"duplicate"`
}
type uploadRoundReport struct {
	StopOnFailure           bool                       `json:"stop_on_failure"`
	StoppedEarly            bool                       `json:"stopped_early"`
	FirstFailureStage       string                     `json:"first_failure_stage,omitempty"`
	AuxiliaryMetadata       bool                       `json:"auxiliary_metadata"`
	PhaseTelemetry          bool                       `json:"phase_telemetry"`
	UploadGzip              bool                       `json:"upload_gzip"`
	CompressedBatchBytes    int                        `json:"compressed_ten_match_batch_bytes"`
	Name                    string                     `json:"name"`
	Uploaders               int                        `json:"uploaders"`
	Browsers                int                        `json:"browsers"`
	BackfillBrowsers        int                        `json:"backfill_browsers"`
	MatchesPerUploader      int                        `json:"matches_per_uploader"`
	PageSize                int                        `json:"page_size"`
	PartySize               int                        `json:"party_size"`
	ArrivalSpreadSeconds    int                        `json:"arrival_spread_seconds"`
	Seconds                 float64                    `json:"seconds"`
	JobsCompleted           int                        `json:"jobs_completed"`
	JobsFailed              int                        `json:"jobs_failed"`
	JobLatency              capacityLatency            `json:"job_latency_ms"`
	HTTPAttempts            int                        `json:"http_attempts"`
	RetriedRequests         int                        `json:"retried_requests"`
	AttemptErrors           int                        `json:"attempt_errors"`
	StatusCodes             map[int]int                `json:"status_codes"`
	Endpoints               map[string]capacityLatency `json:"endpoint_latency_ms"`
	BrowserErrors           int                        `json:"browser_errors"`
	ExpectedMatches         int                        `json:"expected_unique_matches"`
	Matches                 int                        `json:"database_matches"`
	Participants            int                        `json:"database_participants"`
	Augments                int                        `json:"database_augments"`
	IncompleteMatches       int                        `json:"incomplete_matches"`
	ParticipantBytes        int                        `json:"participant_bytes"`
	BatchBytes              int                        `json:"ten_match_batch_bytes"`
	ExpectedHistoricalEdges int                        `json:"expected_historical_edge_matches"`
	RepeatedAugmentHolders  int                        `json:"database_repeated_augment_holders"`
	LargeNumericArrays      int                        `json:"database_291_item_arrays"`
	Jobs                    []uploadJobResult          `json:"jobs"`
}

// A real syncer sends pages of 100, batches of at most 10, and bounded retries.
// This workload adds no LCU/network fetching delay, so cloud writes arrive faster
// than a client that still needs to fetch each game. No Riot endpoints are used.
func TestCapacityUploadBurst(t *testing.T) {
	_, base := capacityConfig(t)
	f := capacityLoad(t)
	uploaders := capacityInt(t, "CAPACITY_UPLOADERS", 10, 1, 100)
	browsers := capacityInt(t, "CAPACITY_BROWSERS", 0, 0, 100)
	backfillBrowsers := capacityInt(t, "CAPACITY_BROWSE_UPLOADERS", 0, 0, min(browsers, uploaders))
	games := capacityInt(t, "CAPACITY_GAMES", 5, 1, 20000)
	pageSize := capacityInt(t, "CAPACITY_PAGE_SIZE", 100, 20, 100)
	partySize := capacityInt(t, "CAPACITY_PARTY_SIZE", 1, 1, 5)
	spread := capacityInt(t, "CAPACITY_ARRIVAL_SECONDS", 0, 0, 600)
	auxiliary := os.Getenv("CAPACITY_AUXILIARY") == "yes"
	phaseTelemetry := os.Getenv("CAPACITY_PHASE_TELEMETRY") == "yes"
	stopOnFailure := os.Getenv("CAPACITY_FAIL_FAST") == "yes"
	var stopped atomic.Bool
	var failed atomic.Int64
	var firstFailureStage string
	if uploaders%partySize != 0 {
		t.Fatal("whole parties required")
	}
	label := os.Getenv("CAPACITY_LABEL")
	if label == "" {
		label = "upload-burst"
	}
	budgetSeconds := capacityInt(t, "CAPACITY_BUDGET_SECONDS", 18*60, 60, 210*60)
	deadline := time.Now().Add(time.Duration(budgetSeconds) * time.Second)
	oldTimeout := capacityHTTP.Timeout
	capacityHTTP.Timeout = 20 * time.Second
	defer func() { capacityHTTP.Timeout = oldTimeout }()
	var mu sync.Mutex
	samples := []capacitySample{}
	retries := 0
	browserErrors := 0
	record := func(endpoint string, r capacityResponse, expected int) {
		mu.Lock()
		defer mu.Unlock()
		failed := r.Err != nil || r.Code != expected
		samples = append(samples, capacitySample{endpoint, r.Code, float64(r.Duration.Microseconds()) / 1000, failed})
		if (strings.HasPrefix(endpoint, "browse") || endpoint == "status_poll") && failed {
			browserErrors++
		}
	}
	request := func(endpoint string, u *capacityUser, path string, body any, token string, client, expected int, retry bool) capacityResponse {
		var r capacityResponse
		for attempt := 0; attempt < 4; attempt++ {
			if stopped.Load() {
				return capacityResponse{Err: errors.New("diagnostic round stopped after terminal upload failure")}
			}
			r = capacityRequest(base, u, path, body, token, "", client)
			record(endpoint, r, expected)
			if r.Err == nil && r.Code == expected {
				return r
			}
			if !retry || attempt == 3 || time.Now().After(deadline) || (r.Err == nil && r.Code != 429 && r.Code != 502 && r.Code != 503 && r.Code != 504) {
				t.Logf("terminal request failure: endpoint=%s path=%s http=%d transport_error=%t attempts=%d", endpoint, strings.SplitN(path, "?", 2)[0], r.Code, r.Err != nil, attempt+1)
				return r
			}
			mu.Lock()
			retries++
			mu.Unlock()
			delay := time.Duration(1<<attempt) * time.Second
			if r.RetryAfter > 0 {
				delay = r.RetryAfter
			}
			time.Sleep(delay)
		}
		return r
	}
	good := func(r capacityResponse, code int) bool { return r.Err == nil && r.Code == code }
	start := time.Now()
	var acknowledged, finished atomic.Int64
	progressDone := make(chan struct{})
	var progressWG sync.WaitGroup
	progressWG.Add(1)
	defer func() { close(progressDone); progressWG.Wait() }()
	go func() {
		defer progressWG.Done()
		ticker := time.NewTicker(30 * time.Second)
		defer ticker.Stop()
		for {
			select {
			case <-ticker.C:
				t.Logf("progress: acknowledged %d/%d games across clients; completed %d/%d jobs; unsuccessful %d; elapsed %s", acknowledged.Load(), uploaders*games, finished.Load(), uploaders, failed.Load(), time.Since(start).Round(time.Second))
			case <-progressDone:
				return
			}
		}
	}()
	// Reserve 100,000 IDs per party so 20,000-game histories cannot overlap.
	baseID := start.UnixMilli() * 1000000
	const partyStride = 100000
	jobs := make([]uploadJobResult, uploaders)
	gate := make(chan struct{})
	stopBrowse := make(chan struct{})
	var browseWG, jobsWG sync.WaitGroup
	for i := 0; i < browsers; i++ {
		browseWG.Add(1)
		go func(i int) {
			defer browseWG.Done()
			<-gate
			time.Sleep(time.Duration(i*2000/browsers) * time.Millisecond)
			for step := i; ; step++ {
				select {
				case <-stopBrowse:
					return
				default:
				}
				tick := time.Now()
				userIndex, endpoint := i, "browse"
				if i < backfillBrowsers {
					userIndex, endpoint = 100+i, "browse_backfill"
				}
				_, path := capacityReadPath(f.Users[userIndex], userIndex, step)
				request(endpoint, &f.Users[userIndex], path, nil, "", userIndex, 200, false)
				delay := 2*time.Second - time.Since(tick)
				if delay > 0 {
					timer := time.NewTimer(delay)
					select {
					case <-timer.C:
					case <-stopBrowse:
						timer.Stop()
						return
					}
				}
			}
		}(i)
	}
	for i := 0; i < uploaders; i++ {
		jobsWG.Add(1)
		go func(i int) {
			defer jobsWG.Done()
			<-gate
			if spread > 0 {
				time.Sleep(time.Duration(i*spread) * time.Second / time.Duration(uploaders))
			}
			began := time.Now()
			j := uploadJobResult{Stage: "ticket"}
			defer func() {
				j.Seconds = time.Since(began).Seconds()
				jobs[i] = j
				if !j.Success {
					failed.Add(1)
					t.Logf("upload job stopped: stage=%s stored=%d seconds=%.1f diagnostic_stopped=%t", j.Stage, j.Stored, j.Seconds, stopped.Load())
					if stopOnFailure && stopped.CompareAndSwap(false, true) {
						firstFailureStage = j.Stage
					}
				}
			}()
			u := f.Users[100+i]
			client := 100 + i
			r := request("ticket", &u, "/api/v2/sync/tickets", map[string]any{"queue_id": 2400, "account_id": u.Account.ID}, "", client, 201, false)
			if !good(r, 201) {
				return
			}
			var ticket Ticket
			if json.Unmarshal(r.Body, &ticket) != nil || ticket.Ticket == "" {
				return
			}
			j.Stage = "claim"
			r = request("claim", nil, "/api/v2/sync/claim", map[string]string{"ticket": ticket.Ticket, "client_version": MinimumSyncerVersion}, "", client, 200, false)
			if !good(r, 200) {
				return
			}
			var claim struct {
				Token string  `json:"sync_token"`
				Job   SyncJob `json:"job"`
			}
			if json.Unmarshal(r.Body, &claim) != nil || claim.Token == "" {
				return
			}
			pollStop := make(chan struct{})
			var pollWG sync.WaitGroup
			pollWG.Add(1)
			defer func() { close(pollStop); pollWG.Wait() }()
			go func() {
				defer pollWG.Done()
				ticker := time.NewTicker(2 * time.Second)
				defer ticker.Stop()
				for {
					select {
					case <-pollStop:
						return
					case <-ticker.C:
						request("status_poll", &u, "/api/v2/sync/"+claim.Job.ID, nil, "", client, 200, false)
					}
				}
			}()
			j.Stage = "identity"
			r = request("identity", nil, "/api/v2/sync/identity", u.Account.Identity, claim.Token, client, 200, false)
			if !good(r, 200) {
				return
			}
			var state SyncJob
			if json.Unmarshal(r.Body, &state) != nil || state.State != "ready" {
				return
			}
			if auxiliary {
				observed := time.Now().UTC().Truncate(time.Microsecond)
				friends := FriendSnapshot{PlatformID: u.Account.PlatformID, OwnerPUUID: u.Account.PUUID, ObservedAt: observed, Status: "complete", Friends: []FriendIdentity{}}
				for n := 0; n < 200; n++ {
					friends.Friends = append(friends.Friends, FriendIdentity{PUUID: fmt.Sprintf("synthetic-friend-%03d", n), GameName: "Synthetic friend", TagLine: "TEST"})
				}
				j.Stage = "friends"
				r = request("friends", nil, "/api/v2/sync/friends", friends, claim.Token, client, 200, false)
				if !good(r, 200) {
					return
				}
				var receipt FriendSyncReceipt
				if json.Unmarshal(r.Body, &receipt) != nil || receipt.FriendCount != 200 || receipt.Status != "complete" {
					return
				}
				collection := CollectionUpload{OwnerPUUID: u.Account.PUUID, PlatformID: u.Account.PlatformID, Collection: Collection{Available: true, ObservedAt: &observed, ChampionIDs: []int32{}, SkinIDs: []int32{}}}
				for n := int32(1); n <= 180; n++ {
					collection.ChampionIDs = append(collection.ChampionIDs, n)
				}
				for n := int32(1); n <= 500; n++ {
					collection.SkinIDs = append(collection.SkinIDs, 1000+n)
				}
				j.Stage = "collection"
				r = request("collection", nil, "/api/v2/sync/collection", collection, claim.Token, client, 200, false)
				if !good(r, 200) {
					return
				}
				var ack struct {
					Saved bool `json:"saved"`
				}
				if json.Unmarshal(r.Body, &ack) != nil || !ack.Saved {
					return
				}
			}
			group := i / partySize
			var party []capacityUser
			if partySize > 1 {
				party = f.Users[100+group*partySize : 100+(group+1)*partySize]
			}
			// Reuse immutable synthetic details so the generator does not retain a
			// page of freshly allocated large maps for each concurrent client.
			template := capacityFullMatch(u, "1", party)
			historicalTemplate := capacityFullMatch(u, "10", party)
			lastPhase := time.Time{}
			phase := func(value string) {
				if phaseTelemetry && time.Since(lastPhase) >= 2*time.Second {
					lastPhase = time.Now()
					// Optional phase receipts are bounded and best effort, like the native client.
					request("phase", nil, "/api/v2/sync/progress", map[string]string{"phase": value}, claim.Token, client, 200, false)
				}
			}
			for offset := 0; offset < games; offset += pageSize {
				phase("reading")
				if time.Now().After(deadline) {
					j.Stage = "time_budget"
					return
				}
				end := min(offset+pageSize, games)
				ids := make([]string, 0, end-offset)
				wanted := map[string]bool{}
				for n := offset; n < end; n++ {
					id := strconv.FormatInt(baseID+int64(group*partyStride+n), 10)
					ids = append(ids, id)
					wanted[id] = true
				}
				// A known checkpoint exercises actual incremental diff filtering too.
				ids = append(ids, strconv.Itoa(1000000+(100+i)*200+1))
				j.Stage = "diff"
				r = request("diff", nil, "/api/v2/sync/diff", map[string]any{"game_ids": ids}, claim.Token, client, 200, true)
				if !good(r, 200) {
					return
				}
				var diff struct {
					Missing *[]DiffItem `json:"missing"`
				}
				if json.Unmarshal(r.Body, &diff) != nil || diff.Missing == nil {
					return
				}
				batch := []MatchUpload{}
				seen := map[string]bool{}
				for _, item := range *diff.Missing {
					if !wanted[item.RawGameID] || seen[item.RawGameID] {
						return
					}
					seen[item.RawGameID] = true
					match := template
					numericID, parseErr := strconv.ParseInt(item.RawGameID, 10, 64)
					if parseErr != nil {
						return
					}
					if numericID%10 == 0 {
						match = historicalTemplate
					}
					match.RawGameID = item.RawGameID
					batch = append(batch, match)
				}
				for at := 0; at < len(batch); at += 10 {
					phase("uploading")
					chunk := batch[at:min(at+10, len(batch))]
					j.Stage = "batch"
					r = request("batch", nil, "/api/v2/sync/batch", map[string]any{"matches": chunk}, claim.Token, client, 200, true)
					if !good(r, 200) {
						return
					}
					var result struct {
						Results []struct {
							GameID string `json:"game_id"`
							Status string `json:"status"`
						} `json:"results"`
					}
					if json.Unmarshal(r.Body, &result) != nil || len(result.Results) != len(chunk) {
						return
					}
					expected := map[string]bool{}
					for _, m := range chunk {
						expected[m.GameID()] = true
					}
					for _, item := range result.Results {
						if !expected[item.GameID] {
							return
						}
						delete(expected, item.GameID)
						switch item.Status {
						case "stored":
							j.Stored++
						case "duplicate":
							j.Duplicate++
						default:
							return
						}
					}
				}
				j.Stage = "progress"
				r = request("progress", nil, "/api/v2/sync/progress", map[string]int{"scanned": end, "pages": offset/pageSize + 1, "skipped": end - j.Stored}, claim.Token, client, 200, true)
				if !good(r, 200) {
					return
				}
				acknowledged.Add(int64(end - offset))
			}
			// Recheck all IDs: a completed job must have no missing/partial records.
			for offset := 0; offset < games; offset += 100 {
				ids := []string{}
				for n := offset; n < min(offset+100, games); n++ {
					ids = append(ids, strconv.FormatInt(baseID+int64(group*partyStride+n), 10))
				}
				j.Stage = "verify_diff"
				r = request("verify_diff", nil, "/api/v2/sync/diff", map[string]any{"game_ids": ids}, claim.Token, client, 200, true)
				if !good(r, 200) {
					return
				}
				var d struct {
					Missing *[]DiffItem `json:"missing"`
				}
				if json.Unmarshal(r.Body, &d) != nil || d.Missing == nil || len(*d.Missing) != 0 {
					return
				}
			}
			j.Stage = "complete"
			r = request("complete", nil, "/api/v2/sync/complete", map[string]string{"stop_reason": "empty_page"}, claim.Token, client, 200, false)
			if !good(r, 200) {
				return
			}
			j.Stage = "receipt"
			r = request("receipt", &u, "/api/v2/sync/"+claim.Job.ID, nil, "", client, 200, false)
			if !good(r, 200) {
				return
			}
			if json.Unmarshal(r.Body, &state) != nil || state.State != "completed" {
				return
			}
			j.Stage = "completed"
			j.Success = true
			finished.Add(1)
		}(i)
	}
	close(gate)
	jobsWG.Wait()
	close(stopBrowse)
	browseWG.Wait()
	report := uploadRoundReport{Name: label, Uploaders: uploaders, Browsers: browsers, MatchesPerUploader: games, PageSize: pageSize, PartySize: partySize, ArrivalSpreadSeconds: spread, Seconds: time.Since(start).Seconds(), RetriedRequests: retries, HTTPAttempts: len(samples), StatusCodes: map[int]int{}, Endpoints: map[string]capacityLatency{}, BrowserErrors: browserErrors, ExpectedMatches: uploaders / partySize * games, Jobs: jobs}
	report.AuxiliaryMetadata = auxiliary
	report.PhaseTelemetry = phaseTelemetry
	report.UploadGzip = os.Getenv("CAPACITY_UPLOAD_GZIP") == "yes"
	report.StopOnFailure, report.StoppedEarly, report.FirstFailureStage = stopOnFailure, stopped.Load(), firstFailureStage
	report.BackfillBrowsers = backfillBrowsers
	durations := []float64{}
	perEndpoint := map[string][]float64{}
	for _, j := range jobs {
		if j.Success {
			report.JobsCompleted++
		} else {
			report.JobsFailed++
		}
		durations = append(durations, j.Seconds*1000)
	}
	report.JobLatency = capacityPercentiles(durations)
	for _, s := range samples {
		report.StatusCodes[s.Code]++
		if s.Failed {
			report.AttemptErrors++
		}
		perEndpoint[s.Endpoint] = append(perEndpoint[s.Endpoint], s.MS)
	}
	for k, v := range perEndpoint {
		report.Endpoints[k] = capacityPercentiles(v)
	}
	store, _ := capacityStore(t)
	lo := strconv.FormatInt(baseID, 10)
	hi := strconv.FormatInt(baseID+100*partyStride, 10)
	err := store.Pool.QueryRow(context.Background(), `WITH selected AS (SELECT game_id FROM matches WHERE platform_id='LOAD' AND raw_game_id >= $1 AND raw_game_id < $2)
 SELECT (SELECT count(*) FROM selected),(SELECT count(*) FROM match_participants p JOIN selected USING(game_id)),(SELECT count(*) FROM match_augments a JOIN selected USING(game_id)),
 (SELECT count(*) FROM selected s WHERE (SELECT count(*) FROM match_participants p WHERE p.game_id=s.game_id AND p.data_complete AND p.detail_version=1)<>10 OR (SELECT count(*) FROM match_augments a WHERE a.game_id=s.game_id)<>40)`, lo, hi).Scan(&report.Matches, &report.Participants, &report.Augments, &report.IncompleteMatches)
	if err != nil {
		t.Fatal(err)
	}
	report.ExpectedHistoricalEdges = uploaders / partySize * ((games + 9) / 10)
	err = store.Pool.QueryRow(context.Background(), `WITH selected AS (SELECT game_id FROM matches WHERE platform_id='LOAD' AND raw_game_id >= $1 AND raw_game_id < $2),
 edge_players AS (SELECT a.game_id,a.puuid FROM match_augments a JOIN match_augments b ON b.game_id=a.game_id AND b.puuid=a.puuid AND b.slot=2 AND b.augment_id=a.augment_id JOIN selected s ON s.game_id=a.game_id WHERE a.slot=1)
 SELECT (SELECT count(*) FROM edge_players),
 (SELECT count(*) FROM match_participants p JOIN edge_players USING(game_id,puuid) WHERE p.payload->'details'->'challenges'->'legendaryItemUsed'=(SELECT jsonb_agg(1000+i ORDER BY i) FROM generate_series(0,290) i))`, lo, hi).Scan(&report.RepeatedAugmentHolders, &report.LargeNumericArrays)
	if err != nil {
		t.Fatal(err)
	}
	m := capacityFullMatch(f.Users[100], "1", nil)
	if err = m.Normalize(); err != nil {
		t.Fatal(err)
	}
	p, _ := json.Marshal(m.Participants[0])
	b, _ := json.Marshal(map[string]any{"matches": []MatchUpload{m, m, m, m, m, m, m, m, m, m}})
	report.ParticipantBytes, report.BatchBytes = len(p), len(b)
	compressed, _, err := EncodeSyncBatch(b)
	if err != nil {
		t.Fatal(err)
	}
	report.CompressedBatchBytes = len(compressed)
	raw, _ := json.Marshal(report)
	file, err := os.OpenFile("/results/upload-rounds.jsonl", os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0600)
	if err != nil {
		t.Fatal(err)
	}
	_, err = file.Write(append(raw, '\n'))
	file.Close()
	if err != nil {
		t.Fatal(err)
	}
	t.Log(string(raw))
	if report.JobsFailed > 0 || browserErrors > 0 || report.Matches != report.ExpectedMatches || report.IncompleteMatches > 0 {
		t.Errorf("upload acceptance failed: completed=%d/%d browser_errors=%d stored=%d/%d incomplete=%d", report.JobsCompleted, uploaders, browserErrors, report.Matches, report.ExpectedMatches, report.IncompleteMatches)
	}
	if report.RepeatedAugmentHolders != report.ExpectedHistoricalEdges || report.LargeNumericArrays != report.ExpectedHistoricalEdges {
		t.Errorf("historical edge storage incomplete: repeated holders=%d arrays=%d expected=%d", report.RepeatedAugmentHolders, report.LargeNumericArrays, report.ExpectedHistoricalEdges)
	}
}
