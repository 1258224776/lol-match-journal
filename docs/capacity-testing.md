# 压力测试与冒烟测试

测试工具创建独立的 PostgreSQL、Redis、后端、Nginx 和请求生成器。只从现有部署读取依赖镜像 ID，不连接业务数据库、不复制真实账号、不发送邮件。原始会话和测试日志留在部署者的私有工作目录，不能提交到仓库。

## 构建与准备

在开发机将 `cmd/server` 和 `internal/backend` 测试程序交叉编译为 Linux amd64，关闭 CGO；分别命名为 `server`、`backend.test`，上传到服务器的受保护目录。同时上传 `deploy/ops/capacity-stack.py`。

在 Docker 主机运行，路径按自己的环境填写：

```sh
python3 capacity-stack.py prepare --work-root /private/capacity-run --source /private/build --runtime-project lol
python3 capacity-stack.py round --work-root /private/capacity-run --test TestCapacitySeed --label seed
python3 capacity-stack.py round --work-root /private/capacity-run --test TestCapacitySmoke --label smoke-before
python3 capacity-stack.py round --work-root /private/capacity-run --test TestCapacityEdgeHeaders --label edge-headers
python3 capacity-stack.py round --work-root /private/capacity-run --test TestCapacityReadRound --label read-100 --setting CAPACITY_USERS=100 --setting CAPACITY_SECONDS=60 --setting CAPACITY_INTERVAL_MS=2000
python3 capacity-stack.py round --work-root /private/capacity-run --test TestCapacityMixedRound --label mixed --setting CAPACITY_USERS=100 --setting CAPACITY_UPLOADERS=5 --setting CAPACITY_SECONDS=60
python3 capacity-stack.py round --work-root /private/capacity-run --test TestCapacityLoginBurst --label logins --setting CAPACITY_LOGIN_CONCURRENCY=20
python3 capacity-stack.py round --work-root /private/capacity-run --test TestCapacitySmoke --label smoke-after
python3 capacity-stack.py cleanup --work-root /private/capacity-run
```

准备目录必须不存在。测试项目名固定为 `haidou-capacity`，数据库名固定为 `lol_verify_capacity_http`，同一主机一次运行一套。测试容器没有对外发布端口。运行器持续检查正式站点本机 `18080/readyz`，连续失败会停止请求生成器；使用其他入口时先调整监测地址。

`cleanup` 检查测试项目、数据库名和数据卷标签后，只移除测试容器、网络和测试卷，保留日志。切勿把正式部署文件交给清理命令。

## 场景与口径

- 数据基线：200 个模拟账号，4 万场对局，40 万条玩家明细，160 万条海克斯选择；每账号 200 场、三个版本。生成时间不计入压测。
- 读取轮次：战绩列表、个人统计、完整详情、伙伴分析、用户排行榜和个人海克斯统计混合访问。
- 活跃用户每 2 秒发起一次请求；这是有等待间隔的活跃浏览者模型，不表示所有请求永远同时在途。接口变慢后实际吞吐会下降，必须同时查看完成请求数。
- 混合轮次：额外模拟同步器，每 2 秒尝试一批 10 场对局，包含差量比对及真实幂等入库。检查批内结果，不能仅以 HTTP 200 判定写入成功。
- 冒烟：正确/错误密码、退出、CSRF、普通用户访问管理员接口、账号隔离、一次性票据重放、手动绑定、差量同步、重复上传与完成回执。
- 边界：同 IP 不同账号额度隔离；伪造代理头不能绕过匿名限流；登录队列有容量和等待时限。

`results/rounds.jsonl` 记录请求数、吞吐、HTTP 状态、失败数、总体及各接口 P50/P95/P99。资源采样在 `*-metrics.json` 中。容量结论应注明数据量、接口组合、等待间隔、测试时长和容器预算；不能只根据无错误判断性能合格。

这些测试在容器内网运行，不包含公网延迟、高清图下载、安装包分发或长时间磁盘增长。合成数据的分布比真实长期数据更规整。上线后仍需观察实际慢查询与高峰访问，并按 [使用规模](cloud-environment.md) 规划余量。

排行榜使用 15 秒的公共统计快照，并合并同一筛选条件下的同时计算；排名更新最多有约 15 秒缓存延迟。“我的排名”和分页按当前账号单独生成，不缓存登录权限或私有战绩。缓存限制为最多 16 个筛选组合、合计 2 万条成员记录，超大结果不进入缓存。

## 2026-11-29 验证结果

以下为上述合成数据和等待间隔下的独立测试结果，完整分接口指标见 [脱敏结果 JSON](verification/capacity-20261129.json)。测试时正式服务保持运行，测试库和账号不进入正式站点。

| 场景 | 实际耗时 | 请求数 | 每秒完成请求 | P95 | P99 | 失败数 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 20 人浏览 | 41.9 秒 | 400 | 9.5 | 33 ms | 47 ms | 0 |
| 50 人浏览 | 42.0 秒 | 1,000 | 23.8 | 26 ms | 39 ms | 0 |
| 100 人浏览 | 42.0 秒 | 2,000 | 47.6 | 30 ms | 51 ms | 0 |
| 150 人浏览 | 42.0 秒 | 2,999 | 71.4 | 49 ms | 120 ms | 0 |
| 100 人浏览 + 5 个同步器 | 62.0 秒 | 3,300 | 53.2 | 507 ms | 1,444 ms | 0 |
| 100 人持续浏览复测 | 122.0 秒 | 5,999 | 49.2 | 27 ms | 59 ms | 0 |
| 20 人同时登录 | 3.2 秒 | 20 | 6.2 | 3,196 ms | 3,220 ms | 0 |

共 15,718 次请求，失败数为 0。混合轮次的单批 10 场写入 P95 为 1,561 ms，读取接口 P95 为 88～308 ms。冒烟在负载前后均通过，代理头检查及完整数据库、Redis、HTTP 单元与集成测试通过。75 次正式服务健康采样均正常；测试容器未发生 OOM 或重启。运维重启打断的早期轮次已排除，表中均为恢复后完整重跑的结果。

测试容器预算：后端 128 MiB（Go 预算 96 MiB），PostgreSQL 384 MiB（shared_buffers 96 MiB、work_mem 2 MiB、最多 30 个连接），Redis 128 MiB（maxmemory 64 MiB），Nginx 64 MiB。后端和数据库分别限制 1 个 CPU 配额，请求生成器也运行在同一宿主机。这些是可复现的测试预算，不是对所有云服务器型号的性能保证。

采样中 PostgreSQL 内存峰值为 357 MiB，已接近其容器上限；后端峰值约 37 MiB。该结果支持百人规模起步，并验证了本数据量下 100 位活跃浏览者与 5 路同步共存。150 人轮次并非容量上限，约两分钟的复测也不等于长时间稳定性测试。真实历史增长、不同筛选组合、慢磁盘和公网资源下载仍需上线后观察，尤其应为数据库留出内存余量。

本轮修正包括：登录用户按账号分配请求额度、同步额度与浏览额度分开、可信代理地址校验、有限登录等待队列、排行榜按绑定账号索引查询与短时共享缓存。早期基线发现排行榜查询和同时登录是主要瓶颈；由于后续经历宿主机重启和测试参数对齐，不将前后耗时作为严格的单变量性能对比。
