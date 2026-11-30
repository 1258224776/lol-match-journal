package gameclient

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"slices"
	"time"

	"lol.local/arena/internal/backend"
)

func decodeOwnedIDs(ctx context.Context, raw []byte, kind string) ([]int32, error) {
	decoder := json.NewDecoder(bytes.NewReader(raw))
	if token, err := decoder.Token(); err != nil || token != json.Delim('[') {
		return nil, errors.New("藏品数据未就绪")
	}
	ids := make([]int32, 0)
	for n := 0; decoder.More(); n++ {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		if n >= 20000 {
			return nil, errors.New("藏品条目超过上限")
		}
		var r struct {
			Type      string  `json:"inventoryType"`
			ID        int32   `json:"itemId"`
			Owned     *bool   `json:"owned"`
			Ownership string  `json:"ownershipType"`
			Rental    *bool   `json:"rental"`
			Free      *bool   `json:"f2p"`
			Loyalty   *bool   `json:"loyalty"`
			Expires   *string `json:"expirationDate"`
		}
		if err := decoder.Decode(&r); err != nil || r.Type != kind || r.Owned == nil || r.Rental == nil || r.Free == nil || r.Loyalty == nil || r.Expires == nil || (*r.Owned && r.Ownership == "") {
			return nil, errors.New("藏品字段不完整")
		}
		if r.ID > 0 && *r.Owned && r.Ownership == "OWNED" && !*r.Rental && !*r.Free && !*r.Loyalty && *r.Expires == "" {
			ids = append(ids, r.ID)
		}
	}
	if end, err := decoder.Token(); err != nil || end != json.Delim(']') {
		return nil, errors.New("藏品数据未就绪")
	}
	if _, err := decoder.Token(); err != io.EOF {
		return nil, errors.New("藏品数据未就绪")
	}
	if err := ctx.Err(); err != nil {
		return nil, err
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
		ids, err := decodeOwnedIDs(ctx, raw, kind)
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
