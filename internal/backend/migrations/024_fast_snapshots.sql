-- Persistent gzipped per-account analysis snapshots (annual2026 & insights)
-- for ~1ms warm reads that survive backend restarts and Redis evictions,
-- automatically invalidated inside the same transaction on match/friend writes.
CREATE TABLE IF NOT EXISTS account_analysis_snapshots (
 platform_id text NOT NULL,
 puuid text NOT NULL,
 kind text NOT NULL,
 scope_key text NOT NULL,
 payload_gz bytea NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (platform_id, puuid, kind, scope_key)
);
