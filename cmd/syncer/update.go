package main

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"time"

	"lol.local/arena/internal/backend"
	"lol.local/arena/internal/syncer"
	"lol.local/arena/internal/updater"
	"lol.local/arena/internal/winapp"
)

type syncStarter interface {
	ClaimVersion(context.Context, string, string) (backend.SyncJob, error)
	Fail(context.Context, string) error
}

type updateFlow struct {
	check    func(context.Context, string, string) (updater.Release, bool, error)
	confirm  func(string, string) bool
	stage    func() (string, error)
	download func(context.Context, string, updater.Release, string) error
	begin    func(string, string, string) error
	discard  func(string) error
	message  func(string, string)
}

func nativeUpdateFlow() updateFlow {
	return updateFlow{updater.Check, winapp.Confirm, winapp.NewUpdateStage,
		updater.Download, winapp.BeginUpdate, winapp.DiscardUpdateStage, winapp.Message}
}

// Claim once before prompting, so the browser receives a terminal update notice
// instead of waiting for a download. Updates never carry a ticket into a second
// process: after installation the user starts a fresh sync from the website.
func prepareSync(ctx context.Context, ticket string, cloud syncStarter, flow updateFlow) (backend.SyncJob, bool, error) {
	checkCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	release, available, checkErr := flow.check(checkCtx, siteURL, version)
	cancel()
	job, err := cloud.ClaimVersion(ctx, ticket, version)
	if checkErr != nil || !available {
		// The server's mandatory minimum-version gate still applies when the
		// optional latest-release check is temporarily unavailable.
		return job, false, err
	}
	if err != nil {
		var api *syncer.APIError
		if !errors.As(err, &api) || api.Status != http.StatusUpgradeRequired {
			return job, false, err
		}
	} else if err = cloud.Fail(ctx, "syncer_update_required"); err != nil {
		return job, false, err
	}
	if !flow.confirm("海斗数据 · 更新同步器", fmt.Sprintf("当前版本：%s\n最新版本：%s\n\n是否下载并覆盖更新？已安装的旧程序会替换，账号绑定和续传进度保留。\n\n更新完成会打开网站，请重新点击“同步战绩”。", version, release.Version)) {
		return backend.SyncJob{}, true, nil
	}
	stage, err := flow.stage()
	if err == nil {
		defer func() {
			if err != nil {
				_ = flow.discard(stage)
			}
		}()
		downloadCtx, stop := context.WithTimeout(ctx, 90*time.Second)
		err = flow.download(downloadCtx, siteURL, release, stage)
		stop()
		if err == nil {
			err = flow.begin(stage, release.SHA256, siteURL)
		}
	}
	if err != nil {
		flow.message("海斗数据 · 更新未完成", "新版未能下载或安装，原同步器和续传进度已保留。请检查网络后重新发起，或从网站下载新版并运行安装。")
		return backend.SyncJob{}, true, err
	}
	return backend.SyncJob{}, true, nil
}
