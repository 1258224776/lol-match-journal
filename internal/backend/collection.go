package backend

import (
	"context"
	"net/http"
	"time"
)

type Collection struct {
	ChampionIDs []int32    `json:"champion_ids"`
	SkinIDs     []int32    `json:"skin_ids"`
	ObservedAt  *time.Time `json:"observed_at"`
	Available   bool       `json:"available"`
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
func (s *Store) ReadCollection(ctx context.Context, user, account string) (Collection, error) {
	var c Collection
	err := s.Pool.QueryRow(ctx, `SELECT c.observed_at,coalesce(c.champion_ids,'{}'::integer[]),coalesce(c.skin_ids,'{}'::integer[])
 FROM user_game_accounts a LEFT JOIN account_collections c ON c.account_id=a.id WHERE a.user_id=$1 AND a.id=$2`, user, account).Scan(&c.ObservedAt, &c.ChampionIDs, &c.SkinIDs)
	c.Available = c.ObservedAt != nil
	return c, dbError(err)
}
func (s *Store) SaveCollection(ctx context.Context, user, account string, c CollectionUpload) error {
	if !c.Available || c.ObservedAt == nil || validateFriendObservation(*c.ObservedAt, time.Now(), nil) != nil || !validCollectionIDs(c.ChampionIDs) || !validCollectionIDs(c.SkinIDs) {
		return ErrInvalid
	}
	tag, err := s.Pool.Exec(ctx, `INSERT INTO account_collections(account_id,observed_at,champion_ids,skin_ids)
 SELECT id,$5,$6,$7 FROM user_game_accounts WHERE user_id=$1 AND id=$2 AND puuid=$3 AND platform_id=$4
 ON CONFLICT(account_id) DO UPDATE SET observed_at=excluded.observed_at,champion_ids=excluded.champion_ids,skin_ids=excluded.skin_ids
 WHERE account_collections.observed_at<excluded.observed_at`, user, account, c.OwnerPUUID, c.PlatformID, c.ObservedAt, c.ChampionIDs, c.SkinIDs)
	if err != nil {
		return dbError(err)
	}
	if tag.RowsAffected() == 0 {
		return ErrConflict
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
	if !decodeHTTP(w, r, &c, 256*1024) {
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
