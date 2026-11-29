// Package gameclient reads the current logged-in League account and its Tencent
// SGP match history. Credentials and raw responses are never persisted.
package gameclient

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"strconv"
	"time"

	"lol.local/arena/internal/backend"
)

const maxResponseBytes = 32 * 1024 * 1024

var (
	ErrIdentityChanged = errors.New("当前游戏账号或大区发生变化，请重新发起同步")
	ErrInGame          = errors.New("当前处于选人或对局阶段，请结束游戏后再同步")
	ErrPlatform        = errors.New("无法确认当前腾讯大区，或多个平台来源不一致")
	ErrIdentity        = errors.New("无法确认当前游戏账号，请登录英雄联盟后重试")
	ErrSource          = errors.New("战绩来源结构未知或数据不一致，需要适配后再同步")
)

type Page struct {
	Games    []backend.MatchUpload
	RawCount int
}

// DecodePage validates an SGP SUMMARY page without retaining the source bytes.
// RawCount includes known unrecorded-game placeholders so pagination advances.
func DecodePage(raw []byte, expected backend.Identity, queue int) (Page, error) {
	if queue != 2400 {
		return Page{}, errors.New("当前版本只支持海斗（2400）同步")
	}
	if expected.Validate() != nil || !supportedPlatform(expected.PlatformID) {
		return Page{}, ErrIdentity
	}
	if len(raw) > maxResponseBytes {
		return Page{}, errors.New("战绩响应超过 32 MiB 限制")
	}
	root, err := decodeObject(raw)
	if err != nil {
		return Page{}, ErrSource
	}
	rows, ok := root["games"].([]any)
	if !ok || len(rows) > 200 {
		return Page{}, ErrSource
	}
	page := Page{Games: make([]backend.MatchUpload, 0, len(rows)), RawCount: len(rows)}
	for rowIndex, row := range rows {
		entry, ok := row.(map[string]any)
		if !ok {
			return Page{}, diagnosticAt(sourceField("record"), rowIndex)
		}
		game, ok := entry["json"].(map[string]any)
		if !ok {
			return Page{}, diagnosticAt(sourceField("source_json"), rowIndex)
		}
		if id, ok := game["gameId"].(json.Number); ok && id.String() == "0" {
			continue
		}
		match, err := decodeGame(game, expected, queue)
		if err != nil {
			return Page{}, diagnosticAt(err, rowIndex)
		}
		page.Games = append(page.Games, match)
	}
	return page, nil
}

func decodeObject(raw []byte) (map[string]any, error) {
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.UseNumber()
	var value any
	if err := decoder.Decode(&value); err != nil {
		return nil, ErrSource
	}
	var trailing any
	if err := decoder.Decode(&trailing); err != io.EOF {
		return nil, ErrSource
	}
	obj, ok := value.(map[string]any)
	if !ok {
		return nil, ErrSource
	}
	return obj, nil
}

func decodeGame(g map[string]any, expected backend.Identity, queue int) (backend.MatchUpload, error) {
	u := backend.MatchUpload{SchemaVersion: 2, PlatformID: expected.PlatformID, CollectorPUUID: expected.PUUID}
	switch id := g["gameId"].(type) {
	case json.Number:
		u.RawGameID = id.String()
	case string:
		u.RawGameID = id
	}
	if !backend.ValidRawGameID(u.RawGameID) {
		return u, sourceField("gameId")
	}
	if rawPlatform, present := g["platformId"]; present {
		if p, ok := rawPlatform.(string); !ok || p != expected.PlatformID {
			return u, sourceField("platformId")
		}
	}
	created, err := requiredInt64(g, "gameCreation")
	if err != nil {
		return u, err
	}
	u.StartedAt = time.UnixMilli(created).UTC()
	for key, target := range map[string]*int{"gameDuration": &u.DurationSeconds, "queueId": &u.QueueID, "mapId": &u.MapID} {
		n, err := requiredInt(g, key)
		if err != nil {
			return u, err
		}
		*target = n
	}
	for key, target := range map[string]*string{"gameMode": &u.GameMode, "gameType": &u.GameType} {
		s, ok := g[key].(string)
		if !ok || s == "" {
			return u, sourceField(key)
		}
		*target = s
	}
	if value, present := g["gameVersion"]; present && value != nil {
		version, ok := value.(string)
		if !ok {
			return u, sourceField("gameVersion")
		}
		u.GameVersionRaw = version
	}
	if u.QueueID != queue || u.GameMode != "KIWI" || u.MapID != 12 || u.GameType != "MATCHED_GAME" {
		return u, errors.New("返回战绩的队列、模式或地图不符合海斗，已停止同步")
	}
	players, ok := g["participants"].([]any)
	if !ok || len(players) < 1 || len(players) > 10 {
		return u, sourceField("participants")
	}
	u.Participants = make([]backend.Participant, 0, len(players))
	participantSources := make([]map[string]any, 0, len(players))
	for _, value := range players {
		p, ok := value.(map[string]any)
		if !ok {
			return u, sourceField("participants")
		}
		participant, err := decodeParticipant(p)
		if err != nil {
			return u, err
		}
		u.Participants = append(u.Participants, participant)
		participantSources = append(participantSources, p)
	}
	if u.NormalizeSettlementSource(g, participantSources) != nil {
		return backend.MatchUpload{}, normalizationDiagnostic(u, g, participantSources)
	}
	return u, nil
}

func decodeParticipant(p map[string]any) (backend.Participant, error) {
	u := backend.Participant{}
	u.PUUID, _ = p["puuid"].(string)
	var err error
	u.ChampionID, err = requiredInt(p, "championId")
	if err != nil {
		return u, err
	}
	win, ok := p["win"].(bool)
	if !ok {
		return u, sourceField("win")
	}
	u.Win = &win
	for key, target := range map[string]**int{"kills": &u.Kills, "deaths": &u.Deaths, "assists": &u.Assists,
		"totalDamageDealtToChampions": &u.Damage, "totalDamageTaken": &u.DamageTaken, "goldEarned": &u.Gold, "totalHeal": &u.Healing} {
		*target, err = optionalInt(p, key)
		if err != nil {
			return u, err
		}
	}
	items := make([]int, 7)
	completeItems := true
	for slot := 0; slot < 7; slot++ {
		value, err := optionalInt(p, "item"+strconv.Itoa(slot))
		if err != nil {
			return u, err
		}
		if value == nil {
			completeItems = false
			continue
		}
		if *value < 0 || *value > 10000000 {
			return u, sourceField("item")
		}
		items[slot] = *value
	}
	if completeItems {
		u.Items = items
	}
	augments := make([]backend.Augment, 0, 6)
	completeAugments := true
	for slot := 1; slot <= 6; slot++ {
		value, err := optionalInt(p, "playerAugment"+strconv.Itoa(slot))
		if err != nil {
			return u, err
		}
		if value == nil {
			completeAugments = false
			continue
		}
		if *value < 0 || *value > 10000000 {
			return u, sourceField("playerAugment"+strconv.Itoa(slot))
		}
		if *value > 0 {
			augments = append(augments, backend.Augment{Slot: slot, ID: *value})
		}
	}
	if completeAugments {
		u.Augments = augments
	}
	return u, nil
}

func requiredInt64(obj map[string]any, key string) (int64, error) {
	n, ok := obj[key].(json.Number)
	if !ok {
		return 0, sourceField(key)
	}
	i, err := strconv.ParseInt(n.String(), 10, 64)
	if err != nil {
		return 0, sourceField(key)
	}
	return i, nil
}
func requiredInt(obj map[string]any, key string) (int, error) {
	n, ok := obj[key].(json.Number)
	if !ok {
		return 0, sourceField(key)
	}
	i, err := strconv.Atoi(n.String())
	if err != nil {
		return 0, sourceField(key)
	}
	return i, nil
}
func optionalInt(obj map[string]any, key string) (*int, error) {
	if value, present := obj[key]; !present || value == nil {
		return nil, nil
	}
	i, err := requiredInt(obj, key)
	if err != nil {
		return nil, err
	}
	return &i, nil
}

// key is always a fixed schema field supplied by this package, never source data.
func sourceField(key string) error {
	if !backend.SafeSourceField(key) {
		key = "record"
	}
	return &SourceError{Field: key, Rule: "invalid"}
}
