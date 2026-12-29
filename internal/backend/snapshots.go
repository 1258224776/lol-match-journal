package backend

import (
	"context"
	"encoding/json"
	"time"

	"github.com/jackc/pgx/v5"
)

func (s *Store) loadAccountSnapshot(ctx context.Context, platform, puuid, kind, scopeKey string) (json.RawMessage, bool) {
	if s == nil || s.Pool == nil || platform == "" || puuid == "" {
		return nil, false
	}
	var gz []byte
	err := s.Pool.QueryRow(ctx, `SELECT payload_gz FROM account_analysis_snapshots
 WHERE platform_id=$1 AND puuid=$2 AND kind=$3 AND scope_key=$4`,
		platform, puuid, kind, scopeKey).Scan(&gz)
	if err != nil || len(gz) == 0 {
		return nil, false
	}
	raw, err := decodeParticipantsArchiveRaw(gz)
	if err != nil || len(raw) == 0 {
		return nil, false
	}
	return json.RawMessage(raw), true
}

func (s *Store) saveAccountSnapshot(ctx context.Context, platform, puuid, kind, scopeKey string, body json.RawMessage) {
	if s == nil || s.Pool == nil || platform == "" || puuid == "" || len(body) == 0 || len(body) > 4*1024*1024 {
		return
	}
	gz, err := gzipCompressBytes(body)
	if err != nil || len(gz) == 0 {
		return
	}
	opCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 2*time.Second)
	defer cancel()
	_, _ = s.Pool.Exec(opCtx, `INSERT INTO account_analysis_snapshots(platform_id, puuid, kind, scope_key, payload_gz, updated_at)
 VALUES($1, $2, $3, $4, $5, now())
 ON CONFLICT (platform_id, puuid, kind, scope_key)
 DO UPDATE SET payload_gz = EXCLUDED.payload_gz, updated_at = now()`,
		platform, puuid, kind, scopeKey, gz)
}

func invalidateAccountSnapshotsTx(ctx context.Context, tx pgx.Tx, platform string, puuids []string, kind string) error {
	if len(puuids) == 0 {
		return nil
	}
	if kind == "" {
		_, err := tx.Exec(ctx, `DELETE FROM account_analysis_snapshots WHERE platform_id=$1 AND puuid=ANY($2::text[])`, platform, puuids)
		return err
	}
	_, err := tx.Exec(ctx, `DELETE FROM account_analysis_snapshots WHERE platform_id=$1 AND puuid=ANY($2::text[]) AND kind=$3`, platform, puuids, kind)
	return err
}

func (s *Store) invalidateAccountSnapshots(ctx context.Context, platform, puuid, kind string) {
	if s == nil || s.Pool == nil || platform == "" || puuid == "" {
		return
	}
	opCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 2*time.Second)
	defer cancel()
	if kind == "" {
		_, _ = s.Pool.Exec(opCtx, `DELETE FROM account_analysis_snapshots WHERE platform_id=$1 AND puuid=$2`, platform, puuid)
		return
	}
	_, _ = s.Pool.Exec(opCtx, `DELETE FROM account_analysis_snapshots WHERE platform_id=$1 AND puuid=$2 AND kind=$3`, platform, puuid, kind)
}
