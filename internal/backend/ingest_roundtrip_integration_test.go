package backend

import (
	"context"
	"encoding/json"
	"fmt"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type ingestionQueryCounter struct{ queries atomic.Int64 }

func (c *ingestionQueryCounter) TraceQueryStart(ctx context.Context, _ *pgx.Conn, _ pgx.TraceQueryStartData) context.Context {
	c.queries.Add(1)
	return ctx
}
func (c *ingestionQueryCounter) TraceQueryEnd(context.Context, *pgx.Conn, pgx.TraceQueryEndData) {}

func TestHistoryIngestionBoundedDatabaseRoundTrips(t *testing.T) {
	base, ctx := passwordIntegrationStore(t)
	cfg := base.Pool.Config()
	counter := &ingestionQueryCounter{}
	cfg.ConnConfig.Tracer = counter
	cfg.MaxConns = 1
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	s := &Store{Pool: pool}
	user := passwordIntegrationUser(t, s, "synthetic")
	account, err := s.BindAccount(ctx, user.ID, Identity{PlatformID: "HN1", PUUID: "bulk-" + user.ID})
	if err != nil {
		t.Fatal(err)
	}
	u := databaseFixture(fmt.Sprint(time.Now().UnixNano()), 2400, "16.23.1")
	u.CollectorPUUID = account.PUUID
	u.Participants[0].PUUID = account.PUUID
	u.Participants[0].Details["teamId"] = json.Number("100")
	u.Participants[0].Details["riotIdGameName"] = "批量测试"
	counter.queries.Store(0)
	result, err := s.Ingest(ctx, user.ID, account.ID, u)
	if err != nil || result.Added != 10 || result.Duplicate {
		t.Fatalf("new game: %+v %v", result, err)
	}
	calls := counter.queries.Load()
	t.Logf("fresh match SQL command calls=%d", calls)
	// COPY has its own protocol. The budget counts SQL command round trips and
	// deliberately excludes row volume, which is checked through persisted data.
	if calls > 12 {
		t.Errorf("fresh game used %d SQL command round trips; want <=12", calls)
	}
	var count, team int
	var name string
	if err = pool.QueryRow(ctx, "SELECT count(*) FROM match_participants WHERE game_id=$1", u.GameID()).Scan(&count); err != nil || count != 10 {
		t.Fatal(count, err)
	}
	if err = pool.QueryRow(ctx, "SELECT team_id,player_name FROM match_participants WHERE game_id=$1 AND puuid=$2", u.GameID(), account.PUUID).Scan(&team, &name); err != nil || team != 100 || name != "批量测试" {
		t.Fatal(team, name, err)
	}
	ids := []string{u.RawGameID, u.RawGameID}
	for i := 1; i <= 198; i++ {
		ids = append(ids, fmt.Sprint(time.Now().UnixNano()+int64(i)))
	}
	counter.queries.Store(0)
	missing, err := s.Diff(ctx, user.ID, account.ID, 2400, ids)
	if err != nil || len(missing) != 198 {
		t.Fatalf("bulk diff: %d %v", len(missing), err)
	}
	if calls = counter.queries.Load(); calls > 3 {
		t.Errorf("200-ID diff used %d SQL queries; want <=3", calls)
	}
	for i, m := range missing {
		if m.RawGameID != ids[i+2] || m.Reason != "missing" {
			t.Fatal("order/reason changed", i, m)
		}
	}
	duplicate, err := s.Ingest(ctx, user.ID, account.ID, u)
	if err != nil || !duplicate.Duplicate || duplicate.Added != 0 {
		t.Fatal("duplicate changed", duplicate, err)
	}
	t.Logf("bulk diff SQL calls=%d; persisted full participants and retry remains idempotent", calls)

	// Reserve the smallest ID for the rollback case, so COPY must encounter
	// that new row before it reaches an existing row after sorting.
	freshBase := time.Now().UnixNano()
	fresh := make([]MatchUpload, 10)
	for i := range fresh {
		fresh[i] = databaseFixture(fmt.Sprint(freshBase+int64(i)+1), 2400, "16.23.1")
		fresh[i].CollectorPUUID = account.PUUID
		fresh[i].Participants[0].PUUID = account.PUUID
		if err = fresh[i].Normalize(); err != nil {
			t.Fatal(err)
		}
	}
	counter.queries.Store(0)
	batch, used, err := s.ingestFreshBatch(ctx, user.ID, account.ID, fresh)
	if err != nil || !used || len(batch) != 10 {
		t.Fatal("fresh batch", len(batch), used, err)
	}
	if calls = counter.queries.Load(); calls > 7 {
		t.Errorf("fresh ten-game batch uses %d SQL commands", calls)
	}
	t.Logf("fresh ten-game batch SQL command calls=%d", calls)
	for _, match := range fresh {
		if err = pool.QueryRow(ctx, "SELECT count(*) FROM match_participants WHERE game_id=$1", match.GameID()).Scan(&count); err != nil || count != 10 {
			t.Fatal(count, err)
		}
	}
	newMatch := databaseFixture(fmt.Sprint(freshBase), 2400, "16.23.1")
	newMatch.CollectorPUUID = account.PUUID
	newMatch.Participants[0].PUUID = account.PUUID
	if err = newMatch.Normalize(); err != nil {
		t.Fatal(err)
	}
	if newMatch.GameID() >= fresh[0].GameID() {
		t.Fatal("rollback fixture must sort the new match before the existing match")
	}
	_, used, err = s.ingestFreshBatch(ctx, user.ID, account.ID, []MatchUpload{newMatch, fresh[0]})
	if err != nil || used {
		t.Fatal("existing match must fall back to merging", used, err)
	}
	if err = pool.QueryRow(ctx, "SELECT count(*) FROM matches WHERE game_id=$1", newMatch.GameID()).Scan(&count); err != nil || count != 0 {
		t.Fatal("fallback leaked partially inserted game", count, err)
	}
	for _, match := range []MatchUpload{newMatch, fresh[0]} {
		result, err := s.Ingest(ctx, user.ID, account.ID, match)
		if err != nil || result.Duplicate != (match.GameID() == fresh[0].GameID()) {
			t.Fatal("rollback fallback changed merge semantics", result, err)
		}
		assertBulkMatchComplete(t, ctx, s, match)
	}
}

// Both transactions reach their parent COPY before either is allowed to run.
// This covers a genuine concurrent first import, not just two sequential calls.
type ingestionCopyBarrier struct {
	ingestionQueryCounter
	reached chan struct{}
	release chan struct{}
	once    sync.Once
	copies  atomic.Int64
}

func (b *ingestionCopyBarrier) unblock() { b.once.Do(func() { close(b.release) }) }
func (b *ingestionCopyBarrier) TraceCopyFromStart(ctx context.Context, _ *pgx.Conn, data pgx.TraceCopyFromStartData) context.Context {
	if len(data.TableName) == 1 && data.TableName[0] == "matches" && b.copies.Add(1) <= 2 {
		b.reached <- struct{}{}
		select {
		case <-b.release:
		case <-ctx.Done():
		}
	}
	return ctx
}
func (*ingestionCopyBarrier) TraceCopyFromEnd(context.Context, *pgx.Conn, pgx.TraceCopyFromEndData) {
}

func TestHistoryFreshBatchConcurrentOverlapFallsBackWithoutLoss(t *testing.T) {
	base, baseCtx := passwordIntegrationStore(t)
	ctx, cancel := context.WithTimeout(baseCtx, 30*time.Second)
	defer cancel()
	barrier := &ingestionCopyBarrier{reached: make(chan struct{}, 2), release: make(chan struct{})}
	cfg := base.Pool.Config()
	cfg.MaxConns = 2
	cfg.ConnConfig.Tracer = barrier
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	defer barrier.unblock()
	s := &Store{Pool: pool}
	user := passwordIntegrationUser(t, s, "synthetic")
	account, err := s.BindAccount(ctx, user.ID, Identity{PlatformID: "HN1", PUUID: "overlap-" + user.ID})
	if err != nil {
		t.Fatal(err)
	}
	games := make([]MatchUpload, 3)
	gameBase := time.Now().UnixNano()
	for i := range games {
		games[i] = databaseFixture(fmt.Sprint(gameBase+int64(i)), 2400, "16.23.1")
		games[i].CollectorPUUID = account.PUUID
		games[i].Participants[0].PUUID = account.PUUID
		if err = games[i].Normalize(); err != nil {
			t.Fatal(err)
		}
	}
	// A missing dictionary row could serialize the transactions before COPY.
	if _, err = pool.Exec(ctx, "INSERT INTO patch_versions(patch) VALUES($1) ON CONFLICT DO NOTHING", games[0].Patch); err != nil {
		t.Fatal(err)
	}
	batches := [][]MatchUpload{{games[0], games[2]}, {games[1], games[2]}}
	type outcome struct {
		batch   int
		used    bool
		results []IngestResult
		err     error
	}
	done := make(chan outcome, 2)
	for i, input := range batches {
		go func(index int, matches []MatchUpload) {
			results, used, err := s.ingestFreshBatch(ctx, user.ID, account.ID, matches)
			done <- outcome{batch: index, used: used, results: results, err: err}
		}(i, input)
	}
	for range 2 {
		select {
		case <-barrier.reached:
		case <-ctx.Done():
			t.Fatal("both imports did not reach concurrent COPY", ctx.Err())
		}
	}
	barrier.unblock()
	var winner, fallback *outcome
	for range 2 {
		select {
		case result := <-done:
			if result.err != nil {
				t.Fatal("concurrent COPY failed", result.err)
			}
			if result.used {
				if winner != nil || len(result.results) != 2 {
					t.Fatal("expected exactly one fresh batch winner", result)
				}
				winner = &result
			} else {
				if fallback != nil || len(result.results) != 0 {
					t.Fatal("expected one clean rollback before fallback", result)
				}
				fallback = &result
			}
		case <-ctx.Done():
			t.Fatal("concurrent imports did not finish", ctx.Err())
		}
	}
	if winner == nil || fallback == nil {
		t.Fatal("overlap must produce one commit and one fallback")
	}
	rolledBack := batches[fallback.batch][0]
	var count int
	if err = pool.QueryRow(ctx, "SELECT count(*) FROM matches WHERE game_id=$1", rolledBack.GameID()).Scan(&count); err != nil || count != 0 {
		t.Fatal("losing COPY retained its earlier unique row", count, err)
	}
	for _, match := range batches[fallback.batch] {
		result, err := s.Ingest(ctx, user.ID, account.ID, match)
		shared := match.GameID() == games[2].GameID()
		wantAdded := 10
		if shared {
			wantAdded = 0
		}
		if err != nil || result.Duplicate != shared || result.Added != wantAdded {
			t.Fatal("fallback failed to merge overlap idempotently", result, err)
		}
	}
	for _, match := range games {
		assertBulkMatchComplete(t, ctx, s, match)
		result, err := s.Ingest(ctx, user.ID, account.ID, match)
		if err != nil || !result.Duplicate || result.Added != 0 {
			t.Fatal("retry after concurrent fallback was not idempotent", result, err)
		}
		assertBulkMatchComplete(t, ctx, s, match)
	}
	ids := []string{games[0].RawGameID, games[1].RawGameID, games[2].RawGameID}
	if missing, err := s.Diff(ctx, user.ID, account.ID, 2400, ids); err != nil || len(missing) != 0 {
		t.Fatal("finished overlap still requests repair", missing, err)
	}
	t.Log("two simultaneous fresh batches: one commit, one full rollback, three complete idempotent matches")
}

func assertBulkMatchComplete(t *testing.T, ctx context.Context, s *Store, expected MatchUpload) {
	t.Helper()
	var complete bool
	var fingerprint string
	var version, count int
	var details []byte
	if err := s.Pool.QueryRow(ctx, "SELECT data_complete,fingerprint,detail_version,details FROM matches WHERE game_id=$1", expected.GameID()).Scan(&complete, &fingerprint, &version, &details); err != nil || !complete || fingerprint != expected.MetadataHash() || version != expected.DetailVersion {
		t.Fatal("match metadata or completeness changed", expected.GameID(), err)
	}
	var storedDetails map[string]any
	if err := decodeStoredJSON(details, &storedDetails); err != nil || hashJSON(storedDetails) != hashJSON(expected.Details) {
		t.Fatal("match details changed", expected.GameID(), err)
	}
	if err := s.Pool.QueryRow(ctx, "SELECT count(*) FROM match_participants WHERE game_id=$1", expected.GameID()).Scan(&count); err != nil || count != len(expected.Participants) {
		t.Fatal("missing or duplicate participants", expected.GameID(), count, err)
	}
	archivedByPUUID := map[string]Participant{}
	var arcGz []byte
	if err := s.Pool.QueryRow(ctx, "SELECT participants_gz FROM match_payload_archive WHERE game_id=$1", expected.GameID()).Scan(&arcGz); err == nil && len(arcGz) > 0 {
		list, err := decodeParticipantsArchive(arcGz)
		if err != nil {
			t.Fatal("archived participants corrupt", expected.GameID(), err)
		}
		for _, p := range list {
			archivedByPUUID[p.PUUID] = p
		}
	}
	wantAugments := 0
	for _, participant := range expected.Participants {
		var payload []byte
		if err := s.Pool.QueryRow(ctx, "SELECT payload,fingerprint,data_complete FROM match_participants WHERE game_id=$1 AND puuid=$2", expected.GameID(), participant.PUUID).Scan(&payload, &fingerprint, &complete); err != nil || !complete || fingerprint != participant.Fingerprint() {
			t.Fatal("participant missing or changed", expected.GameID(), participant.PUUID, err)
		}
		var stored Participant
		if len(payload) > 0 {
			if err := decodeStoredJSON(payload, &stored); err != nil || stored.Fingerprint() != participant.Fingerprint() {
				t.Fatal("participant payload changed", expected.GameID(), participant.PUUID, err)
			}
		} else if archived, ok := archivedByPUUID[participant.PUUID]; !ok || archived.Fingerprint() != participant.Fingerprint() {
			t.Fatal("archived participant payload missing or changed", expected.GameID(), participant.PUUID)
		}
		for _, augment := range participant.Augments {
			wantAugments++
			if err := s.Pool.QueryRow(ctx, `SELECT count(*) FROM match_augments WHERE game_id=$1 AND puuid=$2 AND slot=$3 AND augment_id=$4 AND champion_id=$5 AND is_win=$6 AND platform_id=$7 AND patch=$8 AND queue_id=$9`, expected.GameID(), participant.PUUID, augment.Slot, augment.ID, participant.ChampionID, participant.Win, expected.PlatformID, expected.Patch, expected.QueueID).Scan(&count); err != nil || count != 1 {
				t.Fatal("augment selection missing or changed", expected.GameID(), participant.PUUID, augment, err)
			}
		}
	}
	if err := s.Pool.QueryRow(ctx, "SELECT count(*) FROM match_augments WHERE game_id=$1", expected.GameID()).Scan(&count); err != nil || count != wantAugments {
		t.Fatal("missing or duplicate augment rows", expected.GameID(), count, err)
	}
}
