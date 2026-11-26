# 初步业务闭环设计

用户已确认按原方案推进。此轮在现有 Go、PostgreSQL、Redis、Nginx 基础上完成可运行的基础版本，采用单个 Go 服务和原生页面，避免在 2GB 服务器上增加构建工具和开发服务。

## 本轮范围

- 六张业务表及索引，版本化 SQL 迁移；迁移版本使用 PostgreSQL advisory lock 和 schema comment 记录，保持六表模型。
- v1 规范化上报协议、Bearer Token 鉴权、事务幂等、战绩分页、海克斯统计、个人指标与时间轴读取。
- `game_id` 是 `platform_id:原始gameId`，防止不同平台的数字 gameId 碰撞。传输 ID 全部使用字符串。
- 同一局公共数据不可被重复上报覆盖。不同采集者可补充参与者；已有参与者/时间轴出现不一致返回 409，并回滚整个上报。未知统计值为 null，不填零冒充采样结果。
- 时间轴按采集玩家保存在同局一行 JSONB 中，避免不同玩家的局部视角相互覆盖。
- 深色战绩面板，真实空态，个人指标雷达与时间轴图；演示数据仅用于隔离测试，不写正式库。
- Windows 留样 CLI：用户指定 LCU lockfile，只请求回环地址，采集会话/gameflow、当局 gameId、2999 样本及指定 gameId 的 match history JSON。凭据不落样本。真实字段映射与自动游戏状态机留待真实样本确认。
- 云端部署 Go 二进制；公网 HTTP 只提供静态界面与健康检查，鉴权 API 通过 SSH 隧道的本机端口使用。域名/TLS 未配置前不把 Token 发到公网 HTTP。

## 数据与约束

matches 存公共属性和摘要；match_participants 唯一键 (game_id,puuid)，冗余开局时间用于分页；match_augments 唯一键 (game_id,puuid,slot)，存英雄及胜负便于聚合；match_timelines 单局一行保存每个上传者视角；guides JSONB 加 GIN；sync_tasks pending 部分索引，后续调度器使用行锁跳过忙任务，并非无锁算法。

覆盖索引不保证每次都 Index-Only Scan，仍取决于可见性映射、VACUUM 和查询计划；本轮不宣称性能结论。

## 验证

单元测试覆盖字段缺失、重复参与者、时间轴乱序、认证失败与严格 JSON。云端隔离测试数据库执行真实迁移、重复/并发上报、冲突回滚、补充参与者、榜单计数、分页、查询和清理。正式库保持无模拟战绩。构建 Windows 留样工具和 Linux 服务，在服务器检查健康、重启与备份。

## 后续阶段

真实海斗样本与字段适配、自动采集/离线重传、英雄图标元数据、域名/TLS、AI 攻略和任务消费者、规模压测均单独迭代。此轮不抓取 B 站、不调用收费 AI API。
