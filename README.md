# 局录 · LOL 对局资料库

本项目使用 Go 开发 Windows 采集器与 Linux 后端，前端使用原生 HTML/CSS/JavaScript 和 Apache ECharts。
基础版本已部署：六表结构、鉴权上报、战绩/海克斯统计/个人指标接口和页面已接通。Windows 工具当前用于实战留样，尚未实现真实字段适配与自动上传。

页面预览：[101.133.130.1](http://101.133.130.1/)。公网 HTTP 只开放页面与健康检查；API 使用 SSH 隧道，HTTPS 留待域名配置。

## 当前使用入口

- [完整项目方案与分阶段路线](docs/project-plan.md)
- [云端运维与 SSH 隧道](deploy/README.md)
- [Windows 实战留样说明](docs/collector.md)
- [上报协议与查询接口](docs/api-v1.md)
- [本次验证记录](docs/bootstrap-verification.md)

构建：在 PowerShell 运行 `./scripts/build.ps1`，会测试并生成 `dist/collector-windows-amd64.exe` 和 `dist/release/backend/server`。
源码结构：`cmd/server` 为 Go 后端，`cmd/collector` 为留样 CLI，`internal/store` 为六表及事务存储，`internal/api` 为 HTTP 接口，`web` 为原生页面。

## 已确定的技术栈

| 用途 | 选型 | 状态 |
| --- | --- | --- |
| 采集器、后端 | Go 1.27.4，标准库 net/http、encoding/json、log/slog | SDK 已安装 |
| PostgreSQL 驱动与连接池 | pgx/v5 5.13.0、pgxpool，直接编写 SQL | 已锁定到 go.mod/go.sum |
| Redis 客户端 | go-redis/v9 9.24.0 | 已锁定到 go.mod/go.sum |
| 页面与图表 | 原生 HTML/CSS/JavaScript + ECharts 6.1.0 | ECharts 文件已保存到 web/vendor/echarts |
| 开发工具 | VS Code + Go 扩展、gopls、Delve、govulncheck | 详见 docs/environment.md |
| 版本管理与上传 | Git、OpenSSH、scp | 使用本机现有安装 |
| 云端运行 | Ubuntu + Docker Compose + Nginx + PostgreSQL + Redis | 已部署，详见 deploy/README.md |

前端不需要 npm 安装或构建流程。使用 ECharts 时引用 `/vendor/echarts/echarts.min.js`，并由后续后端提供 web 目录静态资源。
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
