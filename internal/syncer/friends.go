package syncer

import (
	"context"
	"errors"
	"net/http"
	"time"

	"lol.local/arena/internal/backend"
)

// Friends uploads one final observation per sync job. This optional stage makes
// one bounded request; a later sync can retry with a new observation.
func (c *Cloud) Friends(ctx context.Context, snapshot backend.FriendSnapshot) error {
	c.stateMu.RLock()
	ready, token := c.ready, c.token
	c.stateMu.RUnlock()
	if !ready || !ticketRE.MatchString(token) {
		return errors.New("好友同步需要已确认绑定的同步会话")
	}
	var receipt backend.FriendSyncReceipt
	if err := c.request(ctx, http.MethodPost, "/sync/friends", snapshot, &receipt, false); err != nil {
		return err
	}
	if receipt.Status != snapshot.Status || !receipt.ObservedAt.Truncate(time.Microsecond).Equal(snapshot.ObservedAt.Truncate(time.Microsecond)) || receipt.FriendCount != len(snapshot.Friends) {
		return errors.New("网站未确认本次好友读取结果")
	}
	return nil
}

type FriendsCloud interface {
	Friends(context.Context, backend.FriendSnapshot) error
}

func (c *Cloud) Collection(ctx context.Context, snapshot backend.CollectionUpload) error {
	c.stateMu.RLock()
	ready := c.ready
	c.stateMu.RUnlock()
	if !ready {
		return errors.New("需要先确认账号绑定")
	}
	var ack struct {
		Saved bool `json:"saved"`
	}
	if err := c.request(ctx, http.MethodPost, "/sync/collection", snapshot, &ack, false); err != nil {
		return err
	}
	if !ack.Saved {
		return errors.New("网站未确认藏品同步")
	}
	return nil
}

// SyncFriends runs after binding is ready and before history. The source returns
// an unavailable snapshot for ordinary read failures, and an error for unsafe
// identity transitions. Friend endpoint outages cannot stop match history.
func SyncFriends(ctx context.Context, cloud FriendsCloud, read func(context.Context) (backend.FriendSnapshot, error), guard func(context.Context) error) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	snapshot, err := read(ctx)
	if err != nil {
		return err
	}
	if err := guard(ctx); err != nil {
		return err
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	uploadErr := cloud.Friends(ctx, snapshot)
	clear(snapshot.Friends)
	if err := guard(ctx); err != nil {
		return err
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	var api *APIError
	if errors.As(uploadErr, &api) && (api.Status == http.StatusUnauthorized || api.Status == http.StatusForbidden) {
		return uploadErr
	}
	return nil
}
