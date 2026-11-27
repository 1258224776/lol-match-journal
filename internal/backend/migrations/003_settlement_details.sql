-- Additive enrichment of existing v2 matches; do not change match identity or
-- metadata fingerprints and do not discard previously stored statistics.
ALTER TABLE matches
 ADD COLUMN detail_version integer NOT NULL DEFAULT 0 CHECK(detail_version BETWEEN 0 AND 1),
 ADD COLUMN details jsonb CHECK(details IS NULL OR jsonb_typeof(details)='object');
ALTER TABLE match_participants
 ADD COLUMN detail_version integer NOT NULL DEFAULT 0 CHECK(detail_version BETWEEN 0 AND 1);
