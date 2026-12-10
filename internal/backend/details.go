package backend

import (
	"bytes"
	"encoding/json"
	"math"
	"math/big"
	"strconv"
	"strings"
	"unicode/utf8"
)

// SettlementDetailVersion is independent from the match identity/schema hash.
// Version 1 means the complete reviewed source-field projection was attempted;
// it does not assert that the upstream source supplied every optional value.
const SettlementDetailVersion = 1
const maxDetailBytes = 64 * 1024

func fieldKinds(numbers, texts, booleans, objects, arrays string) map[string]byte {
	out := map[string]byte{}
	for _, group := range []struct {
		keys string
		kind byte
	}{{numbers, 'n'}, {texts, 's'}, {booleans, 'b'}, {objects, 'o'}, {arrays, 'a'}} {
		for _, key := range strings.Fields(group.keys) {
			out[key] = group.kind
		}
	}
	return out
}

var participantDetailFields = fieldKinds(`
PlayerScore0 PlayerScore1 PlayerScore2 PlayerScore3 PlayerScore4 PlayerScore5 PlayerScore6 PlayerScore7 PlayerScore8 PlayerScore9 PlayerScore10 PlayerScore11
allInPings assistMePings assists baronKills basicPings champExperience champLevel championId championTransform commandPings consumablesPurchased
damageDealtToBuildings damageDealtToEpicMonsters damageDealtToObjectives damageDealtToTurrets damageSelfMitigated dangerPings deaths detectorWardsPlaced doubleKills dragonKills enemyMissingPings enemyVisionPings getBackPings goldEarned goldSpent holdPings inhibitorKills inhibitorTakedowns inhibitorsLost
item0 item1 item2 item3 item4 item5 item6 itemsPurchased killingSprees kills largestCriticalStrike largestKillingSpree largestMultiKill longestTimeSpentLiving magicDamageDealt magicDamageDealtToChampions magicDamageTaken needVisionPings neutralMinionsKilled nexusKills nexusLost nexusTakedowns objectivesStolen objectivesStolenAssists onMyWayPings participantId pentaKills physicalDamageDealt physicalDamageDealtToChampions physicalDamageTaken placement playerAugment1 playerAugment2 playerAugment3 playerAugment4 playerAugment5 playerAugment6 playerSubteamId profileIcon pushPings quadraKills retreatPings roleBoundItem sightWardsBoughtInGame spell1Casts spell1Id spell2Casts spell2Id spell3Casts spell4Casts subteamPlacement summoner1Casts summoner2Casts summonerLevel teamId timeCCingOthers timePlayed totalAllyJungleMinionsKilled totalDamageDealt totalDamageDealtToChampions totalDamageShieldedOnTeammates totalDamageTaken totalEnemyJungleMinionsKilled totalHeal totalHealsOnTeammates totalMinionsKilled totalTimeCCDealt totalTimeSpentDead totalUnitsHealed tripleKills trueDamageDealt trueDamageDealtToChampions trueDamageTaken turretKills turretTakedowns turretsLost unrealKills visionClearedPings visionScore visionWardsBoughtInGame wardsKilled wardsPlaced`,
	`championName individualPosition lane positionAssignedByMatchmaking riotIdGameName riotIdTagline role selectedRolePreferences summonerName teamPosition`,
	`firstBloodAssist firstBloodKill firstTowerAssist firstTowerKill gameEndedInEarlySurrender gameEndedInSurrender teamEarlySurrendered wasAfk win`,
	`challenges missions perks`, ``)

var matchDetailFields = fieldKinds(`gameCreation gameDuration gameEndTimestamp gameStartTimestamp mapId queueId seasonId`,
	`endOfGameResult gameName gameMode gameType gameVersion platformId`, ``, ``, `gameModeMutators teams`)

// ParticipantDetails keeps all reviewed settlement fields while excluding
// redundant PUUID, internal account IDs and credentials from the detail object.
func ParticipantDetails(source map[string]any) (map[string]any, error) {
	return projectDetails(source, participantDetailFields)
}
func MatchDetails(source map[string]any) (map[string]any, error) {
	return projectDetails(source, matchDetailFields)
}
func projectDetails(source map[string]any, fields map[string]byte) (map[string]any, error) {
	out := make(map[string]any, len(fields))
	for key := range fields {
		out[key] = source[key]
	}
	return normalizeDetails(SettlementDetailVersion, out, fields)
}

func validDetailKey(key string) bool {
	if len(key) < 1 || len(key) > 96 {
		return false
	}
	for i := 0; i < len(key); i++ {
		c := key[i]
		if !(c >= 'A' && c <= 'Z' || c >= 'a' && c <= 'z' || c >= '0' && c <= '9' || c == '_') {
			return false
		}
	}
	return true
}

func unsafeDetailKey(key string) bool {
	// Callers check the ASCII key grammar first. A stack buffer avoids an
	// allocation for every camelCase statistic on every normalization pass.
	var lowerBytes [96]byte
	if len(key) > len(lowerBytes) {
		return true
	}
	for i := range key {
		c := key[i]
		if c >= 'A' && c <= 'Z' {
			c += 'a' - 'A'
		}
		lowerBytes[i] = c
	}
	lower := string(lowerBytes[:len(key)])
	for _, blocked := range []string{"token", "password", "secret", "authorization", "encryption", "accountid", "summonerid", "puuid", "email", "ipaddress"} {
		if strings.Contains(lower, blocked) {
			return true
		}
	}
	return false
}
func normalizeDetails(version int, in map[string]any, fields map[string]byte) (map[string]any, error) {
	return normalizeDetailsMode(version, in, fields, false)
}

func normalizeDetailsOwned(version int, in map[string]any, fields map[string]byte) (map[string]any, error) {
	return normalizeDetailsMode(version, in, fields, true)
}

func normalizeDetailsMode(version int, in map[string]any, fields map[string]byte, owned bool) (map[string]any, error) {
	if version == 0 && in == nil {
		return nil, nil
	}
	if version != SettlementDetailVersion || in == nil {
		return nil, ErrInvalid
	}
	if len(in) > 512 {
		return nil, ErrInvalid
	}
	// Complete the reviewed nullable projection before measuring the tree. A
	// sparse HTTP payload must not pass the pre-completion budget and then return
	// an object that fails its next normalization.
	missing := 0
	for key := range fields {
		if _, present := in[key]; !present {
			missing++
		}
	}
	if len(in)+missing > 512 {
		return nil, ErrInvalid
	}
	source := in
	if missing > 0 {
		if !owned {
			source = make(map[string]any, len(in)+missing)
			for key, value := range in {
				source[key] = value
			}
		}
		for key := range fields {
			if _, present := source[key]; !present {
				source[key] = nil
			}
		}
	}
	// SGP and HTTP decode JSON with UseNumber. Validate native trees directly;
	// owned HTTP graphs skip defensive map/slice deep-cloning to slash GC churn.
	walk := detailTreeCopy{inPlace: owned}
	value, native, err := walk.copy(source, 0)
	if err != nil {
		return nil, err
	}
	var out map[string]any
	if native {
		out = value.(map[string]any)
	} else {
		encoded, err := json.Marshal(source)
		if err != nil || len(encoded) > maxDetailBytes {
			return nil, ErrInvalid
		}
		decoder := json.NewDecoder(bytes.NewReader(encoded))
		decoder.UseNumber()
		if decoder.Decode(&out) != nil {
			return nil, ErrInvalid
		}
		nodes := 0
		if err := validateDetailTree(out, 0, &nodes); err != nil {
			return nil, err
		}
	}
	for key, value := range out {
		kind, ok := fields[key]
		if !ok || unsafeDetailKey(key) {
			return nil, ErrInvalid
		}
		if value == nil {
			continue
		}
		valid := false
		switch kind {
		case 'n':
			_, valid = value.(json.Number)
		case 's':
			_, valid = value.(string)
		case 'b':
			_, valid = value.(bool)
		case 'o':
			_, valid = value.(map[string]any)
		case 'a':
			_, valid = value.([]any)
		}
		if !valid {
			return nil, ErrInvalid
		}
		if kind == 'n' && !strings.HasPrefix(key, "PlayerScore") {
			if _, err := value.(json.Number).Int64(); err != nil {
				return nil, ErrInvalid
			}
		}
		if key == "challenges" || key == "missions" {
			for _, stat := range value.(map[string]any) {
				if !numericDetailStat(stat) {
					return nil, ErrInvalid
				}
			}
		}
		if key == "challenges" {
			if participation := value.(map[string]any)["killParticipation"]; participation != nil {
				n, ok := participation.(json.Number)
				if !ok {
					return nil, ErrInvalid
				}
				v, err := n.Float64()
				if err != nil || v < 0 || v > 1 {
					return nil, ErrInvalid
				}
			}
		}
	}
	return out, nil
}

// detailTreeCopy accounts for the exact json.Marshal size, including HTML
// escapes, while bounding traversal before allocating children. It never
// returns a map/slice owned by the caller. A non-native value uses the legacy
// conversion path, preserving typed Go maps/slices and custom JSON marshalers.
type detailTreeCopy struct {
	nodes   int
	bytes   int
	inPlace bool
}

func (w *detailTreeCopy) addBytes(n int) error {
	w.bytes += n
	if w.bytes > maxDetailBytes {
		return ErrInvalid
	}
	return nil
}

func (w *detailTreeCopy) copy(value any, depth int) (any, bool, error) {
	w.nodes++
	if depth > 8 || w.nodes > 4096 {
		return nil, true, ErrInvalid
	}
	switch v := value.(type) {
	case nil:
		return nil, true, w.addBytes(4)
	case bool:
		n := 5
		if v {
			n = 4
		}
		return value, true, w.addBytes(n)
	case string:
		// Marshal replaces invalid UTF-8. Preserve that behavior via fallback.
		if !utf8.ValidString(v) {
			return nil, false, nil
		}
		if len(v) > 1024 || strings.ContainsAny(v, "\x00\r\n") {
			return nil, true, ErrInvalid
		}
		n := len(v) + 2
		for i := 0; i < len(v); i++ {
			switch c := v[i]; {
			case c == '"' || c == '\\' || c == '\b' || c == '\f' || c == '\t':
				n++
			case c < 0x20 || c == '<' || c == '>' || c == '&':
				n += 5
			case c == 0xe2 && i+2 < len(v) && v[i+1] == 0x80 && (v[i+2] == 0xa8 || v[i+2] == 0xa9):
				n += 3
				i += 2
			}
		}
		return value, true, w.addBytes(n)
	case json.Number:
		if v == "" {
			v = "0" // encoding/json treats the Number zero value as zero.
			value = v
		}
		if len(v) > maxDetailBytes || !validDetailNumber(string(v)) {
			return nil, true, ErrInvalid
		}
		n, err := v.Float64()
		if err != nil || math.IsNaN(n) || math.IsInf(n, 0) || math.Abs(n) > 1e15 {
			return nil, true, ErrInvalid
		}
		return value, true, w.addBytes(len(v))
	case map[string]any:
		if v == nil {
			return nil, true, w.addBytes(4)
		}
		if len(v) > 512 || w.addBytes(2+max(0, len(v)-1)) != nil {
			return nil, true, ErrInvalid
		}
		out := v
		if !w.inPlace {
			out = make(map[string]any, len(v))
		}
		for key, item := range v {
			if !validDetailKey(key) || unsafeDetailKey(key) || w.addBytes(len(key)+3) != nil {
				return nil, true, ErrInvalid
			}
			cloned, native, err := w.copy(item, depth+1)
			if !native || err != nil {
				return nil, native, err
			}
			if !w.inPlace {
				out[key] = cloned
			} else if n, ok := item.(json.Number); ok && n == "" {
				out[key] = cloned
			}
		}
		return out, true, nil
	case []any:
		if v == nil {
			return nil, true, w.addBytes(4)
		}
		// Larger source arrays share the existing whole-detail node and byte
		// budgets; their contents are still visited and validated individually.
		if len(v) > 4096 || w.addBytes(2+max(0, len(v)-1)) != nil {
			return nil, true, ErrInvalid
		}
		out := v
		if !w.inPlace {
			out = make([]any, len(v))
		}
		for i, item := range v {
			cloned, native, err := w.copy(item, depth+1)
			if !native || err != nil {
				return nil, native, err
			}
			if !w.inPlace {
				out[i] = cloned
			} else if n, ok := item.(json.Number); ok && n == "" {
				out[i] = cloned
			}
		}
		return out, true, nil
	default:
		return nil, false, nil
	}
}

func validDetailNumber(s string) bool {
	// JSON's number grammar is stricter than ParseFloat (no NaN, leading +,
	// whitespace, or leading zeroes). Retain the original spelling/precision.
	i := 0
	if len(s) > 0 && s[0] == '-' {
		i++
	}
	if i == len(s) {
		return false
	}
	if s[i] == '0' {
		i++
	} else {
		if s[i] < '1' || s[i] > '9' {
			return false
		}
		for i < len(s) && s[i] >= '0' && s[i] <= '9' {
			i++
		}
	}
	if i < len(s) && s[i] == '.' {
		i++
		start := i
		for i < len(s) && s[i] >= '0' && s[i] <= '9' {
			i++
		}
		if i == start {
			return false
		}
	}
	if i < len(s) && (s[i] == 'e' || s[i] == 'E') {
		i++
		if i < len(s) && (s[i] == '+' || s[i] == '-') {
			i++
		}
		start := i
		for i < len(s) && s[i] >= '0' && s[i] <= '9' {
			i++
		}
		if i == start {
			return false
		}
	}
	return i == len(s)
}

func numericDetailStat(value any) bool {
	switch v := value.(type) {
	case nil, json.Number:
		return true
	case []any:
		for _, item := range v {
			if item != nil {
				if _, ok := item.(json.Number); !ok {
					return false
				}
			}
		}
		return true
	default:
		return false
	}
}
func validateDetailTree(value any, depth int, nodes *int) error {
	*nodes++
	if depth > 8 || *nodes > 4096 {
		return ErrInvalid
	}
	switch v := value.(type) {
	case nil, bool:
	case string:
		if len(v) > 1024 || strings.ContainsAny(v, "\x00\r\n") {
			return ErrInvalid
		}
	case json.Number:
		n, err := v.Float64()
		if err != nil || math.IsNaN(n) || math.IsInf(n, 0) || math.Abs(n) > 1e15 {
			return ErrInvalid
		}
	case map[string]any:
		if len(v) > 512 {
			return ErrInvalid
		}
		for key, item := range v {
			if !validDetailKey(key) || unsafeDetailKey(key) {
				return ErrInvalid
			}
			if err := validateDetailTree(item, depth+1, nodes); err != nil {
				return err
			}
		}
	case []any:
		if len(v) > 4096 {
			return ErrInvalid
		}
		for _, item := range v {
			if err := validateDetailTree(item, depth+1, nodes); err != nil {
				return err
			}
		}
	default:
		return ErrInvalid
	}
	return nil
}

func equalDetailValue(a, b any) bool {
	an, aok := a.(json.Number)
	bn, bok := b.(json.Number)
	if aok && bok {
		ar, ok := new(big.Rat).SetString(an.String())
		br, bok := new(big.Rat).SetString(bn.String())
		return ok && bok && ar.Cmp(br) == 0
	}
	aa, _ := json.Marshal(a)
	bb, _ := json.Marshal(b)
	return bytes.Equal(aa, bb)
}

// mergeDetailValue clones recursively, fills only absent/null values, and rejects
// changed known values. Arrays preserve source ordering and known empty arrays.
func mergeDetailValue(old, in any) (any, error) {
	if old == nil {
		return cloneDetailValue(in), nil
	}
	if in == nil {
		return cloneDetailValue(old), nil
	}
	if om, ok := old.(map[string]any); ok {
		im, ok := in.(map[string]any)
		if !ok {
			return nil, ErrConflict
		}
		out := cloneDetailValue(om).(map[string]any)
		for key, value := range im {
			merged, err := mergeDetailValue(out[key], value)
			if err != nil {
				return nil, err
			}
			out[key] = merged
		}
		return out, nil
	}
	if oa, ok := old.([]any); ok {
		ia, ok := in.([]any)
		if !ok || len(oa) != len(ia) {
			return nil, ErrConflict
		}
		out := make([]any, len(oa))
		for n := range oa {
			merged, err := mergeDetailValue(oa[n], ia[n])
			if err != nil {
				return nil, err
			}
			out[n] = merged
		}
		return out, nil
	}
	if !equalDetailValue(old, in) {
		return nil, ErrConflict
	}
	return old, nil
}
func cloneDetailValue(v any) any {
	switch x := v.(type) {
	case map[string]any:
		out := make(map[string]any, len(x))
		for k, v := range x {
			out[k] = cloneDetailValue(v)
		}
		return out
	case []any:
		out := make([]any, len(x))
		for k, v := range x {
			out[k] = cloneDetailValue(v)
		}
		return out
	default:
		return v
	}
}
func mergeDetails(oldVersion int, old map[string]any, inVersion int, in map[string]any) (int, map[string]any, error) {
	if old == nil && in == nil {
		version := oldVersion
		if inVersion > version {
			version = inVersion
		}
		return version, nil, nil
	}
	merged, err := mergeDetailValue(old, in)
	if err != nil {
		return oldVersion, old, err
	}
	version := oldVersion
	if inVersion > version {
		version = inVersion
	}
	if merged == nil {
		return version, nil, nil
	}
	return version, merged.(map[string]any), nil
}
func detailNumberAgrees(details map[string]any, key string, value int) bool {
	if details[key] == nil {
		return true
	}
	n, ok := details[key].(json.Number)
	if !ok {
		return false
	}
	rat, ok := new(big.Rat).SetString(n.String())
	return ok && rat.Cmp(new(big.Rat).SetInt64(int64(value))) == 0
}
func participantDetailConsistency(p Participant) error {
	for key, value := range map[string]*int{"kills": p.Kills, "deaths": p.Deaths, "assists": p.Assists, "totalDamageDealtToChampions": p.Damage, "totalDamageTaken": p.DamageTaken, "goldEarned": p.Gold, "totalHeal": p.Healing} {
		if value != nil && !detailNumberAgrees(p.Details, key, *value) {
			return ErrInvalid
		}
	}
	if !detailNumberAgrees(p.Details, "championId", p.ChampionID) {
		return ErrInvalid
	}
	if value := p.Details["win"]; value != nil && p.Win != nil && value != *p.Win {
		return ErrInvalid
	}
	for slot, value := range p.Items {
		if !detailNumberAgrees(p.Details, "item"+strconv.Itoa(slot), value) {
			return ErrInvalid
		}
	}
	if p.Augments != nil {
		known := map[int]int{}
		for _, a := range p.Augments {
			known[a.Slot] = a.ID
		}
		for slot := 1; slot <= 6; slot++ {
			if !detailNumberAgrees(p.Details, "playerAugment"+strconv.Itoa(slot), known[slot]) {
				return ErrInvalid
			}
		}
	}
	return nil
}
func matchDetailConsistency(u MatchUpload) error {
	for key, value := range map[string]int{"queueId": u.QueueID, "mapId": u.MapID, "gameDuration": u.DurationSeconds} {
		if !detailNumberAgrees(u.Details, key, value) {
			return ErrInvalid
		}
	}
	for key, value := range map[string]string{"gameMode": u.GameMode, "gameType": u.GameType, "gameVersion": u.GameVersionRaw, "platformId": u.PlatformID} {
		if v := u.Details[key]; v != nil && v != value {
			return ErrInvalid
		}
	}
	if v := u.Details["gameCreation"]; v != nil {
		n, ok := v.(json.Number)
		if !ok {
			return ErrInvalid
		}
		ms, err := n.Int64()
		if err != nil || ms != u.StartedAt.UnixMilli() {
			return ErrInvalid
		}
	}
	return nil
}
