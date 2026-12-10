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
	GameName   string            `json:"game_name"`
	TagLine    string            `json:"tag_line"`
	PlatformID string            `json:"platform_id"`
	Nickname   string            `json:"nickname"` // Display alias for older clients.
	Rank       *int              `json:"rank"`
	Value      *float64          `json:"value"`
	Games      int64             `json:"games"`
	Samples    int64             `json:"samples"`
	Wins       int64             `json:"wins"`
	IsSelf     bool              `json:"is_self"`
	Collection *RankedCollection `json:"collection,omitempty"`
}
type MemberRanking struct {
	Items             []MemberRank    `json:"items"`
	MyAccounts        []MemberRank    `json:"my_accounts"`
	Mine              *MemberRank     `json:"mine"`
	Metric            string          `json:"metric"`
	Period            string          `json:"period"`
	Patch             string          `json:"patch"`
	Patches           []string        `json:"patches"`
	Page              int             `json:"page"`
	PageSize          int             `json:"page_size"`
	Total             int             `json:"total"`
	Participants      int             `json:"participants"`
	MinimumGames      int             `json:"minimum_games"`
	PriceUnit         string          `json:"price_unit,omitempty"`
	PriceBasis        string          `json:"price_basis,omitempty"`
	PriceAsOf         string          `json:"price_as_of,omitempty"`
	ScoreBasis        string          `json:"score_basis,omitempty"`
	ScoreTiers        []SkinScoreTier `json:"score_tiers,omitempty"`
	ScoreLimitedBonus int             `json:"score_limited_bonus,omitempty"`
}

// These fixed SQL fragments select only the columns required by the active board.
type rankingMetric struct {
	participantColumn string
	aggregate         string
	minimum           int
}

var rankingMetrics = map[string]rankingMetric{
	"games":         {"1", "count(*)", 1},
	"damage_total":  {"damage_to_champions", "sum(measure)", 1},
	"damage_avg":    {"damage_to_champions", "round(avg(measure),2)", 5},
	"taken_total":   {"damage_taken", "sum(measure)", 1},
	"taken_avg":     {"damage_taken", "round(avg(measure),2)", 5},
	"assists_peak":  {"assists", "max(measure)", 1},
	"longest_game":  {"1", "max(measure)", 1}, // Duration comes from matches.
	"champion_pool": {"nullif(champion_id,0)", "count(DISTINCT measure)", 1},
}

func validRanking(f RankingFilter) bool {
	if f.Page < 1 || f.Page > 10000 {
		return false
	}
	if skinMetric(f.Metric) {
		return f.Period == "all" && f.Patch == ""
	}
	_, ok := rankingMetrics[f.Metric]
	return ok && (f.Period == "all" || f.Period == "30d") && (f.Patch == "" || storePatchPattern.MatchString(f.Patch))
}

func (s *Store) MemberRankings(ctx context.Context, user string, f RankingFilter) (MemberRanking, error) {
	out := MemberRanking{Metric: f.Metric, Period: f.Period, Patch: f.Patch, Page: f.Page, PageSize: 50, MinimumGames: 1, Items: []MemberRank{}, Patches: []string{}}
	if !validRanking(f) || user == "" {
		return out, ErrInvalid
	}
	out.MinimumGames = rankingMetrics[f.Metric].minimum
	fetch := func(ctx context.Context) (rankingSnapshot, error) {
		if skinMetric(f.Metric) {
			return s.skinRankingSnapshot(ctx, f.Metric)
		}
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
	out.MyAccounts = []MemberRank{}
	start := (out.Page - 1) * out.PageSize
	out.PriceUnit, out.PriceBasis, out.PriceAsOf = snapshot.PriceUnit, snapshot.PriceBasis, snapshot.PriceAsOf
	out.ScoreBasis, out.ScoreTiers = snapshot.ScoreBasis, snapshot.ScoreTiers
	out.ScoreLimitedBonus = snapshot.ScoreLimitedBonus
	for _, account := range snapshot.Members {
		row := account.MemberRank
		row.IsSelf = account.OwnerID == user
		if row.IsSelf {
			out.MyAccounts = append(out.MyAccounts, row)
			if out.Mine == nil {
				out.Mine = &row
			}
		}
		if row.Games > 0 || row.Collection != nil {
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
	if f.Period == "all" {
		if snap, ok, err := s.memberRankingSnapshotFromRollup(ctx, f, minimum); err == nil && ok {
			return snap, nil
		}
	}
	var out rankingSnapshot
	metric := rankingMetrics[f.Metric]
	measure := "p.measure"
	if f.Metric == "longest_game" {
		measure = "m.duration_seconds"
	}
	query := fmt.Sprintf(`WITH owned_participants AS MATERIALIZED (
 SELECT a.id AS account_id,a.platform_id,p.game_id,p.is_win,p.measure
 FROM user_game_accounts a
 CROSS JOIN LATERAL (
  SELECT game_id,is_win,%s AS measure FROM match_participants
  WHERE platform_id=a.platform_id AND puuid=a.puuid AND queue_id=2400 AND is_win IS NOT NULL
  OFFSET 0
 ) p
 ), identity_matches AS (
 SELECT p.account_id,m.patch,p.is_win,%s AS measure
 FROM owned_participants p
 JOIN matches m ON m.game_id=p.game_id AND m.platform_id=p.platform_id
 WHERE m.schema_version=2 AND m.queue_id=2400 AND m.duration_seconds>=240
 AND (m.details->>'endOfGameResult' IS NULL OR m.details->>'endOfGameResult'='GameComplete')
 AND ($1='all' OR m.game_created_at>=now()-interval '30 days')
 ), scores AS (
 SELECT account_id,count(*) AS games,count(*) FILTER(WHERE is_win) AS wins,count(measure) AS samples,%s AS value
 FROM identity_matches WHERE ($2='' OR patch LIKE replace($2,'*','%%')) GROUP BY account_id
 ), members AS (
 SELECT a.id,a.user_id AS owner_id,a.game_name,a.tag_line,a.platform_id,
 COALESCE(s.games,0) AS games,COALESCE(s.wins,0) AS wins,COALESCE(s.samples,0) AS samples,s.value
 FROM user_game_accounts a LEFT JOIN scores s ON s.account_id=a.id
 ), ranked AS (
 SELECT id,rank() OVER(ORDER BY value DESC)::integer AS rank FROM members WHERE samples>=$3 AND value IS NOT NULL
 ) SELECT jsonb_build_object(
 'members',COALESCE((SELECT jsonb_agg((to_jsonb(m)-'id')||jsonb_build_object('rank',r.rank) ORDER BY r.rank NULLS LAST,m.platform_id,m.game_name,m.tag_line,m.id)
 FROM members m LEFT JOIN ranked r ON r.id=m.id),'[]'::jsonb),
 'patches',COALESCE((SELECT jsonb_agg(patch ORDER BY major DESC,minor DESC) FROM (
 SELECT DISTINCT patch,split_part(patch,'.',1)::integer AS major,split_part(patch,'.',2)::integer AS minor
 FROM identity_matches WHERE patch ~ '^[0-9]+\.[0-9]+$') p),'[]'::jsonb))`, metric.participantColumn, measure, metric.aggregate)
	var raw []byte
	if err := s.Pool.QueryRow(ctx, query, f.Period, f.Patch, minimum).Scan(&raw); err != nil {
		return out, err
	}
	if err := json.Unmarshal(raw, &out); err != nil {
		return out, err
	}
	for i := range out.Members {
		row := &out.Members[i]
		row.Nickname = row.displayAlias()
	}
	return out, nil
}

func (s *Store) memberRankingSnapshotFromRollup(ctx context.Context, f RankingFilter, minimum int) (rankingSnapshot, bool, error) {
	var allReady bool
	err := s.Pool.QueryRow(ctx, `SELECT NOT EXISTS(
 SELECT 1 FROM user_game_accounts a
 LEFT JOIN account_rollup_state s ON s.platform_id=a.platform_id AND s.puuid=a.puuid
 WHERE s.puuid IS NULL)`).Scan(&allReady)
	if err != nil || !allReady {
		return rankingSnapshot{}, false, err
	}
	var scoreCTE string
	switch f.Metric {
	case "games":
		scoreCTE = `SELECT a.id AS account_id, COALESCE(sum(r.rank_games),0)::bigint AS games,
 COALESCE(sum(r.rank_wins),0)::bigint AS wins, COALESCE(sum(r.rank_games),0)::bigint AS samples,
 CASE WHEN COALESCE(sum(r.rank_games),0)>0 THEN sum(r.rank_games)::numeric END AS value
 FROM user_game_accounts a
 JOIN account_patch_rollup r ON r.platform_id=a.platform_id AND r.puuid=a.puuid AND r.queue_id=2400
 WHERE r.rank_games>0 AND ($1='' OR r.patch LIKE replace($1,'*','%'))
 GROUP BY a.id`
	case "damage_total":
		scoreCTE = `SELECT a.id AS account_id, COALESCE(sum(r.rank_games),0)::bigint AS games,
 COALESCE(sum(r.rank_wins),0)::bigint AS wins, COALESCE(sum(r.rank_damage_n),0)::bigint AS samples,
 CASE WHEN COALESCE(sum(r.rank_damage_n),0)>0 THEN sum(r.rank_damage_sum)::numeric END AS value
 FROM user_game_accounts a
 JOIN account_patch_rollup r ON r.platform_id=a.platform_id AND r.puuid=a.puuid AND r.queue_id=2400
 WHERE r.rank_games>0 AND ($1='' OR r.patch LIKE replace($1,'*','%'))
 GROUP BY a.id`
	case "damage_avg":
		scoreCTE = `SELECT a.id AS account_id, COALESCE(sum(r.rank_games),0)::bigint AS games,
 COALESCE(sum(r.rank_wins),0)::bigint AS wins, COALESCE(sum(r.rank_damage_n),0)::bigint AS samples,
 CASE WHEN COALESCE(sum(r.rank_damage_n),0)>0 THEN round(sum(r.rank_damage_sum)::numeric/sum(r.rank_damage_n),2) END AS value
 FROM user_game_accounts a
 JOIN account_patch_rollup r ON r.platform_id=a.platform_id AND r.puuid=a.puuid AND r.queue_id=2400
 WHERE r.rank_games>0 AND ($1='' OR r.patch LIKE replace($1,'*','%'))
 GROUP BY a.id`
	case "taken_total":
		scoreCTE = `SELECT a.id AS account_id, COALESCE(sum(r.rank_games),0)::bigint AS games,
 COALESCE(sum(r.rank_wins),0)::bigint AS wins, COALESCE(sum(r.rank_taken_n),0)::bigint AS samples,
 CASE WHEN COALESCE(sum(r.rank_taken_n),0)>0 THEN sum(r.rank_taken_sum)::numeric END AS value
 FROM user_game_accounts a
 JOIN account_patch_rollup r ON r.platform_id=a.platform_id AND r.puuid=a.puuid AND r.queue_id=2400
 WHERE r.rank_games>0 AND ($1='' OR r.patch LIKE replace($1,'*','%'))
 GROUP BY a.id`
	case "taken_avg":
		scoreCTE = `SELECT a.id AS account_id, COALESCE(sum(r.rank_games),0)::bigint AS games,
 COALESCE(sum(r.rank_wins),0)::bigint AS wins, COALESCE(sum(r.rank_taken_n),0)::bigint AS samples,
 CASE WHEN COALESCE(sum(r.rank_taken_n),0)>0 THEN round(sum(r.rank_taken_sum)::numeric/sum(r.rank_taken_n),2) END AS value
 FROM user_game_accounts a
 JOIN account_patch_rollup r ON r.platform_id=a.platform_id AND r.puuid=a.puuid AND r.queue_id=2400
 WHERE r.rank_games>0 AND ($1='' OR r.patch LIKE replace($1,'*','%'))
 GROUP BY a.id`
	case "assists_peak":
		scoreCTE = `SELECT a.id AS account_id, COALESCE(sum(r.rank_games),0)::bigint AS games,
 COALESCE(sum(r.rank_wins),0)::bigint AS wins, COALESCE(sum(r.rank_assists_n),0)::bigint AS samples,
 max(r.rank_assists_max)::numeric AS value
 FROM user_game_accounts a
 JOIN account_patch_rollup r ON r.platform_id=a.platform_id AND r.puuid=a.puuid AND r.queue_id=2400
 WHERE r.rank_games>0 AND ($1='' OR r.patch LIKE replace($1,'*','%'))
 GROUP BY a.id`
	case "longest_game":
		scoreCTE = `SELECT a.id AS account_id, COALESCE(sum(r.rank_games),0)::bigint AS games,
 COALESCE(sum(r.rank_wins),0)::bigint AS wins, COALESCE(sum(r.rank_duration_n),0)::bigint AS samples,
 max(r.rank_duration_max)::numeric AS value
 FROM user_game_accounts a
 JOIN account_patch_rollup r ON r.platform_id=a.platform_id AND r.puuid=a.puuid AND r.queue_id=2400
 WHERE r.rank_games>0 AND ($1='' OR r.patch LIKE replace($1,'*','%'))
 GROUP BY a.id`
	case "champion_pool":
		scoreCTE = `SELECT a.id AS account_id,
 COALESCE((SELECT sum(r.rank_games) FROM account_patch_rollup r WHERE r.platform_id=a.platform_id AND r.puuid=a.puuid AND r.queue_id=2400 AND r.rank_games>0 AND ($1='' OR r.patch LIKE replace($1,'*','%'))),0)::bigint AS games,
 COALESCE((SELECT sum(r.rank_wins) FROM account_patch_rollup r WHERE r.platform_id=a.platform_id AND r.puuid=a.puuid AND r.queue_id=2400 AND r.rank_games>0 AND ($1='' OR r.patch LIKE replace($1,'*','%'))),0)::bigint AS wins,
 COALESCE((SELECT sum(c.rank_games) FROM account_champion_rollup c WHERE c.platform_id=a.platform_id AND c.puuid=a.puuid AND c.queue_id=2400 AND c.champion_id>0 AND c.rank_games>0 AND ($1='' OR c.patch LIKE replace($1,'*','%'))),0)::bigint AS samples,
 (SELECT count(DISTINCT c.champion_id)::numeric FROM account_champion_rollup c WHERE c.platform_id=a.platform_id AND c.puuid=a.puuid AND c.queue_id=2400 AND c.champion_id>0 AND c.rank_games>0 AND ($1='' OR c.patch LIKE replace($1,'*','%'))) AS value
 FROM user_game_accounts a
 WHERE EXISTS(SELECT 1 FROM account_patch_rollup r WHERE r.platform_id=a.platform_id AND r.puuid=a.puuid AND r.queue_id=2400 AND r.rank_games>0 AND ($1='' OR r.patch LIKE replace($1,'*','%')))`
	default:
		return rankingSnapshot{}, false, nil
	}
	query := fmt.Sprintf(`WITH scores AS (%s),
 members AS (
  SELECT a.id,a.user_id AS owner_id,a.game_name,a.tag_line,a.platform_id,
   COALESCE(s.games,0) AS games,COALESCE(s.wins,0) AS wins,COALESCE(s.samples,0) AS samples,s.value
  FROM user_game_accounts a LEFT JOIN scores s ON s.account_id=a.id
 ),
 ranked AS (
  SELECT id,rank() OVER(ORDER BY value DESC)::integer AS rank FROM members WHERE samples>=$2 AND value IS NOT NULL
 )
 SELECT jsonb_build_object(
  'members',COALESCE((SELECT jsonb_agg((to_jsonb(m)-'id')||jsonb_build_object('rank',r.rank) ORDER BY r.rank NULLS LAST,m.platform_id,m.game_name,m.tag_line,m.id)
   FROM members m LEFT JOIN ranked r ON r.id=m.id),'[]'::jsonb),
  'patches',COALESCE((SELECT jsonb_agg(patch ORDER BY major DESC,minor DESC) FROM (
   SELECT DISTINCT r.patch,split_part(r.patch,'.',1)::integer AS major,split_part(r.patch,'.',2)::integer AS minor
   FROM user_game_accounts a
   JOIN account_patch_rollup r ON r.platform_id=a.platform_id AND r.puuid=a.puuid AND r.queue_id=2400
   WHERE r.rank_games>0 AND r.patch ~ '^[0-9]+\.[0-9]+$'
  ) p),'[]'::jsonb))`, scoreCTE)
	var raw []byte
	if err = s.Pool.QueryRow(ctx, query, f.Patch, minimum).Scan(&raw); err != nil {
		return rankingSnapshot{}, false, err
	}
	var out rankingSnapshot
	if err = json.Unmarshal(raw, &out); err != nil {
		return rankingSnapshot{}, false, err
	}
	for i := range out.Members {
		row := &out.Members[i]
		row.Nickname = row.displayAlias()
	}
	return out, true, nil
}

func (row MemberRank) displayAlias() string {
	name := row.GameName
	if name == "" {
		name = "游戏账号"
	}
	if row.TagLine != "" {
		name += "#" + row.TagLine
	}
	return name
}
