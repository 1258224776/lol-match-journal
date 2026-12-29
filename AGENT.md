# AGENTS.md — 海斗数据（haidoudata.top）工程与协作行为准则

本文件适用于在本仓库工作的所有 AI Agent 与开发者（公司 / 家里双端同步通用）。任何改动、测试、部署或发信操作都必须严格遵守以下准则。

---

## 1. 项目定位与业务硬规矩

- **核心业务**：英雄联盟 **海克斯大乱斗（Queue ID `2400`）** 战绩同步器、数据看板、皮肤收藏与年度总结特刊（`https://haidoudata.top/`）。
- **地图表述规范**：海克斯大乱斗轮换三张地图，**禁止**在年报、海报、邮件或主站文案中写死「嚎哭深渊」「在桥上」「桥头」等单一地图称呼，统一使用「海克斯大乱斗」「海斗」「乱斗」。
- **重开局过滤**：所有对局聚合、排行榜、洞察、年度报告及数据库 Rollup 统一过滤 `COALESCE(duration_seconds, 0) >= 240`（剔除 `< 4` 分钟重开局/异常秒退局）。
- **皮肤收藏规范**：
  - 剔除经典原皮（classic base skin），仅展示与同步非经典皮肤及炫彩；
  - 默认按客户端真实获取时间（`acquired_at`）从新到旧排序；
  - 界面不放「尚未记录获取时间」类提示横幅，用户后续同步自然更新。
- **装备统计规范**：仅统计成装，严格排除鞋子、魄罗佳肴、药水、合剂、守卫；不在页面上额外展示「已排除鞋子/魄罗」等常识性说明小字。
- **UI 克制原则**：避免堆砌解释性小字、公式注释、多余边框和调试面板；每屏/每个模块聚焦核心信息。

---

## 2. 基础设施与部署红线

- **唯一生产目标**：腾讯云新加坡 Lighthouse（应用根目录 `/opt/lol`）。服务器 IP 与 SSH 登录信息仅保存在本机 `~/.ssh/config`，**严禁写入本仓库、文档或云盘**。
- **旧阿里云节点已清空另作他用**：禁止向旧阿里云节点执行任何部署、建容器或同步操作。
- **必须保留 `HAIDOU_COMPACT_STORAGE=1`**：每次构建 `lol-backend` 镜像都必须在 `Dockerfile` 中显式保留 `ENV HAIDOU_COMPACT_STORAGE=1`，绝不可丢失。
- **禁止堆砌备份，同类严格上限 2 份**：
  - 日常小改动不额外新建备份目录；
  - 生产机已启用 `/opt/lol/ops/cleanup_old_backups.sh` + `lol-retention-clean.timer`（每日 04:15 自动清理），强制限制 `/opt/lol/releases/*`、`/var/backups/lol/postgres/*.dump`、`/opt/lol/web/bundles/site.*.{js,css}`、`nginx/redis/*.bak*` 及 `lol-backend` Docker 镜像同类均不超过 **2** 份（当前线上运行版本永远受保护）。
- **防生产漂移（Anti-Drift）**：改动线上主站静态文件（`index.html`、`bundles/site.*.js`、`app.js` 等）前，必须先比对线上当前文件；发布时必须更新内容哈希文件名及 `.gz` 预压缩副本，并实测 `curl` 返回 `200 OK`。
- **跨境构建规范**：向新加坡生产机发布 Go 后端时，仅打包轻量源码（排除 `*_test.go` 与无关大文件），在宿主机编译 Linux `amd64` 二进制并构建精简镜像，完成后立即删除临时构建目录与 `golang:alpine` 编译镜像。

---

## 3. 数据库与高并发性能规范

- **直连紧凑存储**：在 `compactStorage` 模式下，高频或全量聚合查询（如 `annual.go`、`insights.go`）必须直连 `capacity.participants`（直接使用 `p.slots`、`player_id`）与 `capacity.players`，**严禁**经由兼容视图 `public.match_participants` / `public.match_augments` 做大表循环 Join。
- **持久化分析快照与事务失效**：
  - `public.account_analysis_snapshots`（迁移 `024_fast_snapshots.sql`、`internal/backend/snapshots.go`）存储 gzip 压缩的 `annual` / `insights` 快照，支持 `< 1 ms` 热读且跨重启有效；
  - 凡涉及对局写入（`archive_rollup.go`）、好友同步（`store_friends.go`）或拍档变更，必须在**同一数据库事务内**调用 `invalidateAccountSnapshotsTx` 精准失效，不得产生脏读。
- **禁止恢复废弃回滚表**：已清理的 `rollback_augments` / `rollback_participants` 与 `rollback_log` 行级触发器不再恢复。
- **线上资源基线**：
  - PostgreSQL：`mem_limit: 1024m`、`shm_size: 512m`、`shared_buffers=384MB`、`effective_cache_size=1536MB`、`work_mem=8MB`、`random_page_cost=1.1`、`jit=off`、`max_connections=60`；
  - Redis：`maxmemory 96mb` + `maxmemory-policy volatile-lru`（禁止 `noeviction`）；
  - Nginx：`gzip_static on`、`client_max_body_size 8m`（适配同步器 `25` 场/批上传）；
  - Go 后端：`mem_limit: 512m`、`GOMEMLIMIT=384MiB`、`PG_MAX_CONNS=20`、`UPLOAD_SLOTS=8`。

---

## 4. 年度总结（PC + 手机竖屏）开发与验收规范

- **单一源码真源**：`web/preview/annual-cinema/`（`cinema.css`、`scenes.js`、`stats.js`、`poster.js`、`engine.js`、`index.template.html`）。
- **构建命令**：
  - 本地离线预览：`python scripts/build-annual-cinema.py`（产出 `web/preview/haidou-2026-cinema.html`；手机框预览见 `web/preview/haidou-2026-mobile.html`）；
  - 线上生产包：`python scripts/build-annual-cinema.py --web`（产出 `web/annual/2026.html` 与带内容哈希的 CSS/JS/字体及 `.gz`）。
- **视觉画风锁定**：纯平无框美漫高反差海报系统（`#08080b` 黑、`#ccff00` 荧光绿、`#ff2a5f` 洋红、`#ffe135` 明黄、`#f5f1e6` 纸白），不使用模糊卡片阴影或廉价渐变。
- **双端互不破坏**：PC 16:9（`@media (min-width: 900px)`）与手机竖屏 9:19.5（`@media (max-width: 899px)`）样式严格隔离；任何视觉改动上线前都必须在真实浏览器核验 `1440×900` 与 `390×844`，确保零溢出、零遮挡、零破图。

---

## 5. 邮件通道与安全红线

- **通道隔离**：站外批量通知走 **腾讯云邮件推送 SES（广州 `ap-guangzhou`，API 3.0，`notice@mail.haidoudata.top`）**；网站注册/找回密码验证码与群发通道解耦，互不抢占配额。
- **群发铁律（未经用户明确批准严禁发送）**：
  1. 严格按实时数据库记录拆分为 **A 组（已有 2026 有效战绩）** 与 **B 组（尚未导入战绩）**，验证零重叠后分别投递对应模板；
  2. 优先使用**零外链图纯 HTML/CSS 美漫刊头模板**（`docs/email-templates/`），避免 QQ 邮箱弹出「隐藏外部图片」顶栏拦截；
  3. 正式发送前必须先用 `--test` 给管理员测试邮箱单发验收；正式发信使用 `scripts/send_annual_ses.py` 控速（默认 `2/s`）并持久化 `.jsonl` 断点续传日志，严守腾讯云单日配额（`DailyQuota`）。
- **零密钥入库原则**：严禁将任何云厂商 `SecretId`/`SecretKey`、SMTP 密码、数据库密码、真实服务器 IP、用户邮箱清单写入 Git 仓库、提交记录或公开云盘。所有密钥仅存于服务器 `/opt/lol/secrets/`（`chmod 600`）。

---

## 6. 公司 ↔ 家里双端协作与验证规范

- **代码同步主通道（Git `main` 分支）**：
  - 每次开始工作前先 `git pull origin main`；
  - 后端改动必须先通过 `go test -count=1 -short ./...` 与 `go vet ./...`；
  - 提交前扫描暂存区，确认无任何密钥、公网 IP、个人邮箱清单或 `.gz`/临时构建产物。
- **云端镜像文件夹（Google Drive `haidoudata-lol`）**：
  - 同步存放最新 `AGENTS.md`、`AGENT.md`、干净脱敏源码归档包与邮件模板，供公司/家里快速对照或无 Git 环境应急获取；
  - 严禁把 `tmp/`、`dist/`、`output/`、`web/skin-art/` 等大体积二进制/素材目录或任何密钥文件上传至云端代码文件夹。
- **先验证后结论（Verification Before Completion）**：所有性能数字、接口状态、浏览器排版与发送统计必须来自当次真实命令/工具输出，绝不凭记忆猜测或夸大结果。
