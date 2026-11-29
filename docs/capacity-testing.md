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

## 集中上传测试

`TestCapacityUploadBurst` 从领取票据、声明绑定身份开始，按100 场分页（新版原生同步器为 200，此处保留更密集的差量/进度请求）、每批最多 10 场、差量查询、进度、完成回执执行。每位虚拟上传者有独立网站账号和游戏身份；额外检查每局十人明细与海克斯记录，以及结束后的差量查询是否为空。

```sh
# 同一时刻上传刚打完的 5 局
python3 capacity-stack.py round --work-root /private/capacity-run --test TestCapacityUploadBurst --label incremental-50 --setting CAPACITY_UPLOADERS=50 --setting CAPACITY_GAMES=5
# 10 人各导入 800 局；其中 10 个浏览者查看正在补录的账号
python3 capacity-stack.py round --work-root /private/capacity-run --test TestCapacityUploadBurst --label backfill-800 --setting CAPACITY_UPLOADERS=10 --setting CAPACITY_GAMES=800 --setting CAPACITY_BROWSERS=50 --setting CAPACITY_BROWSE_UPLOADERS=10 --max-seconds 3600 --setting CAPACITY_BUDGET_SECONDS=3300
# 10 人各导入 2,000 局，共 20,000 局，验证完整导入
python3 capacity-stack.py round --work-root /private/capacity-run --test TestCapacityUploadBurst --label backfill-2000-10 --setting CAPACITY_UPLOADERS=10 --setting CAPACITY_GAMES=2000 --setting CAPACITY_BROWSERS=50 --setting CAPACITY_BROWSE_UPLOADERS=10 --max-seconds 7200 --setting CAPACITY_BUDGET_SECONDS=6900
# 50 人各导入 2,000 局的过载边界；首个上传终止后停止其他任务
python3 capacity-stack.py round --work-root /private/capacity-run --test TestCapacityUploadBurst --label boundary-backfill-2000-50 --setting CAPACITY_UPLOADERS=50 --setting CAPACITY_GAMES=2000 --setting CAPACITY_BROWSERS=50 --setting CAPACITY_BROWSE_UPLOADERS=25 --setting CAPACITY_FAIL_FAST=yes --max-seconds 13200 --setting CAPACITY_BUDGET_SECONDS=12600
# 十组五人队友重复上报同一批对局
python3 capacity-stack.py round --work-root /private/capacity-run --test TestCapacityUploadBurst --label party-50 --setting CAPACITY_UPLOADERS=50 --setting CAPACITY_GAMES=5 --setting CAPACITY_PARTY_SIZE=5 --setting CAPACITY_BROWSERS=100
# 100 位上传者在十分钟内陆续到达，同时 100 人浏览
python3 capacity-stack.py round --work-root /private/capacity-run --test TestCapacityUploadBurst --label arrivals --setting CAPACITY_UPLOADERS=100 --setting CAPACITY_GAMES=5 --setting CAPACITY_ARRIVAL_SECONDS=600 --setting CAPACITY_BROWSERS=100
```

结算详情完全由程序生成，单个玩家 JSON 约 12.6 KB，十场批次约 1.27 MB，比初始轻量写入测试更接近完整结算的体积。合成字段不代表真实游戏统计分布。生成器不访问 Riot 或 LCU，不模拟客户端逐局取数的等待，因此集中写入更密集；互联网传输、客户端性能仍在测量范围外。

上传结果写入 `results/upload-rounds.jsonl`，分别记录 HTTP 尝试失败数、自动重试次数、整次同步成功/失败数、整次耗时和数据库最终记录数。繁忙后重试成功不记为整次同步失败，但不能据此声称所有 HTTP 请求都成功。重试沿用同步器最多四次尝试和 `Retry-After` 行为；不会偷偷无限重试至通过。

过载探测可设置 `CAPACITY_FAIL_FAST=yes`：第一个上传任务明确失败后，停止其他任务的新请求，等待已经发出的请求收尾，保留数据库校验和指标。此时 `stopped_early` 为真，`first_failure_stage` 记录首次失败的位置；其他未完成任务包含主动中止，不能当作各自独立发生的故障，也不能把原计划的总场数当作实际完成量。完整导入验证不启用该选项。

每位上传者同时模拟网页每两秒查询同步进度。`CAPACITY_BROWSE_UPLOADERS` 指定多少个浏览循环使用本轮上传账号，余下浏览循环使用其他账号；报告分别记录 `browse_backfill`、`browse` 和 `status_poll` 的响应时间。人数代表并发活动，不应把同一账号的上传与浏览重复计算成独立注册用户。

每位上传者最多测试 20,000 局，默认使用 100 场分页（可用 `CAPACITY_PAGE_SIZE` 复现旧分页）和最多 10 场的批次，不一次性把全部历史载入内存。请求生成器每 30 秒写入已确认场数；长轮次必须显式提供截止时间，单轮运行器最多 4 小时。程序还验证 2,000 局同步在第 1,235 局部分写入后断线，重新发起时从已确认页续传，最终补齐且不重复写入。

测试代理与示例部署一致：非 root、只读容器、16 MiB 临时文件系统、512 个工作连接，HTTP/1.1 流式接收请求体。正式同步会话使用固定 4 小时上限以容纳首次大导入；启动票据仍为 60 秒，完成或失败后停止写入，轮询不能续期。

网页进度查询跟随已领取任务的服务端截止时间，不再在十分钟后提前暂停。`node scripts/test-long-sync-ui.cjs` 使用虚拟时钟验证长导入完成回执和重新打开窗口后的到期行为，不会启动本机同步器或上传真实数据。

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

## 持续导入期间的数据库维护

后续长时间补录测试发现，参与者表增长后，默认自动维护阈值使大量新页面尚不能仅索引读取，公共排行榜出现超时。隔离库中，对同一排行榜 SQL 完成 VACUUM 后，读取块数由 49,329 降至 6,349，耗时由约 5.14 秒降至 1.06 秒；这只是同一数据集的诊断对照，不是总体吞吐提升保证。

迁移 `015_participant_autovacuum.sql` 对参与者表降低自动 VACUUM 的插入/修改比例阈值至 1%，ANALYZE 至 2%，保留系统已有的工作进程数、内存和节流限制。阈值控制见 [PostgreSQL 17 自动维护说明](https://www.postgresql.org/docs/17/runtime-config-autovacuum.html)。雷达与伙伴分析改为先定位当前账号对局，再按主键读取同局参赛者，避免全表连接排序。

可在上传轮次增加 `--setting CAPACITY_PHASE_TELEMETRY=yes`，模拟新版同步器受限频率的阶段回执。报告保留 `phase_telemetry`，失败日志记录具体接口路径，不包含会话令牌。阶段上报属于辅助信息，失败不会撤销已保存战绩。

测量差异：当前生成器同步发送阶段回执，超时上限 20 秒；真正的 Windows 同步器异步发送，上限 2 秒。阶段接口变慢可能降低生成器的上传速率，因此这部分压力不能视作真实客户端的完全复刻；原生异步回执与重试恢复另外通过回归测试验证。

## 大历史导入优化的实测边界

授权登录客户端的只读探测确认每页可返回 100 场，旧实现的 20 场是本地限制。两次相邻页返回各 100 场、每场十人明细，无重复；解析耗时从 1,148～1,262 ms 降至 346～378 ms。网络耗时有波动，不能用解析提速等同整次同步提速。详见 [分页实测](verification/history-page-performance-20261129.json)。

本轮传输使用 gzip，代表性十场完整结算从约 1.27 MB 减少到约 0.19 MB；压缩前后仍各有 2 MiB 上限。差量查询由逐个 ID 查库改为集合查询；全新十场批次只需 4 次 SQL 命令及 3 次 COPY，既有数据冲突则整批回滚后按原有规则合并。测试验证了两个同时导入的重叠批次和先插入后冲突的完整回滚。

在原测试预算下，单人 2,000 场耗时 44.47 秒，单人 20,000 场耗时 436.56 秒；后者保存 20,000 场、200,000 条参与者和 800,000 条海克斯记录，无失败或重试。以上不含真实客户端取数及公网传输，**不能宣称两万场端到端两分钟完成**。将隔离容器预算放宽到应用 256 MiB、数据库 768 MiB、各最多 2 个 CPU 后，2,000 场为 41.83 秒；这不是独立空数据库的严格单变量对照。

首次完整导入和后续增量是不同场景：模拟 20,000 场时只读取 102 页；历史已完整且无新增或新增 5 场时只读 20 场首页。断线续传保留旧页锚点，支持旧版 20/100 场检查点。达到页数或时间边界仍显示部分完成，不将剩余数据静默丢弃。

后续单次只读探测：请求 200 场返回 200 场，请求 500 场仍返回 200 场，均包含完整十人数据；原生首次分页因此提高到 200，响应上限 32 MiB。只有一个未来页预取，上传与断点仍按顺序。数据投影后只做一次完整规范化，保留原有白名单、隐私字段、数值、深度和大小校验；100 场合成解析基准中位 353.6 → 233.5 ms，累计分配 168.14 → 139.94 MB。此基准不代表公网整次同步耗时。

迁移 016 增加逐局雷达与强化选择的窄覆盖索引，并降低强化表自动维护触发阈值。雷达采用每局十人窗口计算，独立旧算法校验 18 项汇总一致。覆盖索引增加磁盘和写入成本，新增页面仍依赖自动 VACUUM 才能完全避免回表；参见诊断记录，不能假定每次都是热缓存。

## 大历史混合负载的限制

最终进度界面交付前，10人各补录2,000场并伴随50路浏览的完整轮次为725.74秒；10个上传任务均成功，20,000局/200,000参与者/800,000海克斯完整入库，无上传重试，但统计浏览出现368次503。该轮容量验收失败，不能把它描述为整站通过。100人各增量5场、100路浏览的随后轮次上传全部成功，仍有8次浏览失败。

这些测试库保留了此前多轮历史导入，已包含大型个人历史；与最初每用户200场的浏览测试口径不同。覆盖索引、分页、压缩和批量写入改善了同步，但并没有消除大历史冷统计的过载边界。用户允许无法达到两分钟时尽力优化，本次新增真实进度和预计时间范围，不改变失败判定、不隐藏未读历史。最终各轮及版本摘要见 verification/upload-capacity-20261129.json。

最终0.20产物复测：100人同时各增量5场为14.99秒，上传100/100成功但8次浏览503；50人五人组重复上传为13.56秒，去重后50场完整入库且浏览无错误；100人分120秒陆续到达为119.02秒，100/100完成、浏览无错误；10人小规模增量为1.80秒且无错误。数据库/Redis完整集成（含新进度CAS）、独立冒烟均通过。上线前备份并核对业务数量一致，安装包与服务端产物哈希经过验证。上述耗时仍不含真实游戏取数和公网传输。
