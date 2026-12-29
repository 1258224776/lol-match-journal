package backend

import (
	"context"
	"encoding/json"
	"errors"
	"math"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

type AnnualMatch struct {
	At            string         `json:"at"`
	Seconds       int            `json:"seconds"`
	Win           bool           `json:"win"`
	Hero          int            `json:"hero"`
	Items         []int          `json:"items"`
	Augments      []int          `json:"augments"`
	Squad         []string       `json:"squad"`
	SquadHeroes   map[string]int `json:"squad_heroes,omitempty"`
	Enemies       []int          `json:"enemies,omitempty"`
	K             int            `json:"k"`
	D             int            `json:"d"`
	A             int            `json:"a"`
	Damage        int            `json:"damage"`
	DmgRank       int            `json:"dmg_rank,omitempty"` // 1 = team top damage, 5 = team lowest
	Share         float64        `json:"share"`
	Taken         int            `json:"taken"`
	Heal          int            `json:"heal,omitempty"`
	AllyHeal      int            `json:"ally_heal,omitempty"`
	AllyShield    int            `json:"ally_shield,omitempty"`
	Gold          int            `json:"gold"`
	CC            int            `json:"cc"`
	Participation float64        `json:"participation"`
	Multi         int            `json:"multi"`
}

type AnnualTeammateHighlight struct {
	Name   string  `json:"name"`
	Hero   int     `json:"hero"`
	MyHero int     `json:"my_hero"`
	At     string  `json:"at"`
	Win    bool    `json:"win"`
	K      int     `json:"k"`
	D      int     `json:"d"`
	A      int     `json:"a"`
	Damage int     `json:"damage"`
	Share  float64 `json:"share"`
}

type AnnualSummaryResponse struct {
	Year      int                      `json:"year"`
	AccountID string                   `json:"account_id"`
	Player    string                   `json:"player"`
	Region    string                   `json:"region"`
	Period    string                   `json:"period"`
	SyncedAt  string                   `json:"synced_at"`
	CarryMate *AnnualTeammateHighlight `json:"carry_mate,omitempty"`
	IntMate   *AnnualTeammateHighlight `json:"int_mate,omitempty"`
	Matches   []AnnualMatch            `json:"matches"`
}

type annualRepository interface {
	AnnualMatches(context.Context, string, string, int) (AnnualSummaryResponse, error)
}

type annualRawRepository interface {
	AnnualMatchesRaw(context.Context, string, string, int) (json.RawMessage, error)
}

var beijingZone = time.FixedZone("CST", 8*3600)

var regionDisplayNames = map[string]string{
	"HN1": "艾欧尼亚", "HN2": "祖安", "HN3": "诺克萨斯", "HN4": "班德尔城",
	"HN5": "皮尔特沃夫", "HN6": "战争学院", "HN7": "巨神峰", "HN8": "雷瑟守备",
	"HN9": "裁决之地", "HN10": "黑色玫瑰", "HN11": "暗影岛", "HN12": "钢铁烈阳",
	"HN13": "水晶之痕", "HN14": "均衡教派", "HN15": "影流", "HN16": "守望之海",
	"HN17": "征服之海", "HN18": "卡拉曼达", "HN19": "皮城警备",
	"WT1": "比尔吉沃特", "WT2": "德玛西亚", "WT3": "弗雷尔卓德", "WT4": "无畏先锋",
	"WT5": "恕瑞玛", "WT6": "扭曲丛林", "WT7": "巨龙之巢",
	"EDU1": "教育网专区", "BGP1": "男爵领域", "BGP2": "峡谷之巅",
	"NJ100": "联盟一区", "GZ100": "联盟二区", "CQ100": "联盟三区", "TJ100": "联盟四区", "TJ101": "联盟五区",
}

func regionDisplayName(platformID string) string {
	key := strings.ToUpper(strings.TrimSpace(platformID))
	if name, ok := regionDisplayNames[key]; ok {
		return name
	}
	if key == "" {
		return "区服待同步"
	}
	return key
}

type annualRawMatch struct {
	gameID     string
	teamID     int
	createdAt  time.Time
	dur        int
	win        bool
	hero       int
	k, d, a    int
	dmg        int
	taken      int
	heal       int
	allyHeal   int
	allyShield int
	gold       int
	kpPtr      *float64
	ccPtr      *float64
	multi      int
	items      []int
	augments   []int
}

type annualParticipant struct {
	gameID     string
	playerID   int64
	puuid      string
	teamID     int
	playerName string
	hero       int
	k, d, a    int
	dmg        int
}

func (s *Store) resolveAnnualAccount(ctx context.Context, userID, accountID string) (Account, error) {
	if accountID != "" {
		return s.Account(ctx, userID, accountID)
	}
	list, err := s.ListAccounts(ctx, userID)
	if err != nil {
		return Account{}, err
	}
	if len(list) == 0 {
		return Account{}, ErrNotFound
	}
	return list[0], nil
}

func (s *Store) AnnualMatchesRaw(ctx context.Context, userID, accountID string, year int) (json.RawMessage, error) {
	acc, err := s.resolveAnnualAccount(ctx, userID, accountID)
	if err != nil {
		return nil, err
	}
	scopeKey := strconv.Itoa(year)
	if cached, ok := s.loadAccountSnapshot(ctx, acc.PlatformID, acc.PUUID, "annual", scopeKey); ok {
		return cached, nil
	}
	resp, err := s.annualMatchesForAccount(ctx, acc, year)
	if err != nil {
		return nil, err
	}
	raw, err := json.Marshal(resp)
	if err != nil {
		return nil, err
	}
	s.saveAccountSnapshot(ctx, acc.PlatformID, acc.PUUID, "annual", scopeKey, raw)
	return raw, nil
}

func (s *Store) AnnualMatches(ctx context.Context, userID, accountID string, year int) (AnnualSummaryResponse, error) {
	acc, err := s.resolveAnnualAccount(ctx, userID, accountID)
	if err != nil {
		return AnnualSummaryResponse{Year: year, Matches: []AnnualMatch{}}, err
	}
	return s.annualMatchesForAccount(ctx, acc, year)
}

func (s *Store) annualMatchesForAccount(ctx context.Context, acc Account, year int) (AnnualSummaryResponse, error) {
	var resp AnnualSummaryResponse
	resp.Year = year
	resp.Matches = []AnnualMatch{}
	resp.AccountID = acc.ID
	resp.Player = strings.TrimSpace(acc.GameName)
	if resp.Player == "" {
		resp.Player = "海斗玩家"
	}
	resp.Region = regionDisplayName(acc.PlatformID)
	resp.SyncedAt = time.Now().In(beijingZone).Format(time.RFC3339)

	start := time.Date(year, 1, 1, 0, 0, 0, 0, beijingZone)
	end := time.Date(year+1, 1, 1, 0, 0, 0, 0, beijingZone)

	var ownPlayerID int64
	var rows pgx.Rows
	var err error
	if compactStorage {
		err = s.Pool.QueryRow(ctx, `SELECT player_id FROM capacity.players WHERE platform_id=$1 AND puuid=$2`, acc.PlatformID, acc.PUUID).Scan(&ownPlayerID)
		if errors.Is(err, pgx.ErrNoRows) {
			resp.Period = "2026.01.01 – 12.31"
			return resp, nil
		}
		if err != nil {
			return resp, dbError(err)
		}
		rows, err = s.Pool.Query(ctx, `
SELECT m.game_id,
       COALESCE(p.team_id, 0),
       m.game_created_at,
       COALESCE(m.duration_seconds, 0),
       COALESCE(p.is_win, false),
       COALESCE(p.champion_id, 0),
       COALESCE(p.kills, 0),
       COALESCE(p.deaths, 0),
       COALESCE(p.assists, 0),
       COALESCE(p.damage_to_champions, 0),
       COALESCE(p.damage_taken, 0),
       COALESCE(p.healing, 0),
       COALESCE(ROUND(p.healing_to_teammates)::integer, 0),
       COALESCE(ROUND(p.shielding_to_teammates)::integer, 0),
       COALESCE(p.gold_earned, 0),
       p.kill_participation,
       p.crowd_control_seconds,
       COALESCE(p.items, '{}'::integer[]),
       CASE
         WHEN p.payload IS NOT NULL AND jsonb_typeof(p.payload->'details'->'largestMultiKill') = 'number'
           THEN (p.payload->'details'->>'largestMultiKill')::integer
         WHEN p.payload IS NOT NULL AND jsonb_typeof(p.payload->'details'->'pentaKills') = 'number' AND (p.payload->'details'->>'pentaKills')::integer > 0 THEN 5
         WHEN p.payload IS NOT NULL AND jsonb_typeof(p.payload->'details'->'quadraKills') = 'number' AND (p.payload->'details'->>'quadraKills')::integer > 0 THEN 4
         ELSE 0
       END AS multi_kill,
       ARRAY(SELECT x FROM unnest(p.slots) WITH ORDINALITY AS t(x, ord) WHERE x IS NOT NULL AND x > 0 ORDER BY ord) AS augments
FROM capacity.participants p
JOIN matches m ON m.game_id = p.game_id
WHERE p.player_id = $1
  AND p.queue_id = 2400
  AND p.game_created_at >= $2
  AND p.game_created_at < $3
  AND m.schema_version = 2
  AND m.platform_id = $4
  AND m.queue_id = 2400
  AND COALESCE(m.duration_seconds, 0) >= 240
  AND m.game_created_at >= $2
  AND m.game_created_at < $3
ORDER BY m.game_created_at ASC, m.game_id ASC`,
			ownPlayerID, start, end, acc.PlatformID)
	} else {
		rows, err = s.Pool.Query(ctx, `
SELECT m.game_id,
       COALESCE(p.team_id, 0),
       m.game_created_at,
       COALESCE(m.duration_seconds, 0),
       COALESCE(p.is_win, false),
       COALESCE(p.champion_id, 0),
       COALESCE(p.kills, 0),
       COALESCE(p.deaths, 0),
       COALESCE(p.assists, 0),
       COALESCE(p.damage_to_champions, 0),
       COALESCE(p.damage_taken, 0),
       COALESCE(p.healing, 0),
       COALESCE(ROUND(p.healing_to_teammates)::integer, 0),
       COALESCE(ROUND(p.shielding_to_teammates)::integer, 0),
       COALESCE(p.gold_earned, 0),
       p.kill_participation,
       p.crowd_control_seconds,
       COALESCE(p.items, '{}'::integer[]),
       CASE
         WHEN jsonb_typeof(p.payload->'details'->'largestMultiKill') = 'number'
           THEN (p.payload->'details'->>'largestMultiKill')::integer
         WHEN jsonb_typeof(p.payload->'details'->'pentaKills') = 'number' AND (p.payload->'details'->>'pentaKills')::integer > 0 THEN 5
         WHEN jsonb_typeof(p.payload->'details'->'quadraKills') = 'number' AND (p.payload->'details'->>'quadraKills')::integer > 0 THEN 4
         ELSE 0
       END AS multi_kill,
       COALESCE((
         SELECT array_agg(a.augment_id ORDER BY a.slot)
         FROM match_augments a
         WHERE a.game_id = m.game_id AND a.puuid = p.puuid AND a.augment_id > 0
       ), '{}'::integer[]) AS augments
FROM match_participants p
JOIN matches m ON m.game_id = p.game_id
WHERE m.schema_version = 2
  AND p.platform_id = $1
  AND p.puuid = $2
  AND p.queue_id = 2400
  AND m.platform_id = $1
  AND m.queue_id = 2400
  AND COALESCE(m.duration_seconds, 0) >= 240
  AND m.game_created_at >= $3
  AND m.game_created_at < $4
ORDER BY m.game_created_at ASC, m.game_id ASC`,
			acc.PlatformID, acc.PUUID, start, end)
	}
	if err != nil {
		return resp, dbError(err)
	}
	defer rows.Close()

	var rawMatches []annualRawMatch
	var gameIDs []string
	for rows.Next() {
		var rm annualRawMatch
		var rawItems, rawAugments []int32
		if err := rows.Scan(
			&rm.gameID, &rm.teamID, &rm.createdAt, &rm.dur, &rm.win, &rm.hero,
			&rm.k, &rm.d, &rm.a, &rm.dmg, &rm.taken, &rm.heal, &rm.allyHeal, &rm.allyShield,
			&rm.gold, &rm.kpPtr, &rm.ccPtr, &rawItems, &rm.multi, &rawAugments,
		); err != nil {
			return resp, err
		}
		rm.items = make([]int, 0, len(rawItems))
		for _, id := range rawItems {
			if id > 0 {
				rm.items = append(rm.items, int(id))
			}
		}
		rm.augments = make([]int, 0, len(rawAugments))
		for _, id := range rawAugments {
			if id > 0 {
				rm.augments = append(rm.augments, int(id))
			}
		}
		rawMatches = append(rawMatches, rm)
		gameIDs = append(gameIDs, rm.gameID)
	}
	if err := rows.Err(); err != nil {
		return resp, err
	}
	if len(rawMatches) == 0 {
		resp.Period = "2026.01.01 – 12.31"
		return resp, nil
	}

	// Single batched query for all 10 participants across all 2026 games.
	peersByGame := make(map[string][]annualParticipant, len(gameIDs))
	var pRows pgx.Rows
	if compactStorage {
		pRows, err = s.Pool.Query(ctx, `
SELECT game_id, player_id, COALESCE(team_id, 0), COALESCE(player_name, ''),
       COALESCE(champion_id, 0), COALESCE(kills, 0), COALESCE(deaths, 0), COALESCE(assists, 0),
       COALESCE(damage_to_champions, 0)
FROM capacity.participants
WHERE game_id = ANY($1)
ORDER BY game_id, player_id`,
			gameIDs)
	} else {
		pRows, err = s.Pool.Query(ctx, `
SELECT game_id, puuid, COALESCE(team_id, 0), COALESCE(player_name, ''),
       COALESCE(champion_id, 0), COALESCE(kills, 0), COALESCE(deaths, 0), COALESCE(assists, 0),
       COALESCE(damage_to_champions, 0)
FROM match_participants
WHERE platform_id = $1 AND queue_id = 2400 AND game_id = ANY($2)
ORDER BY game_id, puuid`,
			acc.PlatformID, gameIDs)
	}
	if err != nil {
		return resp, dbError(err)
	}
	defer pRows.Close()
	for pRows.Next() {
		var ap annualParticipant
		if compactStorage {
			err = pRows.Scan(&ap.gameID, &ap.playerID, &ap.teamID, &ap.playerName, &ap.hero, &ap.k, &ap.d, &ap.a, &ap.dmg)
		} else {
			err = pRows.Scan(&ap.gameID, &ap.puuid, &ap.teamID, &ap.playerName, &ap.hero, &ap.k, &ap.d, &ap.a, &ap.dmg)
		}
		if err != nil {
			return resp, err
		}
		peersByGame[ap.gameID] = append(peersByGame[ap.gameID], ap)
	}
	if err := pRows.Err(); err != nil {
		return resp, err
	}

	var bestCarry *AnnualTeammateHighlight
	var worstInt *AnnualTeammateHighlight
	worstIntScore := -1.0

	for _, rm := range rawMatches {
		peers := peersByGame[rm.gameID]
		teamDmg := 0
		teamKills := 0
		higherDmgCount := 0
		teamSize := 0
		squad := make([]string, 0, 4)
		var squadHeroes map[string]int
		enemies := make([]int, 0, 5)
		atStr := rm.createdAt.In(beijingZone).Format(time.RFC3339)

		var teammates []annualParticipant
		for _, peer := range peers {
			if rm.teamID > 0 && peer.teamID == rm.teamID {
				teamDmg += peer.dmg
				teamKills += peer.k
				teamSize++
				isSelf := (compactStorage && peer.playerID == ownPlayerID) || (!compactStorage && peer.puuid == acc.PUUID)
				if !isSelf {
					if peer.dmg > rm.dmg {
						higherDmgCount++
					}
					teammates = append(teammates, peer)
					name := strings.TrimSpace(peer.playerName)
					if name != "" {
						squad = append(squad, name)
						if peer.hero > 0 {
							if squadHeroes == nil {
								squadHeroes = make(map[string]int, 4)
							}
							squadHeroes[name] = peer.hero
						}
					}
				}
			} else if rm.teamID > 0 && peer.teamID > 0 && peer.teamID != rm.teamID && peer.hero > 0 {
				enemies = append(enemies, peer.hero)
			}
		}

		// Evaluate carry & inting teammate highlights across all games
		for _, mate := range teammates {
			name := strings.TrimSpace(mate.playerName)
			if name == "" || mate.hero <= 0 {
				continue
			}
			mateShare := 0.0
			if teamDmg > 0 && mate.dmg > 0 {
				mateShare = math.Round(math.Min(100, float64(mate.dmg)/float64(teamDmg)*100)*10) / 10
			}
			if bestCarry == nil || mate.dmg > bestCarry.Damage {
				bestCarry = &AnnualTeammateHighlight{
					Name: name, Hero: mate.hero, MyHero: rm.hero, At: atStr, Win: rm.win,
					K: mate.k, D: mate.d, A: mate.a, Damage: mate.dmg, Share: mateShare,
				}
			}
			// Worst-game score: high deaths with low kills & low KDA
			if mate.d >= 6 {
				kda := float64(mate.k+mate.a) / float64(mate.d)
				intScore := float64(mate.d)*2.2 - float64(mate.k)*1.1 - kda*3.5
				if !rm.win {
					intScore += 2.0
				}
				if intScore > worstIntScore {
					worstIntScore = intScore
					worstInt = &AnnualTeammateHighlight{
						Name: name, Hero: mate.hero, MyHero: rm.hero, At: atStr, Win: rm.win,
						K: mate.k, D: mate.d, A: mate.a, Damage: mate.dmg, Share: mateShare,
					}
				}
			}
		}

		cc := 0
		if rm.ccPtr != nil && *rm.ccPtr > 0 {
			cc = int(math.Round(*rm.ccPtr))
		}
		multi := rm.multi
		if multi < 1 && rm.k > 0 {
			multi = 1
		}
		share := 0.0
		if teamDmg > 0 && rm.dmg > 0 {
			share = math.Round(math.Min(100, float64(rm.dmg)/float64(teamDmg)*100)*10) / 10
		}
		kp := 0.0
		if rm.kpPtr != nil {
			kp = math.Round(math.Min(100, math.Max(0, *rm.kpPtr*100))*10) / 10
		} else if teamKills > 0 {
			kp = math.Round(math.Min(100, float64(rm.k+rm.a)/float64(teamKills)*100)*10) / 10
		}
		dmgRank := 0
		if teamSize >= 2 {
			dmgRank = higherDmgCount + 1
		}
		sort.Ints(enemies)

		resp.Matches = append(resp.Matches, AnnualMatch{
			At:            atStr,
			Seconds:       rm.dur,
			Win:           rm.win,
			Hero:          rm.hero,
			Items:         rm.items,
			Augments:      rm.augments,
			Squad:         squad,
			SquadHeroes:   squadHeroes,
			Enemies:       enemies,
			K:             rm.k,
			D:             rm.d,
			A:             rm.a,
			Damage:        rm.dmg,
			DmgRank:       dmgRank,
			Share:         share,
			Taken:         rm.taken,
			Heal:          rm.heal,
			AllyHeal:      rm.allyHeal,
			AllyShield:    rm.allyShield,
			Gold:          rm.gold,
			CC:            cc,
			Participation: kp,
			Multi:         multi,
		})
	}

	resp.CarryMate = bestCarry
	resp.IntMate = worstInt
	firstAt := rawMatches[0].createdAt
	lastAt := rawMatches[len(rawMatches)-1].createdAt
	resp.Period = firstAt.In(beijingZone).Format("2006.01.02") + " – " + lastAt.In(beijingZone).Format("01.02")
	return resp, nil
}

func (h *httpHandler) annual2026(w http.ResponseWriter, r *http.Request, session BrowserSession) {
	repo, ok := h.repo.(annualRepository)
	if !ok {
		httpFail(w, 503, "unavailable")
		return
	}
	accountID := r.URL.Query().Get("account_id")
	if len(accountID) > 64 {
		httpError(w, ErrInvalid)
		return
	}
	resolvedID := accountID
	if resolvedID != "" {
		acc, err := h.repo.Account(r.Context(), session.UserID, resolvedID)
		if err != nil {
			httpError(w, err)
			return
		}
		resolvedID = acc.ID
	} else {
		list, err := h.repo.ListAccounts(r.Context(), session.UserID)
		if err != nil {
			httpError(w, err)
			return
		}
		if len(list) == 0 {
			httpError(w, ErrNotFound)
			return
		}
		resolvedID = list[0].ID
	}
	key := analysisCacheKey{
		Filter:   MatchFilter{UserID: session.UserID, AccountID: resolvedID, QueueID: 2400},
		Endpoint: "annual2026",
	}
	h.analysis(w, r, key, func(ctx context.Context) (json.RawMessage, error) {
		if h.annualSlots != nil {
			select {
			case h.annualSlots <- struct{}{}:
				defer func() { <-h.annualSlots }()
			case <-ctx.Done():
				return nil, ctx.Err()
			}
		}
		if rawRepo, ok := h.repo.(annualRawRepository); ok {
			return rawRepo.AnnualMatchesRaw(ctx, session.UserID, resolvedID, 2026)
		}
		resp, err := repo.AnnualMatches(ctx, session.UserID, resolvedID, 2026)
		if err != nil {
			return nil, err
		}
		return json.Marshal(resp)
	})
}
