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

func (s *Store) profileRadar(ctx context.Context, a Account, f MatchFilter) (RadarProfile, error) {
	acc := newRadarAccumulator()
	// Only six scalar values are fetched. Full settlement JSON is never loaded
	// into the profile process; at most one match's ten rows are held in memory.
	rows, err := s.Pool.Query(ctx, `SELECT m.game_id,p.puuid=$2,
 p.damage_to_champions*60.0/m.duration_seconds,
 p.damage_taken*60.0/m.duration_seconds,
 p.kill_participation*100,
 p.gold_earned*60.0/m.duration_seconds,
 (p.healing_to_teammates+p.shielding_to_teammates)*60/m.duration_seconds,
 p.crowd_control_seconds*60/m.duration_seconds
 FROM matches m JOIN match_participants own ON own.game_id=m.game_id AND own.puuid=$2
 JOIN match_participants p ON p.game_id=m.game_id
 WHERE m.schema_version=2 AND m.platform_id=$1 AND m.queue_id=$3 AND ($4='' OR m.patch LIKE replace($4,'*','%'))
 ORDER BY m.game_id,p.puuid`, a.PlatformID, a.PUUID, f.QueueID, f.Patch)
	if err != nil {
		return acc.result(), err
	}
	defer rows.Close()
	current := ""
	group := make([]radarRow, 0, 10)
	for rows.Next() {
		var game string
		var row radarRow
		if err = rows.Scan(&game, &row.Owner, &row.Values[0], &row.Values[1], &row.Values[2], &row.Values[3], &row.Values[4], &row.Values[5]); err != nil {
			return acc.result(), err
		}
		if game != current {
			if current != "" {
				acc.addMatch(group)
			}
			group = group[:0]
			current = game
		}
		group = append(group, row)
	}
	if err = rows.Err(); err != nil {
		return acc.result(), err
	}
	if current != "" {
		acc.addMatch(group)
	}
	return acc.result(), nil
}
