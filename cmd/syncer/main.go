// syncer is installed once and runs only for an explicit browser sync request.
package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"time"

	"lol.local/arena/internal/backend"
	"lol.local/arena/internal/gameclient"
	"lol.local/arena/internal/syncer"
	"lol.local/arena/internal/winapp"
)

// This is a build-time destination, never accepted from a protocol URL.
var siteURL = "http://127.0.0.1:18080"
var version = "0.10.9"

func main() {
	args := os.Args[1:]
	if handled, e := winapp.HandleUpdate(args, siteURL); handled {
		if e != nil {
			// Cleanup runs only after the replacement has committed. A cleanup
			// error must not claim that the installed update failed or roll back.
			if len(args) == 0 || args[0] != "--cleanup-update" {
				winapp.Message("海斗数据 · 更新未完成", "同步器未能完成覆盖更新。请回网站下载新版并运行安装，已有绑定和战绩会保留。")
			}
			os.Exit(1)
		}
		return
	}
	if handled, e := winapp.HandleHelper(args); handled {
		if e != nil {
			os.Exit(1)
		}
		return
	}
	if e := run(args); e != nil {
		if len(args) > 0 && args[0] == "--uri" {
			launchDiagnostic(launchStage, e)
		}
		// Protocol launches report through the website and must exit even on failure.
		if len(args) == 0 || args[0] != "--uri" {
			winapp.Message("海斗数据 · 操作未完成", e.Error())
		}
		os.Exit(1)
	}
}
func run(args []string) error {
	if len(args) == 0 || len(args) == 1 && args[0] == "--install" {
		if !winapp.Confirm("海斗数据 · 安装一次性同步器", "安装后，你可以在网页点击“同步战绩”。同步器会读取当前登录的游戏账号，将好友身份、已拥有的英雄与皮肤编号、海斗战绩同步到你绑定的网站账号。\n\n程序仅在点击同步时运行，完成后退出。\n\n是否为当前 Windows 用户安装同步器并打开海斗数据网站？") {
			return nil
		}
		if e := winapp.Install(); e != nil {
			return e
		}
		return winapp.OpenURL(siteURL)
	}
	if len(args) == 1 && args[0] == "--uninstall" {
		if !winapp.Confirm("海斗数据 · 解除安装", "是否移除网页唤起协议？\n云端战绩不会删除，EXE 文件可在退出后自行删除。") {
			return nil
		}
		if e := winapp.Uninstall(); e != nil {
			return e
		}
		winapp.Message("海斗数据", "网页唤起协议已移除。程序将退出。")
		return nil
	}
	if len(args) == 1 && args[0] == "--open" {
		return winapp.OpenURL(siteURL)
	}
	if len(args) != 2 || args[0] != "--uri" {
		return errors.New("请从海斗数据网页点击“同步战绩”，或双击程序进行安装")
	}
	launchDiagnostic("parse_uri", nil)
	ticket, e := syncer.ParseURI(args[1])
	if e != nil {
		return e
	}
	launchDiagnostic("instance_lock", nil)
	release, e := winapp.AcquireInstance()
	if e != nil {
		return e
	}
	defer release()
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	cloud, e := syncer.NewCloud(siteURL)
	if e != nil {
		return e
	}
	defer cloud.Close()
	launchDiagnostic("claim_ticket", nil)
	job, updated, e := prepareSync(ctx, ticket, cloud, nativeUpdateFlow())
	ticket = ""
	if e != nil {
		return fmt.Errorf("无法启动同步：%w。请回网页重新发起", e)
	}
	if updated {
		return nil
	}
	var collection *syncer.CollectionTask
	defer func() {
		writeDiagnostic("last-sync-timing.json", struct {
			backend.SyncTimings
			Collection string `json:"collection,omitempty"`
		}{cloud.TimingSnapshot(), collection.Status()})
	}()
	expiresAt := cloud.LocalDeadline(job.ExpiresAt)
	ctx, cancel := context.WithDeadline(ctx, expiresAt.Add(-5*time.Second))
	defer cancel()
	complete := false
	defer func() {
		if !complete {
			failure, c := context.WithTimeout(context.Background(), 5*time.Second)
			defer c()
			if err := cloud.FailWithDetail(failure, "internal_error", failureDetail(launchStage, nil)); errors.Is(err, backend.ErrInvalid) {
				_ = cloud.Fail(failure, "internal_error")
			}
		}
	}()
	fail := func(code string, err error) error {
		collection.Stop()
		failure, c := context.WithTimeout(context.Background(), 5*time.Second)
		defer c()
		if reportErr := cloud.FailWithDetail(failure, code, failureDetail(launchStage, err)); errors.Is(reportErr, backend.ErrInvalid) {
			_ = cloud.Fail(failure, code)
		}
		complete = true
		return err
	}
	launchDiagnostic("discover_client", nil)
	candidates, e := winapp.Discover(ctx, true)
	if e != nil {
		return fail("game_unavailable", e)
	}
	var selected *gameclient.Client
	var identity backend.Identity
	for _, candidate := range candidates {
		client := gameclient.New(candidate.Auth)
		id, e := client.Identity(ctx)
		if e != nil {
			client.Close()
			if len(candidates) == 1 {
				return fail(failureCode(e), e)
			}
			continue
		}
		if len(candidates) > 1 && !winapp.Confirm("海斗数据 · 选择游戏账号", fmt.Sprintf("检测到多个客户端。\n\n账号：%s #%s\n区服：%s\n\n是否同步此账号？", id.GameName, id.TagLine, id.PlatformID)) {
			client.Close()
			continue
		}
		selected, identity = client, id
		break
	}
	clear(candidates)
	if selected == nil {
		return fail("game_unavailable", errors.New("没有选中可读取的已登录游戏账号，请确认客户端登录状态后重试"))
	}
	defer selected.Close()
	checkIdentity := func(c context.Context) error {
		start := time.Now()
		err := selected.Check(c, identity)
		cloud.RecordGuard(time.Since(start))
		return err
	}
	if e = checkIdentity(ctx); e != nil {
		return fail(failureCode(e), e)
	}
	launchDiagnostic("verify_identity", nil)
	job, e = cloud.Identity(ctx, identity)
	if e != nil {
		return fail(failureCode(e), e)
	}
	if job.State == "needs_binding" {
		launchDiagnostic("await_binding", nil)
		// The browser remains the only authority that can confirm a new binding.
		// No native confirmation mutates website account ownership.
		bindingDeadline := time.Now().Add(3 * time.Minute)
		for job.State == "needs_binding" {
			if time.Now().After(bindingDeadline) {
				return fail("binding_timeout", errors.New("等待网页确认绑定已超时。请回网页重新发起同步，并确认检测到的游戏账号"))
			}
			if e = checkIdentity(ctx); e != nil {
				return fail(failureCode(e), e)
			}
			if e = sleep(ctx, 3*time.Second); e != nil {
				return fail("cancelled", errors.New("同步已取消或超时"))
			}
			job, e = cloud.Status(ctx)
			if e != nil {
				return fail(failureCode(e), e)
			}
		}
	}
	if job.State != "ready" {
		return fail("conflict", errors.New("同步任务尚未就绪，请回网页查看状态"))
	}
	collection = cloud.StartCollection(ctx, identity, selected.Collection)
	defer collection.Stop()
	launchDiagnostic("sync_friends", nil)
	cloud.Phase(ctx, "reading")
	if e = syncer.SyncFriends(ctx, cloud, func(c context.Context) (backend.FriendSnapshot, error) {
		return selected.Friends(c, identity)
	}, checkIdentity); e != nil {
		return fail(failureCode(e), e)
	}
	if err := checkIdentity(ctx); err != nil {
		return fail(failureCode(err), err)
	}
	fetch := func(c context.Context, start, count int) ([]backend.MatchUpload, int, error) {
		started := time.Now()
		p, e := selected.Page(c, identity, start, count, 2400)
		cloud.RecordPage(time.Since(started))
		return p.Games, p.RawCount, e
	}
	cacheDir, e := os.UserCacheDir()
	if e != nil {
		return fail("internal_error", errors.New("无法读取当前用户的进度保存目录"))
	}
	resume, e := syncer.NewResumeStore(filepath.Join(cacheDir, "HextechData", "checkpoints"), siteURL, job.AccountID, identity, job.QueueID)
	if e != nil {
		return fail("internal_error", e)
	}
	launchDiagnostic("sync_history", nil)
	result, e := syncer.Run(ctx, cloud, fetch, checkIdentity, syncer.Options{
		MaxPages: 5000, PageSize: 200, Prefetch: true, ParallelUploads: true, Collection: collection,
		FinishBy: expiresAt.Add(-50 * time.Second), Resume: resume, ForceFull: job.Mode == backend.SyncModeFull,
		EstimateTotal: func(c context.Context) (int, bool, error) {
			estimate, err := selected.EstimateCount(c, identity)
			return estimate.Total, estimate.Known, err
		},
	})
	if e != nil {
		return fail(failureCode(e), e)
	}
	complete = true
	launchDiagnostic("completed", nil)
	// Do not show a success MessageBox: it would keep the process resident until
	// dismissed. The browser reads the final server receipt and refreshes itself.
	_ = result
	return nil
}
func sleep(ctx context.Context, d time.Duration) error {
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-t.C:
		return nil
	}
}
func failureCode(e error) string {
	var apiError *syncer.APIError
	if errors.As(e, &apiError) {
		return apiError.FailureCode()
	}
	if errors.Is(e, context.Canceled) {
		return "cancelled"
	}
	if errors.Is(e, context.DeadlineExceeded) {
		return "auth_expired"
	}
	message := e.Error()
	switch {
	case errors.Is(e, gameclient.ErrIdentityChanged):
		return "identity_changed"
	case errors.Is(e, gameclient.ErrIdentity):
		return "game_unavailable"
	case errors.Is(e, gameclient.ErrInGame):
		return "game_in_progress"
	case errors.Is(e, gameclient.ErrPlatform):
		return "unsupported_platform"
	case errors.Is(e, gameclient.ErrSource):
		return "invalid_data"
	case strings.Contains(message, "identity") || strings.Contains(message, "身份") || strings.Contains(message, "切换"):
		return "identity_changed"
	case strings.Contains(message, "进行中") || strings.Contains(message, "对局中"):
		return "game_in_progress"
	case strings.Contains(message, "区服") || strings.Contains(message, "platform"):
		return "unsupported_platform"
	case strings.Contains(message, "conflict"):
		return "conflict"
	case message == "网站差量响应与请求范围不一致", message == "网站上传响应重复", message == "网站上传响应无效", message == "网站差量响应缺少有效列表":
		return "invalid_data"
	case strings.Contains(message, "格式") || strings.Contains(message, "数据") || strings.Contains(message, "编号") || strings.Contains(message, "queue"):
		return "invalid_data"
	default:
		return "network_error"
	}
}
