BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '120s';
SET LOCAL work_mem = '2MB';
SET LOCAL max_parallel_workers_per_gather = 0;
WITH valid AS MATERIALIZED (
 SELECT game_id, platform_id, queue_id, patch, duration_seconds, game_created_at
 FROM matches WHERE schema_version=2 AND data_complete AND queue_id=2400
), history AS (
 SELECT platform_id, queue_id, patch, count(*) AS games,
        min(game_created_at) AS first_game, max(game_created_at) AS last_game,
        round(avg(duration_seconds)) AS average_duration_seconds
 FROM valid GROUP BY platform_id, queue_id, patch
), heroes AS (
 SELECT v.platform_id,v.queue_id,v.patch,p.champion_id,count(*) AS picks,
        count(*) FILTER (WHERE p.is_win) AS wins,
        round(avg(p.damage_to_champions)) AS average_damage,
        round(avg(p.damage_taken)) AS average_damage_taken
 FROM valid v JOIN match_participants p USING(game_id)
 WHERE p.data_complete GROUP BY v.platform_id,v.queue_id,v.patch,p.champion_id
), selections AS MATERIALIZED (
 SELECT DISTINCT a.game_id,a.puuid,a.champion_id,a.augment_id,a.is_win
 FROM valid v JOIN match_augments a USING(game_id)
), augments AS (
 SELECT v.platform_id,v.queue_id,v.patch,a.champion_id,a.augment_id,
        count(*) AS picks,count(*) FILTER(WHERE a.is_win) AS wins
 FROM valid v JOIN selections a USING(game_id)
 GROUP BY v.platform_id,v.queue_id,v.patch,a.champion_id,a.augment_id
), pairs AS (
 SELECT v.platform_id,v.queue_id,v.patch,a.champion_id,
        a.augment_id AS first_augment,b.augment_id AS second_augment,
        count(*) AS picks,count(*) FILTER(WHERE a.is_win) AS wins
 FROM valid v JOIN selections a USING(game_id)
 JOIN selections b ON a.game_id=b.game_id AND a.puuid=b.puuid AND a.augment_id<b.augment_id
 GROUP BY v.platform_id,v.queue_id,v.patch,a.champion_id,a.augment_id,b.augment_id
 HAVING count(*)>=5
)
SELECT json_build_object(
 'schema','haidou-offline-stats/v1','generated_at',now(),
 'source','uploaded_complete_matches','queue_id',2400,
 'replica_replay_lsn',pg_last_wal_replay_lsn(),
 'history',coalesce((SELECT json_agg(h ORDER BY platform_id,patch) FROM history h),'[]'),
 'champions',coalesce((SELECT json_agg(h ORDER BY platform_id,patch,champion_id) FROM heroes h),'[]'),
 'augments',coalesce((SELECT json_agg(a ORDER BY platform_id,patch,champion_id,augment_id) FROM augments a),'[]'),
 'augment_pairs',coalesce((SELECT json_agg(p ORDER BY platform_id,patch,champion_id,first_augment,second_augment) FROM pairs p),'[]')
);
COMMIT;
