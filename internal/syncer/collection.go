package syncer

import (
	"context"
	"errors"
	"time"

	"lol.local/arena/internal/backend"
)

const (
	collectionBudget = 8 * time.Second
	collectionGrace  = 150 * time.Millisecond
)

// CollectionTask runs the optional inventory update while history is being read.
// Its cancellation never propagates to the history's context.
type CollectionTask struct {
	ctx    context.Context
	cancel context.CancelFunc
	done   chan struct{}
	err    error // published when done closes
}

func StartCollection(parent context.Context, work func(context.Context) error) *CollectionTask {
	ctx, cancel := context.WithTimeout(parent, collectionBudget)
	task := &CollectionTask{ctx: ctx, cancel: cancel, done: make(chan struct{})}
	go func() {
		defer cancel()
		defer close(task.done)
		task.err = ctx.Err()
		if task.err == nil {
			task.err = work(ctx)
		}
	}()
	return task
}

func (t *CollectionTask) Stop() {
	if t != nil {
		t.cancel()
	}
}

// Status is for the final local timing diagnostic. Only an acknowledged upload
// is "saved". A cancelled request may have committed without a receipt.
func (t *CollectionTask) Status() string {
	if t == nil {
		return ""
	}
	select {
	case <-t.done:
		switch {
		case t.err == nil:
			return "saved"
		case errors.Is(t.err, context.Canceled), errors.Is(t.err, context.DeadlineExceeded):
			return "deferred"
		default:
			return "unavailable"
		}
	default:
		return "deferred"
	}
}

// The server accepts inventory only while the sync job is ready. Give a fast
// upload a short opportunity before completing the job, even with no new games.
func (t *CollectionTask) beforeComplete(ctx context.Context, finishBy time.Time) {
	if t == nil {
		return
	}
	defer t.Stop()
	waitFor := collectionGrace
	if !finishBy.IsZero() {
		waitFor = min(waitFor, time.Until(finishBy))
	}
	if waitFor <= 0 {
		return
	}
	timer := time.NewTimer(waitFor)
	defer timer.Stop()
	select {
	case <-t.done:
	case <-t.ctx.Done():
	case <-ctx.Done():
	case <-timer.C:
	}
}

// StartCollection captures the already-bound job token before starting the
// worker. HTTP transport is concurrency-safe. No late callback can access the
// main client's mutable ready/token fields during Close.
func (c *Cloud) StartCollection(ctx context.Context, expected backend.Identity, read func(context.Context, backend.Identity) (backend.CollectionUpload, error)) *CollectionTask {
	c.stateMu.RLock()
	token, ready := c.token, c.ready
	c.stateMu.RUnlock()
	session := &Cloud{base: c.base, client: c.client, token: token, ready: ready}
	return StartCollection(ctx, func(ctx context.Context) error {
		if !session.ready {
			return errors.New("需要先确认账号绑定")
		}
		snapshot, err := read(ctx, expected)
		if err != nil {
			return err
		}
		if err = ctx.Err(); err != nil {
			return err
		}
		if !snapshot.Available || snapshot.OwnerPUUID != expected.PUUID || snapshot.PlatformID != expected.PlatformID {
			return errors.New("藏品与当前绑定的游戏账号不一致")
		}
		return session.Collection(ctx, snapshot)
	})
}
