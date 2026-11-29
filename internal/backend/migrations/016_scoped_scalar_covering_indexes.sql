-- One game's numeric radar inputs can be read without its settlement payload.
-- Keep the owner history index narrow: radar derives the owner within the same
-- ten-peer window. Names/tags/JSON are deliberately not duplicated in a B-tree.
CREATE INDEX participants_radar_cover_idx
ON match_participants(game_id,puuid)
INCLUDE (damage_to_champions,damage_taken,gold_earned,kill_participation,
         healing_to_teammates,shielding_to_teammates,crowd_control_seconds);

-- Both observed and personal scope use the owned-game prefix; putting PUUID
-- in the key also limits personal reads to that player's selections. Cover the
-- champion filter and win aggregate without fetching each selection's heap row.
CREATE INDEX augments_game_cover_idx
ON match_augments(game_id,puuid,augment_id)
INCLUDE (champion_id,is_win);

-- A covering index still needs heap visibility checks on newly inserted pages.
-- Keep selection maintenance incremental as history bursts arrive; leave the
-- server's vacuum throttling, worker limits and memory settings unchanged.
ALTER TABLE match_augments SET (
 autovacuum_vacuum_threshold = 1000,
 autovacuum_vacuum_scale_factor = 0.01,
 autovacuum_vacuum_insert_threshold = 1000,
 autovacuum_vacuum_insert_scale_factor = 0.01,
 autovacuum_analyze_threshold = 500,
 autovacuum_analyze_scale_factor = 0.02
);
