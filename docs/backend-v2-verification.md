# 后端 v2 验证与部署记录

日期：2026-11-26。部署完成时间约北京时间15:00，服务器继续作为测试环境。

## 已完成

- Go `net/http` + `pgx/v5` + `go-redis/v9`，配合已有 PostgreSQL、Redis、Nginx、Docker Compose。未增加本地 WSL、容器或数据库。
- 邀请注册、密码登录/退出、Cookie/CSRF；网站账号与游戏身份全局唯一绑定。
- 60秒一次性 ticket、10分钟同步会话、浏览器确认绑定、同步任务查询、差量与最多10局/2MiB批量上报。
- 后端依据 queue/mode/map/type 分类；2400海斗、450普通大乱斗及已列出的峡谷队列分别处理。未知/冲突模式拒收，不能按日期或“存在强化字段”猜测模式。
- 按账号、平台、队列和版本查询；保留原始版本，异常版本归入 unknown；游标分页、对局详情、个人统计与版本列表。
- 每局事务、并发幂等、残缺数据补全、矛盾数据拒绝。保留旧表/旧数据，v1业务路由返回410。

## 验证证据

1. Windows执行 `scripts/build.ps1`：全包单元/API测试、`go vet ./...`、Windows工具与Linux后端/测试二进制构建通过。
2. 云端隔离数据库及 Redis 命名空间执行 `backend.test`：27项测试全部通过，真实PG/Redis测试没有跳过。包括旧库增量升级/保留时间轴、并发入库与绑定、完整性、模式版本隔离、一次性兑换、过期及CAS状态更新。
3. `deploy/ops/verify-v2.py` 使用临时Nginx + Go + 真实PG/Redis，从带Origin的浏览器式请求完成注册、Cookie/CSRF、账号抢绑/越权拦截、票据重放、差量补全、并发重复上传、冲突、分页、版本/模式查询及退出。结果全部通过，测试库、容器与对应会话已清理。
4. 部署后复核：四个容器均healthy；内网API就绪200、未登录401、旧v1接口410；公网业务API426、根路径503。正式应用库0用户/0对局，真实933场样本没有上传。

Nginx代理已补充 `proxy_set_header Host $http_host`，确保浏览器Origin校验经过代理后仍正确。测试全程只使用合成账号和对局，不输出服务密钥、浏览器会话或游戏Token。

## 部署与恢复材料

- 镜像：`lol-backend:0.2`；旧 `0.1` 镜像保留。
- 发布目录：服务器 `/opt/lol/releases/backend-v2-20261126`。
- 升级前数据库备份：`/var/backups/lol/postgres/lol-20261126T065950Z.dump`，通过pg_restore目录校验。
- 原Compose/Nginx/二进制保留在发布目录的 `previous/`；数据库迁移是增量，回退需先评估新数据与旧接口权限语义，不盲目恢复旧业务路由。
- HTTP验证结果：发布目录的 `http-verification.json`。
- 可随代码保存的脱敏证据：[HTTP验证](verification/backend-v2-http.json)、[最终云端状态](verification/backend-v2-cloud.json)。临时SSH部署密钥已撤销，本地临时私钥已删除。
- 后端内存上限128MiB；部署后空闲观测约4MiB，整机可用约1.1GiB。这是空闲快照，不是并发或大数据量压测结果。

## 尚未交付

本轮交付后端基础闭环。Windows生产SGP适配器、任意盘自动发现/按需UAC、安装器、`haidou://`协议、网页交互、QQ登录、AI攻略、资源版本自动更新与规模压测仍待后续实现。普通大乱斗/峡谷已做后端合成数据隔离测试，尚未完成混合账号真实接口验证。

游戏号绑定目前是受邀请用户的人工确认，不是官方所有权认证。完整接口仅经SSH隧道使用，Cookie Secure仅为此本地HTTP测试关闭；正式HTTPS部署需开启。共享Nginx来源限流与跨PG/Redis部分成功的重试规则见 [接口文档](backend-v2.md)。
