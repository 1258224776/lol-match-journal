package backend

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"regexp"
	"time"
)

type historyCursor struct {
	ChampionID int       `json:"champion_id,omitempty"`
	At         time.Time `json:"at"`
	ID         string    `json:"id"`
	AccountID  string    `json:"account_id"`
	QueueID    int       `json:"queue_id"`
	Patch      string    `json:"patch"`
}

var storePatchPattern = regexp.MustCompile(`^[0-9]{1,3}\.([0-9]{1,3}|\*)$`)

func validateFilter(f MatchFilter) error {
	if f.UserID == "" || f.AccountID == "" || !SupportedQueue(f.QueueID) || f.Limit < 1 || f.Limit > 50 || f.ChampionID < 0 || f.ChampionID > 1000000 {
		return ErrInvalid
	}
	if f.Patch != "" && f.Patch != "unknown" && !storePatchPattern.MatchString(f.Patch) {
		return ErrInvalid
	}
	return nil
}

func (s *Store) ListMatches(ctx context.Context, f MatchFilter) (MatchPage, error) {
	result := MatchPage{Items: []json.RawMessage{}}
	if err := validateFilter(f); err != nil {
		return result, err
	}
	a, err := s.Account(ctx, f.UserID, f.AccountID)
	if err != nil {
		return result, err
	}
	var before any
	var beforeID string
	if f.Cursor != "" {
		if len(f.Cursor) > 1024 {
			return result, ErrInvalid
		}
		b, e := base64.RawURLEncoding.DecodeString(f.Cursor)
		if e != nil {
			return result, ErrInvalid
		}
		var c historyCursor
		if json.Unmarshal(b, &c) != nil || c.At.IsZero() || len(c.ID) > 64 || c.ID == "" || c.AccountID != f.AccountID || c.QueueID != f.QueueID || c.Patch != f.Patch || c.ChampionID != f.ChampionID {
			return result, ErrInvalid
		}
		before, beforeID = c.At, c.ID
	}
	query := `SELECT row_to_json(r) FROM (
  SELECT m.game_id,m.platform_id,m.raw_game_id,m.game_created_at,m.duration_seconds,m.queue_id,m.mode AS mode_class,m.patch,m.game_version_raw,m.data_complete,m.detail_version,
   p.champion_id,p.is_win,p.kills,p.deaths,p.assists,p.damage_to_champions,p.damage_taken,p.gold_earned,p.healing,p.items,
   jsonb_build_object('augments', COALESCE((
    SELECT jsonb_agg(jsonb_build_object('slot',a.slot,'augment_id',a.augment_id) ORDER BY a.slot)
    FROM match_augments a WHERE a.game_id=m.game_id AND a.puuid=p.puuid
   ),'[]'::jsonb)) AS payload
  FROM match_participants p JOIN matches m ON m.game_id=p.game_id
  WHERE p.platform_id=$1 AND p.puuid=$2 AND p.queue_id=$3
   AND m.schema_version=2 AND m.platform_id=$1 AND m.queue_id=$3
   AND COALESCE(m.duration_seconds,0)>=240
   AND ($4='' OR m.patch LIKE replace($4,'*','%'))
   AND ($5::timestamptz IS NULL OR (p.game_created_at,p.game_id)<($5,$6))
   AND ($8::integer=0 OR p.champion_id=$8)
  ORDER BY p.game_created_at DESC,p.game_id DESC LIMIT $7) r`
	if compactStorage {
		// Keep the ordered history scan on the outer side so LIMIT can stop early.
		query = `SELECT row_to_json(r) FROM (
  SELECT m.game_id,m.platform_id,m.raw_game_id,m.game_created_at,m.duration_seconds,m.queue_id,m.mode AS mode_class,m.patch,m.game_version_raw,m.data_complete,m.detail_version,
   p.champion_id,p.is_win,p.kills,p.deaths,p.assists,p.damage_to_champions,p.damage_taken,p.gold_earned,p.healing,p.items,
   jsonb_build_object('augments', COALESCE((
    SELECT jsonb_agg(jsonb_build_object('slot',a.slot,'augment_id',a.augment_id) ORDER BY a.slot)
    FROM unnest(p.slots) WITH ORDINALITY AS a(augment_id,slot) WHERE a.augment_id IS NOT NULL
   ),'[]'::jsonb)) AS payload
  FROM (
    SELECT player_id,game_id,game_created_at FROM capacity.participants
    WHERE player_id=(SELECT player_id FROM capacity.players WHERE platform_id=$1 AND puuid=$2) AND queue_id=(SELECT $3::integer OFFSET 0)
      AND ($5::timestamptz IS NULL OR (game_created_at,game_id)<($5,$6))
      AND ($8::integer=0 OR champion_id=$8)
    ORDER BY game_created_at DESC,game_id DESC OFFSET 0
  ) h
  JOIN LATERAL (SELECT * FROM matches WHERE game_id=h.game_id OFFSET 0) m ON true
  JOIN LATERAL (SELECT * FROM capacity.participants WHERE game_id=h.game_id AND player_id=h.player_id OFFSET 0) p ON true
  WHERE m.schema_version=2 AND m.platform_id=$1 AND m.queue_id=$3
   AND COALESCE(m.duration_seconds,0)>=240
   AND ($4='' OR m.patch LIKE replace($4,'*','%'))
  ORDER BY h.game_created_at DESC,h.game_id DESC LIMIT $7) r`
	}
	rows, err := s.Pool.Query(ctx, query, a.PlatformID, a.PUUID, f.QueueID, f.Patch, before, beforeID, f.Limit+1, f.ChampionID)
	if err != nil {
		return result, err
	}
	defer rows.Close()
	for rows.Next() {
		var b []byte
		if err = rows.Scan(&b); err != nil {
			return result, err
		}
		result.Items = append(result.Items, json.RawMessage(b))
	}
	if err = rows.Err(); err != nil {
		return result, err
	}
	if len(result.Items) > f.Limit {
		result.Items = result.Items[:f.Limit]
		var last struct {
			At time.Time `json:"game_created_at"`
			ID string    `json:"game_id"`
		}
		if err = json.Unmarshal(result.Items[len(result.Items)-1], &last); err != nil {
			return result, err
		}
		b, e := json.Marshal(historyCursor{At: last.At, ID: last.ID, AccountID: f.AccountID, QueueID: f.QueueID, Patch: f.Patch, ChampionID: f.ChampionID})
		if e != nil {
			return result, e
		}
		result.Next = base64.RawURLEncoding.EncodeToString(b)
	}
	return result, nil
}

func (s *Store) MatchDetail(ctx context.Context, user, id string) (json.RawMessage, error) {
	if s.accel != nil {
		var allowed bool
		err := s.Pool.QueryRow(ctx, `SELECT EXISTS(
  SELECT 1 FROM matches m
  JOIN user_game_accounts a ON a.user_id=$1 AND a.platform_id=m.platform_id
  JOIN match_participants own ON own.game_id=m.game_id AND own.puuid=a.puuid
  WHERE m.game_id=$2 AND m.schema_version=2)`, user, id).Scan(&allowed)
		if err != nil {
			return nil, dbError(err)
		}
		if !allowed {
			return nil, ErrNotFound
		}
		if cached, ok := s.accel.GetMatchDetailL1L2(ctx, id); ok {
			return cached, nil
		}
	}
	var headerBytes []byte
	var complete bool
	var archivedGz []byte
	err := s.Pool.QueryRow(ctx, `SELECT jsonb_build_object(
  'game_id',m.game_id,'platform_id',m.platform_id,'raw_game_id',m.raw_game_id,'game_created_at',m.game_created_at,
  'duration_seconds',m.duration_seconds,'queue_id',m.queue_id,'game_mode',m.game_mode_raw,'map_id',m.map_id,'game_type',m.game_type_raw,
  'mode_class',m.mode,'patch',m.patch,'game_version_raw',m.game_version_raw,'classifier_version',m.classifier_version,'data_complete',m.data_complete,
  'detail_version',m.detail_version,'details',m.details),
  m.data_complete,
  arc.participants_gz
  FROM matches m
  LEFT JOIN match_payload_archive arc ON arc.game_id=m.game_id
  WHERE m.game_id=$2 AND m.schema_version=2 AND EXISTS(
   SELECT 1 FROM user_game_accounts a JOIN match_participants own ON own.game_id=m.game_id AND own.puuid=a.puuid
   WHERE a.user_id=$1 AND a.platform_id=m.platform_id)`, user, id).Scan(&headerBytes, &complete, &archivedGz)
	if err != nil {
		return nil, dbError(err)
	}
	var participantsRaw []byte
	if len(archivedGz) > 0 {
		participantsRaw, err = decodeParticipantsArchiveRaw(archivedGz)
		if err != nil {
			return nil, err
		}
	} else {
		err = s.Pool.QueryRow(ctx, `SELECT COALESCE(jsonb_agg(p.payload ORDER BY p.puuid),'[]'::jsonb)
  FROM match_participants p WHERE p.game_id=$1 AND p.payload IS NOT NULL`, id).Scan(&participantsRaw)
		if err != nil {
			return nil, dbError(err)
		}
	}
	if len(participantsRaw) == 0 {
		participantsRaw = []byte("[]")
	}
	var obj map[string]json.RawMessage
	if err = json.Unmarshal(headerBytes, &obj); err != nil {
		return nil, err
	}
	obj["participants"] = json.RawMessage(participantsRaw)
	out, err := json.Marshal(obj)
	if err != nil {
		return nil, err
	}
	if complete && s.accel != nil {
		s.accel.SetMatchDetailL1L2(ctx, id, out)
	}
	return out, nil
}

func (s *Store) Profile(ctx context.Context, f MatchFilter) (json.RawMessage, error) {
	if err := validateFilter(f); err != nil {
		return nil, err
	}
	a, err := s.Account(ctx, f.UserID, f.AccountID)
	if err != nil {
		return nil, err
	}
	if ready, rErr := s.accountRollupReady(ctx, a.PlatformID, a.PUUID); rErr == nil && ready {
		if out, ok, pErr := s.profileFromRollup(ctx, a, f); pErr == nil && ok {
			return out, nil
		}
	}
	var b []byte
	err = s.Pool.QueryRow(ctx, `SELECT row_to_json(r) FROM (
  SELECT count(*) AS games,count(*) FILTER(WHERE p.is_win) AS wins,
   count(*) FILTER(WHERE m.data_complete) AS complete_games,
   avg(p.kills) AS kills,avg(p.deaths) AS deaths,avg(p.assists) AS assists,
   avg(p.damage_to_champions*60.0/m.duration_seconds) AS damage_per_minute,
   avg(p.damage_taken*60.0/m.duration_seconds) AS taken_per_minute,
   avg(p.gold_earned*60.0/m.duration_seconds) AS gold_per_minute,
   avg(p.healing*60.0/m.duration_seconds) AS healing_per_minute,
   min(m.game_created_at) AS earliest_match,max(m.game_created_at) AS latest_match
  FROM matches m JOIN match_participants p ON p.game_id=m.game_id AND p.puuid=$2
  WHERE m.schema_version=2 AND m.platform_id=$1 AND m.queue_id=$3 AND COALESCE(m.duration_seconds,0)>=240 AND ($4='' OR m.patch LIKE replace($4,'*','%'))) r`, a.PlatformID, a.PUUID, f.QueueID, f.Patch).Scan(&b)
	if err != nil {
		return nil, err
	}
	var result map[string]any
	if err = decodeStoredJSON(b, &result); err != nil {
		return nil, err
	}
	radar, err := s.profileRadar(ctx, a, f)
	if err != nil {
		return nil, err
	}
	result["radar"] = radar
	var champions []byte
	err = s.Pool.QueryRow(ctx, `SELECT COALESCE(jsonb_agg(r ORDER BY games DESC,latest_match DESC,champion_id ASC),'[]'::jsonb) FROM (
 SELECT p.champion_id,count(*) AS games,count(*) FILTER(WHERE p.is_win) AS wins,
 count(p.is_win) AS decided_games,max(m.game_created_at) AS latest_match
 FROM matches m JOIN match_participants p ON p.game_id=m.game_id AND p.puuid=$2
 WHERE m.schema_version=2 AND m.platform_id=$1 AND m.queue_id=$3 AND COALESCE(m.duration_seconds,0)>=240 AND ($4='' OR m.patch LIKE replace($4,'*','%'))
 GROUP BY p.champion_id) r`, a.PlatformID, a.PUUID, f.QueueID, f.Patch).Scan(&champions)
	if err != nil {
		return nil, err
	}
	var ranking []json.RawMessage
	if err = json.Unmarshal(champions, &ranking); err != nil {
		return nil, err
	}
	result["champions"] = ranking
	result["favorite_champion"] = nil
	if len(ranking) > 0 {
		result["favorite_champion"] = ranking[0]
	}
	return json.Marshal(result)
}

func (s *Store) profileFromRollup(ctx context.Context, a Account, f MatchFilter) (json.RawMessage, bool, error) {
	var b []byte
	acc := newRadarAccumulator()
	err := s.Pool.QueryRow(ctx, `SELECT
 row_to_json((SELECT x FROM (SELECT
  COALESCE(sum(games),0)::bigint AS games,
  COALESCE(sum(wins),0)::bigint AS wins,
  COALESCE(sum(complete_games),0)::bigint AS complete_games,
  CASE WHEN COALESCE(sum(kills_n),0)>0 THEN sum(kills_sum)/sum(kills_n) END AS kills,
  CASE WHEN COALESCE(sum(deaths_n),0)>0 THEN sum(deaths_sum)/sum(deaths_n) END AS deaths,
  CASE WHEN COALESCE(sum(assists_n),0)>0 THEN sum(assists_sum)/sum(assists_n) END AS assists,
  CASE WHEN COALESCE(sum(dpm_n),0)>0 THEN sum(dpm_sum)/sum(dpm_n) END AS damage_per_minute,
  CASE WHEN COALESCE(sum(tpm_n),0)>0 THEN sum(tpm_sum)/sum(tpm_n) END AS taken_per_minute,
  CASE WHEN COALESCE(sum(gpm_n),0)>0 THEN sum(gpm_sum)/sum(gpm_n) END AS gold_per_minute,
  CASE WHEN COALESCE(sum(hpm_n),0)>0 THEN sum(hpm_sum)/sum(hpm_n) END AS healing_per_minute,
  min(earliest_match) AS earliest_match,
  max(latest_match) AS latest_match
 ) x)),
 COALESCE(sum(radar_damage_score),0), COALESCE(sum(radar_damage_raw),0), COALESCE(sum(radar_damage_n),0)::int,
 COALESCE(sum(radar_taken_score),0), COALESCE(sum(radar_taken_raw),0), COALESCE(sum(radar_taken_n),0)::int,
 COALESCE(sum(radar_part_score),0), COALESCE(sum(radar_part_raw),0), COALESCE(sum(radar_part_n),0)::int,
 COALESCE(sum(radar_gold_score),0), COALESCE(sum(radar_gold_raw),0), COALESCE(sum(radar_gold_n),0)::int,
 COALESCE(sum(radar_heal_score),0), COALESCE(sum(radar_heal_raw),0), COALESCE(sum(radar_heal_n),0)::int,
 COALESCE(sum(radar_ctrl_score),0), COALESCE(sum(radar_ctrl_raw),0), COALESCE(sum(radar_ctrl_n),0)::int
 FROM account_patch_rollup
 WHERE platform_id=$1 AND puuid=$2 AND queue_id=$3 AND ($4='' OR patch LIKE replace($4,'*','%'))`,
		a.PlatformID, a.PUUID, f.QueueID, f.Patch).Scan(
		&b,
		&acc.scores[0], &acc.raw[0], &acc.samples[0],
		&acc.scores[1], &acc.raw[1], &acc.samples[1],
		&acc.scores[2], &acc.raw[2], &acc.samples[2],
		&acc.scores[3], &acc.raw[3], &acc.samples[3],
		&acc.scores[4], &acc.raw[4], &acc.samples[4],
		&acc.scores[5], &acc.raw[5], &acc.samples[5],
	)
	if err != nil {
		return nil, false, err
	}
	var result map[string]any
	if err = decodeStoredJSON(b, &result); err != nil {
		return nil, false, err
	}
	result["radar"] = acc.result()

	var champions []byte
	err = s.Pool.QueryRow(ctx, `SELECT COALESCE(jsonb_agg(r ORDER BY games DESC,latest_match DESC,champion_id ASC),'[]'::jsonb) FROM (
 SELECT champion_id, sum(games)::bigint AS games, sum(wins)::bigint AS wins,
  sum(decided_games)::bigint AS decided_games, max(latest_match) AS latest_match
 FROM account_champion_rollup
 WHERE platform_id=$1 AND puuid=$2 AND queue_id=$3 AND ($4='' OR patch LIKE replace($4,'*','%'))
 GROUP BY champion_id) r`, a.PlatformID, a.PUUID, f.QueueID, f.Patch).Scan(&champions)
	if err != nil {
		return nil, false, err
	}
	var ranking []json.RawMessage
	if err = json.Unmarshal(champions, &ranking); err != nil {
		return nil, false, err
	}
	result["champions"] = ranking
	result["favorite_champion"] = nil
	if len(ranking) > 0 {
		result["favorite_champion"] = ranking[0]
	}
	out, err := json.Marshal(result)
	return out, err == nil, err
}

func (s *Store) Patches(ctx context.Context, user, account string, queue int) ([]string, error) {
	a, err := s.Account(ctx, user, account)
	if err != nil {
		return nil, err
	}
	if !SupportedQueue(queue) {
		return nil, ErrInvalid
	}
	result := []string{}
	query := `SELECT patch FROM (
  SELECT DISTINCT m.patch FROM matches m JOIN match_participants p ON p.game_id=m.game_id AND p.puuid=$2
  WHERE m.schema_version=2 AND m.platform_id=$1 AND m.queue_id=$3 AND COALESCE(m.duration_seconds,0)>=240
 ) r ORDER BY CASE WHEN patch='unknown' THEN 1 ELSE 0 END,
 CASE WHEN patch<>'unknown' THEN split_part(patch,'.',1)::integer END DESC,
 CASE WHEN patch<>'unknown' THEN split_part(patch,'.',2)::integer END DESC`
	if ready, rErr := s.accountRollupReady(ctx, a.PlatformID, a.PUUID); rErr == nil && ready {
		query = `SELECT patch FROM account_patch_rollup
 WHERE platform_id=$1 AND puuid=$2 AND queue_id=$3 AND games>0
 ORDER BY CASE WHEN patch='unknown' THEN 1 ELSE 0 END,
 CASE WHEN patch<>'unknown' THEN split_part(patch,'.',1)::integer END DESC,
 CASE WHEN patch<>'unknown' THEN split_part(patch,'.',2)::integer END DESC`
	}
	rows, err := s.Pool.Query(ctx, query, a.PlatformID, a.PUUID, queue)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var v string
		if err = rows.Scan(&v); err != nil {
			return nil, err
		}
		result = append(result, v)
	}
	return result, rows.Err()
}
