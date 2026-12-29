package backend

import (
	"context"
	"encoding/json"
	"math"
)

type RadarDimension struct {
	Key          string   `json:"key"`
	Label        string   `json:"label"`
	Score        *float64 `json:"score"`
	Samples      int      `json:"samples"`
	RawMean      *float64 `json:"raw_mean"`
	RawUnit      string   `json:"raw_unit"`
	SourceFields []string `json:"source_fields"`
}
type RadarProfile struct {
	Version     int              `json:"version"`
	Method      string           `json:"method"`
	Scale       int              `json:"scale"`
	Official    bool             `json:"official"`
	Description string           `json:"description"`
	Dimensions  []RadarDimension `json:"dimensions"`
}
type radarRow struct {
	Owner  bool
	Values [6]*float64
}
type radarValues struct{ Participation, Healing, Shielding, Control *float64 }

func participantRadarValues(p Participant) radarValues {
	read := func(object map[string]any, key string, max float64) *float64 {
		n, ok := object[key].(json.Number)
		if !ok {
			return nil
		}
		value, err := n.Float64()
		if err != nil || math.IsNaN(value) || math.IsInf(value, 0) || value < 0 || value > max {
			return nil
		}
		return &value
	}
	challenges, _ := p.Details["challenges"].(map[string]any)
	return radarValues{Participation: read(challenges, "killParticipation", 1), Healing: read(p.Details, "totalHealsOnTeammates", 1e15), Shielding: read(p.Details, "totalDamageShieldedOnTeammates", 1e15), Control: read(p.Details, "timeCCingOthers", 1e15)}
}

type radarAccumulator struct {
	scores, raw [6]float64
	samples     [6]int
}

func newRadarAccumulator() *radarAccumulator { return &radarAccumulator{} }
func (a *radarAccumulator) addMatch(rows []radarRow) {
	if len(rows) != 10 {
		return
	}
	owner := -1
	for n, row := range rows {
		if row.Owner {
			if owner != -1 {
				return
			}
			owner = n
		}
	}
	if owner < 0 {
		return
	}
	for dimension := range a.samples {
		valid := true
		for _, row := range rows {
			v := row.Values[dimension]
			if v == nil || math.IsNaN(*v) || math.IsInf(*v, 0) {
				valid = false
				break
			}
		}
		if !valid {
			continue
		}
		value := *rows[owner].Values[dimension]
		lower, tied := 0, 0
		for n, row := range rows {
			if n == owner {
				continue
			}
			peer := *row.Values[dimension]
			if peer < value {
				lower++
			} else if peer == value {
				tied++
			}
		}
		a.scores[dimension] += (float64(lower) + float64(tied)/2) * 100 / 9
		a.raw[dimension] += value
		a.samples[dimension]++
	}
}
func (a *radarAccumulator) result() RadarProfile {
	dimensions := []RadarDimension{
		{Key: "damage", Label: "输出", RawUnit: "伤害/分钟", SourceFields: []string{"totalDamageDealtToChampions", "gameDuration"}},
		{Key: "taken", Label: "承伤", RawUnit: "承伤/分钟", SourceFields: []string{"totalDamageTaken", "gameDuration"}},
		{Key: "participation", Label: "参团", RawUnit: "%", SourceFields: []string{"challenges.killParticipation"}},
		{Key: "gold", Label: "经济", RawUnit: "金币/分钟", SourceFields: []string{"goldEarned", "gameDuration"}},
		{Key: "healing_shielding", Label: "治疗护盾", RawUnit: "对友军治疗及护盾/分钟", SourceFields: []string{"totalHealsOnTeammates", "totalDamageShieldedOnTeammates", "gameDuration"}},
		{Key: "control", Label: "控制", RawUnit: "控制秒/分钟", SourceFields: []string{"timeCCingOthers", "gameDuration"}},
	}
	for n := range dimensions {
		dimensions[n].Samples = a.samples[n]
		if a.samples[n] > 0 {
			score := a.scores[n] / float64(a.samples[n])
			raw := a.raw[n] / float64(a.samples[n])
			dimensions[n].Score = &score
			dimensions[n].RawMean = &raw
		}
	}
	return RadarProfile{Version: 1, Method: "same_match_midrank_percentile", Scale: 100, Official: false,
		Description: "本人每局与同局其余9人比较的中位百分位，再按对局等权平均；同值按半数计。仅该维度10人数据齐全的对局计入，不是官方评分或英雄强度排名。", Dimensions: dimensions}
}

// Each LATERAL aggregate reads just one game's participants through its primary
// key and emits six midranks. The ten-row window locates the owner from those
// peers, keeping the history entry scan index-only without duplicating a wide
// owner index. The (game_id,puuid) key guarantees one owner. Subtracting one
// from the equal count excludes that owner, matching addMatch's tie rule.
// Only complete ten-player dimensions with finite values contribute; the final
// sums/counts retain equal per-game weighting without returning every peer row.
const radarAggregateSQL = `SELECT
 COALESCE(sum(r.damage_score),0),
 COALESCE(sum(r.damage_raw),0),
 count(r.damage_score),
 COALESCE(sum(r.taken_score),0),
 COALESCE(sum(r.taken_raw),0),
 count(r.taken_score),
 COALESCE(sum(r.participation_score),0),
 COALESCE(sum(r.participation_raw),0),
 count(r.participation_score),
 COALESCE(sum(r.gold_score),0),
 COALESCE(sum(r.gold_raw),0),
 count(r.gold_score),
 COALESCE(sum(r.healing_score),0),
 COALESCE(sum(r.healing_raw),0),
 count(r.healing_score),
 COALESCE(sum(r.control_score),0),
 COALESCE(sum(r.control_raw),0),
 count(r.control_score)
 FROM (SELECT game_id FROM match_participants WHERE puuid=$2) own
 CROSS JOIN LATERAL (
  SELECT game_id,duration_seconds FROM matches
  WHERE game_id=own.game_id AND schema_version=2 AND platform_id=$1 AND queue_id=$3
   AND COALESCE(duration_seconds,0)>=240
   AND ($4='' OR patch LIKE replace($4,'*','%')) OFFSET 0
 ) m
 CROSS JOIN LATERAL (
 SELECT CASE WHEN count(*)=10 AND count(*) FILTER (WHERE p.damage > '-Infinity'::double precision AND p.damage < 'Infinity'::double precision)=10 THEN (count(*) FILTER (WHERE p.damage<p.own_damage)::double precision + (count(*) FILTER (WHERE p.damage=p.own_damage)::double precision-1)/2)*100/9 END AS damage_score,
  CASE WHEN count(*)=10 AND count(*) FILTER (WHERE p.damage > '-Infinity'::double precision AND p.damage < 'Infinity'::double precision)=10 THEN max(p.own_damage) END AS damage_raw,
  CASE WHEN count(*)=10 AND count(*) FILTER (WHERE p.taken > '-Infinity'::double precision AND p.taken < 'Infinity'::double precision)=10 THEN (count(*) FILTER (WHERE p.taken<p.own_taken)::double precision + (count(*) FILTER (WHERE p.taken=p.own_taken)::double precision-1)/2)*100/9 END AS taken_score,
  CASE WHEN count(*)=10 AND count(*) FILTER (WHERE p.taken > '-Infinity'::double precision AND p.taken < 'Infinity'::double precision)=10 THEN max(p.own_taken) END AS taken_raw,
  CASE WHEN count(*)=10 AND count(*) FILTER (WHERE p.participation > '-Infinity'::double precision AND p.participation < 'Infinity'::double precision)=10 THEN (count(*) FILTER (WHERE p.participation<p.own_participation)::double precision + (count(*) FILTER (WHERE p.participation=p.own_participation)::double precision-1)/2)*100/9 END AS participation_score,
  CASE WHEN count(*)=10 AND count(*) FILTER (WHERE p.participation > '-Infinity'::double precision AND p.participation < 'Infinity'::double precision)=10 THEN max(p.own_participation) END AS participation_raw,
  CASE WHEN count(*)=10 AND count(*) FILTER (WHERE p.gold > '-Infinity'::double precision AND p.gold < 'Infinity'::double precision)=10 THEN (count(*) FILTER (WHERE p.gold<p.own_gold)::double precision + (count(*) FILTER (WHERE p.gold=p.own_gold)::double precision-1)/2)*100/9 END AS gold_score,
  CASE WHEN count(*)=10 AND count(*) FILTER (WHERE p.gold > '-Infinity'::double precision AND p.gold < 'Infinity'::double precision)=10 THEN max(p.own_gold) END AS gold_raw,
  CASE WHEN count(*)=10 AND count(*) FILTER (WHERE p.healing > '-Infinity'::double precision AND p.healing < 'Infinity'::double precision)=10 THEN (count(*) FILTER (WHERE p.healing<p.own_healing)::double precision + (count(*) FILTER (WHERE p.healing=p.own_healing)::double precision-1)/2)*100/9 END AS healing_score,
  CASE WHEN count(*)=10 AND count(*) FILTER (WHERE p.healing > '-Infinity'::double precision AND p.healing < 'Infinity'::double precision)=10 THEN max(p.own_healing) END AS healing_raw,
  CASE WHEN count(*)=10 AND count(*) FILTER (WHERE p.control > '-Infinity'::double precision AND p.control < 'Infinity'::double precision)=10 THEN (count(*) FILTER (WHERE p.control<p.own_control)::double precision + (count(*) FILTER (WHERE p.control=p.own_control)::double precision-1)/2)*100/9 END AS control_score,
  CASE WHEN count(*)=10 AND count(*) FILTER (WHERE p.control > '-Infinity'::double precision AND p.control < 'Infinity'::double precision)=10 THEN max(p.own_control) END AS control_raw
 FROM (
  SELECT v.*,
   max(v.damage) FILTER (WHERE v.puuid=$2) OVER () AS own_damage,
   max(v.taken) FILTER (WHERE v.puuid=$2) OVER () AS own_taken,
   max(v.participation) FILTER (WHERE v.puuid=$2) OVER () AS own_participation,
   max(v.gold) FILTER (WHERE v.puuid=$2) OVER () AS own_gold,
   max(v.healing) FILTER (WHERE v.puuid=$2) OVER () AS own_healing,
   max(v.control) FILTER (WHERE v.puuid=$2) OVER () AS own_control
  FROM (
  SELECT p.puuid,(p.damage_to_champions*60.0/m.duration_seconds)::double precision AS damage,
   (p.damage_taken*60.0/m.duration_seconds)::double precision AS taken,
   (p.kill_participation*100)::double precision AS participation,
   (p.gold_earned*60.0/m.duration_seconds)::double precision AS gold,
   ((p.healing_to_teammates+p.shielding_to_teammates)*60/m.duration_seconds)::double precision AS healing,
   (p.crowd_control_seconds*60/m.duration_seconds)::double precision AS control
  FROM match_participants p WHERE p.game_id=m.game_id OFFSET 0
  ) v
 ) p
 ) r`

func (s *Store) profileRadar(ctx context.Context, a Account, f MatchFilter) (RadarProfile, error) {
	acc := newRadarAccumulator()
	// Keep the original numeric per-minute expression before converting to
	// float64: ranking unscaled inputs could change floating-point ties. OFFSET 0
	// preserves owner-driven match/participant PK lookups as other users import.
	destinations := make([]any, 0, 18)
	for i := range acc.samples {
		destinations = append(destinations, &acc.scores[i], &acc.raw[i], &acc.samples[i])
	}
	err := s.Pool.QueryRow(ctx, radarAggregateSQL, a.PlatformID, a.PUUID, f.QueueID, f.Patch).Scan(destinations...)
	return acc.result(), err
}
