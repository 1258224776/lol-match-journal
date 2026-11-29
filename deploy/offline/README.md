# 辅助节点：备份、离线整理与测试

主节点独立处理网站查询、登录和同步写入。辅助节点只处理后台工作，停止或断网不会阻断在线接口。数据库保持单主写入，持续副本之外另留历史备份；故障时人工决定恢复或切换。

| 工作 | 默认安排 | 结果 |
| --- | --- | --- |
| 持续数据库复制 | 沿用 [主备部署](../standby/README.md) | 完整只读副本 |
| 独立逻辑备份 | 每日凌晨，保留 14 天 | 从副本独立生成 dump、SHA-256 和清单 |
| 恢复演练 | 每周一次 | 在无外部网络的临时 PostgreSQL 恢复、校验约束与关键表，保留结果后移除容器/卷 |
| 离线统计 | 每小时一次 | 按区服、模式、版本统计历史汇总、英雄/海克斯胜负和至少 5 个样本的海克斯组合 |
| 游戏资料/历史资料 | 每日错峰 | 复用现有 Go 资料工具 |
| 公告检查 | 每 15 分钟 | 原有公告增量更新流程 |
| 模拟开发测试 | 按需手动运行 | 独立数据库、Redis 和内部网络，禁止访问业务库 |

统计仅使用本站已上传且完整的对局，不包含玩家身份，不代表官方全服胜率。`data-catalog/offline/index.json` 保留生成时间和副本回放位置，供后续统计页面读取；个人战绩仍由主节点查询。

## 安装结构

把本目录的 Python/SQL 文件放入辅助节点 `/opt/lol/offline/`。复制 `worker.example.json` 为 `worker.json`，填写路径；配置示例不含部署实例地址或凭据。将已构建的 `haidou-data`、`haidou-history` 放到配置中的路径，初次运行前复制一份已验证资料目录到 `work/catalog`。

安装 `haidou-offline@.service`，按上表创建 timer，调用以下实例：`backup`、`drill`、`stats`、`data`、`history`、`announcements`。`publish` 可手动发布已验证的现有资料。重任务共用锁，普通更新遇到其他任务会等下一次触发；备份与恢复演练会等待锁。服务默认限制内存、CPU，备份和演练另外检查磁盘余量。

首次验收依次执行：

```sh
systemctl start haidou-offline@backup.service
systemctl start haidou-offline@drill.service
systemctl start haidou-offline@stats.service
systemctl start haidou-offline@publish.service
```

确认 `work/status/*.json` 中 `ok: true`，并检查副本健康。逻辑备份不会保存所有数据库角色/凭据；恢复网站时仍需主备文件镜像中的配置和程序。不要把复制本身当成历史备份。

## 把结果传回主节点

1. 辅助节点创建专用 SSH 用户，仅允许公钥执行 `rrsync -ro /var/lib/haidou-offline/export`；禁用交互终端、密码和端口转发。
2. 主节点配置 SSH 别名 `haidou-offline`，使用单独密钥、已核验的 `known_hosts`、严格主机校验。不要复用管理员登录。
3. 主节点安装 `exchange.py` 与 `web_views.py`，复制 `pull.example.json` 为 `pull.json`，安装 `haidou-offline-pull.service/.timer`。导入资料时会生成整体榜、单英雄和公告分片，供浏览器按需读取；完整数据仍保留。
4. 初次资料拉取成功后，停用主节点旧 `haidou-data/history/announcements` 定时生产任务，避免两个节点同时发布同一目录。复制/独立备份定时器继续保留。

每份发布包含不可变清单和 SHA-256。主节点先验证路径、文件数量/大小和时间，再按白名单拉取 JSON 与位图；复用未变化的文件。完成校验后用 Linux `renameat2(RENAME_EXCHANGE)` 原子切换整个资料目录。主节点网站应挂载 `web` 父目录，不能把 `data-catalog` 本身作为固定 inode 的独立 bind mount。主节点不接受脚本、HTML、凭据或符号链接。

失败会保留上一份资料，记录在 `receive_root/status.json`；`accepted.json` 记录各类结果最近生成和接受时间。停机后应检查这些时间，不能把“旧文件仍能显示”当成“定时任务正常”。生产节点不做跨云实时查询。

发布目录复用已校验的不可变文件，不与仍在更新的工作目录共享文件；完全未变化时不产生新版本。旧版本从被替换起保留一天，让正在下载的任务完成。当前版本不会被过期清理。

## 模拟测试

在本机编译 Linux 测试二进制，通过受保护的文件传输安装到辅助节点，禁止上传到公开下载目录。给 `worker.json` 增加 `test_binary`（绝对路径）和 `redis_image`（已安装的 Redis 镜像）。执行：

```sh
python3 /opt/lol/offline/test.py /opt/lol/offline/worker.json
```

测试自动使用随机 `lol_verify_offline_*` 数据库、随机密码、内部 Docker 网络及独立卷，先验证迁移再运行完整集成测试，结束后清理容器/卷，日志和结果保留在 `work/tests`。共用后台重任务锁；大型压力测试还需按辅助节点资源单独设置预算，不能据此替代主节点容量测量。

## 本地验证

```sh
python -m unittest discover -s deploy/offline -p 'test_*.py'
```

覆盖校验失败保留旧版本、路径穿越/控制字符、清单外文件、数据损坏、未来时间戳、大小限制和发布状态写入失败回滚。
