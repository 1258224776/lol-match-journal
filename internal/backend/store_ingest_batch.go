package backend

import (
	"context"
	"encoding/json"
	"errors"
	"sort"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// The HTTP handler has already normalized and validated every match in this
// bounded batch. Fresh histories use one transaction and four COPY operations.
// Any existing match rolls this attempt back and retains Ingest's merge rules.
func (s *Store) ingestFreshBatch(ctx context.Context, user, account string, input []MatchUpload) ([]IngestResult, bool, error) {
	if len(input) < 1 || len(input) > 25 {
		return nil, true, ErrInvalid
	}
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return nil, true, err
	}
	defer tx.Rollback(ctx)
	a, err := scanAccount(tx.QueryRow(ctx, "SELECT "+accountColumns+" FROM user_game_accounts WHERE user_id=$1 AND id=$2 FOR SHARE", user, account))
	if err != nil {
		return nil, true, err
	}
	results, conflict, err := bulkInsertFreshMatches(ctx, tx, a, input)
	if err != nil {
		return nil, true, err
	}
	if conflict {
		return nil, false, nil
	}
	return results, true, tx.Commit(ctx)
}

// ingestBatchFast partitions a bounded batch into already-known matches vs
// fresh matches via a single primary-key lookup, bulk-COPYs all fresh matches
// in one transaction, and returns only pre-existing matches for per-match
// conflict/merge handling in Ingest. When friends sync overlapping games
// concurrently, this prevents one shared match from forcing 14 fresh matches to
// roll back into slow per-match transactions.
func (s *Store) ingestBatchFast(ctx context.Context, user, account string, input []MatchUpload) ([]IngestResult, []MatchUpload, error) {
	if len(input) < 1 || len(input) > 25 {
		return nil, nil, ErrInvalid
	}
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return nil, nil, err
	}
	defer tx.Rollback(ctx)
	a, err := scanAccount(tx.QueryRow(ctx, "SELECT "+accountColumns+" FROM user_game_accounts WHERE user_id=$1 AND id=$2 FOR SHARE", user, account))
	if err != nil {
		return nil, nil, err
	}
	gameIDs := make([]string, len(input))
	for i, u := range input {
		if u.PlatformID != a.PlatformID || u.CollectorPUUID != a.PUUID {
			return nil, nil, ErrUnauthorized
		}
		gameIDs[i] = u.GameID()
	}
	rows, err := tx.Query(ctx, "SELECT game_id FROM matches WHERE game_id = ANY($1::text[])", gameIDs)
	if err != nil {
		return nil, nil, err
	}
	existing := make(map[string]bool)
	for rows.Next() {
		var id string
		if err = rows.Scan(&id); err != nil {
			rows.Close()
			return nil, nil, err
		}
		existing[id] = true
	}
	if err = rows.Err(); err != nil {
		rows.Close()
		return nil, nil, err
	}
	rows.Close()

	if len(existing) == len(input) {
		return nil, input, nil
	}
	var fresh, rest []MatchUpload
	if len(existing) == 0 {
		fresh = input
	} else {
		fresh = make([]MatchUpload, 0, len(input)-len(existing))
		rest = make([]MatchUpload, 0, len(existing))
		for _, u := range input {
			if existing[u.GameID()] {
				rest = append(rest, u)
			} else {
				fresh = append(fresh, u)
			}
		}
	}
	results, conflict, err := bulkInsertFreshMatches(ctx, tx, a, fresh)
	if err != nil {
		return nil, nil, err
	}
	if conflict {
		// Another concurrent uploader inserted one of `fresh` between our
		// pre-check and COPY. Roll back cleanly and fall back per match.
		return nil, input, nil
	}
	if err = tx.Commit(ctx); err != nil {
		return nil, nil, err
	}
	return results, rest, nil
}

func bulkInsertFreshMatches(ctx context.Context, tx pgx.Tx, a Account, input []MatchUpload) ([]IngestResult, bool, error) {
	uploads := append([]MatchUpload(nil), input...)
	sort.Slice(uploads, func(i, j int) bool { return uploads[i].GameID() < uploads[j].GameID() })
	patches := make([]string, 0, 4)
	seenPatch := map[string]bool{}
	matches := make([][]any, 0, len(uploads))
	participants := make([][]any, 0, len(uploads)*10)
	augments := make([][]any, 0, len(uploads)*40)
	archives := make([][]any, 0, len(uploads))
	completes := make([]bool, 0, len(uploads))
	results := make([]IngestResult, 0, len(uploads))
	for _, u := range uploads {
		if u.PlatformID != a.PlatformID || u.CollectorPUUID != a.PUUID {
			return nil, false, ErrUnauthorized
		}
		if !seenPatch[u.Patch] {
			patches = append(patches, u.Patch)
			seenPatch[u.Patch] = true
		}
		p, g, arcGz, complete, e := freshParticipantRows(u)
		if e != nil {
			return nil, false, e
		}
		participants = append(participants, p...)
		augments = append(augments, g...)
		archives = append(archives, []any{u.GameID(), arcGz})
		completes = append(completes, complete)
		var details any
		if u.Details != nil {
			encoded, e := json.Marshal(u.Details)
			if e != nil {
				return nil, false, e
			}
			details = encoded
		}
		matches = append(matches, []any{u.GameID(), u.PlatformID, u.RawGameID, u.StartedAt, u.DurationSeconds, u.ModeClass, u.Patch, u.MetadataHash(), 2, u.QueueID, u.GameMode, u.MapID, u.GameType, u.GameVersionRaw, u.ClassifierVersion, u.DetailVersion, details, complete})
		results = append(results, IngestResult{GameID: u.GameID(), Added: len(u.Participants)})
	}
	sort.Strings(patches)
	if _, err := tx.Exec(ctx, "INSERT INTO patch_versions(patch) SELECT unnest($1::text[]) ON CONFLICT DO NOTHING", patches); err != nil {
		return nil, false, err
	}
	columns := []string{"game_id", "platform_id", "raw_game_id", "game_created_at", "duration_seconds", "mode", "patch", "fingerprint", "schema_version", "queue_id", "game_mode_raw", "map_id", "game_type_raw", "game_version_raw", "classifier_version", "detail_version", "details", "data_complete"}
	if _, err := tx.CopyFrom(ctx, pgx.Identifier{"matches"}, columns, pgx.CopyFromRows(matches)); err != nil {
		var pg *pgconn.PgError
		if errors.As(err, &pg) && pg.Code == "23505" {
			return nil, true, nil
		}
		return nil, false, err
	}
	if err := copyParticipantRows(ctx, tx, participants, augments, archives); err != nil {
		return nil, false, err
	}
	if err := updateRollupsFreshBatch(ctx, tx, uploads, completes); err != nil {
		return nil, false, err
	}
	return results, false, nil
}
