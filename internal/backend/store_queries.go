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
	rows, err := s.Pool.Query(ctx, `SELECT row_to_json(r) FROM (
  SELECT m.game_id,m.platform_id,m.raw_game_id,m.game_created_at,m.duration_seconds,m.queue_id,m.mode AS mode_class,m.patch,m.game_version_raw,m.data_complete,m.detail_version,
   p.champion_id,p.is_win,p.kills,p.deaths,p.assists,p.damage_to_champions,p.damage_taken,p.gold_earned,p.healing,p.items,p.payload
  FROM matches m JOIN match_participants p ON p.game_id=m.game_id AND p.puuid=$2
  WHERE m.schema_version=2 AND m.platform_id=$1 AND m.queue_id=$3 AND ($4='' OR m.patch LIKE replace($4,'*','%'))
  AND ($5::timestamptz IS NULL OR (m.game_created_at,m.game_id)<($5,$6))
  AND ($8::integer=0 OR p.champion_id=$8)
  ORDER BY m.game_created_at DESC,m.game_id DESC LIMIT $7) r`, a.PlatformID, a.PUUID, f.QueueID, f.Patch, before, beforeID, f.Limit+1, f.ChampionID)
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
	var b []byte
	err := s.Pool.QueryRow(ctx, `SELECT jsonb_build_object(
  'game_id',m.game_id,'platform_id',m.platform_id,'raw_game_id',m.raw_game_id,'game_created_at',m.game_created_at,
  'duration_seconds',m.duration_seconds,'queue_id',m.queue_id,'game_mode',m.game_mode_raw,'map_id',m.map_id,'game_type',m.game_type_raw,
  'mode_class',m.mode,'patch',m.patch,'game_version_raw',m.game_version_raw,'classifier_version',m.classifier_version,'data_complete',m.data_complete,
  'detail_version',m.detail_version,'details',m.details,
  'participants',COALESCE((SELECT jsonb_agg(p.payload ORDER BY p.puuid) FROM match_participants p WHERE p.game_id=m.game_id AND p.payload IS NOT NULL),'[]'::jsonb))
  FROM matches m WHERE m.game_id=$2 AND m.schema_version=2 AND EXISTS(
   SELECT 1 FROM user_game_accounts a JOIN match_participants own ON own.game_id=m.game_id AND own.puuid=a.puuid
   WHERE a.user_id=$1 AND a.platform_id=m.platform_id)`, user, id).Scan(&b)
	return b, dbError(err)
}

func (s *Store) Profile(ctx context.Context, f MatchFilter) (json.RawMessage, error) {
	if err := validateFilter(f); err != nil {
		return nil, err
	}
	a, err := s.Account(ctx, f.UserID, f.AccountID)
	if err != nil {
		return nil, err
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
  WHERE m.schema_version=2 AND m.platform_id=$1 AND m.queue_id=$3 AND ($4='' OR m.patch LIKE replace($4,'*','%'))) r`, a.PlatformID, a.PUUID, f.QueueID, f.Patch).Scan(&b)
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
 WHERE m.schema_version=2 AND m.platform_id=$1 AND m.queue_id=$3 AND ($4='' OR m.patch LIKE replace($4,'*','%'))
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

func (s *Store) Patches(ctx context.Context, user, account string, queue int) ([]string, error) {
	a, err := s.Account(ctx, user, account)
	if err != nil {
		return nil, err
	}
	if !SupportedQueue(queue) {
		return nil, ErrInvalid
	}
	result := []string{}
	rows, err := s.Pool.Query(ctx, `SELECT patch FROM (
  SELECT DISTINCT m.patch FROM matches m JOIN match_participants p ON p.game_id=m.game_id AND p.puuid=$2
  WHERE m.schema_version=2 AND m.platform_id=$1 AND m.queue_id=$3
 ) r ORDER BY CASE WHEN patch='unknown' THEN 1 ELSE 0 END,
 CASE WHEN patch<>'unknown' THEN split_part(patch,'.',1)::integer END DESC,
 CASE WHEN patch<>'unknown' THEN split_part(patch,'.',2)::integer END DESC`, a.PlatformID, a.PUUID, queue)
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
