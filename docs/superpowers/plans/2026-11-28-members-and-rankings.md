# 本站用户排行与个人中心实施计划

> 本会话按步骤直接实施并验证，沿用已授权的产品范围及现有工作区。

**Goal:** 添加真实网站用户排行、持久化个人昵称头像和集中安全入口。
**Architecture:** Go 后端增量迁移与认证接口；原生 JS 独立个人中心/榜单模块；原有游戏账号绑定和安全流程复用。
**Tech Stack:** Go、PostgreSQL、Redis、原生 JS/CSS、Playwright。

- [x] 账户展示：`internal/backend/migrations/012_member_profiles.sql` 增加 nickname/avatar 字段；`members.go` 校验 2–24 字昵称、PNG 字节和尺寸、重编码头像、退出所有设备。扩展 `contracts.go` 与 `provision.go` 的本人响应字段，不向榜单返回登录名。
- [x] 统计：`member_rankings.go` 按网站用户及游戏主键去重；限定 queue 2400、时长至少 240 秒、对应指标非空；5 场门槛用于场均；按全历史/30 天/版本筛选；稳定并列名次、本人未入榜状态和最多 50 条分页。
- [x] 接口：`http_members.go` 注册登录保护的 `/api/v2/members/me`、`/api/v2/members/{id}/avatar`、`/api/v2/member-rankings`、`/api/v2/auth/logout-all`；修改走 CSRF，复用限流和 12 秒查询上限。
- [x] 先运行新测试确认缺少实现，再实现和运行：`go test ./internal/backend`；HTTP 测试检查未登录/CSRF/非本人修改/头像非法格式/退出所有设备；数据库测试使用独立 `lol_verify_` 数据库验证去重、非用户排除、跨区同 PUUID、门槛、并列及过滤。
- [x] 前端：`web/ui/member-center.js`、`member-ranks.js`、`members.css`；`app.js` 接入 `rankings` 和已有 `settings` 入口；顶部显示本人昵称与头像。个人中心三个标签页，安全标签复用密码和邮箱弹窗，账号标签复用绑定和同步。
- [x] 视觉：切角名片、酸橙绿硬阴影、倾斜排名编号、黑色标题板；场数/输出/承伤三标签，不堆叠多个大横幅。0/1/2 用户都只显示真实项目；本人缺场次显示进度。
- [x] 浏览器合成用例：昵称保存与刷新、上传/清除头像、保存错误反馈、退出后清除私有页面；0/1/2/多人排名、并列、筛选、390px 和 1440px 布局。
- [x] 部署：构建 Linux 后端和测试二进制；独立数据库验证；备份当前服务和数据库后发布，保留 SMTP/密码配置。迁移前后核对用户、绑定账号和对局数量；真实访问核查；只提交本任务文件并推送两个私有分支。
