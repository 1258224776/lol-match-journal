# 主备部署指南

持续备用适合希望在主站故障后人工恢复服务的部署。主机提供网站与写入，备用机接收数据库变化和网站文件。云厂商与地域可以自由选择；配置先参考 [按人数选择服务器](../../docs/cloud-environment.md)。

## 按需求选择

| 需求 | 建议 |
| --- | --- |
| 少量用户，能够接受从备份恢复 | 先做定时异地备份，不必常开备用机 |
| 希望保留较新的数据，允许短暂停机切换 | 主库持续异步复制 + 网站文件镜像 + 人工切换 |
| 切换后仍要维持相同访问量 | 备用机按主机高峰负载配置并验证接管能力 |

备用机可以降低 CPU 和内存预算，但磁盘仍需容纳完整数据库、复制日志、网站文件和备份。更小的备用机接管时可能要限流或先升配；主备数据库采用兼容的 PostgreSQL 主版本。

## 同步内容

- **数据库**：用 PostgreSQL 物理流复制持续传递账号、绑定、战绩、收藏和反馈等变化。
- **网站文件**：定时发布程序、配置、图片和镜像的校验清单；备用机增量拉取，校验成功才替换当前快照。
- **历史备份**：一起复制到备用机，保留误删除或错误修改前的恢复点。
- **临时会话**：本方案不复制 Redis 登录和同步会话，切换后重新登录。

异步复制不等待备用机确认，主机故障时可能缺少尚未传递的最新变更；复制频率和恢复目标要按需求确定。[PostgreSQL 流复制说明](https://www.postgresql.org/docs/17/warm-standby.html)

## 使用仓库模板

`compose.yaml`、`standby.conf`、Python 脚本和 systemd 单元提供一个起步实现，不是自动安装器。部署前完成以下配置：

1. 在主机创建仅用于复制的 PostgreSQL 角色与物理复制槽，在受保护文件中保存凭据。
2. 创建专用 SSH 身份，将 [ssh_config](ssh_config) 的示例主机名替换成自己的地址，并配置经过核对的主机公钥。
3. 限定 SSH 来源、允许转发的回环端口和只读文件目录，数据库不开放公网访问。
4. 使用独立数据卷执行基础备份并校验，再启动只读副本；保留任何已有数据库卷。
5. 先成功生成并拉取一次文件快照，再启用复制、文件同步和健康检查任务。

示例目录统一约定为 `/opt/lol/standby`；文件快照在 `/var/lib/haidou-standby`。主库回环入口和备用监听端口、服务名、容器名均需与脚本一致；更改时一起调整。该实现的代理和文件发布器按 `lol` Compose 项目定位容器，改变项目名或目录时也要修改相应脚本。

文件模板每两分钟检查一次变化，健康检查每分钟运行一次；可调整相应 timer。资源限制、WAL 保留量及监测阈值按写入速率、断线恢复窗口和磁盘空间设置，不是固定的服务器采购规格。为复制槽设置有限的日志保留量；超过保留范围后需要重建副本。

## 查看状态

备用机：

```sh
python3 /opt/lol/standby/status.py
systemctl status haidou-replication-tunnel.service haidou-standby.service
systemctl list-timers 'haidou-standby-*.timer'
```

主机：

```sh
cd /opt/lol
docker compose exec -T postgres psql -X -U postgres -d postgres -c "SELECT application_name,state,sync_state,sent_lsn,replay_lsn FROM pg_stat_replication;"
systemctl status haidou-primary-replication-proxy.service
systemctl list-timers haidou-replica-publish.timer
```

健康检查核对只读恢复状态、接收连接、主备数据库身份、日志位置差距及文件快照新鲜度。结果写入本机状态文件和 systemd 日志；需要通知时，再接入部署者的告警渠道。

## 人工切换

1. **隔离旧主机写入**：停止业务及后台任务；主机失联时通过云控制台关闭或隔离，避免两个主库同时写入。
2. **核对数据位置**：旧主机可用时记录停止写入后的日志位置，等待副本追平；不可用时确认最后复制位置和可能缺失的变化。
3. **准备应用**：执行 `prepare-failover.py --destination <新的绝对目录>`，验证文件和镜像。脚本只准备文件，不提升数据库。
4. **停止拉取和监测任务**：停止相关 timer、正在执行的文件拉取及复制隧道，避免切换期间继续变更。
5. **人工提升副本**：在确认隔离和数据位置后执行 PostgreSQL 提升操作，并确认成功。
6. **启用正确数据卷**：停止备用数据库容器，将准备好的程序和配置放入应用目录，保留生成的 `standby-runtime.override.json`，让应用使用刚提升的数据卷。
7. **启动并检查**：模板生成的 `lol-stack-after-failover.service` 同时加载 Compose 与 override；同步核对文件所有者、secret 权限、域名与证书。按接管机器实际的代理网络重新核对 `TRUSTED_PROXY_CIDRS`，不能直接假设它与原主机的容器网段相同。
8. **恢复入口和任务**：验证登录、同步、静态资源及备份后，恢复访问与后台任务。所有 Compose 运维、备份命令均需使用同一 override。
9. **重新建立备用**：旧主机恢复后，先重建为当前主库的副本；如需切回，再安排一次有验证的人工切换。

不要直接启动旧站的数据卷接受新写入。正式故障切换前，应在独立测试环境验证提升、应用启动和备份恢复。

## 断线与异常

SSH 和数据库服务可自动重连；短暂断线后由 PostgreSQL 补齐日志。文件校验失败时继续保留上一次成功快照。

若日志已被清理或复制槽失效，保留现有副本，向新卷重新执行基础备份并校验后替换。停用备用方案时，清理不再使用的复制槽和专用访问权限，避免日志长期占盘。

参考：[PostgreSQL 基础备份](https://www.postgresql.org/docs/17/app-pgbasebackup.html)。
