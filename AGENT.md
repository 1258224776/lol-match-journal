# AGENTS.md — 海斗数据（haidoudata.top）工程、性能、设计、运维与双端协作行为准则

本文件是本仓库的唯一权威行为规范（Windows 常驻主节点 ↔ macOS 间歇辅节点双端通用，与 `AGENT.md` 保持完全镜像）。凡在本仓库进行需求开发、模块新增、算法与内存调优、视觉改动、生产运维或邮件运营，均须严格遵守以下全部条款。

---

## 1. 轻量化与性能资源预算（Performance Budget & Resource-First）

新增任何功能或模块均以**轻便、极简、低开销（Minimal Footprint）**为第一优先级，先做资源预算与复杂度评估，再写代码。

- **加载链路与按需加载（Critical Path & Lazy Loading）**：
  - 首屏仅加载必需资源，非首屏模块、重型图表、动效资源与冷门路由统一采用 **Lazy Loading / Code Splitting / 动态导入**；
  - 静态资源保持内容哈希 + 预压缩（`.gz` / `gzip_static on`），严禁无节制引入重型第三方依赖，能用原生能力或轻量函数解决的绝不引新包。
- **进程生命周期与并发受控（Process & Concurrency Management）**：
  - 所有后台任务、批量处理与网络请求必须使用**有界并发（Bounded Concurrency / Worker Pool / Semaphore）**与背压控制（如上传槽位 `UPLOAD_SLOTS=8`、批量大小 `max_batch_size=25`、连接池 `PG_MAX_CONNS=20`），严禁无上限起协程或并发打爆磁盘/数据库；
  - 所有 `goroutine`、子进程、定时器、文件句柄与事件监听器必须绑定明确的生命周期（`context.Context` / `AbortController`）与 **Graceful Shutdown**，杜绝僵尸进程与资源泄漏。
- **内存管理与 GC 压力控制（Memory Budget & Footprint）**：
  - 严格遵守容器内存水位线（Go 后端 `mem_limit: 512m`、`GOMEMLIMIT=384MiB`；PostgreSQL `mem_limit: 1024m`；Redis `maxmemory 96mb` + `volatile-lru`）；
  - 禁止在热路径上无界缓存、全表一次性 `SELECT *` 拉入内存或重复拼接大对象；优先采用**流式处理（Streaming）**、分页/游标、对象复用与明确的大小上限，降低堆分配与 GC 停顿。
- **算法复杂度、查询下推与写放大控制（Algorithmic & I/O Efficiency）**：
  - 数据聚合与统计优先采用 **`O(n)` 单遍扫描（Single-Pass Aggregation）** 与哈希索引，严禁 `O(n²)` 嵌套循环与 **N+1 查询**；
  - 数据库访问必须遵循 **Projection Pushdown（只查所需列）** 与 **Covering / Composite Index** 覆盖索引策略，禁止在 `compactStorage` 热路径经由兼容视图循环 Join；
  - 控制 **CPU、磁盘 I/O 与写放大（Write Amplification）**：优先走快照缓存热读（`< 1 ms`），避免高频无意义重写磁盘或新增冗余触发器/死表；任何新接口上线前须给出真实耗时与缓冲读评估。

---

## 2. 零污染工作区与用完即删（Zero-Pollution Workspace Hygiene）

保持本地工作区、仓库目录与服务器磁盘时刻干净，**测试文件与临时产物禁止驻留**。

- **临时隔离与即刻销毁（Ephemeral Scratch & Post-Run Teardown）**：
  - 任何一次性测试脚本、调试数据、压测日志、截图、抓包、临时导出 CSV/JSON、中间构建包均不得放入仓库根目录或受版本控制目录；
  - 确需临时落盘时，只能写入系统临时目录或会话专属 scratch 目录，并在任务结束时通过 `finally` / `defer` / 显式删除命令**用完即删**，严禁污染项目文件夹。
- **版本库纯净度（Repository Hygiene）**：
  - `.gitignore` 严格拦截 `tmp/`、`dist/`、`output/`、大体积媒体资源、日志、截图及本地环境变量文件；
  - 提交前须检查 `git status`，确保无未跟踪垃圾文件、临时调试桩代码或遗留 `console.log` / 临时打印。
- **构建产物与服务器清理**：
  - 跨境在新加坡宿主机编译后端二进制后，必须立即删除 `/tmp/go-*` 临时源码与 `golang:alpine` 编译镜像，杜绝磁盘残留膨胀。

---

## 3. 双端异步协作规范（Windows 常驻主节点 ↔ macOS 间歇辅节点）

本项目在 **Windows（长期在线主节点）** 与 **macOS（间歇在线辅节点）** 之间协同开发，设计一切流程时必须假设双端**不会同时在线**。

- **节点角色分工（Asymmetric Host Topology）**：
  - **Windows 主节点（Always-On Primary）**：承担常驻服务、定时任务、预览服务、主构建验证与生产发布运维等持续性工作；
  - **macOS 辅节点（Intermittent Secondary）**：作为按需接入的开发/评审端，随时可能休眠或离线；**禁止**任何脚本、任务或文档隐式依赖 macOS 在线，也禁止在 macOS 上挂载需要 24 小时响应的常驻任务或单点状态。
- **单一事实来源与原子交接（Single Source of Truth & Atomic Handoff）**：
  - **Git 远端 `origin/main`** 是唯一代码与规范权威源；**Google Drive `haidoudata-lol`** 仅存放最新 `AGENTS.md`、`AGENT.md` 及脱敏源码归档镜像（严禁存放大体积产物或密钥）；
  - 任一端开工前先执行 `git pull origin main`；收工或切机前完成测试、脱敏扫描、提交并 `git push origin main`，确保另一端下次上线即可零冲突续接，**不依赖跨机实时传文件**。
- **跨平台可移植性（Cross-Platform Portability）**：
  - 严禁在提交的代码、配置、构建脚本中硬编码机器专属绝对路径（如 `C:\Users\...` 或 `/Users/...`），统一使用相对路径或语言原生跨平台路径 API（`filepath.Join` / `pathlib.Path`）；
  - 统一使用 UTF-8 编码与 LF 换行意识；在 Windows PowerShell 编写 SSH 远程脚本时必须剔除 `\r`（CRLF），避免 Linux 端解析失败；
  - 禁止假设对端局域网 IP、本地端口、本地缓存或本地数据库彼此可达；运行时状态一律托管在云端服务器、Git 或云盘。

---

## 4. 协作流程、验收与交付铁律

- **先预览验收，再发布上线**：除用户明确授权「直接上线」外，视觉/功能改动必须先在本地跑起预览页（PC 端与固定 `390×844` 手机框预览页）让用户亲自查看，确认无误后再推生产。
- **杜绝「本地预览与线上不一致」**：生产构建包（`web/annual/`、`bundles/site.*.js`）必须从单一源码构建并核对内容哈希与 `.gz` 文件，上线后用真实 `curl` / 浏览器校验线上实际加载的资源版本。
- **先验证后结论（Verification Before Completion）**：禁止凭记忆或推断宣称完成；所有性能数据（`EXPLAIN ANALYZE` 耗时、Buffers）、接口状态码、浏览器排版、邮件送达统计必须来自当次真实执行结果。
- **重大更新同步站内公告**：每次面向玩家的重要功能上线或大改，同步更新 `web/ui/site-updates.json` 公告记录。
- **先查状态再动手**：涉及线上静态文件、数据库、Redis、Nginx、云配额（如 SES `DailyQuota`）的改动，操作前先查实时配置与现状，避免覆盖未同步改动或撞上限。

---

## 5. 产品领域与数据准确性规则

- **核心模式**：英雄联盟 **海克斯大乱斗（Queue ID `2400`）** 战绩同步与分析平台。
- **三张地图事实（严禁写死单一地图）**：海克斯大乱斗轮换三张地图，**禁止**在年报、海报、邮件、公告或主站文案中写死「嚎哭深渊」「在桥上」「桥头」等表述，统一使用「海克斯大乱斗」「海斗」「乱斗」。
- **重开局过滤（全链路一致）**：
  - 后端聚合、年报、洞察、榜单、数据库 Rollups（迁移 `023_filter_remake_matches.sql`）及前端统计统一过滤 `COALESCE(duration_seconds, 0) >= 240`（剔除 `< 4` 分钟重开/秒退局）；
  - 同步器后续采集与上传亦遵循剔除重开局原则。
- **数据自洽与动态更新**：
  - 年报各章节间数据必须严格自洽（例如单局最高伤害、最强大腿、总场次等不可互相冲突）；
  - 玩家先看年报后又补传新对局时，重新打开年报必须按最新同步数据自动刷新（快照在写入事务中精准失效），不锁死过时数据。
- **皮肤收藏规则**：
  - 彻底剔除经典原皮（classic base skin），同步器与展示层均不再录入/展示经典皮肤；
  - 默认按客户端真实获取时间（`acquired_at`，迁移 `022_skin_acquired_at.sql`）从新到旧排序；
  - 禁止展示「当前皮肤快照尚未记录获取时间」及引导重同步提示横幅，由玩家后续自然同步更新；
  - **年度总结中不展示皮肤相关数据**。
- **装备统计规则**：
  - 严格只统计成装，排除鞋子、魄罗佳肴、药水、合剂、守卫；
  - 页面上不要写「已排除魄罗与鞋子，只统计成装」这类常识性废话说明。

---

## 6. 全站统一视觉风格与设计规范（Site-Wide Design System）

**凡后续新增页面、功能模块、弹窗、组件或专题活动，必须复用下述全站设计令牌与视觉语法，严禁另起炉灶或混入通用 SaaS/AI 模板风。**

- **品牌视觉定位（2XKO / 美漫波普街机风）**：
  - 品牌印记：斜切八边形黑底荧光绿 `H×` 标徽（`rotate(-4deg)`）+ 中文主名「海斗数据」+ `HEXTECH DATA` + `PLAY. SYNC. REPEAT.`；
  - **双表面语境分工（共用品牌色板与字体，不混搭跑偏）**：
    - **主站常规功能页（Light Paper Inked Comic）**：米白网点画布 + 纯白面板 + `2px–3px solid #111` 墨线描边 + 45° 机械切角 + 硬边偏移投影（`3px–6px 0 #111`），保证高信息密度与清晰读数；
    - **年度总结与沉浸式专题海报（Dark Flat Borderless Pop-Comic）**：暗墨底 + 纯平高反差撞色色块 + 锐利斜切 + 巨型排版，零边框、零卡片框、零阴影、零模糊。
- **核心色板与语义令牌（禁止私自新增游离色值）**：
  - **主站浅色色板**（参考 `web/style.css`、`web/ui/comic.css`、`web/ui/mayhem-design.css`）：
    - 画布底：`#f2f2ec`（叠加 `16px×16px` `radial-gradient` 漫画网点 Halftone）；面板：`#ffffff`；次级面板：`#e8e8e0`；
    - 墨线文字：主 `#111111` / 次 `#404040` / 弱 `#737373`（或 `#52525b`）；
    - 品牌主强调色：**荧光绿 `#ccff00`（`#cf0`）**（主 CTA、导航激活投影、重点 KPI、高光贴纸）；
    - 语义色：胜利/己方/聚焦青 `#00c2ff`（焦点环 `#00a9df` / `#00c2ff`）、失败/敌方/危险洋红 `#ff2a55`、旧版/警示黑黄斜纹 `#facc15`；
    - **海克斯强化品质色（全站唯一标准）**：白银 `#94a3b8`（黑字）、黄金 `#f59e0b`（黑字）、棱彩 `#a855f7`（白字），容器统一正六边形 `clip-path`。
  - **暗黑海报色板**（参考 `web/preview/annual-cinema/cinema.css`）：
    - 暗墨 `#08080b` / 深灰 `#16161e` / 纸白 `#f5f1e6` / 荧光绿 `#ccff00` / 明黄 `#ffe135` / 洋红 `#ff2a5f` / 蓝图深蓝 `#071426` + 蓝图青 `#6ce5ff`。
- **字体与数字排版体系（Typography）**：
  - 中文正文：`"Noto Sans SC", "HarmonyOS Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif`（PC `13px` / 移动端 `12px`，`line-height: 1.55`）；
  - 所有数字、胜率、KDA、编号、英文眉标：统一使用本地托管 **`Barlow`**（`700–900` 粗/斜体 + `font-variant-numeric: tabular-nums` 等宽数字）；
  - 标题层级：主站页面标题 `32px–40px` `font-weight: 900` + `skewX(-6deg)` + `text-shadow: 3px 3px 0 #cf0`，配合高字距英文 `eyebrow`；专题与年报展示字采用得意黑 `SmileyTitle` + `ComicSFX` / `Bangers` + `Barlow`。
- **几何形态、组件与交互规范（Geometry & Interaction）**：
  - **零圆角原则（`border-radius: 0`）**：全站按钮、输入框、下拉框、标签、面板、弹窗一律直角；重点容器与主按钮用 **45° 机械切角（`clip-path: polygon(...)`）**、斜切导航/Tab（`skewX(-8deg ~ -10deg)`）、微倾贴纸（`rotate(-3deg ~ -5deg)`）；
  - **街机按压手感**：按钮 Hover 向左上抬起 `translate(-1px/-2px)` + 硬阴影加厚，Active 向右下压实 `translate(2px, 2px)` + 硬阴影收薄至 `1px 1px 0 #111`；交互元素必须保留高对比 `:focus-visible` 焦点轮廓；
  - **表格与数据条**：深黑表头（`#111` 白字，激活排序 `#cf0`）、清晰直角单元格、首行/悬停淡荧光绿底（`#f2ffc2` / `#f4ffd2`）；进度条/伤害条使用斜纹条纹填充 + 斜切外框；
  - **英雄原画呈现**：主站封面支持美漫赛璐璐滤镜（`comic-filters.svg#cel`），全站任何页面均须以**清晰完整露出英雄主体与人脸**为先，禁止遮挡或过度压暗。
- **反 AI 模板味黑名单（严禁出现）**：
  - 严禁使用通用 AI/SaaS 风格：大圆角卡片、柔和弥散阴影（`rgba` 大模糊投影）、毛玻璃磨砂（`backdrop-filter: blur()`）、紫蓝霓虹渐变底、无意义 Emoji 堆砌、多层嵌套套娃卡片；
  - 动效须贴合美漫街机干脆节奏（`0.12s–0.35s`），并尊重 `@media (prefers-reduced-motion: reduce)`。
- **响应式断点与布局安全**：
  - 主站断点：`>1600px` / `1250px` / `1000px` / `767px`（启用底部 `mobile-nav` 与抽屉菜单）/ `600px`（单列紧凑）；年报断点：`>=900px`（PC 16:9）与 `<=899px`（手机 9:19.5 原生竖屏海报）；
  - 窄屏容器与表格外层必须加 `min-width: 0; max-width: 100%` 及独立横向滚动容器，严禁撑破视口。

---

## 7. 主站去繁杂与年度总结专项规范

- **主站 UI 极简与响应速度**：
  - 各模块点击切换必须快速响应，避免慢查询阻塞前端加载；新增查询必须配合索引或缓存验证耗时；
  - **去繁杂黑名单（严禁重新加回）**：不展示「10 人及必要字段完整」等技术校验提示；不展示六维图下方参数解释小字与「这张图如何计算？」；不展示「贡献分怎么算？」等冗长说明；不展示开发者调试源校验面板；不展示皮肤衣柜顶部「尚未记录获取时间」提示框；
  - 年度总结限时入口由 `/api/v2/site-config` 统一控制活动起止时间（限时 2 周窗口），顶栏保留醒目特殊字体年报入口。
- **年度总结单一源码与构建**：
  - 唯一源码目录：`web/preview/annual-cinema/`（`cinema.css`、`scenes.js`、`stats.js`、`poster.js`、`engine.js`、`index.template.html`）；
  - 预览构建：`python scripts/build-annual-cinema.py`（预览页 `haidou-2026-cinema.html` + 手机框预览页 `haidou-2026-mobile.html`）；
  - 生产构建：`python scripts/build-annual-cinema.py --web`（生成 `web/annual/2026.html` + 内容哈希 CSS/JS/字体 + `.gz`）。
- **核心美学红线**：
  - **能清楚看到英雄原画为第一准则**：不得因装饰遮挡人脸、不得把原画压成一团黑；
  - **纯平无框美漫高反差画风**：黑 `#08080b`、荧光绿 `#ccff00`、洋红 `#ff2a5f`、明黄 `#ffe135`、纸白 `#f5f1e6`，尽量无边框、注意画面对称、去除 AI 模板味，字体选用有设计感的展示字体（得意黑 `SmileyTitle` + `Bangers` + `Barlow`），动效须贴合美漫画风；
  - **原画来源统一**：除双城拍档固定使用金克丝与蔚外，其余章节全部按玩家真实数据决定，且**统一使用英雄经典原画**（不混用皮肤原画）。
- **交互、叙事与双端独立体验**：
  - **纯滚动浏览**：不放「上一页 / 下一页」切换按钮，左上角常驻「退出年报」返回主站；
  - **授权弹窗与记忆**：首次查看通过弹窗确认数据使用授权（不放首页破坏封面美观），同意一次后通过 `localStorage` 记住，不再重复弹出；往回翻回第一页绝不能出现空白；
  - **防剧透**：封面与开场总场次画面不得提前暴露玩家出场最多的本命英雄；
  - **节奏、组装动画与悬念**：滚动不可过于灵敏，动画节奏宁慢勿急；每一页都要有元素逐块组装入场动画 + 顺滑切页转场；重点章节（本命、最高伤害、头号宿敌、海克斯档案、拍档、福星/内鬼）配悬念揭幕或撕封条互动；海克斯章节不做「猜答案」，改用旋转美漫星盘幕布揭幕 + 全量强化筛选/排序列表；装备武器架切换英雄或装备时，主展示与底部金币换算文案必须动态联动；所有章节（含「全年最头疼的对手」）必须带明确中文标题；
  - **PC 与手机双端独立**：PC 16:9（`@media (min-width: 900px)`）与手机竖屏 9:19.5（`@media (max-width: 899px)`）互不破坏；手机端必须具备原生竖屏海报张力（满宽巨字、胜负英雄点阵墙、24 小时雷达表盘、跑马灯章节条、动态装备壁纸墙、不透底章节目录），不得仅做 PC 窄屏折行；须通过浏览器 4× CPU 限速流畅度测试（确保中低配设备不卡顿、图片不裂、无长帧掉帧）。

---

## 8. 生产服务器、数据库与 Keep-2 保留红线

- **唯一生产服务器**：腾讯云新加坡 Lighthouse（部署目录 `/opt/lol`）。真实公网 IP 与 SSH 配置仅存于本机 `~/.ssh/config`，**严禁写入本仓库、文档或公开云盘**。
- **旧阿里云服务器已清空**：禁止向旧阿里云节点执行部署、建容器或同步操作。
- **必须保留 `ENV HAIDOU_COMPACT_STORAGE=1`**：任何后端镜像构建均须显式保留该环境变量。
- **严禁堆砌备份，同类上限严格 ≤ 2 份**：
  - 日常修改不额外堆积临时备份目录；
  - 生产机已启用 `/opt/lol/ops/cleanup_old_backups.sh` + `lol-retention-clean.timer`（每日 04:15 自动执行），确保 `/opt/lol/releases/*`、`/var/backups/lol/postgres/*.dump`、`/opt/lol/web/bundles/site.*.{js,css}`、`nginx/redis/*.bak*`、`lol-backend` Docker 镜像同类均最多保留 **2** 份（当前线上运行版本永远受保护）。
- **防生产漂移**：修改线上主站静态文件前先核对线上现行版本；改后生成新内容哈希 + `.gz` 并验证 `200 OK`。
- **数据库与高峰期抗冲击架构基线**：
  - `compactStorage` 下重查询直连 `capacity.participants`（含 `p.slots`、`player_id`）与 `capacity.players`，严禁经由兼容视图 `match_participants` / `match_augments` 循环 Join；
  - 持久化快照表 `public.account_analysis_snapshots`（迁移 `024_fast_snapshots.sql`、`internal/backend/snapshots.go`）提供 `< 1 ms` 热读，所有写入路径（`archive_rollup.go`、`store_friends.go`、`MarkCompanion`）必须在同事务内精准失效；
  - 不恢复已删除的 `rollback_augments` / `rollback_participants` 死表与 `rollback_log` 行级触发器；
  - 线上配置基线：PostgreSQL（`mem_limit: 1024m`、`shm_size: 512m`、`shared_buffers=384MB`、`effective_cache_size=1536MB`、`work_mem=8MB`、`random_page_cost=1.1`、`jit=off`、`max_connections=60`）、Redis（`maxmemory 96mb` + `volatile-lru`）、Nginx（`gzip_static on`、`client_max_body_size 8m`）、Go 后端（`mem_limit: 512m`、`GOMEMLIMIT=384MiB`、`PG_MAX_CONNS=20`、`UPLOAD_SLOTS=8`、同步器 `max_batch_size=25`）。

---

## 9. 邮件运营、安全与密钥零入库红线

- **通道隔离与演进**：
  - 站外批量通知走 **腾讯云邮件推送 SES（广州 `ap-guangzhou`，API 3.0，`notice@mail.haidoudata.top`）**；
  - 网站注册/找回密码验证码目前由独立 SMTP 隔离保护，后续升级方向为「腾讯云 SES 为主（仅授 `ses:SendEmail` 最小权限）+ QQ SMTP 限额/故障自动降级兜底」双通道。
- **邮件模板设计准则**：
  - **拒绝元素堆砌，也拒绝纯文字墙**：聚焦单一行动按钮，使用**零外链图纯 HTML/CSS 美漫大刊头 + 1 句核心文案 + 3 枚短字彩边卡（390px 手机严格单行不折行）+ 唯一主按钮**；
  - 腾讯云个人新号 SES 仅开放 API 模板发信（无 SMTP `cid:` 内嵌图），使用零外链图纯 HTML 刊头可避免 QQ 邮箱弹出「隐藏外部图片」顶栏黄条，实现 0.1 秒满屏直达。
- **群发铁律（未经用户明确批准严禁发送）**：
  1. 严格按实时数据库记录拆分为 **A 组（已有有效 2026 战绩）** 与 **B 组（尚未导入战绩）**，校验零重叠后投递对应差异化模板；
  2. 发前先查 SES 实时日配额（`DailyQuota`），绝不盲发撞限；
  3. 必先 `--test` 单封发管理员邮箱真机验收；正式发信走 `scripts/send_annual_ses.py` 控速（`2/s`）并写 `.jsonl` 断点续传日志，跨天补发前再次刷新数据库剔除新同步用户。
- **零密钥入库原则**：严禁将任何云厂商 `SecretId`/`SecretKey`、SMTP 密码、数据库密码、真实服务器 IP、用户邮箱清单提交到 Git 仓库或公开云盘；密钥仅存于服务器 `/opt/lol/secrets/`（`chmod 600`），批量任务用过的临时放权子密钥用完应及时收回权限或轮换。
