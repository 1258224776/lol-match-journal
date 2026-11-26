# 云端基础设施

部署目录为服务器 `/opt/lol`。本目录保存无密钥配置，适用于 Linux amd64。
当前部署 Nginx、Go 后端、PostgreSQL 和 Redis，以及六张业务表和原生网页。尚无真实战绩；自动采集、AI 攻略和任务消费者留待后续迭代。

## 固定版本与资源预算

| 服务 | 版本 | 内存硬上限 | 主要设置 |
| --- | --- | --- | --- |
| PostgreSQL | 17.12 Alpine | 384MiB | shared_buffers 96MiB，30 连接，work_mem 2MiB |
| Redis | 7.4.12 Alpine | 128MiB | maxmemory 64MiB，noeviction，需密码 |
| Nginx | 1.30.8 Alpine | 64MiB | 单 worker，非 root 运行，只读根文件系统 |
| Go 后端 | lol-backend:0.1 | 128MiB | 本地静态编译，scratch 镜像，非 root，GOMEMLIMIT 96MiB |

总容器内存上限 704MiB，不代表实际常驻内存；真实业务负载仍需压测。
服务器保留原有 4GiB Swap；不安装编译器、Node.js、VS Code Server。

镜像通过 docker.m.daocloud.io 下载，按 Docker 官方 repo-info 发布的 linux/amd64 manifest SHA-256 锁定，并核对下载后的 manifest 摘要与架构。
参考：[PostgreSQL](https://raw.githubusercontent.com/docker-library/repo-info/master/repos/postgres/remote/17-alpine.md)、[Redis](https://raw.githubusercontent.com/docker-library/repo-info/master/repos/redis/remote/7.4-alpine.md)、[Nginx](https://raw.githubusercontent.com/docker-library/repo-info/master/repos/nginx/remote/stable-alpine.md)。
升级时需要重新核对版本、摘要并运行验证，不能只改成 latest。

## 网络与账号

- Nginx 宿主机 80 映射到容器 8080；`/healthz` 返回 200，根路径显示页面，`/readyz` 检查后端依赖，公网 `/api/` 返回 426。
- 宿主机 `127.0.0.1:18080` 映射到 Nginx 8081，提供页面和完整鉴权 API，仅通过 SSH 隧道使用。
- PostgreSQL 和 Redis 不发布宿主机端口，位于 `lol_data` 内部网络。
- Nginx 只连接 `lol_edge`；Go 后端连接 `lol_edge` 和 `lol_data`，不发布宿主机端口。
- 应用数据库为 `lol`，应用账号为 `lol_app`，不是超级用户，没有创建角色、创建数据库权限。
- 数据库/Redis 密码和 `api_token` 文件位于服务器 `/opt/lol/secrets/`，目录权限 0700，凭据不进入项目 Git。
- 文件在受保护目录内为 0444，以供容器内不同 UID 通过只读 secret 挂载读取；宿主机普通用户不能遍历 secrets 目录。
- 阿里云安全组只放行 TCP 22、80、443，并保留 ICMP。443 仅预留，尚未配置 TLS 监听和证书。
- 主机 UFW 保持原状态；公网边界由安全组控制，数据库同时通过不发布端口和内部网络隔离。

Redis 当前定位为缓存/限流，关闭持久化；容器重建会清空 Redis。持久业务与任务应存 PostgreSQL。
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

## 基础版本验收

```sh
python3 /opt/lol/ops/verify-app.py
```

此脚本创建独立 `lol_verify_*` 数据库，运行编译好的存储测试和临时 API 容器，检查并发幂等、冲突回滚、分页、聚合和访问边界，最后删除测试库与容器。需要保留 `backend/store.test`，以及预留约一个后端容器的内存。
结果写入 `/opt/lol/application-verification.json`。它会产生短时测试负载，应在空闲期运行。
旧 `verify-infra.py` 只供未建业务表时使用，建表后会拒绝执行，避免重建正常业务容器。

Docker 日志每容器限制为 10MiB × 3 文件；journald 限制持久日志 100MiB、运行时日志 32MiB、保留 7 天。

## SSH 隧道访问

在 Windows 用已有服务器 SSH 凭据建立隧道（用户名按实际情况调整）：

```powershell
ssh -N -L 127.0.0.1:18080:127.0.0.1:18080 root@101.133.130.1
```

打开 `http://localhost:18080`，点击“连接资料库”。在服务器受信终端查看 `/opt/lol/secrets/api_token`，将令牌输入本机页面；不要把令牌贴到聊天或公网 HTTP。页面只在内存保留令牌。
本次部署使用的临时 SSH 公钥会在验收后撤销，不能把它当长期登录凭据；用户现有登录方式不受影响。

## 构建与发布

Windows 执行 `scripts/build.ps1` 后上传静态二进制。Dockerfile 的 FROM scratch / COPY 只负责打包，不在服务器编译 Go。镜像约为二进制自身大小。
初次上线使用 `ops/deploy-bootstrap.py /opt/lol/staging/<release>`，会先备份数据库与 Nginx/Compose 配置，再启动新服务。该脚本是初次部署工具，不是通用零停机升级/回滚系统；后续版本需使用独立镜像版本、审核迁移并保留上一版本。
六表迁移由服务在事务中执行并用 advisory lock 串行化。版本与 SQL 摘要记录在 public schema comment。后续结构升级需要显式版本迁移，禁止直接改初始 SQL 后强行覆盖正式库。

## 后续接入

还需提供域名并配置 HTTPS，再上线带 API Token 的采集上传服务。
当前公网 HTTP 入口仅用于页面预览和健康检查，不应传输业务凭据。先用 Windows 工具抓取真实对局样本，再实现 LCU 到 v1 协议的字段映射；当前网页只有真实空态，不预置模拟战绩。
