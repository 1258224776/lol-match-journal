# 后端 v2：按需同步接口与使用边界

本文描述仓库当前实现，供后续 Windows 同步器、网页和运维接入使用。代码入口为 `cmd/server/main.go`，核心实现位于 `internal/backend/`。2026-11-26已部署至云端测试环境，具体测试证据和限制见 [部署验收记录](backend-v2-verification.md)。

## 1. 技术栈与职责

| 位置 | 技术 | 当前职责 |
| --- | --- | --- |
| 本地 Windows | Go 单文件工具、PowerShell 探测脚本 | 读取本机 LCU 身份、验证历史接口；后续接入一次性同步器 |
| 云端业务服务 | Go、标准库 `net/http` | JSON API、网站账号、账号绑定、同步状态与查询；不使用 Python/Node 后端 |
| 数据库访问 | `pgx/v5` | PostgreSQL 连接池、参数化 SQL、迁移及逐局事务 |
| 持久化 | PostgreSQL | 网站用户、游戏账号绑定、对局、玩家、海克斯和版本字典 |
| 短期状态 | Redis、`go-redis/v9` | 登录会话、一次性票据、同步任务、限流；Lua 保证兑换和状态更新原子性 |
| 入口与运行 | Nginx、Docker Compose | 同源入口代理及容器编排；PostgreSQL/Redis 使用容器内网 |

准确依赖版本以 `go.mod`、`go.sum` 和 `deploy/compose.yaml` 为准。本地开发不需要安装 PostgreSQL、Redis、Docker Desktop 或 WSL；不采用在 2 GB 云服务器上运行编辑器开发服务的工作流。

## 2. 访问与信任边界

当前采用**站长发放账号 + 用户名密码登录**，没有公开注册、QQ 快捷登录或 Riot 官方账号授权。

- 用户名自动去除首尾空格，允许英文字母、数字和下划线，长度 3～32。初始密码与发放的用户名相同，保留大小写，只用于首次设置。
- 密码保存为带随机盐的 PBKDF2-SHA256 哈希，600,000 次迭代。哈希计算并发上限为 2。
- 站长登录后通过“账号设置 → 发放账号”创建普通账号。站长角色仅由部署方在数据库授予，创建接口不能指定或提升角色。旧邀请码生成及注册接口已关闭，返回 410。
- 新发放账号首次登录必须先改密码、再验证自己的找回邮箱；未完成时业务 API 返回 428。服务端对浏览器会话、同步票据兑换及同步令牌均检查此状态；已存在的账号保留原密码、绑定与战绩。
- 管理员免于强制邮箱绑定；被标记重置初始密码时仍必须改密。管理员的临时密码由部署方按站长要求设置，解除改密状态后恢复正常密码长度限制。
- 站长后台提供用户使用统计、固定业务表概况、发放账号及验证当前密码后重置朋友密码。重置与审计原子提交，详见 [站长后台](admin-console.md)。
- 浏览器登录使用 `lol_session` Cookie；未勾选记住密码时为浏览器会话 Cookie（服务器期限 12 小时），勾选时有效期 30 天，`HttpOnly`、`SameSite=Strict`、`Path=/api/v2`；`COOKIE_SECURE` 默认 `true`。公开访问必须配好 HTTPS；只有受控本机测试才可显式关闭 Secure。
- 登录响应和 `/auth/me` 返回 `csrf` 与用户设置状态。所有需要登录的浏览器写接口同时要求 `X-CSRF-Token`。尚未完成首次设置的账号不发放 30 天 Cookie。
- 首次设置、修改和邮箱找回使用相同的新密码规则，至少 6 个 Unicode 码点，最多 128 个 UTF-8 字节，字符类型由用户选择。修改时需验证当前密码，且新旧值必须不同。数据库比较旧哈希并原子增加 `auth_version`。浏览器及同步凭据携带创建时的版本，后续请求与数据库比对。旧登录、旧同步令牌和未兑换票据因版本不同失效，绑定账号及战绩不变。并发旧密码登录也不能绕过版本校验。
- 改密响应不删除共享 Cookie，防止迟到的响应清除另一个标签页刚建立的新登录。旧 Cookie 对应的认证已在服务端失效，新登录会覆盖它。
- 管理员通过数据库重置密码时，也必须在同一语句中增加 `auth_version`；只替换哈希不足以撤销旧认证。邮箱绑定、验证码找回和发件服务配置见 [账号找回说明](account-recovery.md)。
- 同步器使用另一套短期 `Authorization: Bearer <sync_token>`。同步令牌不能替代浏览器 Cookie，浏览器 Cookie 也不能替代同步令牌。
- 写请求检查 `Origin` 和浏览器 Fetch Metadata；不提供跨域 CORS 接口。读取接口仍执行登录及账号归属检查。

仓库当前 Compose/Nginx 测试配置将业务入口绑定为服务器回环地址 `127.0.0.1:18080`，通过 SSH 隧道访问，并显式设置 `COOKIE_SECURE=false`；公网 HTTP 的 `/api/` 返回 426。上面的 Secure 默认值指 Go 服务未覆盖配置时的行为。切换正式 HTTPS 入口时需要同步调整 Cookie 配置。Nginx 自己的 `/healthz` 返回纯文本 `ok`，下表 JSON 响应描述 Go 服务本身。

游戏账号绑定方法固定为 `manual_confirmation`：同步器声明当前客户端身份，网站用户确认绑定。`platform_id + puuid` 全局唯一，可以阻止已有绑定被另一网站账号覆盖，但**这不是腾讯/Riot 官方所有权认证**，也不能证明上传者没有伪造客户端声明。因此当前用于受邀请的可信测试用户，不能将其包装为正式的官方认证登录或开放数据验证系统。

## 3. 接口一览

除健康检查外，以下路径均以 `/api/v2` 为前缀。需要 JSON 请求体的接口要求 `Content-Type: application/json`，拒绝未知字段及多个连续 JSON 对象。空请求体示例使用 `{}`。

| 方法与路径 | 凭证 | 请求/返回要点 |
| --- | --- | --- |
| `GET /healthz` | 无 | 进程存活，返回 `{"status":"ok"}` |
| `GET /readyz` | 无 | 依赖可用时返回 `{"status":"ready"}`，否则 503 |
| `POST /admin/invites`、`POST /auth/register` | 无 | 已关闭，返回 410 |
| `GET /admin/users` | 站长 Cookie | 账号列表与首次设置状态；不含密码哈希 |
| `POST /admin/users` | 站长 Cookie + CSRF | `{username}`；创建普通账号，初始密码与账号相同 |
| `POST /auth/login` | 用户名密码 | `{username,password,remember?}`；返回 `user`、`csrf` 并设置 Cookie |
| `GET /auth/me` | 浏览器 Cookie | 返回 `user_id`、`username`、`csrf`、`user`（包含角色及设置状态） |
| `POST /auth/logout` | Cookie + CSRF | 注销会话并清除 Cookie |
| `POST /auth/password` | Cookie + CSRF + 当前密码 | `{current_password,new_password}`；成功返回 `{changed:true,reauthenticate:true}`，服务端撤销旧认证，需要重新登录 |
| `GET /accounts` | Cookie | 返回 `items`：当前用户绑定的游戏账号 |
| `POST /sync/tickets` | Cookie + CSRF | `{account_id?,queue_id}`；返回 `sync_id`、`ticket`、`expires_in:60` |
| `POST /sync/claim` | 一次性票据 | `{ticket}`；返回 `sync_token`、`job` |
| `POST /sync/identity` | 同步 Bearer | `{platform_id,puuid,game_name?,tag_line?}`；返回任务状态 |
| `POST /sync/{id}/confirm` | Cookie + CSRF | `{}`；确认自己的待绑定任务，返回最新任务 |
| `GET /sync/{id}` | Cookie | 仅任务所属用户可读取状态 |
| `POST /sync/diff` | ready 状态的同步 Bearer | `{game_ids:["123","456"]}`；返回 `missing` 数组 |
| `POST /sync/batch` | ready 状态的同步 Bearer | `{matches:[...]}`；返回每局 `stored`、`duplicate` 或 `conflict` |
| `POST /sync/complete` | ready 状态的同步 Bearer | `{}`；标记完成并返回最新任务 |
| `GET /matches` | Cookie | 按自己的账号、队列、版本查询战绩，支持游标分页 |
| `GET /matches/{id}` | Cookie | 返回对局详情；当前用户至少一个绑定身份必须参与过该局 |
| `GET /profile` | Cookie | 返回同一账号/队列/版本范围内的个人统计 |
| `GET /patches` | Cookie | 返回自己指定账号、队列已有的版本列表 |

旧 `/api/v1/*` 统一返回 **410 Gone**，旧版共享 Token 业务接口不再可用。当前没有公开全站胜率榜、攻略生成、绑定转移/解绑接口。邮箱找回接口见 [账号找回说明](account-recovery.md)。

## 4. 正常同步流程

下面的令牌、账号 ID 和 PUUID 都是占位值，接入时必须使用真实响应。网页与同步器分别持有自己的凭证，不互相传递长期密钥。

### 4.1 网站登录与创建票据

站长在网页发放账号，朋友用同名初始密码登录并完成改密、邮箱验证。后续正常登录：

```http
POST /api/v2/auth/login
Content-Type: application/json

{"username":"player_one","password":"<your-new-password>"}
```

登录成功后网页保留响应中的 `csrf`，Cookie 由浏览器管理。第一次绑定省略 `account_id`；已有绑定应传入用户当前选择的账号，以防客户端登录了另一个游戏号：

```http
POST /api/v2/sync/tickets
Content-Type: application/json
X-CSRF-Token: <csrf>
Cookie: lol_session=<browser-session>

{"account_id":"<account-id>","queue_id":2400}
```

票据锁定网站用户、目标账号（如提供）和队列。`queue_id` 必须显式提供。返回的票据 60 秒内有效，兑换一次即失效。

### 4.2 同步器兑换票据并声明身份

同步器调用 `/sync/claim`，提交 `{"ticket":"<ticket>"}`，获得最多 4 小时有效的 `sync_token` 和 `job`，会话设固定截止时间，进度和轮询不会延期；完成、失败或账号凭据失效后不能继续写入。随后上报从本机客户端读取的身份：

```http
POST /api/v2/sync/identity
Content-Type: application/json
Authorization: Bearer <sync-token>

{"platform_id":"HN1","puuid":"<current-player-puuid>","game_name":"玩家昵称","tag_line":"标签"}
```

身份与网页选择相同且已绑定本人时，任务进入 `ready`。客户端换号后先检查绑定状态：`unbound` 表示尚未绑定，`bound_here` 表示已绑定当前网站账号，`bound_elsewhere` 表示已绑定其他网站账号。前两者在需要新增绑定或切换目标时进入 `needs_binding`，网页通过 `GET /sync/{sync_id}` 同时展示原选择和当前身份。用户确认后由网页调用 `POST /sync/{sync_id}/confirm`，进入 `ready`。已绑定其他网站账号则进入 `failed`，返回 `account_bound_elsewhere`，不披露其他网站用户信息。

客户端身份与创建票据时选择的账号不同会标记 `account_mismatch`，确认前不能查询差量或上传。确认后 `account_change_confirmed` 允许本次任务使用当前身份的绑定，原 `expected_account_id` 保留。已声明的客户端身份在此任务中不能再次改变；另一网站用户已有的绑定不能被覆盖。

任务返回字段包括 `id`、`queue_id`、`state`、`version`、`expires_at`、`uploaded`，以及适用时的 `expected_account_id`、`expected_identity`、`account_id`、`identity`、`binding_status`、`account_mismatch`、`account_change_confirmed`。`version` 用于服务端比较并交换更新，客户端不自行修改它。现有同步器继续等待 `needs_binding`，无需升级协议。

### 4.3 差量查询与逐批上传

同步器先按目标队列读取历史列表，再提交对局原始 ID。一次最多 200 个，必须是互不重复的正整数字符串；不要把长 ID 转为 JavaScript 浮点数。

```http
POST /api/v2/sync/diff
Content-Type: application/json
Authorization: Bearer <sync-token>

{"game_ids":["123456789"]}
```

示例响应：

```json
{"missing":[{"raw_game_id":"123456789","reason":"missing"}]}
```

`reason` 可为 `missing`（尚未入库）、`legacy_format`（旧格式待重验）或 `incomplete`（已有记录缺字段或缺参与者）。查询依据账号所属平台、目标队列和本次绑定身份，不会仅凭全局原始 ID 误判已同步。

同步器只拉取这些对局的详情，转换为 v2 字段后上报。每批 1～10 局，请求体最多 2 MiB：

```json
{
  "matches": [{
    "schema_version": 2,
    "platform_id": "HN1",
    "raw_game_id": "123456789",
    "started_at": "2026-11-25T10:00:00Z",
    "duration_seconds": 1200,
    "queue_id": 2400,
    "game_mode": "KIWI",
    "map_id": 12,
    "game_type": "MATCHED_GAME",
    "game_version_raw": "16.23.840.6595",
    "collector_puuid": "player-a",
    "participants": [{
      "puuid": "player-a",
      "champion_id": 1,
      "is_win": true,
      "kills": 8,
      "deaths": 5,
      "assists": 15,
      "damage_to_champions": 30000,
      "damage_taken": 21000,
      "gold_earned": 13000,
      "healing": null,
      "items": [1001, 0, 0, 0, 0, 0, 0],
      "augments": [{"slot": 1, "augment_id": 123}]
    }]
  }]
}
```

这是**字段结构示例**，不是可上传的真实战绩。示例只列 1 名玩家，因此即使字段有效也属于整局不完整数据；真实同步应提交接口实际返回的最多 10 名玩家。`collector_puuid` 必须在参与者中，且平台、采集身份、队列必须与当前任务一致。

成功响应示例：

```json
{"results":[{"game_id":"HN1:123456789","status":"stored","result":{"game_id":"HN1:123456789","participants_added":1,"duplicate":false}}]}
```

所有批次结束后提交 `POST /sync/complete`，请求体 `{}`。随后同步器退出，网页读取状态并刷新战绩。完成、过期任务的同步凭证不能继续上传，需要重新创建票据。

## 5. 模式、版本和数据完整性

### 5.1 模式按接口标识分类

所有接受的对局都要求 `game_type="MATCHED_GAME"`，并且 `queue_id`、`game_mode`、`map_id` 必须同时匹配当前规则：

| queue_id | game_mode | map_id | 服务端 mode_class |
| --- | --- | --- | --- |
| 2400 | KIWI | 12 | `hextech_aram`，海克斯大乱斗 |
| 450、65 | ARAM | 12 | `aram`，普通大乱斗，含历史队列 |
| 420 | CLASSIC | 11 | `rift_ranked_solo` |
| 440 | CLASSIC | 11 | `rift_ranked_flex` |
| 400 | CLASSIC | 11 | `rift_normal_draft` |
| 430 | CLASSIC | 11 | `rift_normal_blind` |
| 480 | CLASSIC | 11 | `rift_swiftplay` |
| 490 | CLASSIC | 11 | `rift_quickplay` |

这是当前代码允许的分类表，不代表这些队列在所有地区都开放或都已完成真实样本验证。新队列、未知组合、自定义及教学模式先拒绝入库，待补充适配；不能按“某日期以后”或“有海克斯字段”直接判为海斗。

对局主键为 `platform_id:raw_game_id`，游戏身份为 `platform_id + puuid`。不同区服的同名玩家、同数字对局 ID 不会合并。所有个人查询也限定账号和队列，不支持用 `queue_id=all` 混算。

### 5.2 版本按原始 gameVersion 派生

服务端保留 `game_version_raw`，将有效的三至五段数字版本归一化为前两段，如 `16.23.840.6595` → `16.23`；无法识别时为 `unknown`。`patch`、`mode_class` 和 `classifier_version` 由后端派生，客户端不能指定。

遇到新版本会创建 `patch_versions` 占位记录。目前**尚未实现**每日抓取 Data Dragon、自动维护当前版本、展示年份映射或历史图标资源映射；不能假定数据库已有准确的 `display_name`、`ddragon_version`。

### 5.3 缺失值与冲突

- 未提供的统计值用 `null` 表示未知，不能为了凑字段填 0。`is_win` 必须明确为布尔值。
- `items=null` 表示未知；已知装备必须是 7 个槽位的数组，空槽位才用 0。
- 海斗 `augments=null` 表示未知，`[]` 表示确认没有强化；已知强化使用 1～6 的 `slot` 和正整数 `augment_id`，不包含空槽位 0。非海斗队列不接受非空强化列表。
- 一局允许先存 1～10 名玩家。整局完整需要 10 名玩家，核心统计、装备等达到完整条件；海斗还要求强化信息不是未知。治疗值可保留未知。
- 后续上传可补齐未知字段和缺少的玩家，不能擦除已知值；同一已知值出现不同内容时整局事务回滚并报 `conflict`，不静默覆盖。
- 相同完整数据重复上传返回 `duplicate`。元数据冲突也会拒绝。旧数据通过保留原表的增量迁移升级，不直接删除历史时间轴；v2 不新增局内轮询时间轴数据。

## 6. 网站查询

战绩列表：

```text
GET /api/v2/matches?account_id=<id>&queue_id=2400&patch=16.23&limit=20
```

`account_id` 必填且必须属于当前网站用户；`queue_id` 省略时为 2400。`patch` 省略时查询该队列的所有版本，也可以指定 `unknown`。因此当前个人查询默认并不是“自动选最新版本”；网页需根据 `/patches` 的结果显式选择。

列表支持可选 `champion_id`（1～1000000 的整数）；不传时包含全部英雄。按时间、对局 ID 倒序，默认 20 条，`limit` 范围 1～50。响应为 `items` 和可选 `next_cursor`；下一页将游标原样作为 `cursor`，切换账号、队列、版本或英雄后应清空游标。游标与这些条件绑定，不能跨范围复用。

`/profile` 的 `champions` 为当前账号、队列及版本范围的完整英雄场数榜，不受战绩列表分页影响。每项包含 `champion_id`、`games`、`wins`、`decided_games`、`latest_match`；按场数、最近出场倒序及英雄 ID 升序排序。`favorite_champion` 继续返回第一项，无记录时为 `null`。英雄筛选仅作用于 `/matches`，不改变个人总览与海克斯榜原有筛选语义。

```text
GET /api/v2/matches/HN1:123456789
GET /api/v2/profile?account_id=<id>&queue_id=2400&patch=16.23
GET /api/v2/patches?account_id=<id>&queue_id=2400
```

详情仅对绑定参与者所属的网站用户开放。`/profile` 返回对局数、胜场、完整对局数、最早/最近时间、平均 KDA 项以及每分钟伤害、承伤、金币、治疗等原始统计；不是经过对照人群校准的能力评分。未知字段不按 0 算平均，不同指标的有效样本数可能不同。`/patches` 返回该账号该队列实际已有的版本，数字版本倒序，`unknown` 最后。

## 7. 错误、并发与重试

| 情况 | 处理方式 |
| --- | --- |
| 400 / 413 / 415 | 参数、体积或媒体类型不合法；修正请求或减小批次 |
| 401 | 登录或同步凭证不可用；浏览器重新登录，或重新开始同步 |
| 403 | CSRF 或来源检查未通过；检查同源部署和 CSRF 请求头 |
| 404 | 记录不存在或不属于当前用户；不返回他人的绑定/任务/对局信息 |
| 409 | 身份、归属、队列、数据或状态版本冲突；重新读取状态/差量结果，不能直接强制覆盖 |
| 410 | 票据已用或过期，或访问已退役的 v1 API |
| 429 | 达到限流；按 `Retry-After` 等待再重试 |
| 503 / 超时 / 断线 | 结果可能部分成功；先查状态与差量，再进行幂等重试 |

批量接口先校验整批字段与任务范围，再**每局独立事务**写入 PostgreSQL。一局冲突在 HTTP 200 的 `results` 中返回 `status:"conflict"`，其他局仍可成功；必须检查逐局结果，不能仅看 HTTP 状态。其他中途异常可能终止整个响应，但之前已提交的对局不会回滚。

PostgreSQL 入库与 Redis 状态更新不是同一个事务。**即使请求返回失败，也可能已经入库成功**；恢复时调用 `/sync/diff`，仅重传仍缺失或不完整的局。重复提交相同数据安全，不应删除数据库记录“重新开始”。任务过期时重新建立同账号、同队列任务再差量恢复。`uploaded` 是短期进度计数，数据库成功但 Redis 失败时可能少计，不是战绩总数的权威来源。

账号绑定也可能出现数据库成功、任务状态尚未更新的情况：读取任务后重试确认，或新建任务识别既有绑定。邀请码消费与用户创建同样跨 Redis/PostgreSQL；若邀请码已消费但注册因数据库失败未完成，管理员需要另发邀请码。

已登录浏览和同步分别按网站账号限流：浏览每分钟 240 次，同步每分钟 3,600 次；同一账号的多个同步任务共享同步额度。同步额度容纳首次大量导入的差量查询、上传和进度请求，上传仍受 4 个执行槽、批次大小和压缩前后请求体上限约束。登录另有 IP 和用户名限流，票据每用户每分钟 10 次。来源地址只接受已配置可信代理的转发信息，任意 `X-Forwarded-For` 不能改变额度归属。

## 8. 当前交付范围

### 0.20 同步错误与等待反馈

`POST /sync/progress` 可仅提交 `phase`，或提交完整的 `scanned/pages/skipped` 计数；阶段字段使用固定枚举。阶段回执与批量入库并行时通过版本比较合并，不能覆盖已保存数量或终态。网页读取 `started_at_ms`、`phase_at_ms`、`progress_at_ms`，展示已用时间和最近进展。

同步器阶段上报最多每两秒一次，稳定阶段每十五秒发送心跳，单次截止两秒；它不阻塞上传，也不会在失败时递归重试。实际收到繁忙、限流或网络失败后才显示相应重试原因；仅等待较久时显示“暂未收到新进展”，不推算排队位置；剩余时间仅根据后述估计总量与本次实际速率提供范围。

数据校验失败、游戏客户端不可用、身份变化、授权失效、网络错误、服务器繁忙分别给出可执行的操作提示。网页暂时取不到回执时保留最近一次已确认的计数；终态停止轮询，重新同步通过差量接口识别已存战绩。

后端已提供账号隔离、手动确认绑定、一次性同步票据、差量接口、逐局幂等补全、模式和版本过滤、个人查询的实现。运行时依赖 PostgreSQL 和 Redis；会话、票据丢失可重新登录/开始同步，持久战绩仍以 PostgreSQL 为准。

0.3 初版已接入网页和一次性 Windows 工具，使用说明见 `first-tool.md`。新增 `GET /sync/status` 供原同步令牌在到期前只读核实终态，终态不恢复写权限；`POST /sync/progress` 上报单调进度；`POST /sync/fail` 仅接受固定错误码；完成接口可带 `stop_reason`。

当前边界：

- Windows 同步器已交付 HKCU 协议安装、同用户客户端自动发现、必要时按需提权、差量历史上传与本地续传检查点。浏览器通过一次性票据唤起，本机工具读取客户端，不依赖固定安装盘。
- 尚无 QQ 登录、官方账号验证、公开全站海克斯胜率榜、成熟雷达评分、AI 攻略与自动版本资源更新。
- 历史查询范围取决于上游实际可返回的数据；后端可以持久保存已同步记录，不能恢复上游已经无法查询的对局。

代码检查入口为 `go test ./...` 和 `go vet ./...`。依赖真实 PostgreSQL/Redis 的集成测试及云端验收应另行记录；单元测试通过不能替代云端验证。

## 0.5 分析接口

- GET /api/v2/insights：account_id 必填，queue_id/patch 复用战绩筛选，返回伙伴、纪录、偏好；归属校验后只读本人参与的对局。
- GET /api/v2/augments：同上；scope=personal/observed，champion_id=0 为全英雄。省略 patch 时只使用最新已收录版本。返回选择次数、胜场、胜率与 Wilson 区间。
- POST /api/v2/companions：浏览器会话和 CSRF；JSON 为 account_id、puuid、is_friend。只能确认本人对局的实际同队玩家，不是腾讯官方好友认证。

数据库迁移 005 和验收见 [分析说明](insights-verification.md)。无 AI 或视频接口；外部统计为独立静态汇总快照。

## 0.6 大版本 / 小版本筛选

`matches`、`profile`、`insights` 的 `patch` 参数支持省略（全部）、`16.*`（16 的全部小版本）、`16.1`（单个小版本）或 `unknown`。大版本仅聚合当前账号、当前队列已同步的对局，个人概览、雷达、常用英雄、好友分析与战绩分页共用这个范围。版本列表仍返回真实小版本，由网页按数字拆分两级下拉；不推断年份或重命名版本。

筛选格式在 HTTP 和 Store 层均校验，拒绝 SQL `%`、`_` 通配符；`16.1` 不包含 `16.10`，`1.*` 不包含 `16.*`。游标绑定账号、队列与完整版本筛选，跨范围复用返回 400。没有新增迁移，也不改写既有对局的版本值。

海克斯胜率只按单个小版本计算：省略 `patch` 时取当前账号最近已收录的小版本，`patch=16.*` 时取 16 内最近已收录的小版本。返回体的 `patch` 给出实际口径；大版本范围为空时返回空样本，不混入 `unknown`。前端显示所用小版本，不把多个平衡版本的强化胜率合并。

## 0.20 同步吞吐与等待反馈

后续同步性能更新：原生同步器首次补录使用 200 场分页，已完成记录的增量首页仍使用 20 场；最多预读下一页，上传和断点提交保持顺序。旧断点可继续使用。上游请求起始间隔至少 500 ms，前一页处理时间计入间隔，不重复叠加固定休眠。

上传批次仍为最多 10 场，支持 gzip；压缩前后均限制为 2 MiB，并在解压前进入有限上传队列。差量查询合并为集合查询；全新批次在一次事务中使用 COPY 写入对局、参与者和海克斯。若与既有记录冲突，回滚整个新批次再执行原有幂等合并，不覆盖已经保存的完整数据。

个人概览、伙伴分析和个人海克斯统计使用最多 15 秒的短缓存，每次读取仍验证当前账号归属。键包含网站用户、游戏账号、模式、版本和接口参数；最多保留 256 项、合计 4 MiB；独立在途计算最多 32 项，同条件并发请求合并计算。同步完成或修改伙伴标记时清除对应账号缓存，同时作废未完成的旧计算。该缓存不影响持久入库，也不缓存失败结果。雷达维度在数据库按原有逐局规则聚合，只返回汇总值。

### 同步进度和预计时间

可选 work 回执与服务端已入库计数分开：estimated_total / covered 表示本次估计可读取范围，page_total / page_done 表示当前批次，rate / eta_seconds 表示观测速率和剩余估计；work_at_ms 仅由服务端填写。支持独立上报或附在计数请求上，CAS 合并保留真实上传计数和终态。

首次及未完整导入使用指数探边加二分查询：最多20秒、32次单场请求、十万条估计边界。每次沿用账号核验、游戏状态检查与500ms间隔；异常分页、超时或普通网络错误退回未知，换号和取消仍中止。此结果不控制扫描、差量、断点或完成判定。已完整断点的增量不查询总量。

上传确认后才推进本批进度；已保存的恢复范围不会被计为新处理速度。估计耗时排除于采样起点，积累至少3秒和10场后显示粗略区间。重试、work回执过旧或45秒无新保存进度时暂停估时；仅成功到达 empty_page / caught_up 展示100%，部分完成明确保留续传入口。
