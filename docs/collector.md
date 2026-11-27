# Windows 一次性历史探测

2026-11-26 起，`dist/collector-windows-amd64.exe` 改为读取 LCU 历史记录的单次工具。已移除旧 `-duration`、`-game-id` 及 2999 轮询；不安装服务或开机任务。当前工具做接口留样，不自动上传，也尚未注册 `haidou://` 协议。

## 使用

先执行 `./scripts/build.ps1`。启动并登录 League 客户端，停留大厅，然后在 PowerShell 运行：

```powershell
& 'C:\Users\admin\Documents\ChatGPT\lol\scripts\probe-lcu.ps1'
```

脚本优先使用非空 lockfile，否则尝试读取当前唯一 LeagueClientUx 进程的连接参数。若游戏客户端以管理员权限运行，普通 PowerShell 可能无权读取；此时在管理员 PowerShell 运行同一脚本，或用普通权限重新启动客户端。脚本不会自行申请提权，不要把启动参数或 token 发到聊天。

连接凭据经 stdin 传给 EXE，不放进 EXE 命令行、不写凭据文件。LCU 请求只去固定 `127.0.0.1`，禁用代理和跳转；自签证书处理不用于任何云端连接。

默认最多 5 页、每页请求 20 条，最多拉 5 场详情；单请求 5 秒，整个探测 3 分钟，串行请求间隔 150ms。最多可显式设 20 页、20 场详情：

```powershell
& 'C:\Users\admin\Documents\ChatGPT\lol\scripts\probe-lcu.ps1' -Pages 10 -Details 10
```

仅当已有真实可用的 lockfile 时，也可直接运行 EXE 的 `-lockfile <路径>`。空 lockfile 会立即报错，不猜端口、不扫描其他进程凭据。

## 输出与局限

每次创建 `samples/private/history-<UTC时间>-<随机值>/`，包含 history、通过 gameId 检查的 detail 和 report.json。目录在 Git 忽略列表内；原始数据仍含玩家资料，只留本机。

- `empty_page`：该次查询返回空列表，不代表永久历史上限。
- `repeated_page`：后续页没有新 gameId，停止重复请求；需检查接口是否忽略分页参数。
- `page_limit`：达到工具预算，不能当成服务端上限。
- `error`：请求、身份核验、响应结构或写盘失败，查看报告警告，程序非零退出。

报告的 observed 字段统计包含列表和详情中的观察次数，不是对局数量；不同对局数量使用 unique_games。海斗筛选与规范化尚未用于上传，探测会保留近期列表里的其他模式以便判定字段。

每次历史/详情请求前后检查当前 PUUID；如果当前平台候选端点可用，也检查平台。不可用时明确标为未验证，不能从历史平台推出当前登录平台。原始字段出现 token/password/secret/authorization/encryptionKey 等名称时递归遮盖；不把游戏 ID 转成浮点数。

首次真实结果见 [2026-11-26 探测记录](lcu-probe-2026-11-26.md)。完整同步设计见 [项目方案](project-plan.md)。
