package backend

import (
	"context"
	"encoding/json"
	"math"
	"sort"
	"strings"
	"time"
)

type insightPlayer struct {
	GameID                                     string    `json:"game_id"`
	Patch                                      string    `json:"patch"`
	At                                         time.Time `json:"game_created_at"`
	Duration                                   int       `json:"duration_seconds"`
	Champion                                   int       `json:"champion_id"`
	Win                                        *bool     `json:"is_win"`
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
	rows, err := s.Pool.Query(ctx, `SELECT m.game_id,m.patch,m.game_created_at,m.duration_seconds,p.champion_id,p.is_win,p.puuid,p.team_id,p.player_name,p.player_tag,
 p.kills::float8,p.deaths::float8,p.assists::float8,p.damage_to_champions::float8,p.damage_taken::float8,p.gold_earned::float8,
 p.kill_participation,p.healing_to_teammates,p.shielding_to_teammates,p.crowd_control_seconds
 FROM matches m JOIN match_participants own ON own.game_id=m.game_id AND own.puuid=$2 JOIN match_participants p ON p.game_id=m.game_id
 WHERE m.schema_version=2 AND m.platform_id=$1 AND m.queue_id=$3 AND ($4='' OR m.patch LIKE replace($4,'*','%'))
 ORDER BY m.game_id,p.puuid`, account.PlatformID, account.PUUID, f.QueueID, f.Patch)
	if err != nil {
		return nil, err
	}
	peers := map[string]*companion{}
	heroes := map[int]*heroPreference{}
	records := map[string][]insightPlayer{"longest": {}, "damage": {}, "taken": {}}
	total := 0
	current := ""
	group := []insightPlayer{}
	unknownTeams := 0
	flush := func() {
		var own *insightPlayer
		for i := range group {
			if group[i].PU == account.PUUID {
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
			if p.PU == account.PUUID {
				continue
			}
			c := peers[p.PU]
			if c == nil {
				c = &companion{PUUID: p.PU}
				peers[p.PU] = c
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
		if err = rows.Scan(&p.GameID, &p.Patch, &p.At, &p.Duration, &p.Champion, &p.Win, &p.PU, &p.Team, &p.Name, &p.Tag, &p.Kills, &p.Deaths, &p.Assists, &p.Damage, &p.Taken, &p.Gold, &p.Participation, &p.Healing, &p.Shielding, &p.Control); err != nil {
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
	return json.Marshal(map[string]any{"games": total, "patch": f.Patch, "companions": companions, "highlights": highlights, "friend_sync": friendSync, "records": records, "heroes": preferences, "unknown_team_games": unknownTeams, "minimum_games": 5, "score_method": "同队五人六维分位等权平均（输出/承伤/参团/经济/友军治疗护盾/控制），六维齐全才计入。受英雄和阵容影响，非官方评分。"})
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
	if f.Patch == "" || strings.HasSuffix(f.Patch, ".*") {
		e = s.Pool.QueryRow(ctx, `SELECT COALESCE((SELECT m.patch FROM matches m JOIN match_participants p ON p.game_id=m.game_id AND p.puuid=$2 WHERE m.platform_id=$1 AND m.queue_id=$3 AND m.schema_version=2 AND m.patch<>'unknown' AND ($4='' OR m.patch LIKE replace($4,'*','%')) ORDER BY split_part(m.patch,'.',1)::int DESC,split_part(m.patch,'.',2)::int DESC LIMIT 1),CASE WHEN $4='' THEN 'unknown' ELSE $4 END)`, a.PlatformID, a.PUUID, f.QueueID, f.Patch).Scan(&f.Patch)
		if e != nil {
			return nil, e
		}
	}
	rows, e := s.Pool.Query(ctx, `SELECT x.augment_id,count(*),count(*) FILTER(WHERE x.is_win) FROM (
 SELECT DISTINCT ag.game_id,ag.puuid,ag.augment_id,ag.is_win FROM match_augments ag JOIN matches m ON m.game_id=ag.game_id JOIN match_participants own ON own.game_id=m.game_id AND own.puuid=$2
 WHERE m.schema_version=2 AND m.platform_id=$1 AND m.queue_id=$3 AND m.patch=$4 AND ($5=0 OR ag.champion_id=$5) AND ($6='observed' OR ag.puuid=$2)
 ) x GROUP BY x.augment_id ORDER BY count(*) DESC,x.augment_id`, a.PlatformID, a.PUUID, f.QueueID, f.Patch, champion, scope)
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
