package store

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"time"
)

type Filter struct {
	PUUID, Patch, Mode          string
	Champion, Limit, MinSamples int
	Before                      time.Time
	BeforeID                    string
}
type Page struct {
	Items []json.RawMessage `json:"items"`
	Next  string            `json:"next_cursor,omitempty"`
}
type cursor struct {
	At time.Time `json:"at"`
	ID string    `json:"id"`
}

func ParseCursor(encoded string) (time.Time, string, error) {
	b, e := base64.RawURLEncoding.DecodeString(encoded)
	if e != nil || len(b) > 512 {
		return time.Time{}, "", fmt.Errorf("invalid cursor")
	}
	var c cursor
	e = json.Unmarshal(b, &c)
	if e != nil || c.At.IsZero() || len(c.ID) == 0 || len(c.ID) > 64 {
		return time.Time{}, "", fmt.Errorf("invalid cursor")
	}
	return c.At, c.ID, nil
}
func (s *Store) List(ctx context.Context, f Filter) (Page, error) {
	page := Page{Items: []json.RawMessage{}}
	rows, e := s.Pool.Query(ctx, `SELECT row_to_json(r) FROM (
 SELECT m.game_id,m.game_created_at,m.duration_seconds,m.mode,m.patch,
 (SELECT count(*) FROM match_participants p WHERE p.game_id=m.game_id) AS participant_count
 FROM matches m WHERE ($1='' OR EXISTS(SELECT 1 FROM match_participants p WHERE p.game_id=m.game_id AND p.puuid=$1))
 AND ($2='' OR m.patch=$2) AND ($3='' OR m.mode=$3)
 AND ($4=0 OR EXISTS(SELECT 1 FROM match_participants p WHERE p.game_id=m.game_id AND p.champion_id=$4 AND ($1='' OR p.puuid=$1)))
 AND ($5::timestamptz IS NULL OR (m.game_created_at,m.game_id)<($5,$6))
 ORDER BY m.game_created_at DESC,m.game_id DESC LIMIT $7) r`, f.PUUID, f.Patch, f.Mode, f.Champion, optionalTime(f.Before), f.BeforeID, f.Limit+1)
	if e != nil {
		return page, e
	}
	defer rows.Close()
	for rows.Next() {
		var b []byte
		if e = rows.Scan(&b); e != nil {
			return page, e
		}
		page.Items = append(page.Items, json.RawMessage(b))
	}
	if e = rows.Err(); e != nil {
		return page, e
	}
	if len(page.Items) > f.Limit {
		page.Items = page.Items[:f.Limit]
		var last struct {
			ID string    `json:"game_id"`
			At time.Time `json:"game_created_at"`
		}
		if e = json.Unmarshal(page.Items[len(page.Items)-1], &last); e != nil {
			return page, e
		}
		b, _ := json.Marshal(cursor{last.At, last.ID})
		page.Next = base64.RawURLEncoding.EncodeToString(b)
	}
	return page, nil
}
func optionalTime(t time.Time) any {
	if t.IsZero() {
		return nil
	}
	return t
}
func (s *Store) Detail(ctx context.Context, id string) (json.RawMessage, error) {
	var b []byte
	e := s.Pool.QueryRow(ctx, `SELECT jsonb_build_object(
 'game_id',m.game_id,'platform_id',m.platform_id,'raw_game_id',m.raw_game_id,'game_created_at',m.game_created_at,'duration_seconds',m.duration_seconds,'mode',m.mode,'patch',m.patch,
 'participants',COALESCE((SELECT jsonb_agg(to_jsonb(p)-'fingerprint' || jsonb_build_object('augments',COALESCE((SELECT jsonb_agg(jsonb_build_object('slot',a.slot,'augment_id',a.augment_id) ORDER BY a.slot) FROM match_augments a WHERE a.game_id=p.game_id AND a.puuid=p.puuid),'[]'::jsonb)) ORDER BY p.puuid) FROM match_participants p WHERE p.game_id=m.game_id),'[]'::jsonb),
 'timelines',COALESCE((SELECT samples_by_puuid FROM match_timelines t WHERE t.game_id=m.game_id),'{}'::jsonb)) FROM matches m WHERE game_id=$1`, id).Scan(&b)
	if e != nil {
		if e.Error() == "no rows in result set" {
			return nil, ErrNotFound
		}
		return nil, e
	}
	return b, nil
}
func (s *Store) Profile(ctx context.Context, f Filter) (json.RawMessage, error) {
	var b []byte
	e := s.Pool.QueryRow(ctx, `SELECT row_to_json(r) FROM (
 SELECT count(*) AS games,count(*) FILTER(WHERE p.is_win) AS wins,
 avg(p.kills) AS kills,avg(p.assists) AS assists,
 avg(p.damage_to_champions*60.0/m.duration_seconds) AS damage_per_minute,
 avg(p.damage_taken*60.0/m.duration_seconds) AS taken_per_minute,
 avg(p.gold_earned*60.0/m.duration_seconds) AS gold_per_minute,
 avg(p.healing*60.0/m.duration_seconds) AS healing_per_minute
 FROM match_participants p JOIN matches m USING(game_id) WHERE p.puuid=$1
 AND ($2='' OR m.patch=$2) AND ($3='' OR m.mode=$3) AND ($4=0 OR p.champion_id=$4)) r`, f.PUUID, f.Patch, f.Mode, f.Champion).Scan(&b)
	return b, e
}
func (s *Store) Augments(ctx context.Context, f Filter) ([]json.RawMessage, error) {
	items := []json.RawMessage{}
	rows, e := s.Pool.Query(ctx, `SELECT row_to_json(r) FROM (
 SELECT a.augment_id,count(*) AS games,count(*) FILTER(WHERE a.is_win) AS wins,
 round(100.0*count(*) FILTER(WHERE a.is_win)/count(*),2) AS win_rate
 FROM (SELECT DISTINCT a.game_id,a.puuid,a.augment_id,a.is_win
  FROM match_augments a JOIN matches m USING(game_id)
  WHERE ($1=0 OR a.champion_id=$1) AND ($2='' OR m.patch=$2) AND ($3='' OR m.mode=$3)
 ) a
 GROUP BY a.augment_id HAVING count(*) >= $4
 ORDER BY win_rate DESC,games DESC,a.augment_id LIMIT 100) r`, f.Champion, f.Patch, f.Mode, f.MinSamples)
	if e != nil {
		return nil, e
	}
	defer rows.Close()
	for rows.Next() {
		var b []byte
		if e = rows.Scan(&b); e != nil {
			return nil, e
		}
		items = append(items, b)
	}
	return items, rows.Err()
}
func (s *Store) Summary(ctx context.Context) (json.RawMessage, error) {
	var b []byte
	e := s.Pool.QueryRow(ctx, `SELECT jsonb_build_object('matches',(SELECT count(*) FROM matches),'players',(SELECT count(DISTINCT puuid) FROM match_participants),'augment_choices',(SELECT count(*) FROM match_augments),'latest_match',(SELECT max(game_created_at) FROM matches))`).Scan(&b)
	return b, e
}
