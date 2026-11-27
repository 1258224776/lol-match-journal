package gameclient

import (
	"context"
	"encoding/json"
	"errors"
	"lol.local/arena/internal/backend"
	"slices"
	"time"
)

func decodeOwnedIDs(raw []byte, kind string) ([]int32, error) {
	var rows []struct {
		Type      string  `json:"inventoryType"`
		ID        int32   `json:"itemId"`
		Owned     *bool   `json:"owned"`
		Ownership string  `json:"ownershipType"`
		Rental    *bool   `json:"rental"`
		Free      *bool   `json:"f2p"`
		Loyalty   *bool   `json:"loyalty"`
		Expires   *string `json:"expirationDate"`
	}
	if json.Unmarshal(raw, &rows) != nil || rows == nil || len(rows) > 20000 {
		return nil, errors.New("藏品数据未就绪")
	}
	ids := make([]int32, 0, len(rows))
	for _, r := range rows {
		if r.Type != kind || r.Owned == nil || r.Rental == nil || r.Free == nil || r.Loyalty == nil || r.Expires == nil {
			return nil, errors.New("藏品字段不完整")
		}
		if r.ID > 0 && *r.Owned && r.Ownership == "OWNED" && !*r.Rental && !*r.Free && !*r.Loyalty && *r.Expires == "" {
			ids = append(ids, r.ID)
		}
	}
	slices.Sort(ids)
	return slices.Compact(ids), nil
}

// Collection reads only the bound player's permanent inventory IDs.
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
		ids, err := decodeOwnedIDs(raw, kind)
		clear(raw)
		if err != nil {
			return out, err
		}
		if kind == "CHAMPION" {
			out.ChampionIDs = ids
		} else {
			out.SkinIDs = ids
		}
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
