-- Drop 0-scan redundant indexes that inflate write amplification during sync bursts.
DROP INDEX IF EXISTS augments_scope_idx;
DROP INDEX IF EXISTS participants_scoped_all_patches_idx;
DROP INDEX IF EXISTS augments_champion_win_idx;

-- Covering index for ListMatches pagination without touching wide heap/TOAST rows.
CREATE INDEX IF NOT EXISTS participants_list_cover_idx
ON match_participants(platform_id, puuid, queue_id, game_created_at DESC, game_id DESC)
INCLUDE (champion_id, is_win, kills, deaths, assists, damage_to_champions, damage_taken, gold_earned, healing, items, patch);

-- Partial index for 30-day member rankings on valid completed matches.
CREATE INDEX IF NOT EXISTS matches_recent_ranking_idx
ON matches(game_created_at DESC, game_id)
INCLUDE (platform_id, patch, duration_seconds)
WHERE schema_version = 2 AND queue_id = 2400 AND duration_seconds >= 240;

-- Lossless gzipped 10-player payload archive: keeps match.html 100% complete
-- while removing TOAST bloat from hot match_participants scans.
CREATE TABLE IF NOT EXISTS match_payload_archive (
 game_id text PRIMARY KEY REFERENCES matches(game_id) ON DELETE CASCADE,
 participants_gz bytea NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now()
);

-- Pre-aggregated per-(account, queue, patch) statistics, 6-axis radar sums,
-- and leaderboard-eligible rollups for O(1) Profile, Patches, and MemberRankings.
CREATE TABLE IF NOT EXISTS account_patch_rollup (
 platform_id text NOT NULL,
 puuid text NOT NULL,
 queue_id integer NOT NULL,
 patch text NOT NULL,
 games bigint NOT NULL DEFAULT 0,
 wins bigint NOT NULL DEFAULT 0,
 complete_games bigint NOT NULL DEFAULT 0,
 kills_sum double precision NOT NULL DEFAULT 0,
 kills_n bigint NOT NULL DEFAULT 0,
 deaths_sum double precision NOT NULL DEFAULT 0,
 deaths_n bigint NOT NULL DEFAULT 0,
 assists_sum double precision NOT NULL DEFAULT 0,
 assists_n bigint NOT NULL DEFAULT 0,
 dpm_sum double precision NOT NULL DEFAULT 0,
 dpm_n bigint NOT NULL DEFAULT 0,
 tpm_sum double precision NOT NULL DEFAULT 0,
 tpm_n bigint NOT NULL DEFAULT 0,
 gpm_sum double precision NOT NULL DEFAULT 0,
 gpm_n bigint NOT NULL DEFAULT 0,
 hpm_sum double precision NOT NULL DEFAULT 0,
 hpm_n bigint NOT NULL DEFAULT 0,
 earliest_match timestamptz,
 latest_match timestamptz,
 radar_damage_score double precision NOT NULL DEFAULT 0,
 radar_damage_raw double precision NOT NULL DEFAULT 0,
 radar_damage_n bigint NOT NULL DEFAULT 0,
 radar_taken_score double precision NOT NULL DEFAULT 0,
 radar_taken_raw double precision NOT NULL DEFAULT 0,
 radar_taken_n bigint NOT NULL DEFAULT 0,
 radar_part_score double precision NOT NULL DEFAULT 0,
 radar_part_raw double precision NOT NULL DEFAULT 0,
 radar_part_n bigint NOT NULL DEFAULT 0,
 radar_gold_score double precision NOT NULL DEFAULT 0,
 radar_gold_raw double precision NOT NULL DEFAULT 0,
 radar_gold_n bigint NOT NULL DEFAULT 0,
 radar_heal_score double precision NOT NULL DEFAULT 0,
 radar_heal_raw double precision NOT NULL DEFAULT 0,
 radar_heal_n bigint NOT NULL DEFAULT 0,
 radar_ctrl_score double precision NOT NULL DEFAULT 0,
 radar_ctrl_raw double precision NOT NULL DEFAULT 0,
 radar_ctrl_n bigint NOT NULL DEFAULT 0,
 rank_games bigint NOT NULL DEFAULT 0,
 rank_wins bigint NOT NULL DEFAULT 0,
 rank_damage_sum bigint NOT NULL DEFAULT 0,
 rank_damage_n bigint NOT NULL DEFAULT 0,
 rank_taken_sum bigint NOT NULL DEFAULT 0,
 rank_taken_n bigint NOT NULL DEFAULT 0,
 rank_assists_max integer,
 rank_assists_n bigint NOT NULL DEFAULT 0,
 rank_duration_max integer,
 rank_duration_n bigint NOT NULL DEFAULT 0,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (platform_id, puuid, queue_id, patch)
);

CREATE INDEX IF NOT EXISTS account_patch_rollup_ranking_idx
ON account_patch_rollup(queue_id, platform_id, puuid, patch)
WHERE queue_id = 2400;

CREATE TABLE IF NOT EXISTS account_champion_rollup (
 platform_id text NOT NULL,
 puuid text NOT NULL,
 queue_id integer NOT NULL,
 patch text NOT NULL,
 champion_id integer NOT NULL,
 games bigint NOT NULL DEFAULT 0,
 wins bigint NOT NULL DEFAULT 0,
 decided_games bigint NOT NULL DEFAULT 0,
 latest_match timestamptz,
 rank_games bigint NOT NULL DEFAULT 0,
 PRIMARY KEY (platform_id, puuid, queue_id, patch, champion_id)
);

CREATE INDEX IF NOT EXISTS account_champion_rollup_lookup_idx
ON account_champion_rollup(platform_id, puuid, queue_id, patch);

-- Track which bound accounts have completed initial rollup synchronization.
CREATE TABLE IF NOT EXISTS account_rollup_state (
 platform_id text NOT NULL,
 puuid text NOT NULL,
 synced_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (platform_id, puuid)
);

-- Exact idempotent recompute for one (platform_id, puuid, queue_id, patch) slice.
CREATE OR REPLACE FUNCTION refresh_account_patch_rollup(
 p_platform text,
 p_puuid text,
 p_queue integer,
 p_patch text
) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
 v_games bigint;
BEGIN
 DELETE FROM account_patch_rollup
 WHERE platform_id = p_platform AND puuid = p_puuid AND queue_id = p_queue AND patch = p_patch;
 DELETE FROM account_champion_rollup
 WHERE platform_id = p_platform AND puuid = p_puuid AND queue_id = p_queue AND patch = p_patch;

 WITH base AS (
  SELECT m.game_id, m.game_created_at, m.duration_seconds, m.data_complete,
   (m.queue_id = 2400 AND m.duration_seconds >= 240 AND p.is_win IS NOT NULL
    AND (m.details->>'endOfGameResult' IS NULL OR m.details->>'endOfGameResult' = 'GameComplete')) AS rank_ok,
   p.champion_id, p.is_win, p.kills, p.deaths, p.assists,
   p.damage_to_champions, p.damage_taken, p.gold_earned, p.healing
  FROM matches m
  JOIN match_participants p ON p.game_id = m.game_id AND p.puuid = p_puuid
  WHERE m.schema_version = 2 AND m.platform_id = p_platform AND m.queue_id = p_queue AND m.patch = p_patch
 ),
 radar AS (
  SELECT
   COALESCE(sum(r.damage_score),0) AS ds, COALESCE(sum(r.damage_raw),0) AS dr, count(r.damage_score) AS dn,
   COALESCE(sum(r.taken_score),0) AS ts, COALESCE(sum(r.taken_raw),0) AS tr, count(r.taken_score) AS tn,
   COALESCE(sum(r.part_score),0) AS ps, COALESCE(sum(r.part_raw),0) AS pr, count(r.part_score) AS pn,
   COALESCE(sum(r.gold_score),0) AS gs, COALESCE(sum(r.gold_raw),0) AS gr, count(r.gold_score) AS gn,
   COALESCE(sum(r.heal_score),0) AS hs, COALESCE(sum(r.heal_raw),0) AS hr, count(r.heal_score) AS hn,
   COALESCE(sum(r.ctrl_score),0) AS cs, COALESCE(sum(r.ctrl_raw),0) AS cr, count(r.ctrl_score) AS cn
  FROM base b
  CROSS JOIN LATERAL (
   SELECT
    CASE WHEN count(*)=10 AND count(*) FILTER (WHERE p.damage > '-Infinity'::double precision AND p.damage < 'Infinity'::double precision)=10 THEN (count(*) FILTER (WHERE p.damage<p.own_damage)::double precision + (count(*) FILTER (WHERE p.damage=p.own_damage)::double precision-1)/2)*100/9 END AS damage_score,
    CASE WHEN count(*)=10 AND count(*) FILTER (WHERE p.damage > '-Infinity'::double precision AND p.damage < 'Infinity'::double precision)=10 THEN max(p.own_damage) END AS damage_raw,
    CASE WHEN count(*)=10 AND count(*) FILTER (WHERE p.taken > '-Infinity'::double precision AND p.taken < 'Infinity'::double precision)=10 THEN (count(*) FILTER (WHERE p.taken<p.own_taken)::double precision + (count(*) FILTER (WHERE p.taken=p.own_taken)::double precision-1)/2)*100/9 END AS taken_score,
    CASE WHEN count(*)=10 AND count(*) FILTER (WHERE p.taken > '-Infinity'::double precision AND p.taken < 'Infinity'::double precision)=10 THEN max(p.own_taken) END AS taken_raw,
    CASE WHEN count(*)=10 AND count(*) FILTER (WHERE p.part > '-Infinity'::double precision AND p.part < 'Infinity'::double precision)=10 THEN (count(*) FILTER (WHERE p.part<p.own_part)::double precision + (count(*) FILTER (WHERE p.part=p.own_part)::double precision-1)/2)*100/9 END AS part_score,
    CASE WHEN count(*)=10 AND count(*) FILTER (WHERE p.part > '-Infinity'::double precision AND p.part < 'Infinity'::double precision)=10 THEN max(p.own_part) END AS part_raw,
    CASE WHEN count(*)=10 AND count(*) FILTER (WHERE p.gold > '-Infinity'::double precision AND p.gold < 'Infinity'::double precision)=10 THEN (count(*) FILTER (WHERE p.gold<p.own_gold)::double precision + (count(*) FILTER (WHERE p.gold=p.own_gold)::double precision-1)/2)*100/9 END AS gold_score,
    CASE WHEN count(*)=10 AND count(*) FILTER (WHERE p.gold > '-Infinity'::double precision AND p.gold < 'Infinity'::double precision)=10 THEN max(p.own_gold) END AS gold_raw,
    CASE WHEN count(*)=10 AND count(*) FILTER (WHERE p.heal > '-Infinity'::double precision AND p.heal < 'Infinity'::double precision)=10 THEN (count(*) FILTER (WHERE p.heal<p.own_heal)::double precision + (count(*) FILTER (WHERE p.heal=p.own_heal)::double precision-1)/2)*100/9 END AS heal_score,
    CASE WHEN count(*)=10 AND count(*) FILTER (WHERE p.heal > '-Infinity'::double precision AND p.heal < 'Infinity'::double precision)=10 THEN max(p.own_heal) END AS heal_raw,
    CASE WHEN count(*)=10 AND count(*) FILTER (WHERE p.ctrl > '-Infinity'::double precision AND p.ctrl < 'Infinity'::double precision)=10 THEN (count(*) FILTER (WHERE p.ctrl<p.own_ctrl)::double precision + (count(*) FILTER (WHERE p.ctrl=p.own_ctrl)::double precision-1)/2)*100/9 END AS ctrl_score,
    CASE WHEN count(*)=10 AND count(*) FILTER (WHERE p.ctrl > '-Infinity'::double precision AND p.ctrl < 'Infinity'::double precision)=10 THEN max(p.own_ctrl) END AS ctrl_raw
   FROM (
    SELECT v.*,
     max(v.damage) FILTER (WHERE v.puuid=p_puuid) OVER () AS own_damage,
     max(v.taken) FILTER (WHERE v.puuid=p_puuid) OVER () AS own_taken,
     max(v.part) FILTER (WHERE v.puuid=p_puuid) OVER () AS own_part,
     max(v.gold) FILTER (WHERE v.puuid=p_puuid) OVER () AS own_gold,
     max(v.heal) FILTER (WHERE v.puuid=p_puuid) OVER () AS own_heal,
     max(v.ctrl) FILTER (WHERE v.puuid=p_puuid) OVER () AS own_ctrl
    FROM (
     SELECT mp.puuid,
      (mp.damage_to_champions*60.0/b.duration_seconds)::double precision AS damage,
      (mp.damage_taken*60.0/b.duration_seconds)::double precision AS taken,
      (mp.kill_participation*100)::double precision AS part,
      (mp.gold_earned*60.0/b.duration_seconds)::double precision AS gold,
      ((mp.healing_to_teammates+mp.shielding_to_teammates)*60/b.duration_seconds)::double precision AS heal,
      (mp.crowd_control_seconds*60/b.duration_seconds)::double precision AS ctrl
     FROM match_participants mp WHERE mp.game_id = b.game_id OFFSET 0
    ) v
   ) p
  ) r
 ),
 agg AS (
  SELECT
   count(*) AS games,
   count(*) FILTER (WHERE is_win) AS wins,
   count(*) FILTER (WHERE data_complete) AS complete_games,
   COALESCE(sum(kills)::double precision, 0) AS kills_sum, count(kills) AS kills_n,
   COALESCE(sum(deaths)::double precision, 0) AS deaths_sum, count(deaths) AS deaths_n,
   COALESCE(sum(assists)::double precision, 0) AS assists_sum, count(assists) AS assists_n,
   COALESCE(sum(damage_to_champions*60.0/duration_seconds)::double precision, 0) AS dpm_sum, count(damage_to_champions) AS dpm_n,
   COALESCE(sum(damage_taken*60.0/duration_seconds)::double precision, 0) AS tpm_sum, count(damage_taken) AS tpm_n,
   COALESCE(sum(gold_earned*60.0/duration_seconds)::double precision, 0) AS gpm_sum, count(gold_earned) AS gpm_n,
   COALESCE(sum(healing*60.0/duration_seconds)::double precision, 0) AS hpm_sum, count(healing) AS hpm_n,
   min(game_created_at) AS earliest_match,
   max(game_created_at) AS latest_match,
   count(*) FILTER (WHERE rank_ok) AS rank_games,
   count(*) FILTER (WHERE rank_ok AND is_win) AS rank_wins,
   COALESCE(sum(damage_to_champions) FILTER (WHERE rank_ok), 0) AS rank_damage_sum,
   count(damage_to_champions) FILTER (WHERE rank_ok) AS rank_damage_n,
   COALESCE(sum(damage_taken) FILTER (WHERE rank_ok), 0) AS rank_taken_sum,
   count(damage_taken) FILTER (WHERE rank_ok) AS rank_taken_n,
   max(assists) FILTER (WHERE rank_ok) AS rank_assists_max,
   count(assists) FILTER (WHERE rank_ok) AS rank_assists_n,
   max(duration_seconds) FILTER (WHERE rank_ok) AS rank_duration_max,
   count(duration_seconds) FILTER (WHERE rank_ok) AS rank_duration_n
  FROM base
 )
 INSERT INTO account_patch_rollup(
  platform_id, puuid, queue_id, patch,
  games, wins, complete_games,
  kills_sum, kills_n, deaths_sum, deaths_n, assists_sum, assists_n,
  dpm_sum, dpm_n, tpm_sum, tpm_n, gpm_sum, gpm_n, hpm_sum, hpm_n,
  earliest_match, latest_match,
  radar_damage_score, radar_damage_raw, radar_damage_n,
  radar_taken_score, radar_taken_raw, radar_taken_n,
  radar_part_score, radar_part_raw, radar_part_n,
  radar_gold_score, radar_gold_raw, radar_gold_n,
  radar_heal_score, radar_heal_raw, radar_heal_n,
  radar_ctrl_score, radar_ctrl_raw, radar_ctrl_n,
  rank_games, rank_wins, rank_damage_sum, rank_damage_n,
  rank_taken_sum, rank_taken_n, rank_assists_max, rank_assists_n,
  rank_duration_max, rank_duration_n, updated_at
 )
 SELECT
  p_platform, p_puuid, p_queue, p_patch,
  a.games, a.wins, a.complete_games,
  a.kills_sum, a.kills_n, a.deaths_sum, a.deaths_n, a.assists_sum, a.assists_n,
  a.dpm_sum, a.dpm_n, a.tpm_sum, a.tpm_n, a.gpm_sum, a.gpm_n, a.hpm_sum, a.hpm_n,
  a.earliest_match, a.latest_match,
  r.ds, r.dr, r.dn, r.ts, r.tr, r.tn, r.ps, r.pr, r.pn,
  r.gs, r.gr, r.gn, r.hs, r.hr, r.hn, r.cs, r.cr, r.cn,
  a.rank_games, a.rank_wins, a.rank_damage_sum, a.rank_damage_n,
  a.rank_taken_sum, a.rank_taken_n, a.rank_assists_max, a.rank_assists_n,
  a.rank_duration_max, a.rank_duration_n, now()
 FROM agg a CROSS JOIN radar r
 WHERE a.games > 0;

 GET DIAGNOSTICS v_games = ROW_COUNT;
 IF v_games > 0 THEN
  INSERT INTO account_champion_rollup(
   platform_id, puuid, queue_id, patch, champion_id,
   games, wins, decided_games, latest_match, rank_games
  )
  SELECT p_platform, p_puuid, p_queue, p_patch, p.champion_id,
   count(*),
   count(*) FILTER (WHERE p.is_win),
   count(p.is_win),
   max(m.game_created_at),
   count(*) FILTER (WHERE m.queue_id = 2400 AND m.duration_seconds >= 240 AND p.is_win IS NOT NULL
    AND (m.details->>'endOfGameResult' IS NULL OR m.details->>'endOfGameResult' = 'GameComplete'))
  FROM matches m
  JOIN match_participants p ON p.game_id = m.game_id AND p.puuid = p_puuid
  WHERE m.schema_version = 2 AND m.platform_id = p_platform AND m.queue_id = p_queue AND m.patch = p_patch
  GROUP BY p.champion_id;
 END IF;
END;
$$;

-- Backfill rollups for all currently bound accounts.
DO $$
DECLARE
 rec RECORD;
 acct RECORD;
BEGIN
 FOR acct IN SELECT DISTINCT platform_id, puuid FROM user_game_accounts LOOP
  FOR rec IN
   SELECT DISTINCT m.queue_id, m.patch
   FROM match_participants p
   JOIN matches m ON m.game_id = p.game_id
   WHERE p.puuid = acct.puuid AND m.platform_id = acct.platform_id AND m.schema_version = 2
  LOOP
   PERFORM refresh_account_patch_rollup(acct.platform_id, acct.puuid, rec.queue_id, rec.patch);
  END LOOP;
  INSERT INTO account_rollup_state(platform_id, puuid, synced_at)
  VALUES (acct.platform_id, acct.puuid, now())
  ON CONFLICT (platform_id, puuid) DO UPDATE SET synced_at = now();
 END LOOP;
END;
$$;
