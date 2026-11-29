> 已配置腾讯云主站与阿里云持续备用，详见 [主备说明](standby/README.md)。主机增加本地复制代理 127.0.0.1:15432，数据库公网端口仍关闭；PG 复制槽日志保留上限 1GB。

# 云端基础设施

部署目录为服务器 `/opt/lol`。本目录保存无密钥配置，适用于 Linux amd64。
当前目标为腾讯云新加坡，迁移和回退步骤见 [迁移记录](../docs/tencent-migration.md)。部署 Nginx、Go 后端 v2、PostgreSQL 和 Redis。Windows 同步器通过本机入口上传战绩，后端按绑定账号保存游戏库存与好友快照。

## 固定版本与资源预算

| 服务 | 版本 | 内存硬上限 | 主要设置 |
| --- | --- | --- | --- |
| PostgreSQL | 17.12 Alpine | 384MiB | shared_buffers 96MiB，30 连接，work_mem 2MiB |
| Redis | 7.4.12 Alpine | 128MiB | maxmemory 64MiB，noeviction，需密码 |
| Nginx | 1.30.8 Alpine | 64MiB | 单 worker，非 root 运行，只读根文件系统 |
| Go 后端 | lol-backend:0.18 | 128MiB | 本地静态编译，scratch 镜像，非 root，GOMEMLIMIT 96MiB |

总容器内存上限 704MiB，不代表实际常驻内存；真实业务负载仍需压测。
腾讯云服务器保留镜像预设的约 2GiB Swap；阿里云旧环境保留 4GiB。不安装编译器、Node.js、VS Code Server。

新加坡环境直接从 Docker Hub 下载，沿用原部署的固定摘要。镜像按 Docker 官方 repo-info 发布的 linux/amd64 manifest SHA-256 锁定，并核对下载后的 manifest 摘要与架构。
参考：[PostgreSQL](https://raw.githubusercontent.com/docker-library/repo-info/master/repos/postgres/remote/17-alpine.md)、[Redis](https://raw.githubusercontent.com/docker-library/repo-info/master/repos/redis/remote/7.4-alpine.md)、[Nginx](https://raw.githubusercontent.com/docker-library/repo-info/master/repos/nginx/remote/stable-alpine.md)。
升级时需要重新核对版本、摘要并运行验证，不能只改成 latest。

## 网络与账号

- Nginx 宿主机 80 映射到容器 8080；`/healthz` 返回 200，根路径返回 503，`/readyz` 检查后端依赖，公网 `/api/` 返回 426。
- 宿主机 `127.0.0.1:18080` 映射到 Nginx 8081，提供页面和完整鉴权 API，仅通过 SSH 隧道使用。
- PostgreSQL 和 Redis 不发布宿主机端口，位于 `lol_data` 内部网络。
- Nginx 只连接 `lol_edge`；Go 后端连接 `lol_edge` 和 `lol_data`，不发布宿主机端口。
- 应用数据库为 `lol`，应用账号为 `lol_app`，不是超级用户，没有创建角色、创建数据库权限。
- 数据库/Redis 密码和 `api_token` 文件位于服务器 `/opt/lol/secrets/`，目录权限 0700，凭据不进入项目 Git。
- 文件在受保护目录内为 0444，以供容器内不同 UID 通过只读 secret 挂载读取；宿主机普通用户不能遍历 secrets 目录。
- 腾讯云入站当前开放 TCP 22、80 与 ICMP；正式 HTTPS 上线时再配置 443 及证书。阿里云旧环境原先还预留了 443。
- 主机 UFW 保持原状态；公网边界由安全组控制，数据库同时通过不发布端口和内部网络隔离。

Redis 当前保存登录/同步会话、一次性票据、短期进度和限流，关闭持久化；容器重建会清空 Redis，需要重新登录或重新开始同步。持久业务与任务存 PostgreSQL。
noeviction 避免内存满时悄悄淘汰限流键，业务必须处理 Redis 写入失败及缓存 TTL。

## 常用操作（在服务器执行）

```sh
cd /opt/lol
docker compose ps
docker compose logs --tail=100
docker stats --no-stream
systemctl status lol-stack.service
systemctl list-timers lol-backup.timer
```

服务设置 `unless-stopped` 并由 `lol-stack.service` 在开机时启动。
发布升级使用 `docker compose up -d --wait`；数据库存储卷 `lol_postgres_data` 独立于容器。
不要运行 `docker compose down -v`，这会删除数据库卷。

## 备份

每日北京时间 03:30 加随机延迟 0～5 分钟执行 PostgreSQL 逻辑备份，保留约 14 天。
备份目录：`/var/backups/lol/postgres`，权限 0700，备份文件及校验文件权限 0600。

手动执行：

```sh
systemctl start lol-backup.service
journalctl -u lol-backup.service -n 30 --no-pager
```

备份采用 pg_dump 自定义格式，写入完成、通过 pg_restore 目录检查后再替换临时文件。
首次部署会实际恢复到临时数据库，核对样本行后删除测试库和样本表，再生成干净备份。
当前是同盘备份，不能应对系统盘损坏；异地/OSS 备份尚未配置。
`pg_dump` 不备份集群角色和密码；重建环境先运行初始化脚本，再恢复业务数据库。

## v2 版本验收

```sh
python3 /opt/lol/ops/verify-v2.py
```

此脚本创建独立 `lol_verify_http_*` 数据库及临时 Go/Nginx 容器，通过带 Origin 的真实代理请求检查注册/登录、CSRF、绑定归属、票据重放、差量补全、并发幂等、冲突、分页和模式/版本过滤，最后删除测试库、容器及其 Redis 命名空间。需要 `lol-backend:0.2` 镜像与 `/opt/lol/releases/backend-v2-20261126/nginx.conf`，预留一个后端和一个 Nginx 容器的内存；应在空闲期运行。

结果写入 `/opt/lol/releases/backend-v2-20261126/http-verification.json`。另有编译好的 `backend/backend.test`，使用独立 `TEST_DATABASE=lol_verify_*` 与 `TEST_REDIS_PREFIX=lol_verify_*` 可运行真实 PG/Redis 测试；这些测试库必须新建、运行后删除，不能指向 `lol`。
旧 `verify-app.py` 只适用于退役的 v1，不用于当前版本。
旧 `verify-infra.py` 只供未建业务表时使用，建表后会拒绝执行，避免重建正常业务容器。

Docker 日志每容器限制为 10MiB × 3 文件；journald 限制持久日志 100MiB、运行时日志 32MiB、保留 7 天。

## SSH 隧道访问

在本机项目目录运行已配置密钥和服务器主机校验的入口脚本：

```powershell
& '.\scripts\open-test-site.ps1'
```

网页使用 v2 API，基址为 `http://127.0.0.1:18080/api/v2`。管理员凭据保存在服务端。接口接入见 [后端文档](../docs/backend-v2.md)。
当前 `COOKIE_SECURE=false` 仅支持本机 SSH 隧道 HTTP 测试；部署 HTTPS 时必须设为 true。Nginx 保留原始 Host 供同源验证使用。
本次部署使用的临时 SSH 公钥会在验收后撤销，不能把它当长期登录凭据；用户现有登录方式不受影响。

## 构建与发布

Windows 执行 `scripts/build.ps1` 后上传静态二进制。Dockerfile 的 FROM scratch / COPY 只负责打包，不在服务器编译 Go。镜像约为二进制自身大小。
初次上线使用 `ops/deploy-bootstrap.py /opt/lol/staging/<release>`，会先备份数据库与 Nginx/Compose 配置，再启动新服务。该脚本是初次部署工具，不是通用零停机升级/回滚系统；后续版本需使用独立镜像版本、审核迁移并保留上一版本。
基础六表迁移保留 public schema comment 摘要；v2增量迁移在 `backend_migrations` 保存文件版本和校验和，事务与 advisory lock 防止并发迁移。禁止修改已经应用的迁移文件；后续新增迁移。

## 后续接入

Windows 一次性同步器与网页账号、绑定和同步流程已接通，上传使用短期同步会话。当前镜像为 `lol-backend:0.18`。游戏素材在 `web/game-assets`，Nginx 为 JSON、JS 和 CSS 启用 gzip。

国服公告由 `deploy/systemd/haidou-announcements.timer` 每 15 分钟检查一次。将 `tools/haidou-data` 模块内的 `./cmd/haidou-data` 构建为 Linux 程序并安装到 `/opt/lol/tools/haidou-data`。创建归 `haidou-data` 系统用户所有的 `/opt/lol/web/data-catalog/announcements`，将同名 service 与 timer 安装到 `/etc/systemd/system/`，再执行 `systemctl daemon-reload` 和 `systemctl enable --now haidou-announcements.timer`。首次可用 `systemctl start haidou-announcements.service` 回填。通过 `journalctl -u haidou-announcements.service` 检查最近一次结果。

`tools/enrich_history` 是运维专用离线补全工具，不放入 Windows 安装器或 HTTP API。仅接受与现有绑定一致的源身份、现有海斗对局，经标准归一化和幂等合并后补齐详情；私有导出文件在完成后删除。用户平时只需点击网页同步。
