# Windows 实战留样

产物：`dist/collector-windows-amd64.exe`。不需要本地 Docker、数据库或 Python。当前是留样工具，尚未实现自动状态机、规范化映射和云端自动重传。

启动游戏客户端后，找到当前客户端的 `lockfile`，在项目 PowerShell 中运行：

```powershell
.\dist\collector-windows-amd64.exe -lockfile 'D:\你的游戏目录\LeagueClient\lockfile' -duration 30s
```

路径是示例，必须替换成实际 lockfile。工具每 5 秒请求本机 2999，保存 30 秒；需要更长留样可改为 `-duration 2h`，Ctrl+C 停止。不会读游戏进程内存或控制游戏。

工具从 LCU gameflow 锁定当前 gameId，每次实时采样前后复核同一 gameId；变化或无法确认时停止，避免错配。对局结束后可单独补抓结算：

```powershell
.\dist\collector-windows-amd64.exe -lockfile 'D:\你的实际路径\lockfile' -duration 0s -game-id '真实gameId'
```

结算候选端点为 `/lol-match-history/v1/games/{gameId}`，返回 gameId 必须一致才落盘。国服/不同模式的 LCU 支持情况尚需实机确认，不能保证返回海克斯和完整伤害；不支持时会显示错误并保留已抓样本。

每次运行创建独立 `samples/private/<gameId>-<时间>/`，包含 gameflow、live 及可用的 settlement。文件外层记录 game_id 与采集 UTC 时间；保留数字精度，并递归遮盖 token/password/encryptionKey 等凭据字段。样本仍含玩家资料，只留本机，已加入 Git 忽略；不要提交公开仓库。

LCU lockfile 密码只在内存使用，不写样本。HTTPS 自签证书的跳过验证仅限固定 `127.0.0.1`，禁用代理和跳转，不能访问外部主机。

Riot 的 [Game Client API 文档](https://developer.riotgames.com/docs/lol#game-client-api) 说明游戏内 API 为本机 HTTPS，实时数据入口为 2999；本工具用 allgamedata 做字段摸底，后续轻量采集器应改为所需的子接口。LCU 未提供同等级的稳定接口承诺，适配必须以真实样本为准。
