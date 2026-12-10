package syncer

import (
	"context"
	"errors"
	"time"

	"lol.local/arena/internal/backend"
	"lol.local/arena/internal/gameclient"
)

type SyncCloud interface {
	Diff(context.Context, []string) ([]backend.DiffItem, error)
	Batch(context.Context, []backend.MatchUpload) ([]BatchItem, error)
	Progress(context.Context, int, int, int) error
	Complete(context.Context, string) error
}
type PageFetch func(context.Context, int, int) ([]backend.MatchUpload, int, error)
type Options struct {
	MaxPages          int
	PageSize          int  // Zero keeps the legacy 20-record default; native imports use 200.
	BatchSize         int  // Zero defaults to server-negotiated size (10 legacy, up to 25 v2).
	UploadConcurrency int  // Zero defaults to 2 when ParallelUploads is true, else 1; capped at 4.
	Prefetch          bool // At most one future source page.
	ParallelUploads   bool // The cloud client must support concurrent Batch calls.
	FinishBy          time.Time
	Resume            *ResumeStore
	ForceFull         bool
	Collection        *CollectionTask
	// Optional best-effort estimate, never used for pagination or completion.
	EstimateTotal func(context.Context) (int, bool, error)
}
type Result struct {
	Scanned, Pages, Skipped, Stored int
	StopReason                      string
	NextOffset                      int
	Resumed                         bool
}

// Run walks newest to oldest until it reaches an acknowledged complete range.
// Incomplete imports and periodic deep checks also verify the tail anchor.
func Run(ctx context.Context, cloud SyncCloud, fetch PageFetch, guard func(context.Context) error, opt Options) (r Result, runErr error) {
	defer opt.Collection.Stop()
	r = Result{StopReason: "page_limit"}
	work := newWorkTracker(time.Now())
	reportWork := func(offset, total, done int) {
		if observer, ok := cloud.(interface {
			Work(context.Context, backend.SyncWorkProgress)
		}); ok {
			observer.Work(ctx, work.observe(time.Now(), offset, total, done))
		}
	}
	estimated := false
	phase := func(value string) {
		if observer, ok := cloud.(interface{ Phase(context.Context, string) }); ok {
			observer.Phase(ctx, value)
		}
	}
	if opt.MaxPages < 1 || opt.MaxPages > 5000 {
		return r, errors.New("历史扫描预算无效")
	}
	if opt.PageSize == 0 {
		opt.PageSize = 20
	}
	if opt.PageSize < 1 || opt.PageSize > 200 {
		return r, errors.New("历史分页大小无效")
	}
	// A prefetched read may overlap the next upload's identity check.
	type pageResult struct {
		games []backend.MatchUpload
		count int
		err   error
	}
	var pending chan pageResult
	var pendingOffset, pendingSize int
	var cancel context.CancelCauseFunc
	if opt.Prefetch {
		ctx, cancel = context.WithCancelCause(ctx)
		defer func() {
			cause := context.Cause(ctx)
			cancel(nil)
			if pending != nil {
				<-pending
			}
			if runErr != nil && errors.Is(runErr, context.Canceled) && cause != nil {
				runErr = cause
			}
		}()
	}
	originalGuard := guard
	guard = func(ctx context.Context) error {
		if err := ctx.Err(); err != nil {
			return err
		}
		return originalGuard(ctx)
	}
	readPage := func(offset, size int) ([]backend.MatchUpload, int, error) {
		if pending == nil {
			return fetch(ctx, offset, size)
		}
		if pendingOffset != offset || pendingSize != size {
			return nil, 0, errors.New("历史预读位置不一致")
		}
		result := <-pending
		pending = nil
		return result.games, result.count, result.err
	}
	prefetch := func(offset, size int) {
		pendingOffset, pendingSize = offset, size
		pending = make(chan pageResult, 1)
		result := pending
		go func() {
			page := pageResult{}
			page.err = guard(ctx)
			if page.err != nil {
				cancel(page.err)
			} else {
				page.games, page.count, page.err = fetch(ctx, offset, size)
				// A malformed future page does not invalidate the current page.
				// Finish its receipts and checkpoint, then return the pending error
				// when that page is consumed. Identity/auth and unknown failures
				// still cancel immediately, as do all guard failures above.
				if page.err != nil && !errors.Is(page.err, gameclient.ErrSource) {
					cancel(page.err)
				}
			}
			result <- page
		}()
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
	skipEstimate := saved != nil && saved.Complete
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
		phase("reading")
		if !opt.FinishBy.IsZero() && time.Now().After(opt.FinishBy) {
			r.StopReason = "time_budget"
			break
		}
		if e := guard(ctx); e != nil {
			return r, e
		}
		pageSize := opt.PageSize
		// A completed history normally needs only its recent prefix. Keep the
		// first request small even when backfills use larger source pages.
		if offset == 0 && saved != nil && saved.Complete {
			pageSize = min(pageSize, 20)
		}
		games, count, e := readPage(offset, pageSize)
		if e != nil {
			return r, e
		}
		r.Pages++
		if count < 0 || count > pageSize || len(games) > count {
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
		work.beginPage()
		reportWork(offset, count, 0)
		if !estimated && !skipEstimate && opt.EstimateTotal != nil {
			estimated = true
			if offset == 0 && count < pageSize {
				// Page 0 already observed fewer records than the page budget, so
				// there is no deeper history to probe; skip 7-10s of serial SGP probes.
				work.total = count
				reportWork(offset, count, 0)
			} else {
				phase("estimating")
				total, known, err := opt.EstimateTotal(ctx)
				if err != nil {
					return r, err
				}
				if known && total >= offset+count && total <= 100000 {
					work.total = total
				}
				// The optional boundary search is one-time setup, not upload speed.
				work.started = time.Now()
				reportWork(offset, count, 0)
			}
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
		// An unresolved checkpoint may jump to an old anchor or finish at the
		// prior head. Only prefetch when the next sequential offset is certain.
		if opt.Prefetch && saved == nil && pending == nil && r.Pages < opt.MaxPages &&
			(opt.FinishBy.IsZero() || time.Now().Before(opt.FinishBy)) {
			prefetch(offset+count, opt.PageSize)
		}
		r.Scanned += len(ids)
		pageDone := count - len(ids)
		oldHeadKnown := true
		if len(ids) > 0 {
			phase("uploading")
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
			pageDone += len(ids) - len(missing)
			reportWork(offset, count, pageDone)
			batchSize := opt.BatchSize
			if batchSize <= 0 {
				batchSize = 10
				if sized, ok := cloud.(interface{ MaxBatchSize() int }); ok {
					if n := sized.MaxBatchSize(); n >= 1 && n <= 25 {
						batchSize = n
					}
				}
			} else if batchSize > 25 {
				batchSize = 25
			}
			concurrency := opt.UploadConcurrency
			if concurrency <= 0 {
				if opt.ParallelUploads {
					concurrency = 2
				} else {
					concurrency = 1
				}
			} else if concurrency > 4 {
				concurrency = 4
			}
			e = uploadPage(ctx, cloud, batch, guard, batchSize, concurrency, func(receipt batchReceipt) {
				r.Stored += receipt.stored
				r.Skipped += receipt.duplicates
				if receipt.err == nil {
					pageDone += receipt.stored + receipt.duplicates
					reportWork(offset, count, pageDone)
				}
			})
			if e != nil {
				return r, e
			}
		}
		reportWork(offset, count, count)
		if e = ctx.Err(); e != nil {
			return r, e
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
				phase("reading")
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
	phase("finalizing")
	if e := cloud.Progress(ctx, r.Scanned, r.Pages, r.Skipped); e != nil {
		return r, e
	}
	opt.Collection.beforeComplete(ctx, opt.FinishBy)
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

type batchReceipt struct {
	stored, duplicates int
	err                error
}

// Keep the page and its checkpoint on one goroutine. Only independently
// guarded, disjoint batches from that page may overlap. A failed upload or
// identity check cancels its peers; every launched request is joined.
func uploadPage(ctx context.Context, cloud SyncCloud, matches []backend.MatchUpload, guard func(context.Context) error, batchSize, concurrency int, confirm func(batchReceipt)) error {
	if len(matches) == 0 {
		return nil
	}
	if batchSize < 1 {
		batchSize = 10
	}
	if concurrency < 1 {
		concurrency = 1
	}
	ctx, cancel := context.WithCancelCause(ctx)
	defer cancel(nil)
	limit := concurrency
	receipts := make(chan batchReceipt, limit)
	active := 0
	for len(matches) > 0 || active > 0 {
		if len(matches) > 0 && active < limit && ctx.Err() == nil {
			if err := guard(ctx); err != nil {
				cancel(err)
				continue
			}
			if ctx.Err() != nil {
				continue
			}
			chunk := matches[:min(batchSize, len(matches))]
			matches = matches[len(chunk):]
			active++
			go func() {
				receipt := uploadBatch(ctx, cloud, chunk)
				if receipt.err != nil {
					cancel(receipt.err)
				}
				receipts <- receipt
			}()
			continue
		}
		if active == 0 {
			break
		}
		receipt := <-receipts
		active--
		if receipt.stored+receipt.duplicates > 0 {
			confirm(receipt)
		}
	}
	return context.Cause(ctx)
}

func uploadBatch(ctx context.Context, cloud SyncCloud, chunk []backend.MatchUpload) batchReceipt {
	if err := ctx.Err(); err != nil {
		return batchReceipt{err: err}
	}
	items, err := cloud.Batch(ctx, chunk)
	if err != nil {
		return batchReceipt{err: err}
	}
	if len(items) != len(chunk) {
		return batchReceipt{err: errors.New("网站未确认全部上传结果")}
	}
	results := make(map[string]string, len(items))
	for _, item := range items {
		if _, ok := results[item.GameID]; ok {
			return batchReceipt{err: errors.New("网站上传响应重复")}
		}
		results[item.GameID] = item.Status
	}
	var receipt batchReceipt
	for _, match := range chunk {
		switch results[match.GameID()] {
		case "stored":
			receipt.stored++
		case "duplicate", "skipped":
			receipt.duplicates++
		case "conflict":
			receipt.err = errors.New("conflict: 云端已有不一致数据，请保留记录并联系管理员")
			return receipt
		default:
			receipt.err = errors.New("网站上传响应无效")
			return receipt
		}
	}
	return receipt
}
