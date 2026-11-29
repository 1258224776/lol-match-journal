> 阿里云现已增加独立 PostgreSQL 持续备用卷；原应用容器仍停止。主备同步及切换步骤见 [主备运维说明](../deploy/standby/README.md)。

> 当前部署已于 2026-11-29 迁移到腾讯云新加坡（2 核 / 4GB / 60GB）。旧阿里云应用和定时任务已停用，数据与备份保留。见 [迁移记录](tencent-migration.md) 和 [验证结果](verification/tencent-migration-20261129.json)。下文是原阿里云环境的历史记录。

# 云端环境与旧 bot 清理记录

操作日期：2026-11-25，Asia/Shanghai。

## 服务器

- ECS：`i-uf6h5jnbgmpsdek6f384`，名称 `launch-advisor-20261117`。
- 地域：上海 `cn-shanghai`，可用区 L。
- 公网 IP：`101.133.130.1`。
- 规格：`ecs.e-c1m1.large`，2 vCPU、2GB 内存，40GiB ESSD Entry 系统盘，3Mbps 公网出带宽。
- 实机系统：Ubuntu 24.04.5 LTS。
- Docker：29.1.3；Compose：2.40.3。
- 现有 Swap：`/swapfile`，4GiB，本次保留。

## 已完成清理

- 停止并删除 `dafeiyu-napcat`、`dafeiyu-astrbot` 容器。
- 删除确认属于旧 bot 的三个镜像及其标签。
- 删除专用 Docker 网络 `dafeiyu_default`。
- 停用并删除 `qq-login-diagnostics.timer` 与对应 service。
- 删除 `/opt/qqbot` 的运行数据、部署文件、下载缓存及 `/root/qqbot-packages-install.log`。
- 保留 Ubuntu、SSH、Docker、containerd、Swap、阿里云云助手、安全及备份组件。
- 清理阶段没有调整云端安全组；后续环境整理的调整见下文。未重装系统，未部署 LOL 业务服务。

## 恢复材料（仅在服务器上）

目录：`/var/backups/qqbot-retired-20261125-165248`，权限 0700。

- `qqbot-data.tar.gz`：296,764,084 字节，约 283MiB；保存旧 bot 数据与配置，不含 downloads 目录、容器镜像或容器可写层。
- 原容器、镜像、网络元数据及 systemd 单元文件。
- `SHA256SUMS` 与 `cleanup-report.json`。

备份中的配置可能含凭据；文件权限为 0600，未复制到本地项目或聊天。
归档已通过 gzip 完整性及关键文件存在性验证，尚未进行完整恢复演练。

## 清理后核验（部署基础设施之前的快照）

- 云助手执行 `t-sh0745vyk9alon4` 状态 Success，退出码 0。
- 系统盘已用：15,472,087,040 → 8,249,270,272 字节。
- 净释放：约 6.73GiB；剩余可用约 29.52GiB，使用率 21%。
- 检查时可用内存：1,255MiB；Swap 已用约 159MiB。运行时数值会波动。
- Docker 容器和镜像列表均为空，仅保留默认网络。
- bot 目录不存在，诊断定时器不存在，原 bot 监听端口 6099/6185 已消失。
- SSH、云助手、Docker、containerd、阿里云备份服务均为 active；`sshd -t` 通过。
- 当前对外 TCP 监听仅发现 SSH 22，其余列出的服务监听回环地址。

## 云端环境整理（2026-11-25，业务部署前）

- `/opt/lol` 部署 Nginx 1.30.8、PostgreSQL 17.12、Redis 7.4.12，统一由 Docker Compose 管理；固定镜像摘要。
- 三个容器内存上限分别为 64 / 384 / 128MiB；保留 4GiB Swap，设置日志轮转。
- 安全组确认只关联当前实例后，移除历史 TCP/UDP 规则；入站仅保留 TCP 22、80、443 与 ICMP。
- PostgreSQL 和 Redis 不映射宿主机端口；使用内部容器网络及独立随机密码。
- 建立应用数据库 `lol` 与普通账号 `lol_app`；尚无业务表。
- 配置 `lol-stack.service` 开机启动及每日北京时间 03:30～03:35 的 `lol-backup.timer`，备份保留约 14 天。
- UFW 保持 inactive，由阿里云安全组与容器网络控制访问。
- 详细配置、运维与恢复说明见 [部署说明](../deploy/README.md)。

此阶段尚未部署 Go 后端、业务六表及网页；后续部署见文末。443 仅开放安全组，域名和 HTTPS 证书留待配置。当前数据库备份仍在同一系统盘，异地备份尚未配置。

## 部署验证结果

北京时间 2026-11-25 17:59，云助手执行 `t-sh07461sq0w0i68` 成功，退出码 0。

- 三个容器均 healthy；限制与内部网络已核验，无 OOM。
- PostgreSQL 应用账号认证、拒绝错误密码、读写及容器重建后数据保留通过。
- Redis 拒绝未认证连接，认证后的读写通过。
- PostgreSQL 备份实际恢复到临时数据库并比对样本行成功；测试库、表已清理，业务库为空。
- 服务与备份定时器均 active；下次备份为 2026-11-26 03:31:10 CST。
- Windows 公网访问 `http://101.133.130.1/healthz` 返回 `ok`，根路径返回预期 503；22/80 可连接，443/5432/6379 不可连接。
- 当时整机已用内存 590MiB，可用 1150MiB；系统盘已用 8.3GiB，可用约 29GiB。该数据为空载快照，不是业务负载承诺。
- 结构化结果见 [验证报告](cloud-verification-20261125.json)。
- 最终审计 `t-sh07461yqld3hts` 成功：开机启动均 enabled，备份服务 Result=success，SSH 配置有效，备份校验和及目录权限通过；本地与云端部署文件内容一致。

## 业务基础版本（2026-11-25 18:14）

新增 `lol-backend:0.1` Go 容器，内存上限 128MiB；四服务均 healthy，六张业务表已迁移，正式库为 0 场。公网根路径现在提供网页，公网 API 返回 426，SSH 隧道入口绑定 `127.0.0.1:18080`。鉴权、并发幂等、冲突回滚、分页、统计、时间轴均在独立测试数据库验证通过。详见 [基础版本验证记录](bootstrap-verification.md)。
