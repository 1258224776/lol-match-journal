# 上报与查询 v1

这是应用的规范化协议，不是未经确认的 LCU 字段映射。真实样本适配完成前，不把原始 LCU JSON 直接发到这个接口。

API 统一使用 `Authorization: Bearer <token>`。当前通过 SSH 隧道访问 `http://localhost:18080`；公网 HTTP 的 `/api/` 返回 426。Token 在云端 `/opt/lol/secrets/api_token`，不要提交 Git、发到聊天或保存到浏览器持久存储。

`POST /api/v1/matches`，Content-Type 为 application/json，请求体最多 2MiB：

```json
{
  "version": 1,
  "platform_id": "HN1",
  "raw_game_id": "1234567890123456",
  "started_at": "2026-11-20T10:00:00Z",
  "duration_seconds": 600,
  "mode": "arena",
  "patch": "sample-only",
  "collector_puuid": "sample-player",
  "participants": [{
    "puuid": "sample-player", "champion_id": 1, "is_win": true,
    "placement": 1, "kills": 8, "deaths": 3, "assists": 12,
    "damage_to_champions": 9000, "damage_taken": 12000,
    "gold_earned": 6000, "healing": 1500,
    "augments": [{"slot": 1, "augment_id": 101}]
  }],
  "timeline": [{"second": 0, "gold": 500, "health": 600, "level": 1}]
}
```

上述为协议示例，不是真实战绩。字段说明：

- ID 始终是字符串。服务端主键为 `platform_id:raw_game_id`，平台由真实客户端样本确认。
- `is_win` 必须明确给出，具体模式如何判定胜负须通过真实结算验证；不根据名次擅自推断。
- 统计字段允许缺失/null；不要把未知值填为 0。每次上报须是该玩家已完成的最终数据。
- 支持 1～32 名参与者，每人 0～8 个不重复海克斯槽；采集者必须在参与者列表。
- 时间轴最多 2881 点，按秒严格递增且在对局时长内；最多 4 小时。它是采集者视角，不是全局事件流。
- 首次与重复上传均返回 200；响应中 `participants_added` 和 `duplicate` 区分新增/重复。
- 相同 game_id 可以补充其他玩家；已存公共属性、玩家明细、同采集者时间轴不一致返回 409，整个事务回滚。
- 尚无修改/删除接口。真实适配若需要修订历史记录，应新增显式校正流程。
- 错误：400 字段/JSON 错误，401 未授权，409 冲突，413 超过体积，415 Content-Type 错误，429 限流，503 依赖不可用。
- 单个部署的授权请求共享 Redis 令牌桶：容量 60、每秒补充 1；当前是朋友小组共用 Token，尚无多用户权限隔离。

查询：

| 路径 | 作用 |
| --- | --- |
| GET /api/v1/summary | 全局计数 |
| GET /api/v1/matches | 对局列表，limit 1～50，next_cursor 继续分页 |
| GET /api/v1/matches/{game_id} | 参与者、海克斯、各采集者时间轴 |
| GET /api/v1/players/{puuid}/profile | 场次、胜场、六项均值 |
| GET /api/v1/augments | 海克斯样本/胜场/胜率，最多 100 条 |

列表支持 puuid、champion_id、patch、mode。个人指标支持 champion_id、patch、mode。海克斯榜支持 champion_id、patch、mode、min_samples，不限定 puuid；同一玩家每局每个海克斯最多计一次。排行榜是按携带海克斯的参与者计数，胜率并不说明选择的因果效果。

`/healthz` 是进程存活；`/readyz` 检查 PG 与 Redis。公开健康接口不返回数据库地址或凭据。

六表版本存于 public schema comment（包含 SQL 摘要）。初始迁移事务内执行并加 advisory lock；后续改结构必须编写升级迁移，不能直接修改已发布的 schema.sql。
