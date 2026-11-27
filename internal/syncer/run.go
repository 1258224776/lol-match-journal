package syncer

import (
	"context"
	"errors"
	"time"

	"lol.local/arena/internal/backend"
)

type SyncCloud interface {
	Diff(context.Context, []string) ([]backend.DiffItem, error)
	Batch(context.Context, []backend.MatchUpload) ([]BatchItem, error)
	Progress(context.Context, int, int, int) error
	Complete(context.Context, string) error
}
type PageFetch func(context.Context, int, int) ([]backend.MatchUpload, int, error)
type Options struct {
	MaxPages  int
	FinishBy  time.Time
	Resume    *ResumeStore
	ForceFull bool
}
type Result struct {
	Scanned, Pages, Skipped, Stored int
	StopReason                      string
	NextOffset                      int
	Resumed                         bool
}

// Run walks newest to oldest until it reaches an acknowledged complete range.
// Incomplete imports and periodic deep checks also verify the tail anchor.
func Run(ctx context.Context, cloud SyncCloud, fetch PageFetch, guard func(context.Context) error, opt Options) (Result, error) {
	r := Result{StopReason: "page_limit"}
	if opt.MaxPages < 1 || opt.MaxPages > 5000 {
		return r, errors.New("历史扫描预算无效")
	}
	seen := map[string]bool{}
	offset := 0
	var saved, latest *Checkpoint
	var head string
	var incremental *Checkpoint
	if opt.Resume != nil && !opt.ForceFull {
		var err error
		saved, err = opt.Resume.Load()
		if err != nil {
			return r, err
		}
		latest = saved
	}
	save := func(cp *Checkpoint) error {
		if cp == nil || opt.Resume == nil {
			return nil
		}
		if err := opt.Resume.Save(*cp); err != nil {
			return err
		}
		latest = cp
		return nil
	}
scan:
	for r.Pages < opt.MaxPages {
		if !opt.FinishBy.IsZero() && time.Now().After(opt.FinishBy) {
			r.StopReason = "time_budget"
			break
		}
		if e := guard(ctx); e != nil {
			return r, e
		}
		games, count, e := fetch(ctx, offset, 20)
		if e != nil {
			return r, e
		}
		r.Pages++
		if count < 0 || count > 100 || len(games) > count {
			return r, errors.New("游戏历史分页格式异常")
		}
		if offset == 0 && len(games) == count && count > 0 {
			head = games[0].RawGameID
		}
		if count == 0 {
			// Empty-page verification distinguishes an actual observed boundary
			// from a transient empty response. It is never a lifetime guarantee.
			if r.Pages >= opt.MaxPages {
				break
			}
			if !opt.FinishBy.IsZero() && time.Now().After(opt.FinishBy) {
				r.StopReason = "time_budget"
				break
			}
			if e = guard(ctx); e != nil {
				return r, e
			}
			again, n, e := fetch(ctx, offset, 1)
			r.Pages++
			if e != nil {
				return r, e
			}
			if n == 0 && len(again) == 0 {
				r.StopReason = "empty_page"
			} else {
				r.StopReason = "partial"
			}
			break
		}
		unique := make(map[string]backend.MatchUpload)
		ids := []string{}
		for _, g := range games {
			if !backend.ValidRawGameID(g.RawGameID) {
				return r, errors.New("游戏编号无效")
			}
			if !seen[g.RawGameID] {
				seen[g.RawGameID] = true
				ids = append(ids, g.RawGameID)
				unique[g.RawGameID] = g
			}
		}
		if len(ids) == 0 && len(games) > 0 {
			r.StopReason = "repeated_page"
			break
		}
		r.Scanned += len(ids)
		oldHeadKnown := true
		if len(ids) > 0 {
			missing, e := cloud.Diff(ctx, ids)
			if e != nil {
				return r, e
			}
			wanted := map[string]bool{}
			batch := []backend.MatchUpload{}
			for _, item := range missing {
				if saved != nil && item.RawGameID == saved.HeadID {
					oldHeadKnown = false
				}
				g, ok := unique[item.RawGameID]
				if !ok || wanted[item.RawGameID] {
					return r, errors.New("网站差量响应与请求范围不一致")
				}
				wanted[item.RawGameID] = true
				batch = append(batch, g)
			}
			r.Skipped += len(ids) - len(missing)
			for start := 0; start < len(batch); start += 10 {
				end := min(start+10, len(batch))
				if e = guard(ctx); e != nil {
					return r, e
				}
				chunk := batch[start:end]
				items, e := cloud.Batch(ctx, chunk)
				if e != nil {
					return r, e
				}
				if len(items) != len(chunk) {
					return r, errors.New("网站未确认全部上传结果")
				}
				results := map[string]string{}
				for _, item := range items {
					if _, ok := results[item.GameID]; ok {
						return r, errors.New("网站上传响应重复")
					}
					results[item.GameID] = item.Status
				}
				for _, m := range chunk {
					switch results[m.GameID()] {
					case "stored":
						r.Stored++
					case "duplicate":
						r.Skipped++
					case "conflict":
						return r, errors.New("conflict: 云端已有不一致数据，请保留记录并联系管理员")
					default:
						return r, errors.New("网站上传响应无效")
					}
				}
			}
		}
		if e = cloud.Progress(ctx, r.Scanned, r.Pages, r.Skipped); e != nil {
			return r, e
		}
		next := offset + count
		// After a complete import, the previous head separates the new prefix
		// from acknowledged games. Preserve the old checkpoint until completion
		// so interrupted multi-page updates can safely retry from that boundary.
		if saved != nil && saved.Complete && oldHeadKnown && head != "" && len(games) == count &&
			(saved.LastDeepCheck == 0 || time.Since(time.Unix(saved.LastDeepCheck, 0)) < 7*24*time.Hour) {
			for i, g := range games {
				if g.RawGameID == saved.HeadID {
					shift := offset + i
					cp := *saved
					cp.HeadID, cp.NextOffset, cp.AnchorOffset = head, cp.NextOffset+shift, cp.AnchorOffset+shift
					if cp.LastDeepCheck == 0 {
						cp.LastDeepCheck = time.Now().Unix()
					}
					incremental = &cp
					r.StopReason, r.NextOffset, r.Resumed = "caught_up", next, true
					break scan
				}
			}
		}
		// Never save an uploaded-but-unacknowledged page. A crash before this
		// point causes only an idempotent recheck on the next invocation.
		if saved == nil || !saved.Complete {
			if e = save(pageCheckpoint(head, offset, count, games)); e != nil {
				return r, e
			}
		} else if cp := pageCheckpoint(head, offset, count, games); cp != nil {
			latest = cp
		}
		if saved != nil && oldHeadKnown && head != "" && len(games) == count {
			for index, game := range games {
				if game.RawGameID != saved.HeadID {
					continue
				}
				shift := offset + index
				old := saved
				saved = nil // At most one attempt; mismatches continue scanning.
				if old.NextOffset+shift <= next || old.NextOffset+shift > 1_000_000_000 {
					break
				}
				if r.Pages >= opt.MaxPages {
					break
				}
				if !opt.FinishBy.IsZero() && time.Now().After(opt.FinishBy) {
					break
				}
				if e = guard(ctx); e != nil {
					return r, e
				}
				anchor, anchorCount, anchorErr := fetch(ctx, old.AnchorOffset+shift, old.AnchorCount)
				r.Pages++
				if anchorErr != nil {
					return r, anchorErr
				}
				if anchorCount != old.AnchorCount || len(anchor) != anchorCount || len(anchor) == 0 || anchor[0].RawGameID != old.AnchorID || anchorHash(anchor) != old.AnchorHash {
					break
				}
				// Reading an anchor is also part of progress. Only advance the
				// local cursor when that server receipt has been acknowledged.
				if e = cloud.Progress(ctx, r.Scanned, r.Pages, r.Skipped); e != nil {
					return r, e
				}
				jump := *old
				jump.HeadID, jump.AnchorOffset, jump.NextOffset, jump.Complete = head, old.AnchorOffset+shift, old.NextOffset+shift, false
				if e = save(&jump); e != nil {
					return r, e
				}
				next, r.Resumed = jump.NextOffset, true
				break
			}
		}
		offset, r.NextOffset = next, next
	}
	if e := guard(ctx); e != nil {
		return r, e
	}
	if e := cloud.Progress(ctx, r.Scanned, r.Pages, r.Skipped); e != nil {
		return r, e
	}
	if e := cloud.Complete(ctx, r.StopReason); e != nil {
		return r, e
	}
	if incremental != nil {
		if e := save(incremental); e != nil {
			return r, e
		}
	} else if r.StopReason == "empty_page" && latest != nil {
		completed := *latest
		completed.Complete = true
		completed.LastDeepCheck = time.Now().Unix()
		// Cloud completion is already confirmed. Failure to persist this
		// informational flag must not turn a successful sync into an error;
		// the acknowledged page cursor was saved before completing.
		_ = save(&completed)
	} else if (r.StopReason == "time_budget" || r.StopReason == "page_limit") && latest != nil && !latest.Complete {
		if e := save(latest); e != nil {
			return r, e
		}
	}
	return r, nil
}
