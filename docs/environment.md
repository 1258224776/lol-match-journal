# 本机开发环境记录

检查日期：2026-11-25（Asia/Shanghai）。

## Go 环境

- Go：1.27.4 windows/amd64。
- SDK：`C:\Program Files\Go`，已注册为 Windows 已安装程序。
- GOPATH：`C:\Users\admin\go`。
- Go 工具目录：`C:\Users\admin\go\bin`，已加入用户 PATH。
- gopls：0.24.0，代码补全、诊断与格式化。
- Delve：1.27.2，Go 调试器。
- govulncheck：1.10.0，依赖漏洞扫描。
- GOPROXY：`https://goproxy.cn,https://proxy.golang.org,direct`。
- GOSUMDB：`sum.golang.org`，保留模块校验。

本机访问 proxy.golang.org 超时，因此配置国内模块代理优先。
用户级 Go 配置由 `go env -w` 保存，可用 `go env GOENV` 查看配置文件位置。
若以后恢复默认代理，运行 `go env -u GOPROXY`。

官方 SDK 压缩包 SHA-256：
`178ab98950ac69ab25069307dc6ade79f3816e414cce95b4da166a115cde1e7e`。
官方 MSI SHA-256：
`ae9e383a027ac83c227efd0be3173bf98bccfa5d966a206dff7998f4a3d8449c`。
安装时均已核对；最终使用系统注册安装，临时备用 SDK 已清理。

## 编辑器

- VS Code：1.146.0 x64，安装程序退出码 0，命令行版本已核对。
- 安装目录：`C:\Users\admin\AppData\Local\Programs\Microsoft VS Code`。
- Go 扩展：`golang.go@0.58.0`，已通过扩展列表确认。
- 工作区已配置 Go 保存时格式化、导入整理、Go 扩展推荐和 Ctrl+Shift+B 环境检查任务。
- Go、gofmt、gopls、dlv、govulncheck 和 code 均可由刷新后的 PATH 找到。
- 原有 VS Code 用户设置及其他扩展保留。

VS Code 官方安装包 SHA-256（已校验）：
`da5aad5fd88244ffc35d5f6c86c5214f9ceed6520888e4c5ccf3e8678e5bbf0a`。

## 已有工具

Git 2.53.0.windows.1、OpenSSH 9.5p2、Node.js 24.14.1、npm 11.11.0、DBeaver 26.0.1 已存在。
Python 3.14.2、3.12.8 与 Anaconda 3.13.9 保持原配置。
Node.js 仅在准备图表资源时使用；页面使用保存到项目的 ECharts，无需 npm 构建。

## 验证边界

- `go mod verify`：全部模块通过校验。
- `go vet ./...`：通过。
- `gopls check tools/envcheck/main.go`：通过。
- Windows amd64：成功编译并实际运行环境检查程序。
- Linux amd64：CGO_ENABLED=0 交叉编译成功，已确认 ELF 64 位 x86-64 格式。
- `govulncheck ./...`：未发现漏洞（本次扫描结果，不代表永久无漏洞）。
- ECharts 6.1.0：npm 发布包 SHA-512 校验通过，SVG 渲染检查通过。
- PostgreSQL/Redis：已验证客户端依赖和配置解析；未连接真实数据库。
- 尚未连接阿里云，未验证 Linux 运行、SSH 登录、Docker Compose 或数据库服务。

当前 WSL Ubuntu 24.04 为原有安装，本次未启动或改动。
本次未在本地安装 Docker Desktop、PostgreSQL、Redis、Nginx。
