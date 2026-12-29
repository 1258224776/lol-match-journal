package backend

import (
	"context"
	"encoding/json"
	"errors"
	"math"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

type insightPlayer struct {
	GameID                                     string    `json:"game_id"`
	Patch                                      string    `json:"patch"`
	At                                         time.Time `json:"game_created_at"`
	Duration                                   int       `json:"duration_seconds"`
	Champion                                   int       `json:"champion_id"`
	Win                                        *bool     `json:"is_win"`
	PID                                        int64     `json:"-"`
	PU                                         string    `json:"-"`
	Team                                       *int      `json:"-"`
	Name                                       string    `json:"name"`
	Tag                                        string    `json:"tag"`
	Kills                                      *float64  `json:"kills"`
	Deaths                                     *float64  `json:"deaths"`
	Assists                                    *float64  `json:"assists"`
	Damage                                     *float64  `json:"damage"`
	Taken                                      *float64  `json:"taken"`
	Gold                                       *float64  `json:"gold"`
	Participation, Healing, Shielding, Control *float64
}
type companion struct {
	PUUID               string     `json:"puuid"`
	Name                string     `json:"name"`
	Tag                 string     `json:"tag"`
	Games               int        `json:"games"`
	Wins                int        `json:"wins"`
	Score               *float64   `json:"score"`
	ScoreGames          int        `json:"score_games"`
	Friend              bool       `json:"is_friend"`
	FriendStatus        string     `json:"friend_status"`
	FriendSource        string     `json:"friend_source"`
	FriendFirstSeenAt   *time.Time `json:"friend_first_seen_at,omitempty"`
	FriendLastSeenAt    *time.Time `json:"friend_last_seen_at,omitempty"`
	FriendAbsentSince   *time.Time `json:"friend_absent_since,omitempty"`
	Last                time.Time  `json:"latest"`
	Champion            int        `json:"champion_id"`
	KDA                 *float64   `json:"kda"`
	scoreTotal, k, a, d float64
	kdaGames            int
}
type heroPreference struct {
	Champion int     `json:"champion_id"`
	Games    int     `json:"games"`
	Wins     int     `json:"wins"`
	Low      float64 `json:"wilson_low"`
	High     float64 `json:"wilson_high"`
}

func wilson(wins, games int) (float64, float64) {
	if games == 0 {
		return 0, 0
	}
	n := float64(games)
	p := float64(wins) / n
	z := 1.959963984540054
	den := 1 + z*z/n
	middle := (p + z*z/(2*n)) / den
	delta := z * math.Sqrt(p*(1-p)/n+z*z/(4*n*n)) / den
	return (middle - delta) * 100, (middle + delta) * 100
}
func teamContribution(team []insightPlayer, index int) *float64 {
	if len(team) != 5 {
		return nil
	}
	vals := func(p insightPlayer) [6]*float64 {
		var heal *float64
		if p.Healing != nil && p.Shielding != nil {
			v := *p.Healing + *p.Shielding
			heal = &v
		}
		return [6]*float64{p.Damage, p.Taken, p.Participation, p.Gold, heal, p.Control}
	}
	own := vals(team[index])
	total := 0.0
	for axis, v := range own {
		if v == nil {
			return nil
		}
		lower, ties := 0, 0
		for j, p := range team {
			x := vals(p)[axis]
			if x == nil {
				return nil
			}
			if j == index {
				continue
			}
			if *x < *v {
				lower++
			} else if *x == *v {
				ties++
			}
		}
		total += (float64(lower) + float64(ties)/2) * 25
	}
	total /= 6
	return &total
}
func (s *Store) Insights(ctx context.Context, f MatchFilter) (json.RawMessage, error) {
	if err := validateFilter(f); err != nil {
		return nil, err
	}
	account, err := s.Account(ctx, f.UserID, f.AccountID)
	if err != nil {
		return nil, err
	}
	scopeKey := strconv.Itoa(f.QueueID) + ":" + f.Patch
	if cached, ok := s.loadAccountSnapshot(ctx, account.PlatformID, account.PUUID, "insights", scopeKey); ok {
		return cached, nil
	}
	var ownPID int64
	var rows pgx.Rows
	if compactStorage {
		err = s.Pool.QueryRow(ctx, `SELECT player_id FROM capacity.players WHERE platform_id=$1 AND puuid=$2`, account.PlatformID, account.PUUID).Scan(&ownPID)
		if errors.Is(err, pgx.ErrNoRows) {
			peers := map[string]*companion{}
			friendSync, fErr := s.applyFriendEvidence(ctx, f.AccountID, peers)
			if fErr != nil {
				return nil, fErr
			}
			companions := []*companion{}
			for _, c := range peers {
				if c.FriendStatus == "" {
					c.FriendStatus = "unconfirmed"
					c.FriendSource = "matches"
				}
				if knownFriend(c) {
					companions = append(companions, c)
				}
			}
			out, mErr := json.Marshal(map[string]any{"games": 0, "patch": f.Patch, "companions": companions, "highlights": rankCompanions(companions), "friend_sync": friendSync, "records": map[string][]insightPlayer{"longest": {}, "damage": {}, "taken": {}}, "heroes": []*heroPreference{}, "unknown_team_games": 0, "minimum_games": 5, "score_method": "同队五人六维分位等权平均（输出/承伤/参团/经济/友军治疗护盾/控制），六维齐全才计入。受英雄和阵容影响，非官方评分。"})
			if mErr == nil {
				s.saveAccountSnapshot(ctx, account.PlatformID, account.PUUID, "insights", scopeKey, out)
			}
			return out, mErr
		}
		if err != nil {
			return nil, dbError(err)
		}
		rows, err = s.Pool.Query(ctx, `SELECT m.game_id,m.patch,m.game_created_at,m.duration_seconds,p.champion_id,p.is_win,p.player_id,p.team_id,p.player_name,p.player_tag,
 p.kills::float8,p.deaths::float8,p.assists::float8,p.damage_to_champions::float8,p.damage_taken::float8,p.gold_earned::float8,
 p.kill_participation,p.healing_to_teammates,p.shielding_to_teammates,p.crowd_control_seconds
 FROM (
  SELECT game_id FROM capacity.participants
  WHERE player_id=$2 AND queue_id=$3 AND ($4='' OR patch LIKE replace($4,'*','%'))
  ORDER BY game_id
 ) own
 CROSS JOIN LATERAL (
  SELECT game_id,patch,game_created_at,duration_seconds FROM matches
  WHERE game_id=own.game_id AND schema_version=2 AND platform_id=$1 AND queue_id=$3
   AND COALESCE(duration_seconds,0)>=240
   AND ($4='' OR patch LIKE replace($4,'*','%')) OFFSET 0
 ) m
 CROSS JOIN LATERAL (
  SELECT champion_id,is_win,player_id,team_id,player_name,player_tag,kills,deaths,assists,
   damage_to_champions,damage_taken,gold_earned,kill_participation,
   healing_to_teammates,shielding_to_teammates,crowd_control_seconds
  FROM capacity.participants WHERE game_id=m.game_id ORDER BY player_id OFFSET 0
 ) p
 ORDER BY own.game_id`, account.PlatformID, ownPID, f.QueueID, f.Patch)
	} else {
		// Preserve account-first indexed lookups and stream matches in order; a
		// flattened join can spill a whole-table peer sort during large imports.
		rows, err = s.Pool.Query(ctx, `SELECT m.game_id,m.patch,m.game_created_at,m.duration_seconds,p.champion_id,p.is_win,p.puuid,p.team_id,p.player_name,p.player_tag,
 p.kills::float8,p.deaths::float8,p.assists::float8,p.damage_to_champions::float8,p.damage_taken::float8,p.gold_earned::float8,
 p.kill_participation,p.healing_to_teammates,p.shielding_to_teammates,p.crowd_control_seconds
 FROM (SELECT game_id FROM match_participants WHERE puuid=$2 ORDER BY game_id) own
 CROSS JOIN LATERAL (
  SELECT game_id,patch,game_created_at,duration_seconds FROM matches
  WHERE game_id=own.game_id AND schema_version=2 AND platform_id=$1 AND queue_id=$3
   AND COALESCE(duration_seconds,0)>=240
   AND ($4='' OR patch LIKE replace($4,'*','%')) OFFSET 0
 ) m
 CROSS JOIN LATERAL (
  SELECT champion_id,is_win,puuid,team_id,player_name,player_tag,kills,deaths,assists,
   damage_to_champions,damage_taken,gold_earned,kill_participation,
   healing_to_teammates,shielding_to_teammates,crowd_control_seconds
  FROM match_participants WHERE game_id=m.game_id ORDER BY puuid OFFSET 0
 ) p
 ORDER BY own.game_id`, account.PlatformID, account.PUUID, f.QueueID, f.Patch)
	}
	if err != nil {
		return nil, err
	}
	peers := map[string]*companion{}
	peersByPID := map[int64]*companion{}
	heroes := map[int]*heroPreference{}
	records := map[string][]insightPlayer{"longest": {}, "damage": {}, "taken": {}}
	total := 0
	current := ""
	group := []insightPlayer{}
	unknownTeams := 0
	flush := func() {
		var own *insightPlayer
		for i := range group {
			if (compactStorage && group[i].PID == ownPID) || (!compactStorage && group[i].PU == account.PUUID) {
				own = &group[i]
				break
			}
		}
		if own == nil {
			return
		}
		total++
		h := heroes[own.Champion]
		if h == nil {
			h = &heroPreference{Champion: own.Champion}
			heroes[own.Champion] = h
		}
		h.Games++
		if own.Win != nil && *own.Win {
			h.Wins++
		}
		for _, key := range []string{"longest", "damage", "taken"} {
			metric := func(p insightPlayer) *float64 {
				if key == "damage" {
					return p.Damage
				}
				if key == "taken" {
					return p.Taken
				}
				v := float64(p.Duration)
				return &v
			}
			if metric(*own) == nil {
				continue
			}
			list := append(records[key], *own)
			sort.Slice(list, func(i, j int) bool {
				a, b := *metric(list[i]), *metric(list[j])
				if a == b {
					return list[i].At.After(list[j].At)
				}
				return a > b
			})
			if len(list) > 3 {
				list = list[:3]
			}
			records[key] = list
		}
		if own.Team == nil {
			unknownTeams++
			return
		}
		team := []insightPlayer{}
		for _, p := range group {
			if p.Team != nil && *p.Team == *own.Team {
				team = append(team, p)
			}
		}
		for index, p := range team {
			if (compactStorage && p.PID == ownPID) || (!compactStorage && p.PU == account.PUUID) {
				continue
			}
			var c *companion
			if compactStorage {
				c = peersByPID[p.PID]
				if c == nil {
					c = &companion{}
					peersByPID[p.PID] = c
				}
			} else {
				c = peers[p.PU]
				if c == nil {
					c = &companion{PUUID: p.PU}
					peers[p.PU] = c
				}
			}
			c.Games++
			if p.Win != nil && *p.Win {
				c.Wins++
			}
			if p.At.After(c.Last) {
				c.Last = p.At
				c.Name = p.Name
				c.Tag = p.Tag
				c.Champion = p.Champion
			}
			if v := teamContribution(team, index); v != nil {
				c.ScoreGames++
				c.scoreTotal += *v
			}
			if p.Kills != nil && p.Deaths != nil && p.Assists != nil {
				c.k += *p.Kills
				c.d += *p.Deaths
				c.a += *p.Assists
				c.kdaGames++
			}
		}
	}
	for rows.Next() {
		var p insightPlayer
		if compactStorage {
			err = rows.Scan(&p.GameID, &p.Patch, &p.At, &p.Duration, &p.Champion, &p.Win, &p.PID, &p.Team, &p.Name, &p.Tag, &p.Kills, &p.Deaths, &p.Assists, &p.Damage, &p.Taken, &p.Gold, &p.Participation, &p.Healing, &p.Shielding, &p.Control)
		} else {
			err = rows.Scan(&p.GameID, &p.Patch, &p.At, &p.Duration, &p.Champion, &p.Win, &p.PU, &p.Team, &p.Name, &p.Tag, &p.Kills, &p.Deaths, &p.Assists, &p.Damage, &p.Taken, &p.Gold, &p.Participation, &p.Healing, &p.Shielding, &p.Control)
		}
		if err != nil {
			rows.Close()
			return nil, err
		}
		if p.GameID != current {
			if current != "" {
				flush()
			}
			current = p.GameID
			group = nil
		}
		group = append(group, p)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return nil, err
	}
	if len(group) > 0 {
		flush()
	}
	if compactStorage && len(peersByPID) > 0 {
		pids := make([]int64, 0, len(peersByPID))
		for pid := range peersByPID {
			pids = append(pids, pid)
		}
		pRows, pErr := s.Pool.Query(ctx, `SELECT player_id, puuid FROM capacity.players WHERE player_id = ANY($1)`, pids)
		if pErr != nil {
			return nil, pErr
		}
		for pRows.Next() {
			var pid int64
			var pu string
			if pErr = pRows.Scan(&pid, &pu); pErr != nil {
				pRows.Close()
				return nil, pErr
			}
			if c := peersByPID[pid]; c != nil {
				c.PUUID = pu
				peers[pu] = c
			}
		}
		pErr = pRows.Err()
		pRows.Close()
		if pErr != nil {
			return nil, pErr
		}
	}
	friendSync, err := s.applyFriendEvidence(ctx, f.AccountID, peers)
	if err != nil {
		return nil, err
	}
	companions := []*companion{}
	for _, c := range peers {
		if c.FriendStatus == "" {
			c.FriendStatus = "unconfirmed"
			c.FriendSource = "matches"
		}
		if c.ScoreGames > 0 {
			v := c.scoreTotal / float64(c.ScoreGames)
			c.Score = &v
		}
		if c.kdaGames > 0 {
			v := (c.k + c.a) / math.Max(1, c.d)
			c.KDA = &v
		}
		if c.Games > 0 || knownFriend(c) {
			companions = append(companions, c)
		}
	}
	sort.Slice(companions, func(i, j int) bool {
		if companions[i].Games != companions[j].Games {
			return companions[i].Games > companions[j].Games
		}
		if knownFriend(companions[i]) != knownFriend(companions[j]) {
			return knownFriend(companions[i])
		}
		if !companions[i].Last.Equal(companions[j].Last) {
			return companions[i].Last.After(companions[j].Last)
		}
		return companions[i].PUUID < companions[j].PUUID
	})
	highlights := rankCompanions(companions)
	if len(companions) > 50 {
		companions = companions[:50]
	}
	preferences := []*heroPreference{}
	for _, h := range heroes {
		h.Low, h.High = wilson(h.Wins, h.Games)
		preferences = append(preferences, h)
	}
	sort.Slice(preferences, func(i, j int) bool {
		if preferences[i].Games != preferences[j].Games {
			return preferences[i].Games > preferences[j].Games
		}
		return preferences[i].Champion < preferences[j].Champion
	})
	if len(preferences) > 20 {
		preferences = preferences[:20]
	}
	out, mErr := json.Marshal(map[string]any{"games": total, "patch": f.Patch, "companions": companions, "highlights": highlights, "friend_sync": friendSync, "records": records, "heroes": preferences, "unknown_team_games": unknownTeams, "minimum_games": 5, "score_method": "同队五人六维分位等权平均（输出/承伤/参团/经济/友军治疗护盾/控制），六维齐全才计入。受英雄和阵容影响，非官方评分。"})
	if mErr == nil {
		s.saveAccountSnapshot(ctx, account.PlatformID, account.PUUID, "insights", scopeKey, out)
	}
	return out, mErr
}
func (s *Store) MarkCompanion(ctx context.Context, user, account, puuid string, yes bool) error {
	a, e := s.Account(ctx, user, account)
	if e != nil {
		return e
	}
	if !identityPattern.MatchString(puuid) || puuid == a.PUUID {
		return ErrInvalid
	}
	var exists bool
	e = s.Pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM matches m JOIN match_participants own ON own.game_id=m.game_id AND own.puuid=$2 JOIN match_participants peer ON peer.game_id=m.game_id AND peer.puuid=$3 AND peer.team_id=own.team_id WHERE m.platform_id=$1 AND m.schema_version=2)`, a.PlatformID, a.PUUID, puuid).Scan(&exists)
	if e != nil {
		return e
	}
	if !exists {
		return ErrNotFound
	}
	_, e = s.Pool.Exec(ctx, `INSERT INTO account_companions(account_id,puuid,is_friend) VALUES($1,$2,$3) ON CONFLICT(account_id,puuid) DO UPDATE SET is_friend=EXCLUDED.is_friend`, account, puuid, yes)
	if e == nil {
		s.invalidateAccountSnapshots(ctx, a.PlatformID, a.PUUID, "insights")
	}
	return e
}

func (s *Store) AugmentStats(ctx context.Context, f MatchFilter, champion int, scope string) (json.RawMessage, error) {
	if err := validateFilter(f); err != nil {
		return nil, err
	}
	a, e := s.Account(ctx, f.UserID, f.AccountID)
	if e != nil {
		return nil, e
	}
	if champion < 0 || champion > 10000 || (scope != "personal" && scope != "observed") {
		return nil, ErrInvalid
	}
	var ownPID int64
	if compactStorage {
		e = s.Pool.QueryRow(ctx, `SELECT player_id FROM capacity.players WHERE platform_id=$1 AND puuid=$2`, a.PlatformID, a.PUUID).Scan(&ownPID)
		if errors.Is(e, pgx.ErrNoRows) {
			patchOut := f.Patch
			if patchOut == "" {
				patchOut = "unknown"
			}
			return json.Marshal(map[string]any{"items": []map[string]any{}, "patch": patchOut, "scope": scope, "champion_id": champion, "source": "仅本人已同步参与的对局；非官方、非全服，包含该版本内不同活动规则。胜率为持有后的相关性，不是选择收益。"})
		}
		if e != nil {
			return nil, dbError(e)
		}
	}
	if f.Patch == "" || strings.HasSuffix(f.Patch, ".*") {
		if compactStorage {
			e = s.Pool.QueryRow(ctx, `SELECT COALESCE((
 SELECT p.patch FROM (
  SELECT DISTINCT patch FROM capacity.participants
  WHERE player_id=$2 AND queue_id=$3 AND patch<>'unknown'
   AND ($4='' OR patch LIKE replace($4,'*','%'))
 ) p
 WHERE EXISTS (
  SELECT 1 FROM capacity.participants own
  JOIN matches m ON m.game_id=own.game_id
  WHERE own.player_id=$2 AND own.queue_id=$3 AND own.patch=p.patch
   AND m.platform_id=$1 AND m.queue_id=$3 AND m.schema_version=2 AND COALESCE(m.duration_seconds,0)>=240
 )
 ORDER BY split_part(p.patch,'.',1)::int DESC,split_part(p.patch,'.',2)::int DESC LIMIT 1
 ),CASE WHEN $4='' THEN 'unknown' ELSE $4 END)`, a.PlatformID, ownPID, f.QueueID, f.Patch).Scan(&f.Patch)
		} else {
			e = s.Pool.QueryRow(ctx, `SELECT COALESCE((
 SELECT m.patch FROM match_participants own
 CROSS JOIN LATERAL (
  SELECT patch FROM matches WHERE game_id=own.game_id AND platform_id=$1
   AND queue_id=$3 AND schema_version=2 AND COALESCE(duration_seconds,0)>=240 AND patch<>'unknown'
   AND ($4='' OR patch LIKE replace($4,'*','%')) OFFSET 0
 ) m WHERE own.puuid=$2
 ORDER BY split_part(m.patch,'.',1)::int DESC,split_part(m.patch,'.',2)::int DESC LIMIT 1
 ),CASE WHEN $4='' THEN 'unknown' ELSE $4 END)`, a.PlatformID, a.PUUID, f.QueueID, f.Patch).Scan(&f.Patch)
		}
		if e != nil {
			return nil, e
		}
	}
	// Keep both lookups tied to one owned game. Deduplicate and count within
	// that game before combining totals, avoiding a full-table augment scan or
	// a history-sized DISTINCT spill for the observed scope.
	var rows pgx.Rows
	if compactStorage {
		rows, e = s.Pool.Query(ctx, `SELECT ag.augment_id,sum(ag.games)::bigint,sum(ag.wins)::bigint
 FROM capacity.participants own
 JOIN matches m ON m.game_id=own.game_id AND m.schema_version=2
  AND m.platform_id=$1 AND m.queue_id=$3 AND COALESCE(m.duration_seconds,0)>=240 AND m.patch=$4
 CROSS JOIN LATERAL (
  SELECT augment_id,count(*) AS games,count(*) FILTER(WHERE is_win) AS wins FROM (
   SELECT DISTINCT p.player_id,a.augment_id,p.is_win
   FROM capacity.participants p
   CROSS JOIN LATERAL unnest(p.slots) AS a(augment_id)
   WHERE p.game_id=m.game_id AND a.augment_id IS NOT NULL AND a.augment_id>0
    AND ($5=0 OR p.champion_id=$5) AND ($6='observed' OR p.player_id=$2)
  ) selections GROUP BY augment_id OFFSET 0
 ) ag
 WHERE own.player_id=$2 AND own.queue_id=$3 AND own.patch=$4
 GROUP BY ag.augment_id ORDER BY sum(ag.games) DESC,ag.augment_id`, a.PlatformID, ownPID, f.QueueID, f.Patch, champion, scope)
	} else {
		rows, e = s.Pool.Query(ctx, `SELECT ag.augment_id,sum(ag.games)::bigint,sum(ag.wins)::bigint
 FROM match_participants own
 CROSS JOIN LATERAL (
  SELECT game_id FROM matches WHERE game_id=own.game_id AND schema_version=2
   AND platform_id=$1 AND queue_id=$3 AND COALESCE(duration_seconds,0)>=240 AND patch=$4 OFFSET 0
 ) m
 CROSS JOIN LATERAL (
  SELECT augment_id,count(*) AS games,count(*) FILTER(WHERE is_win) AS wins FROM (
   SELECT DISTINCT puuid,augment_id,is_win FROM match_augments
   WHERE game_id=m.game_id AND ($5=0 OR champion_id=$5) AND ($6='observed' OR puuid=$2)
  ) selections GROUP BY augment_id OFFSET 0
 ) ag WHERE own.puuid=$2
 GROUP BY ag.augment_id ORDER BY sum(ag.games) DESC,ag.augment_id`, a.PlatformID, a.PUUID, f.QueueID, f.Patch, champion, scope)
	}
	if e != nil {
		return nil, e
	}
	defer rows.Close()
	result := []map[string]any{}
	for rows.Next() {
		var id, games, wins int
		if e = rows.Scan(&id, &games, &wins); e != nil {
			return nil, e
		}
		lo, hi := wilson(wins, games)
		result = append(result, map[string]any{"augment_id": id, "games": games, "wins": wins, "win_rate": float64(wins) * 100 / float64(games), "wilson_low": lo, "wilson_high": hi})
	}
	if e = rows.Err(); e != nil {
		return nil, e
	}
	return json.Marshal(map[string]any{"items": result, "patch": f.Patch, "scope": scope, "champion_id": champion, "source": "仅本人已同步参与的对局；非官方、非全服，包含该版本内不同活动规则。胜率为持有后的相关性，不是选择收益。"})
}
