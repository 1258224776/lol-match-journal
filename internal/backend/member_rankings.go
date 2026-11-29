package backend

import (
	"context"
	"encoding/json"
	"fmt"
)

type RankingFilter struct {
	Metric, Period, Patch string
	Page                  int
}
type MemberRank struct {
	ID            string   `json:"id"`
	Nickname      string   `json:"nickname"`
	AvatarVersion string   `json:"avatar_version"`
	Rank          *int     `json:"rank"`
	Value         *float64 `json:"value"`
	Games         int64    `json:"games"`
	Samples       int64    `json:"samples"`
	Wins          int64    `json:"wins"`
	IsSelf        bool     `json:"is_self"`
}
type MemberRanking struct {
	Items        []MemberRank `json:"items"`
	Mine         *MemberRank  `json:"mine"`
	Metric       string       `json:"metric"`
	Period       string       `json:"period"`
	Patch        string       `json:"patch"`
	Patches      []string     `json:"patches"`
	Page         int          `json:"page"`
	PageSize     int          `json:"page_size"`
	Total        int          `json:"total"`
	Participants int          `json:"participants"`
	MinimumGames int          `json:"minimum_games"`
}

func validRanking(f RankingFilter) bool {
	return (f.Metric == "games" || f.Metric == "damage_total" || f.Metric == "damage_avg" || f.Metric == "taken_total" || f.Metric == "taken_avg") &&
		(f.Period == "all" || f.Period == "30d") && (f.Patch == "" || storePatchPattern.MatchString(f.Patch)) && f.Page >= 1 && f.Page <= 10000
}

func (s *Store) MemberRankings(ctx context.Context, user string, f RankingFilter) (MemberRanking, error) {
	out := MemberRanking{Metric: f.Metric, Period: f.Period, Patch: f.Patch, Page: f.Page, PageSize: 50, MinimumGames: 1, Items: []MemberRank{}, Patches: []string{}}
	if !validRanking(f) || user == "" {
		return out, ErrInvalid
	}
	if f.Metric == "damage_avg" || f.Metric == "taken_avg" {
		out.MinimumGames = 5
	}
	fetch := func(ctx context.Context) (rankingSnapshot, error) {
		return s.memberRankingSnapshot(ctx, f, out.MinimumGames)
	}
	var snapshot rankingSnapshot
	var err error
	if s.rankCache != nil {
		snapshot, err = s.rankCache.get(ctx, rankingCacheKey{f.Metric, f.Period, f.Patch}, fetch)
	} else {
		snapshot, err = fetch(ctx)
	}
	if err != nil {
		return out, err
	}
	return snapshot.forMember(out, user), nil
}

func (snapshot rankingSnapshot) forMember(out MemberRanking, user string) MemberRanking {
	out.Patches = append([]string{}, snapshot.Patches...)
	start := (out.Page - 1) * out.PageSize
	for _, row := range snapshot.Members {
		row.IsSelf = row.ID == user
		if row.IsSelf {
			mine := row
			out.Mine = &mine
		}
		if row.Games > 0 {
			out.Participants++
		}
		if row.Rank != nil {
			if out.Total >= start && len(out.Items) < out.PageSize {
				out.Items = append(out.Items, row)
			}
			out.Total++
		}
	}
	return out
}

func (s *Store) memberRankingSnapshot(ctx context.Context, f RankingFilter, minimum int) (rankingSnapshot, error) {
	var out rankingSnapshot
	// SQL expressions come solely from this fixed allowlist, never from request text.
	value, samples := "games", "games"
	switch f.Metric {
	case "damage_total":
		value, samples = "damage_total", "damage_samples"
	case "taken_total":
		value, samples = "taken_total", "taken_samples"
	case "damage_avg":
		value, samples = "round(damage_total::numeric/nullif(damage_samples,0),2)", "damage_samples"
	case "taken_avg":
		value, samples = "round(taken_total::numeric/nullif(taken_samples,0),2)", "taken_samples"
	}
	query := fmt.Sprintf(`WITH owned_participants AS MATERIALIZED (
 SELECT a.user_id,a.platform_id,a.confirmed_at,a.id,p.game_id,p.is_win,p.damage_to_champions,p.damage_taken
 FROM user_game_accounts a
 CROSS JOIN LATERAL (
  SELECT game_id,is_win,damage_to_champions,damage_taken FROM match_participants
  WHERE platform_id=a.platform_id AND puuid=a.puuid AND queue_id=2400 AND is_win IS NOT NULL
  OFFSET 0
 ) p
 ), identity_matches AS (
 SELECT DISTINCT ON (p.user_id,m.game_id) p.user_id,m.game_id,m.patch,p.is_win,p.damage_to_champions,p.damage_taken
 FROM owned_participants p
 JOIN matches m ON m.game_id=p.game_id AND m.platform_id=p.platform_id
 WHERE m.schema_version=2 AND m.queue_id=2400 AND m.duration_seconds>=240
 AND (m.details->>'endOfGameResult' IS NULL OR m.details->>'endOfGameResult'='GameComplete')
 AND ($1='all' OR m.game_created_at>=now()-interval '30 days')
 ORDER BY p.user_id,m.game_id,p.confirmed_at,p.id
 ), scores AS (
 SELECT user_id,count(*) AS games,count(*) FILTER(WHERE is_win) AS wins,
 sum(damage_to_champions) AS damage_total,count(damage_to_champions) AS damage_samples,
 sum(damage_taken) AS taken_total,count(damage_taken) AS taken_samples
 FROM identity_matches WHERE ($2='' OR patch LIKE replace($2,'*','%%')) GROUP BY user_id
 ), members AS (
 SELECT u.id,COALESCE(NULLIF(u.nickname,''),'玩家·'||right(u.id,4)) AS nickname,u.avatar_version,
 COALESCE(s.games,0) AS games,COALESCE(s.wins,0) AS wins,COALESCE(%s,0) AS samples,%s AS value
 FROM users u LEFT JOIN scores s ON s.user_id=u.id
 ), ranked AS (
 SELECT *,rank() OVER(ORDER BY value DESC)::integer AS rank FROM members WHERE samples>=$3 AND value IS NOT NULL
 ) SELECT jsonb_build_object(
 'members',COALESCE((SELECT jsonb_agg(to_jsonb(m)||jsonb_build_object('rank',r.rank) ORDER BY r.rank NULLS LAST,m.id)
 FROM members m LEFT JOIN ranked r ON r.id=m.id),'[]'::jsonb),
 'patches',COALESCE((SELECT jsonb_agg(patch ORDER BY major DESC,minor DESC) FROM (
 SELECT DISTINCT patch,split_part(patch,'.',1)::integer AS major,split_part(patch,'.',2)::integer AS minor
 FROM identity_matches WHERE patch ~ '^[0-9]+\.[0-9]+$') p),'[]'::jsonb))`, samples, value)
	var raw []byte
	if err := s.Pool.QueryRow(ctx, query, f.Period, f.Patch, minimum).Scan(&raw); err != nil {
		return out, err
	}
	if err := json.Unmarshal(raw, &out); err != nil {
		return out, err
	}
	return out, nil
}
