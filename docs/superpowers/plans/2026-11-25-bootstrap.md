# 初步业务闭环实施计划

**Goal:** 在现有云端环境上线可验证的基础服务和页面，并提供 Windows 实战留样工具。

**Architecture:** 单 Go 服务，PostgreSQL 持久化，Redis 连接就绪检查，Nginx 提供公网静态入口和 SSH 隧道 API 入口。按照已批准方案直接在当前工作区执行。

**Tech Stack:** Go 标准库、pgxpool、go-redis、PostgreSQL 17、原生 HTML/CSS/JS、ECharts。

- [x] 协议与测试：`internal/match/model.go`、`model_test.go`；测试规范化 ID、缺失胜负、重复玩家和时间戳边界。
- [x] 六表及存储：`internal/store/schema.sql`、`store.go`、`queries.go`；用独立数据库测试真实事务、幂等和索引。
- [x] HTTP 服务：`internal/api/api.go`、`api_test.go`、`cmd/server/main.go`；严格 JSON、有限请求体、鉴权、错误状态、连接池和超时。
- [x] 页面：`web/index.html`、`app.js`、`style.css`；空态、筛选、分页、雷达和时间轴，在浏览器检查桌面/手机与错误态。
- [x] 留样工具：`cmd/collector/main.go`；显式指定 lockfile、只连 loopback、gameId 对齐、原始样本私有目录、Windows 构建。
- [x] 发布：`scripts/build.ps1`、Compose 和 Nginx 配置、云端二进制传输；API Token 只在云端生成，启用非 root Go 容器并限制内存。
- [x] 验收：Go test/vet、云端独立数据库 API 集成测试、正式库空态/健康/备份、更新操作说明。
