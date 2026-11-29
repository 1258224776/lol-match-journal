# 腾讯云主站 / 阿里云备用

用户于 2026-11-29 选择持续同步、允许少量延迟、故障时人工切换。运行结果见 [验证记录](../../docs/verification/continuous-standby-20261129.json)。

## 平时如何运行

- 腾讯云新加坡唯一负责网页、写入、采集上报、公告和资料更新。
- 阿里云上海只运行 PostgreSQL 只读副本、SSH 隧道、文件复制与健康检查，不重复抓取资料、不接受用户写入。
- PostgreSQL 17.12 通过物理流复制传递账号、密码变更、游戏绑定、战绩、库存和反馈等所有数据库变更。
- 网站文件每两分钟检查一次并发布快照，备机每两分钟检查并拉取。无变化不重复复制正文；大文件耗时受链路影响。
- 主库原有每日历史备份也复制到备用机。删除、错误修改也会进入实时副本，所以仍保留历史备份。
- Redis 登录与同步会话不复制，切换后需要重新登录。没有自动提升、双向同步或自动 DNS 切换。

## 网络、目录与资源

腾讯云的 PostgreSQL 仍在 Docker 内网。Python 回环代理只监听 `127.0.0.1:15432`，每条连接重新查找固定 PG 容器地址，以兼容容器重建。公网不开放此端口或 5432。SSH 账号 `haidou-replica` 仅允许从阿里云 IP 登录、转发这个地址和只读 rsync 指定导出目录，不能运行任意命令或写入腾讯云文件。

阿里云的数据库容器使用主机网络，但 PostgreSQL 明确只监听 `127.0.0.1:15433`。SSH 本机转发使用 `127.0.0.1:15432`；数据卷 `haidou_standby_pgdata` 独立于旧卷 `lol_postgres_data`。PG 内存上限 384MiB，旧站容器保持停止。

- 腾讯云：`/opt/lol/standby` 存运维脚本；`/var/lib/haidou-replica/export` 是受保护的文件导出区。
- 阿里云：`/opt/lol/standby` 存备用配置；`/var/lib/haidou-standby/current.json` 指向最新已验证快照，`snapshots` 保存资料和备份，`images` 保存本机尚无的镜像包。
- 导出目录仅 root 和专用读取账号可访问。密码、SSH 私钥、真实文件快照不提交 Git。
- 主库复制槽 `haidou_aliyun` 最多保留 1GB WAL。长时间断线超过保留量后需要重新执行基础备份，不能将旧副本当作仍已追平。
- 跨地域链路实测丢包较多，腾讯云使用内核自带 BBR；首次 PG 备份使用 `--compress=server-gzip:1`。正常异步复制不等待备用机确认，不承诺网络故障时零数据损失。

## 查看状态

阿里云执行：

```sh
python3 /opt/lol/standby/status.py
systemctl status haidou-replication-tunnel.service haidou-standby.service
systemctl list-timers 'haidou-standby-*.timer'
cat /var/lib/haidou-standby/status.json
```

`ok=true` 要求数据库处于恢复模式、接收器 streaming、消息间隔小于 120 秒、主备数据库标识一致、备用重放位置距本次采样的主库日志位置少于 16MB，且文件检查近 10 分钟成功。检查使用原有复制账号的 `IDENTIFY_SYSTEM`，不新增主库业务数据读取权限。它是运维健康条件，不是“任何时刻落后小于几秒”的承诺。失败会写入本机状态和 systemd 日志，目前没有新增邮件告警。

腾讯云执行：

```sh
cd /opt/lol
docker compose exec -T postgres psql -X -U postgres -d postgres -c "SELECT application_name,state,sync_state,sent_lsn,write_lsn,flush_lsn,replay_lsn FROM pg_stat_replication;"
systemctl status haidou-primary-replication-proxy.service
systemctl list-timers haidou-replica-publish.timer
```

## 人工切换手册

以下步骤由站长执行。不要因为主站暂时连接不上就直接提升备机；必须先确认旧主站已停止写入或已通过云控制台关机/隔离，否则可能产生两份独立数据。

1. **隔离腾讯云写入**：停止后端及全部资料更新任务；若主机失联，通过云控制台关机/隔离。保留主库，不删除卷。
2. **核对数据位置**：如果主站仍可访问，记录停止写入后的 `pg_current_wal_flush_lsn()`，等待阿里云 `pg_last_wal_replay_lsn()` 追到该位置。若主站完全损坏，记录最后接收位置并接受尚未复制的变更可能丢失。
3. **准备已验证程序**：在阿里云执行 `python3 /opt/lol/standby/prepare-failover.py --destination /opt/haidou-failover-ready`。目录必须尚不存在；脚本只校验、复制文件和准备镜像，不提升数据库。确认所用快照与最新发布版本相符。
4. **停止文件复制和监测**：`systemctl stop haidou-standby-pull.timer haidou-standby-pull.service haidou-standby-check.timer`。随后停止复制隧道，防止继续连到旧主站。
5. **提升数据库**：在 `/opt/lol/standby` 执行 `docker compose exec -T postgres psql -X -p 15433 -U postgres -d postgres -c "SELECT pg_promote(true,60);"`，确认返回 true。
6. **切换应用卷**：停止并禁用 `haidou-standby.service` 和 `haidou-replication-tunnel.service`；备份旧 `/opt/lol` 配置，将准备目录内容复制到 `/opt/lol/`。保留 `standby-runtime.override.json`，它让正式应用使用已提升的 `haidou_standby_pgdata`，不会误用旧卷。恢复 `web/data-catalog` 的 haidou-data 所有权，secrets 目录维持 0700。
7. **启动指定配置**：安装准备目录生成的 `lol-stack-after-failover.service` 为 `/etc/systemd/system/lol-stack.service`，daemon-reload 后 enable --now。该单元同时读取 compose.yaml 与 standby-runtime.override.json。后续手工 compose 操作也必须带上这个 override。
8. **恢复访问与备份**：确认四服务健康、账号和战绩正常后，将本机测试隧道改到阿里云；重新配置备份脚本使用同一 override，再启用备份和资料任务。未完成大陆备案前，不把这个上海节点开放成公网网站。
9. **故障恢复后**：保留现任主库，重建腾讯云副本；再次人工计划切回。禁止直接启动腾讯云旧副本接受写入。

已经验证文件准备流程；本次不实际提升生产备用库，避免改变主备角色。切换后的公网域名/TLS与备案、故障回切属于需要当时核实的操作。

## 复制断线或文件失败

- SSH 服务每 5 秒重连，PG 持续重试；短暂断网恢复后应自动补齐。
- 文件复制失败不会替换 current.json；日志只输出错误类型，避免泄露配置。
- 若复制槽显示 lost 或日志已被清理，先保持主站运行，备份/保留现有备用卷，再向新卷执行 pg_basebackup，校验后切换备用卷，不能删除旧阿里云业务卷。
- 如果停用这个备用方案，应先停备用任务，再在主库删除专用复制槽并撤销专用账号/SSH 公钥，避免无用日志占盘。

技术依据：[PostgreSQL 17 流复制](https://www.postgresql.org/docs/17/warm-standby.html)、[基础备份与服务端压缩](https://www.postgresql.org/docs/17/app-pgbasebackup.html)。
