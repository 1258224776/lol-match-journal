-- Bulk history imports create enough new/updated rows to lose index-only reads
-- long before the default 20% vacuum threshold. Keep maintenance incremental;
-- this does not disable throttling or change the host's worker/memory limits.
ALTER TABLE match_participants SET (
 autovacuum_vacuum_threshold = 1000,
 autovacuum_vacuum_scale_factor = 0.01,
 autovacuum_vacuum_insert_threshold = 1000,
 autovacuum_vacuum_insert_scale_factor = 0.01,
 autovacuum_analyze_threshold = 500,
 autovacuum_analyze_scale_factor = 0.02
);
