package backend

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"
)

type Collection struct {
	ChampionIDs    []int32         `json:"champion_ids"`
	SkinIDs        []int32         `json:"skin_ids"`
	SkinAcquiredAt map[int32]int64 `json:"skin_acquired_at,omitempty"`
	ObservedAt     *time.Time      `json:"observed_at"`
	Available      bool            `json:"available"`
}
type CollectionUpload struct {
	OwnerPUUID string `json:"owner_puuid"`
	PlatformID string `json:"platform_id"`
	Collection
}
type collectionRepository interface {
	ReadCollection(context.Context, string, string) (Collection, error)
	SaveCollection(context.Context, string, string, CollectionUpload) error
}

const (
	minSkinAcquiredUnix  int64 = 1230768000 // 2009-01-01T00:00:00Z
	classicChampionIDMin int32 = 60000      // Tencent CN classic-mode champion IDs (60xxx)
	classicSkinIDMin     int32 = 60000000   // Tencent CN classic-mode skin IDs (6000xxxx)
)

func filterNonClassicChampions(ids []int32) []int32 {
	if len(ids) == 0 {
		return ids
	}
	out := make([]int32, 0, len(ids))
	for _, id := range ids {
		if id > 0 && id < classicChampionIDMin {
			out = append(out, id)
		}
	}
	return out
}

func filterNonClassicSkins(ids []int32) []int32 {
	if len(ids) == 0 {
		return ids
	}
	out := make([]int32, 0, len(ids))
	for _, id := range ids {
		if id > 0 && id < classicSkinIDMin {
			out = append(out, id)
		}
	}
	return out
}

func filterNonClassicAcquired(m map[int32]int64) map[int32]int64 {
	if len(m) == 0 {
		return nil
	}
	out := make(map[int32]int64, len(m))
	for id, ts := range m {
		if id > 0 && id < classicSkinIDMin && ts >= minSkinAcquiredUnix {
			out[id] = ts
		}
	}
	if len(out) == 0 {
		return nil
	}
	return out
}

func validCollectionIDs(ids []int32) bool {
	if ids == nil || len(ids) > 20000 {
		return false
	}
	var prev int32
	for _, v := range ids {
		if v <= prev {
			return false
		}
		prev = v
	}
	return true
}

func validSkinAcquiredAt(skinIDs []int32, acquired map[int32]int64, observed time.Time) bool {
	if len(acquired) == 0 {
		return true
	}
	if len(acquired) > 20000 {
		return false
	}
	owned := make(map[int32]struct{}, len(skinIDs))
	for _, id := range skinIDs {
		owned[id] = struct{}{}
	}
	maxUnix := observed.Add(48 * time.Hour).Unix()
	for id, ts := range acquired {
		if _, ok := owned[id]; !ok {
			return false
		}
		if ts < minSkinAcquiredUnix || ts > maxUnix {
			return false
		}
	}
	return true
}

func decodeSkinAcquiredJSON(raw []byte) map[int32]int64 {
	if len(raw) == 0 {
		return nil
	}
	var strMap map[string]int64
	if err := json.Unmarshal(raw, &strMap); err != nil || len(strMap) == 0 {
		return nil
	}
	out := make(map[int32]int64, len(strMap))
	for k, v := range strMap {
		id, err := strconv.ParseInt(k, 10, 32)
		if err == nil && id > 0 && v >= minSkinAcquiredUnix {
			out[int32(id)] = v
		}
	}
	if len(out) == 0 {
		return nil
	}
	return out
}

func encodeSkinAcquiredJSON(m map[int32]int64) []byte {
	if len(m) == 0 {
		return []byte("{}")
	}
	strMap := make(map[string]int64, len(m))
	for id, ts := range m {
		if id > 0 && ts >= minSkinAcquiredUnix {
			strMap[strconv.FormatInt(int64(id), 10)] = ts
		}
	}
	if len(strMap) == 0 {
		return []byte("{}")
	}
	raw, err := json.Marshal(strMap)
	if err != nil {
		return []byte("{}")
	}
	return raw
}

func mergeSkinAcquiredAt(newSkins []int32, uploaded map[int32]int64, hadPrev bool, prevSkins []int32, prevAcquired map[int32]int64, observedUnix int64) map[int32]int64 {
	prevOwned := make(map[int32]struct{}, len(prevSkins))
	for _, id := range prevSkins {
		prevOwned[id] = struct{}{}
	}
	merged := make(map[int32]int64, len(uploaded)+len(prevAcquired))
	for _, id := range newSkins {
		if ts := uploaded[id]; ts >= minSkinAcquiredUnix {
			merged[id] = ts
		} else if ts := prevAcquired[id]; ts >= minSkinAcquiredUnix {
			merged[id] = ts
		} else if hadPrev {
			if _, existed := prevOwned[id]; !existed && observedUnix >= minSkinAcquiredUnix {
				merged[id] = observedUnix
			}
		}
	}
	return merged
}

func (s *Store) ReadCollection(ctx context.Context, user, account string) (Collection, error) {
	var c Collection
	var acquiredRaw []byte
	err := s.Pool.QueryRow(ctx, `SELECT c.observed_at,coalesce(c.champion_ids,'{}'::integer[]),coalesce(c.skin_ids,'{}'::integer[]),coalesce(c.skin_acquired_at,'{}'::jsonb)
 FROM user_game_accounts a LEFT JOIN account_collections c ON c.account_id=a.id WHERE a.user_id=$1 AND a.id=$2`, user, account).Scan(&c.ObservedAt, &c.ChampionIDs, &c.SkinIDs, &acquiredRaw)
	c.Available = c.ObservedAt != nil
	if c.Available {
		c.ChampionIDs = filterNonClassicChampions(c.ChampionIDs)
		c.SkinIDs = filterNonClassicSkins(c.SkinIDs)
		c.SkinAcquiredAt = filterNonClassicAcquired(decodeSkinAcquiredJSON(acquiredRaw))
	}
	return c, dbError(err)
}

func (s *Store) SaveCollection(ctx context.Context, user, account string, c CollectionUpload) error {
	if !c.Available || c.ObservedAt == nil || validateFriendObservation(*c.ObservedAt, time.Now(), nil) != nil || !validCollectionIDs(c.ChampionIDs) || !validCollectionIDs(c.SkinIDs) || !validSkinAcquiredAt(c.SkinIDs, c.SkinAcquiredAt, *c.ObservedAt) {
		return ErrInvalid
	}
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return dbError(err)
	}
	defer tx.Rollback(ctx)

	var accountID string
	err = tx.QueryRow(ctx, `SELECT id FROM user_game_accounts WHERE user_id=$1 AND id=$2 AND puuid=$3 AND platform_id=$4 FOR SHARE`, user, account, c.OwnerPUUID, c.PlatformID).Scan(&accountID)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrConflict
	}
	if err != nil {
		return dbError(err)
	}

	var prevObserved time.Time
	var prevSkins []int32
	var prevAcquiredRaw []byte
	hadPrev := true
	err = tx.QueryRow(ctx, `SELECT observed_at,coalesce(skin_ids,'{}'::integer[]),coalesce(skin_acquired_at,'{}'::jsonb) FROM account_collections WHERE account_id=$1 FOR UPDATE`, accountID).Scan(&prevObserved, &prevSkins, &prevAcquiredRaw)
	if errors.Is(err, pgx.ErrNoRows) {
		hadPrev = false
	} else if err != nil {
		return dbError(err)
	} else if !prevObserved.Before(*c.ObservedAt) {
		return ErrConflict
	}

	cleanChampions := filterNonClassicChampions(c.ChampionIDs)
	cleanSkins := filterNonClassicSkins(c.SkinIDs)
	cleanUploaded := filterNonClassicAcquired(c.SkinAcquiredAt)
	merged := mergeSkinAcquiredAt(cleanSkins, cleanUploaded, hadPrev, filterNonClassicSkins(prevSkins), filterNonClassicAcquired(decodeSkinAcquiredJSON(prevAcquiredRaw)), c.ObservedAt.Unix())
	encoded := encodeSkinAcquiredJSON(merged)

	_, err = tx.Exec(ctx, `INSERT INTO account_collections(account_id,observed_at,champion_ids,skin_ids,skin_acquired_at)
 VALUES($1,$2,$3,$4,$5::jsonb)
 ON CONFLICT(account_id) DO UPDATE SET observed_at=excluded.observed_at,champion_ids=excluded.champion_ids,skin_ids=excluded.skin_ids,skin_acquired_at=excluded.skin_acquired_at`,
		accountID, c.ObservedAt, cleanChampions, cleanSkins, string(encoded))
	if err != nil {
		return dbError(err)
	}
	if err := tx.Commit(ctx); err != nil {
		return dbError(err)
	}
	return nil
}

func (h *httpHandler) readCollection(w http.ResponseWriter, r *http.Request, s BrowserSession) {
	repo, ok := h.repo.(collectionRepository)
	if !ok {
		httpFail(w, 503, "unavailable")
		return
	}
	c, err := repo.ReadCollection(r.Context(), s.UserID, r.URL.Query().Get("account_id"))
	httpRespond(w, c, err)
}

func (h *httpHandler) saveCollection(w http.ResponseWriter, r *http.Request, j SyncJob) {
	var c CollectionUpload
	if !decodeHTTP(w, r, &c, 512*1024) {
		return
	}
	if j.Identity == nil || j.Identity.PUUID != c.OwnerPUUID || j.Identity.PlatformID != c.PlatformID {
		httpFail(w, 400, "collection identity mismatch")
		return
	}
	repo, ok := h.repo.(collectionRepository)
	if !ok {
		httpFail(w, 503, "unavailable")
		return
	}
	httpRespond(w, map[string]bool{"saved": true}, repo.SaveCollection(r.Context(), j.UserID, j.AccountID, c))
}
