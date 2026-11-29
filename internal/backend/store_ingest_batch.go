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
// bounded batch. Fresh histories use one transaction and three COPY operations.
// Any existing match rolls this attempt back and retains Ingest's merge rules.
func (s *Store) ingestFreshBatch(ctx context.Context, user, account string, input []MatchUpload) ([]IngestResult, bool, error) {
	if len(input) < 1 || len(input) > 10 {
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
	uploads := append([]MatchUpload(nil), input...)
	sort.Slice(uploads, func(i, j int) bool { return uploads[i].GameID() < uploads[j].GameID() })
	patches := []string{}
	seenPatch := map[string]bool{}
	matches, participants, augments := [][]any{}, [][]any{}, [][]any{}
	results := make([]IngestResult, 0, len(input))
	for _, u := range uploads {
		if u.PlatformID != a.PlatformID || u.CollectorPUUID != a.PUUID {
			return nil, true, ErrUnauthorized
		}
		if !seenPatch[u.Patch] {
			patches = append(patches, u.Patch)
			seenPatch[u.Patch] = true
		}
		p, g, complete, e := freshParticipantRows(u)
		if e != nil {
			return nil, true, e
		}
		participants = append(participants, p...)
		augments = append(augments, g...)
		var details any
		if u.Details != nil {
			encoded, e := json.Marshal(u.Details)
			if e != nil {
				return nil, true, e
			}
			details = encoded
		}
		matches = append(matches, []any{u.GameID(), u.PlatformID, u.RawGameID, u.StartedAt, u.DurationSeconds, u.ModeClass, u.Patch, u.MetadataHash(), 2, u.QueueID, u.GameMode, u.MapID, u.GameType, u.GameVersionRaw, u.ClassifierVersion, u.DetailVersion, details, complete})
		results = append(results, IngestResult{GameID: u.GameID(), Added: len(u.Participants)})
	}
	sort.Strings(patches)
	if _, err = tx.Exec(ctx, "INSERT INTO patch_versions(patch) SELECT unnest($1::text[]) ON CONFLICT DO NOTHING", patches); err != nil {
		return nil, true, err
	}
	columns := []string{"game_id", "platform_id", "raw_game_id", "game_created_at", "duration_seconds", "mode", "patch", "fingerprint", "schema_version", "queue_id", "game_mode_raw", "map_id", "game_type_raw", "game_version_raw", "classifier_version", "detail_version", "details", "data_complete"}
	if _, err = tx.CopyFrom(ctx, pgx.Identifier{"matches"}, columns, pgx.CopyFromRows(matches)); err != nil {
		var pg *pgconn.PgError
		if errors.As(err, &pg) && pg.Code == "23505" {
			return nil, false, nil
		}
		return nil, true, err
	}
	if err = copyParticipantRows(ctx, tx, participants, augments); err != nil {
		return nil, true, err
	}
	return results, true, tx.Commit(ctx)
}
