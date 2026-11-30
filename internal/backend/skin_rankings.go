package backend

import (
	"context"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

type RankedCollection struct {
	ObservedAt   time.Time `json:"observed_at"`
	SkinCount    int       `json:"skin_count"`
	PricedCount  int       `json:"priced_count"`
	UnknownCount int       `json:"unknown_count"`
	MarketValue  *float64  `json:"market_value"`
}

type SkinScoreTier struct {
	Label  string `json:"label"`
	Points int    `json:"points"`
}

type skinScoreSheet struct {
	Basis        string          `json:"basis"`
	BasePoints   int             `json:"base_points"`
	LimitedBonus int             `json:"limited_bonus"`
	Tiers        []SkinScoreTier `json:"tiers"`
	Scores       map[int32]int   `json:"scores"`
}

func skinMetric(metric string) bool {
	return metric == "skin_count" || metric == "skin_value"
}

//go:embed skin_*.json
var skinCatalogFiles embed.FS

type skinRankingCatalog struct {
	ids               map[int32]int32
	priceCents        map[int32]int64
	unit, basis, asOf string
	scoring           skinScoreSheet
}

var loadSkinRankingCatalog = sync.OnceValues(func() (skinRankingCatalog, error) {
	var result skinRankingCatalog
	ids, err := skinCatalogFiles.ReadFile("skin_rank_ids.json")
	if err != nil {
		return result, err
	}
	if err = json.Unmarshal(ids, &result.ids); err != nil {
		return result, err
	}
	scores, err := skinCatalogFiles.ReadFile("skin_rank_scores.json")
	if err != nil {
		return result, err
	}
	if err = json.Unmarshal(scores, &result.scoring); err != nil {
		return result, err
	}
	if result.scoring.Basis == "" || result.scoring.BasePoints < 1 || result.scoring.LimitedBonus < 0 || result.scoring.LimitedBonus > 1000000 || len(result.scoring.Tiers) == 0 {
		return result, errors.New("incomplete skin scoring rules")
	}
	allowed := make(map[int]bool)
	for _, tier := range result.scoring.Tiers {
		if tier.Label == "" || tier.Points < 1 || tier.Points > 1000000 {
			return result, errors.New("invalid skin scoring tier")
		}
		allowed[tier.Points] = true
		allowed[tier.Points+result.scoring.LimitedBonus] = true
	}
	if !allowed[result.scoring.BasePoints] {
		return result, errors.New("missing base scoring tier")
	}
	for id, points := range result.scoring.Scores {
		if !allowed[points] || id <= 0 || result.ids[id] != id {
			return result, fmt.Errorf("invalid score entry for skin %d", id)
		}
	}
	prices, err := skinCatalogFiles.ReadFile("skin_reference_prices.json")
	if err != nil {
		return result, err
	}
	var sheet struct {
		Unit   string                `json:"unit"`
		Basis  string                `json:"basis"`
		AsOf   string                `json:"as_of"`
		Prices map[int32]json.Number `json:"prices"`
	}
	if err = json.Unmarshal(prices, &sheet); err != nil {
		return result, err
	}
	if sheet.Unit != "Q币" || sheet.Basis == "" || sheet.AsOf == "" || len(sheet.Prices) == 0 {
		return result, errors.New("incomplete skin price sheet")
	}
	result.unit, result.basis, result.asOf = sheet.Unit, sheet.Basis, sheet.AsOf
	result.priceCents = make(map[int32]int64, len(sheet.Prices))
	for id, price := range sheet.Prices {
		cents, ok := skinPriceCents(price)
		if !ok || id <= 0 || result.ids[id] != id {
			return result, fmt.Errorf("invalid price entry for skin %d", id)
		}
		result.priceCents[id] = cents
	}
	return result, nil
})

func skinPriceCents(price json.Number) (int64, bool) {
	whole, fraction, _ := strings.Cut(price.String(), ".")
	units, err := strconv.ParseUint(whole, 10, 32)
	if err != nil || len(fraction) > 2 {
		return 0, false
	}
	cents, err := strconv.ParseUint((fraction + "00")[:2], 10, 8)
	return int64(100*units + cents), err == nil
}

func (catalog skinRankingCatalog) score(ids []int32, observed time.Time, metric string) (*RankedCollection, *float64) {
	c := &RankedCollection{ObservedAt: observed}
	seen := make(map[int32]bool)
	var totalCents int64
	var totalPoints int64
	for _, id := range ids {
		skin, known := catalog.ids[id]
		if !known {
			// Unknown IDs must remain distinguishable from known base skins and chromas.
			skin = id
		}
		if skin == 0 || seen[skin] {
			continue
		}
		seen[skin] = true
		if !known {
			c.UnknownCount++
			continue
		}
		c.SkinCount++
		points, classified := catalog.scoring.Scores[skin]
		if !classified {
			points = catalog.scoring.BasePoints
		}
		totalPoints += int64(points)
		if cents, priced := catalog.priceCents[skin]; priced {
			c.PricedCount++
			totalCents += cents
		}
	}
	value := float64(c.SkinCount)
	if c.SkinCount == 0 && c.UnknownCount != 0 {
		return c, nil
	}
	if c.PricedCount > 0 || c.SkinCount == 0 {
		subtotal := float64(totalCents) / 100
		c.MarketValue = &subtotal
	}
	if metric == "skin_value" {
		value = float64(totalPoints)
	}
	return c, &value
}

func (s *Store) skinRankingSnapshot(ctx context.Context, metric string) (rankingSnapshot, error) {
	var snapshot rankingSnapshot
	catalog, err := loadSkinRankingCatalog()
	if err != nil {
		return snapshot, err
	}
	if metric == "skin_value" {
		snapshot.PriceUnit, snapshot.PriceBasis, snapshot.PriceAsOf = catalog.unit, catalog.basis, catalog.asOf
		snapshot.ScoreBasis, snapshot.ScoreTiers = catalog.scoring.Basis, catalog.scoring.Tiers
		snapshot.ScoreLimitedBonus = catalog.scoring.LimitedBonus
	}
	rows, err := s.Pool.Query(ctx, `SELECT a.user_id,a.game_name,a.tag_line,a.platform_id,c.observed_at,c.skin_ids
 FROM user_game_accounts a LEFT JOIN account_collections c ON c.account_id=a.id
 ORDER BY a.platform_id,a.game_name,a.tag_line,a.id`)
	if err != nil {
		return snapshot, err
	}
	defer rows.Close()
	for rows.Next() {
		var row rankedAccount
		var observed *time.Time
		var ids []int32
		if err := rows.Scan(&row.OwnerID, &row.GameName, &row.TagLine, &row.PlatformID, &observed, &ids); err != nil {
			return snapshot, err
		}
		if observed != nil {
			row.Collection, row.Value = catalog.score(ids, *observed, metric)
		}
		row.Nickname = row.displayAlias()
		snapshot.Members = append(snapshot.Members, row)
	}
	if err := rows.Err(); err != nil {
		return snapshot, err
	}
	members := snapshot.Members
	sort.SliceStable(members, func(i, j int) bool {
		return members[i].Value != nil && (members[j].Value == nil || *members[i].Value > *members[j].Value)
	})
	for i := range members {
		if members[i].Value == nil {
			break
		}
		if i > 0 && *members[i].Value == *members[i-1].Value {
			members[i].Rank = members[i-1].Rank
		} else {
			position := i + 1
			members[i].Rank = &position
		}
	}
	return snapshot, nil
}
