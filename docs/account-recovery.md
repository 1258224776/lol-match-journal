# 网站登录与邮箱找回

登录框提供“记住密码”和“忘记密码”。已登录用户可从右上角、导航目录或账号设置进入修改密码；账号设置还提供“绑定 / 更换邮箱”。沿用黑框、酸橙绿和硬阴影的现有界面。

## 由站长发放账号

站长在“账号设置 → 发放账号”输入 3–32 位字母、数字或下划线，初始密码与发放的用户名相同，保留大小写。系统保存带随机盐的哈希，不保存明文密码。重复创建返回冲突，不改变已有密码或数据。朋友账号不会获得站长权限。

朋友首次登录必须完成“修改初始密码 → 重新登录 → 验证找回邮箱”才能使用战绩和同步。页面刷新、关闭弹窗、直接请求 API 或兑换同步票据都不能跳过。首次登录使用临时会话。用户自选密码至少 6 个字符，最多 128 个 UTF-8 字节，纯数字或纯字母均可。首次设置时需要换掉初始密码。修改和恢复密码会撤销旧认证。

管理员不强制绑定邮箱。部署方可按站长要求设置临时密码并标记必须改密；只有这一状态允许管理员使用较短的临时密码，验证仍与数据库哈希比对。完成改密并重新登录后直接使用网站。朋友账号仍采用上述两步启用流程。

现有用户保留原密码和战绩，不强制重置。旧邀请码生成和注册接口返回 410，统一通过站长发号。站长权限由部署方赋予，普通接口不能提升角色。

`GET /api/v2/admin/users` 和 `POST /api/v2/admin/users` 只接受站长 Cookie，创建还需 CSRF，正文为 `{username}`；返回不含密码哈希。`auth/me` 和登录响应的用户信息包含 `is_admin`、`must_change_password`、`email_verified`、`setup_required`。未启用账号访问业务 API 返回 428 与当前设置状态。

## 使用流程

- 记住密码并保持登录：默认勾选，可取消，取消偏好会保留。浏览器负责询问是否保存密码；网站只在本机保存用户名和勾选偏好，登录 Token 放在 HttpOnly Cookie 中，不写入 localStorage。勾选后登录会话最多保留 30 天，再次打开自动验证会话；未勾选则使用浏览器会话 Cookie，服务器期限 12 小时。退出、改密或找回会撤销相应旧认证。
- 同步窗口：刷新、恢复登录或再次登录都不自动打开旧任务，也不会自动启动同步器。可在个人中心 → 游戏账号手动恢复查看。未绑定游戏账号的用户在完成启用后的首次主动登录时看到一次使用介绍（按当前浏览器、网站账号分别记录），以后通过“使用介绍”手动打开。
- 修改密码：输入当前密码和两遍新密码，成功后重新登录。
- 绑定邮箱：登录后进入账号设置，输入当前网站密码和可收信邮箱，收取并验证 6 位验证码。仅填写地址不算绑定成功。
- 忘记密码：输入网站用户名与已经验证的邮箱，点击发送验证码，再设置新密码。验证码 10 分钟有效，每次最多试错 5 次，重发使旧码失效。尚未绑定邮箱的旧账号需先登录绑定；无法登录时由站长核实后处理。
- 绑定另一个邮箱必须重新验证当前密码和新邮箱，完成后撤销发往旧地址的找回挑战。一个邮箱只能绑定一个网站账号。

## 发件邮箱部署

Go 服务从 `/run/mail/smtp.json` 读取配置；无文件时正常登录与改密仍可用，邮箱操作明确返回未配置，不声称已发信。

```json
{"host":"smtp.qq.com","port":465,"username":"sender@qq.com","password":"<SMTP授权码>","from":"sender@qq.com"}
```

实际文件位于 `/opt/lol/secrets/mail/smtp.json`，目录只允许站长和后端运行用户访问，以只读目录挂载到后端。不得提交到 Git、镜像、聊天或命令行参数。修改后重启 backend 读取新配置。465 使用隐式 TLS；587 强制 STARTTLS；不允许明文 SMTP，证书正常校验。

本机运行 `scripts/configure-qq-mail.ps1` 打开输入窗口，用 Windows DPAPI 暂存授权码；暂存目录 `tmp/auth-mail` 已被 Git 忽略。配置通过核验主机密钥的 SSH 标准输入上传后，删除暂存凭据与临时 SSH 密钥。SMTP 配置不属于源码发布包。

配置窗口从当前 PowerShell 安装目录显式加载内置加密模块，兼容由 PowerShell 7 启动 Windows PowerShell 的环境。`scripts/test-qq-mail-form.ps1` 在真实 Windows PowerShell 窗口中使用虚构授权码验证格式检查、重试与 DPAPI 保存/读取；不会发送邮件。

QQ 邮箱需要开启 SMTP 并生成专用授权码，不能使用 QQ 登录密码。参见[腾讯官方 SMTP 配置说明](https://cloud.tencent.com/document/api/876/34822)。浏览器密码保存由用户及浏览器决定，参见 [PasswordCredential](https://developer.mozilla.org/en-US/docs/Web/API/PasswordCredential)。

## 接口与认证

| 接口（前缀 `/api/v2`） | 认证 | 数据 |
| --- | --- | --- |
| `POST /auth/login` | 用户名密码 | 增加可选 `remember` 布尔值，默认 false |
| `GET /auth/email` | Cookie | 自己的邮箱、验证状态、发信服务是否配置 |
| `POST /auth/email/request` | Cookie + CSRF + 当前密码 | `email,current_password` → `challenge_id` |
| `POST /auth/email/verify` | Cookie + CSRF | `challenge_id,code` → `verified` |
| `POST /auth/recovery/request` | 无需登录 | `username,email` → 通用 202、`challenge_id`；未知账号和不匹配邮箱返回相同格式 |
| `POST /auth/recovery/confirm` | 邮箱验证码 | `username,challenge_id,code,new_password` → `changed,reauthenticate` |

验证码不放 URL、日志或 Web Storage。数据库仅保存带服务器密钥的 HMAC，不保存验证码原文。每个用户、每种用途仅保留一条挑战；挑战绑定用户、邮箱、用途及认证版本。消费和密码更新在同一事务，用户行锁保证并发消费仅一次成功。邮箱变更、正常改密、重发、过期、耗尽尝试次数均会使相关旧验证码失效。找回不会自动登录，也不会清除其他标签页刚建立的新 Cookie；旧认证通过数据库版本失效。

发信按 IP、用户名、邮箱以及日额度限流，单用户至少间隔 60 秒。后台发送并发上限 4，SMTP 有连接和整体超时；找回响应不等待 SMTP，以免通过邮件发送延迟泄露账号是否存在。服务端接受请求不等于收件箱已投递；页面提示检查收件箱及垃圾邮件。SMTP 失败仅记录不包含邮箱、授权码或验证码的摘要。

## 验证

`go test ./internal/backend` 和 `go vet ./internal/backend ./cmd/server` 验证后端。真实 PostgreSQL / Redis 测试在独立 `lol_verify_*` 数据库和 Redis 前缀运行，覆盖单次消费、试错上限、过期、重发、改密后失效、旧地址失效、重复邮箱和会话 TTL。`node scripts/test-auth-recovery.cjs` 使用虚构用户验证页面流程、密码管理器拒绝保存、CSRF、字段清理、手机排版；不会发送真实邮件。`scripts/test-account-tools.cjs` 验证现有改密流程。
