# 海斗数据 · HEXTECH DATA

喜欢这个项目，欢迎点一个 **Star**。程序故障、崩溃或内存占用问题，请到 [GitHub Issues](https://github.com/1258224776/lol-match-journal/issues/new?template=bug_report.yml) 提交。
资料内容纠错和优化建议可从网站「反馈与建议」直接提交，站长会收到邮件；你可以在网页查看自己的反馈和处理状态。

2026-11-29（后端 0.18）：新增系统介绍、GitHub 入口、站内反馈与建议、通知邮件重试和站长反馈收件箱；保留 0.17 的好友荣誉榜及头像昵称个人中心。使用与部署配置见 [反馈说明](docs/feedback.md)。

本项目使用 Go 开发 Windows 一次性同步工具与 Linux 后端，前端使用原生 HTML/CSS/JavaScript 和 Apache ECharts。
系统支持一次性 Windows 战绩同步、十人结算、六维表现图、同队伙伴统计与分版本的海斗资料库。站长分发网站账号。同步前会检测客户端换号和绑定状态，由用户确认新增绑定或切换目标。首次导入可查历史，后续同步优先补录新对局。英雄与皮肤库存只在对应账号下展示。

支持个人、朋友群和小型社群自建部署。先按 [使用人数选择服务器](docs/cloud-environment.md)，再根据 [部署指南](deploy/README.md) 配置访问入口；需要备用机时参考 [主备部署指南](deploy/standby/README.md)。前端使用 v2 API。

2026-11-27 更新（后端 0.7）：账号设置已支持修改密码，旧登录与同步凭据随改密失效；页面新增可在登录前查看的使用介绍。

## 当前使用入口

- [资料库布局、皮肤原画归档和历史装备](docs/library-layout-2026-11-27.md)

- [使用介绍与修改密码](docs/usage.md)
- [初版工具使用说明](docs/first-tool.md)
- [0.5 分析统计与验收](docs/insights-verification.md)

- [完整项目方案与分阶段路线](docs/project-plan.md)
- [按人数选择服务器与扩容](docs/cloud-environment.md)
- [部署、备份与日常运维](deploy/README.md)
- [可选主备方案](deploy/standby/README.md)
- [服务器迁移](docs/server-migration.md)
- [Windows 一次性历史探测说明](docs/collector.md)
- [真实 LCU 字段与分页实测](docs/lcu-probe-2026-11-26.md)
- [海克斯历史深度回溯验证](docs/history-depth-verification.md)
- [后端 v2 接口与技术栈](docs/backend-v2.md)
- [后端 v2 部署与验证记录](docs/backend-v2-verification.md)
- [完整结算字段与统计口径](docs/full-stats-fields.md)
- [游戏素材覆盖与历史版本说明](docs/game-assets.md)

构建：在 PowerShell 运行 `./scripts/build.ps1`，测试后生成 `dist/haidou-setup.exe`、诊断 CLI 与 Linux 服务端。
源码结构：`cmd/syncer` 为面向用户的同步器，`internal/gameclient` 读取 LCU/SGP，`internal/winapp` 负责 Windows 安装与客户端发现，`internal/syncer` 管理票据/上报/续传。`cmd/server` 和 `internal/backend` 为 v2 后端，`web` 为真实页面；`cmd/collector` 保留诊断用途。

## 已确定的技术栈

| 用途 | 选型 | 状态 |
| --- | --- | --- |
| 采集器、后端 | Go 1.27.4，标准库 net/http、encoding/json、log/slog | SDK 已安装 |
| PostgreSQL 驱动与连接池 | pgx/v5 5.13.0、pgxpool，直接编写 SQL | 已锁定到 go.mod/go.sum |
| Redis 客户端 | go-redis/v9 9.24.0 | 已锁定到 go.mod/go.sum |
| 页面与图表 | 原生 HTML/CSS/JavaScript + ECharts 6.1.0 | ECharts 文件已保存到 web/vendor/echarts |
| 开发工具 | VS Code + Go 扩展、gopls、Delve、govulncheck | 详见 docs/environment.md |
| 版本管理与上传 | Git、OpenSSH、scp | 使用本机现有安装 |
| 云端运行 | Linux + Docker Compose + Nginx + PostgreSQL + Redis | 按人数选配，详见 deploy/README.md |

前端不需要 npm 构建。修改样式、脚本或 `web/app.js` 后运行 `python scripts/build-web-bundles.py`，生成带内容指纹的资源包并更新首页；`--check` 可检查产物是否与源码一致。`scripts/build.ps1` 已包含此步骤。ECharts 仅在需要绘制图表时加载。

页面性能复测见 [加载性能说明](docs/page-loading-performance.md)。
模块名 `lol.local/arena` 是本地项目名称；确定远程代码仓库后可统一调整。

## 验证环境

在当前目录的 PowerShell 中运行：

```powershell
.\scripts\check-env.ps1
```

脚本校验 Go 模块、执行 go vet、构建并运行 Windows 检查程序，然后交叉编译 Linux amd64 程序并验证 ELF 格式。
程序只解析数据库驱动配置，不发起数据库连接。产物保存在 dist/，已加入 Git 忽略。
该检查工具只验证本地编译环境；实际 Go 后端已经在 Linux 容器运行并通过云端集成测试。

依赖漏洞扫描：

```powershell
govulncheck ./...
```

使用编辑器：

```powershell
code .
```

在 VS Code 中按 Ctrl+Shift+B 可运行环境检查任务。
安装前已打开的终端或 Codex 可能保留旧 PATH，重启对应应用后即可使用新命令。
环境检查脚本也会自行读取已保存的 PATH，无需手工修改。

## 开发约定

- 在 Windows 本地编写、编译，再通过 SSH/scp 上传 Linux 产物。
- 云端不使用 VS Code Remote-SSH 常驻开发。
- PostgreSQL、Redis、Docker 和 Nginx 在云端安装，本地保持轻量。
- 默认发布构建使用 CGO_ENABLED=0，当前依赖已通过此模式交叉编译。
- API Token、真实游戏样本及运行数据不提交 Git；分别使用 .env、samples/private/、data/。
- Go 版本、依赖版本、图表资源均明确固定，升级时重新运行环境验证。

官方资料：[Go 安装说明](https://go.dev/doc/install)、[VS Code Go 工具](https://github.com/golang/vscode-go/wiki/tools)、[pgx](https://github.com/jackc/pgx)、[go-redis](https://github.com/redis/go-redis)、[Apache ECharts](https://echarts.apache.org/en/download.html)。
