package gameclient

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"slices"
	"strconv"
	"strings"
	"time"

	"lol.local/arena/internal/backend"
)

const (
	minLCUPurchaseUnix   int64 = 1230768000 // 2009-01-01T00:00:00Z
	classicChampionIDMin int32 = 60000      // Tencent CN classic-mode champion IDs (60xxx)
	classicSkinIDMin     int32 = 60000000   // Tencent CN classic-mode skin IDs (6000xxxx)
)

func clampPurchaseUnix(u int64, now time.Time) int64 {
	if u < minLCUPurchaseUnix {
		return 0
	}
	if !now.IsZero() && u > now.Add(24*time.Hour).Unix() {
		return 0
	}
	return u
}

func parseLCUPurchaseDate(raw string) int64 {
	return parseLCUPurchaseDateAt(raw, time.Now().UTC())
}

func parseLCUPurchaseDateAt(raw string, now time.Time) int64 {
	s := strings.TrimSpace(raw)
	if s == "" || s == "0" || strings.EqualFold(s, "null") {
		return 0
	}
	if n, err := strconv.ParseInt(s, 10, 64); err == nil {
		if n >= 100_000_000_000 { // milliseconds
			n /= 1000
		}
		return clampPurchaseUnix(n, now)
	}
	for _, layout := range []string{
		"20060102T150405.000Z",
		"20060102T150405Z",
		"20060102T150405.000-0700",
		"20060102T150405-0700",
		"2006-01-02T15:04:05.000-0700",
		"2006-01-02T15:04:05-0700",
		"2006-01-02T15:04:05.000Z",
		"2006-01-02T15:04:05Z",
		time.RFC3339Nano,
		time.RFC3339,
		"2006-01-02 15:04:05",
	} {
		if t, err := time.Parse(layout, s); err == nil {
			return clampPurchaseUnix(t.UTC().Unix(), now)
		}
	}
	return 0
}

func parseLCUPurchaseDateRaw(raw json.RawMessage, now time.Time) int64 {
	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 || bytes.Equal(trimmed, []byte("null")) {
		return 0
	}
	if trimmed[0] == '"' {
		var s string
		if json.Unmarshal(trimmed, &s) == nil {
			return parseLCUPurchaseDateAt(s, now)
		}
		return 0
	}
	var num json.Number
	if json.Unmarshal(trimmed, &num) == nil {
		if n, err := num.Int64(); err == nil {
			if n >= 100_000_000_000 {
				n /= 1000
			}
			return clampPurchaseUnix(n, now)
		}
	}
	return 0
}

func decodeOwnedInventory(ctx context.Context, raw []byte, kind string) ([]int32, map[int32]int64, error) {
	now := time.Now().UTC()
	decoder := json.NewDecoder(bytes.NewReader(raw))
	if token, err := decoder.Token(); err != nil || token != json.Delim('[') {
		return nil, nil, errors.New("藏品数据未就绪")
	}
	ids := make([]int32, 0)
	var acquired map[int32]int64
	for n := 0; decoder.More(); n++ {
		if err := ctx.Err(); err != nil {
			return nil, nil, err
		}
		if n >= 20000 {
			return nil, nil, errors.New("藏品条目超过上限")
		}
		var r struct {
			Type         string          `json:"inventoryType"`
			ID           int32           `json:"itemId"`
			Owned        *bool           `json:"owned"`
			Ownership    string          `json:"ownershipType"`
			Rental       *bool           `json:"rental"`
			Free         *bool           `json:"f2p"`
			Loyalty      *bool           `json:"loyalty"`
			Expires      *string         `json:"expirationDate"`
			PurchaseDate json.RawMessage `json:"purchaseDate"`
		}
		if err := decoder.Decode(&r); err != nil || r.Type != kind || r.Owned == nil || r.Rental == nil || r.Free == nil || r.Loyalty == nil || r.Expires == nil || (*r.Owned && r.Ownership == "") {
			return nil, nil, errors.New("藏品字段不完整")
		}
		if r.ID > 0 && *r.Owned && r.Ownership == "OWNED" && !*r.Rental && !*r.Free && !*r.Loyalty && *r.Expires == "" {
			if (kind == "CHAMPION" && r.ID >= classicChampionIDMin) || (kind == "CHAMPION_SKIN" && r.ID >= classicSkinIDMin) {
				continue
			}
			ids = append(ids, r.ID)
			if kind == "CHAMPION_SKIN" {
				if ts := parseLCUPurchaseDateRaw(r.PurchaseDate, now); ts > 0 {
					if acquired == nil {
						acquired = make(map[int32]int64)
					}
					if prev := acquired[r.ID]; ts > prev {
						acquired[r.ID] = ts
					}
				}
			}
		}
	}
	if end, err := decoder.Token(); err != nil || end != json.Delim(']') {
		return nil, nil, errors.New("藏品数据未就绪")
	}
	if _, err := decoder.Token(); err != io.EOF {
		return nil, nil, errors.New("藏品数据未就绪")
	}
	if err := ctx.Err(); err != nil {
		return nil, nil, err
	}
	slices.Sort(ids)
	return slices.Compact(ids), acquired, nil
}

func decodeOwnedIDs(ctx context.Context, raw []byte, kind string) ([]int32, error) {
	ids, _, err := decodeOwnedInventory(ctx, raw, kind)
	return ids, err
}

func extractChampionSkinDates(raw []byte, owned map[int32]struct{}, now time.Time) map[int32]int64 {
	type lcuOwnership struct {
		Owned        bool            `json:"owned"`
		PurchaseDate json.RawMessage `json:"purchaseDate"`
		Rental       struct {
			Rented       bool            `json:"rented"`
			PurchaseDate json.RawMessage `json:"purchaseDate"`
		} `json:"rental"`
	}
	type lcuChroma struct {
		ID        int32        `json:"id"`
		Ownership lcuOwnership `json:"ownership"`
	}
	type lcuSkin struct {
		ID        int32        `json:"id"`
		Ownership lcuOwnership `json:"ownership"`
		Chromas   []lcuChroma  `json:"chromas"`
	}
	type lcuChampion struct {
		Skins []lcuSkin `json:"skins"`
	}
	var champs []lcuChampion
	if json.Unmarshal(raw, &champs) != nil {
		return nil
	}
	var out map[int32]int64
	record := func(id int32, own lcuOwnership) {
		if id <= 0 || id >= classicSkinIDMin || !own.Owned || own.Rental.Rented {
			return
		}
		if _, ok := owned[id]; !ok {
			return
		}
		ts := parseLCUPurchaseDateRaw(own.PurchaseDate, now)
		if ts == 0 {
			ts = parseLCUPurchaseDateRaw(own.Rental.PurchaseDate, now)
		}
		if ts > 0 {
			if out == nil {
				out = make(map[int32]int64)
			}
			if ts > out[id] {
				out[id] = ts
			}
		}
	}
	for _, ch := range champs {
		for _, sk := range ch.Skins {
			record(sk.ID, sk.Ownership)
			for _, cr := range sk.Chromas {
				record(cr.ID, cr.Ownership)
			}
		}
	}
	return out
}

func (c *Client) enrichSkinAcquiredDates(ctx context.Context, expected backend.Identity, skinIDs []int32, acquired map[int32]int64) map[int32]int64 {
	if len(skinIDs) == 0 || len(acquired) >= len(skinIDs) {
		return acquired
	}
	sumRaw, err := c.localGet(ctx, "/lol-summoner/v1/current-summoner")
	if err != nil {
		return acquired
	}
	var sum struct {
		PUUID      string      `json:"puuid"`
		SummonerID json.Number `json:"summonerId"`
	}
	dec := json.NewDecoder(bytes.NewReader(sumRaw))
	dec.UseNumber()
	if dec.Decode(&sum) != nil || sum.PUUID != expected.PUUID {
		return acquired
	}
	sid, err := sum.SummonerID.Int64()
	if err != nil || sid <= 0 {
		return acquired
	}
	raw, err := c.localGet(ctx, "/lol-champions/v1/inventories/"+strconv.FormatInt(sid, 10)+"/champions")
	if err != nil {
		return acquired
	}
	defer clear(raw)
	owned := make(map[int32]struct{}, len(skinIDs))
	for _, id := range skinIDs {
		owned[id] = struct{}{}
	}
	extra := extractChampionSkinDates(raw, owned, time.Now().UTC())
	if len(extra) == 0 {
		return acquired
	}
	if acquired == nil {
		acquired = make(map[int32]int64, len(extra))
	}
	for id, ts := range extra {
		if ts > acquired[id] {
			acquired[id] = ts
		}
	}
	return acquired
}

// Collection reads only the bound player's permanent non-classic inventory IDs and skin acquisition timestamps.
func (c *Client) Collection(ctx context.Context, id backend.Identity) (backend.CollectionUpload, error) {
	var out backend.CollectionUpload
	if err := c.Check(ctx, id); err != nil {
		return out, err
	}
	for _, kind := range []string{"CHAMPION", "CHAMPION_SKIN"} {
		raw, err := c.localGet(ctx, "/lol-inventory/v2/inventory/"+kind)
		if err != nil {
			return out, err
		}
		ids, acquired, err := decodeOwnedInventory(ctx, raw, kind)
		clear(raw)
		if err != nil {
			return out, err
		}
		if kind == "CHAMPION" {
			out.ChampionIDs = ids
		} else {
			out.SkinIDs = ids
			out.SkinAcquiredAt = acquired
		}
	}
	if len(out.SkinIDs) > 0 && len(out.SkinAcquiredAt) < len(out.SkinIDs) {
		out.SkinAcquiredAt = c.enrichSkinAcquiredDates(ctx, id, out.SkinIDs, out.SkinAcquiredAt)
	}
	if err := c.Check(ctx, id); err != nil {
		return out, err
	}
	now := time.Now().UTC()
	out.ObservedAt = &now
	out.Available = true
	out.PlatformID = id.PlatformID
	out.OwnerPUUID = id.PUUID
	return out, nil
}
