# 海斗数据来源实测与可复用工具边界

核查日期：2026-11-27（Asia/Shanghai）。这是接口调查与实现建议，不是功能已上线的声明。

## 已定位的现有问题

- `web/app.js` 的 `brief()` 只展示本人承伤、分均伤害、金币等六项指标，未请求十人详情。用户要求是展开查看双方阵容及对局情况。
- 现有 `GET /api/v2/matches/{game_id}` 已能返回参与者详情并校验网站账号的访问权限。简报可展开时懒加载该接口，无须重新采集，也不应在加载全部历史时一次拉取所有十人详情。
- `scripts/build-game-assets.py` 使用的客户端 `cherry-augments.json` 说明为空；当前资料缺失不等于网上没有海斗说明。
- `web/ui/insights.js` 默认个人统计；`scripts/build-public-stats.cjs` 只导入 AramHex 的部分文件，未接入腾讯总体榜、版本改动及装备数据。

## 腾讯官方页面使用的数据入口：已实际请求

以下地址在核查时均以普通 HTTPS GET 返回 HTTP 200，统计接口业务码为 0。没有使用 QQ、WeGame 或游戏客户端的登录令牌。接口路径由腾讯 `101.qq.com` 当日公开前端代码交叉确认，不仅依据第三方描述。

它们是官方网页使用的接口，不是已确认具有公开开发者协议、稳定性承诺的 OpenAPI。HTTP 可读性不能代替数据再发布授权。

| 内容 | 入口 | 本次结果 |
|---|---|---|
| 海斗海克斯名称、说明、品质、图标、模式 | `https://game.gtimg.cn/images/lol/act/img/js/kiwi/kiwi_augments.json` | 241 条，239 条有非空 desc 或 tooltip；162 条 desc 含动态变量 |
| 整体海克斯胜率和选取率 | `https://mlol.qt.qq.com/go/battle_info/odp_proxy/fuwen_aram_rune_rank_v2?augmentid_level=255` | 234 条；返回统计日期 20261126 |
| 海斗英雄榜 | `https://mlol.qt.qq.com/go/battle_info/odp_proxy/fuwen_aram_hero_rank_v2?dtstatdate=20261126` | 173 位英雄；英雄胜率、选取率及其他指标 |
| 单英雄海克斯评级、出装、加点、搭档 | `https://mlol.qt.qq.com/go/battle_info/odp_proxy/fuwen_hero_rank?championid=14` | 以赛恩抽验：返回海克斯评级/选取率、出门装、鞋子、单件、核心装备、成装组合和加点数据 |
| 游戏版本目录 | `https://mlol.qt.qq.com/go/database/versionlist?zone=lol&from=h5` | 返回版本键、名称、发布时间及历史版本 |
| 版本改动分类 | `https://mlol.qt.qq.com/go/database/versioninfo?key=lol_20261119_232&mode=海克斯大乱斗` | 当前版本返回海斗英雄、符文、其他分类 |
| 版本改动详情 | `https://mlol.qt.qq.com/go/database/versiondetail?key=lol_20261119_rune_232&mode=海克斯大乱斗` | 7 项海克斯改动；hero 分类另返回 10 项英雄改动 |

动态 key 必须取自版本目录和分类返回的 schemeUrl 参数，不能靠拼字符串猜测；只提取参数，不打开或执行 qtpage 协议。

官方前端参考：

- <https://101.qq.com/>
- <https://lol.qq.com/lolstrategy/assets/20261125/strategy-DP35yjrt.js>
- <https://lol.qq.com/lolstrategy/assets/20261125/VersionView-HX9dFi4D.js>

这些带日期和哈希的前端文件仅是本次核查证据，不应写死为长期工具入口。

## 必须保留的字段语义

### 总体胜率与英雄海克斯胜率

腾讯海克斯总榜 `augmentlist` 按 `#` 分行、`_` 分列。官方前端明确将第 3 列解析为 pick_rate、第 6 列解析为 win_rate（以上为从 1 开始的列号）。返回值是比例，例如 0.51 表示 51%。没有披露每项实际对局数、统计时间窗、分段及完整区服覆盖，不能据此编造样本量或标为全球全服完整数据。

单英雄 `augment_json_irank` 的记录包含排名、英雄 ID、海克斯 ID、品质、选取率、评级。官方前端将这一比例明确解析为 pickRate，没有 winRate。不能把该比例改名为“该英雄选择该海克斯的胜率”。

单英雄装备 `itemcore_json` 的 winrate/showrate 为万分比；其他字段存在小数比例。适配器需要逐字段定义单位，不能使用一个按数值大小猜单位的通用转换。

### 历史日期不能假定生效

给海克斯总榜分别增加 `dtstatdate=20261125` 和 `dtstatdate=20251224` 后，两次都返回 `dtstatdate=20261126`、234 条。这个接口的此参数在本次实测中没有实现历史查询。不能通过请求参数就宣称拿到了旧版本胜率。

工具须定期保存不可变快照：来源、模式、游戏版本/展示版本、完整构建（如有）、规则集、统计日期、抓取时间、原始内容哈希。无法确认版本时保留“版本未确认”，日期映射只能标为推断。已经错过的历史统计只能来自确有该期快照的来源；不得用最新数据填补。

### 海克斯说明仍有缺项

- 2140“升级：贪欲九头蛇”、2143“升级：焚天”在本次腾讯资料里没有说明。
- 大量 desc 带 `@变量@`；部分 tooltip 已去掉变量数值。可提供已核实的机制文字，但不能声称完整数值齐全。
- 历史个人数据覆盖 307 个不同强化 ID，而当前腾讯表只有 241 条，不能直接覆盖或删除历史目录。
- 同名或同 ID 的竞技场说明不能自动当作海斗说明。CommunityDragon 的 `cdragon/arena/zh_cn.json` 可以读取，但它是 Arena 资料，仍需模式、ID 和版本核验。
- HTML 文本需安全解析或转义，不直接注入任意上游 HTML；动态数值未解析时显式保留未知状态。

## 版本公告：结构化变更加官方原文

当前腾讯官网全文已读取并用 GB18030 解码，标题为“26.23版本更新公告”，包含独立的“海克斯大乱斗”“极地大乱斗”“斗魂竞技场”等章节：

<https://lol.qq.com/gicp/news/410/37102797.html>

官网列表来源由 `https://lol.qq.com/v3/js/newslist.js` 确认：

`https://apps.game.qq.com/cmc/zmMcnTargetContentList?r0=jsonp&r1=audit&page=1&num=16&target=24&source=web_pc`

JSONP 应验证包装后 JSON.parse，不能 eval。列表混有云顶、皮肤和其他公告，须核对标题、正文及模式。保留官方原文链接、发布日期、内容修订哈希，热修公告单独归档。

实测 16.23、16.1、15.24、15.21 的版本信息均可取回。16.23 支持模式分类；三个旧版本即使请求海斗，也返回 `mode=all` 和空 modes。旧版应展示全版本公告或从可确认的官网章节解析，不能冒充海斗专属改动。

不能简单把所有年份版本号加 10。保留客户端 raw patch 与官网 display patch 的映射和来源。本次实测客户端/腾讯目录 16.23 对应官网公告 26.23。

## 带样本量的第三方数据

AramHex 数据集：<https://github.com/czgreat/aramhex-data>

提供 `hero_augments.json`（英雄×海克斯获胜/出场计数）、装备持有/推荐、`core_builds.json` 和部分 `hero_augment_items.json`。README 声明为国服部分对局统计，不能称为腾讯官方全服数据。

当前 16.23 常规数据说明：<https://github.com/czgreat/aramhex-data/blob/main/DATA-SOURCES-16.23.md>

- 来源披露有效对局 8,401,866；常规与首次必棱彩活动分开。
- `hero_augment_items.json` 本期主要是“命运之武器”的装备参考，并不覆盖任意海克斯×任意装备。
- 当前目录三件套多数沿用 16.22，塞拉斯为本期；佛耶戈没有三件套。目录版本不能代替每一项推荐的真实来源版本。
- 许可是 CC BY-NC 4.0：署名、非商业条件必须保留，不能随自有代码一并宣称 MIT。

另一可复用来源 <https://arammayhem.com/data/> 公开 JSON/CSV，但明确公开的是登场/选取率，不包含可复用胜率。不可作为胜率缺口的替代。

Riot match-v5 的海斗 403 问题在官方开发者仓库被标记为 closed: is working：<https://github.com/RiotGames/developer-relations/issues/1109>。不能假设申请 Riot API Key 就能直接拿到国服海斗总体统计。本次没有找到 WeGame 对独立开发者开放且有明确文档的海斗全量统计接口。

## 推荐的可复用实现

建议把公共资料同步拆成独立 Go 工具/包，网站消费它生成的统一 JSON 或调用其 Go 接口。运行不需要大模型、AI Key、提示词或人工搜索；上游结构变更时仍需维护解析器。

三种路径比较：

1. 只接腾讯：官方总榜、资料、版本公告和英雄出装较完整，但缺少已核实的英雄×海克斯胜率及每项样本量。
2. 只接社区数据：可获得英雄×海克斯计数，但更新、覆盖和许可各有边界，也不能代替官方公告。
3. 推荐分来源适配：腾讯提供当前整体榜/资料/改动，社区提供明确授权且注明口径的细分样本，个人对局继续来自用户主动同步。来源分开显示，不能混成同一套统计。

建议模块：

- 腾讯资料/总体统计适配器；腾讯版本信息/官网公告适配器；CommunityDragon 历史静态资料适配器；AramHex 可选适配器。
- 标准数据：champions、augments、items、patch_notes、augment_rates、champion_augment_rates、builds、synergies。
- 每行携带来源、版本、模式/规则、统计日期、样本量（可空）、许可、匹配是否精确。数据能力不足就返回缺失，不给假数据。
- 运行流程：低频获取 → 校验类型/范围/日期/模式 → 形成候选快照 → 原子更新。超时、429、字段变更时保留最后一次有效快照并显示过期时间。
- 解析器测试覆盖比例单位、重复 ID、缺失字段、忽略日期参数、旧版 mode=all、历史替代、未知动态变量和混合来源版本。

联合搭配分两级：有联合统计时展示其真实计数与胜率；无联合统计时依据公开机制及人工维护规则给出“机制搭配建议”，说明依据，不附虚构胜率。不能用英雄胜率、海克斯胜率、装备胜率相乘或平均得到组合胜率；成装持有率也不能当成第一件购买率。

## 简报改造的验收目标

- 点击历史战绩的下拉箭头，在原卡片内部显示我方/敌方两队各五人。
- 每人展示英雄头像、游戏名、KDA、英雄伤害/队伍占比、装备、海克斯；突出本人。
- 顶部显示胜负、时长和可计算的两队总击杀/总经济；缺失值为未知，不能当零。
- 保留同窗口“完整结算”入口及返回位置；展开失败提供重试。
- 按已登录身份缓存懒加载详情；切账号/退出清缓存；不降低后端访问授权限制。

## 开源发布边界

自有工具代码可选择 MIT 或 Apache-2.0，数据许可独立列出。腾讯/Riot 图标与文案并不因下载成功就变成自有开源资产；官方接口未见可自由再分发的开发者授权。发布前明确来源声明与数据分发方式，优先开源适配器、字段文档、测试和脱敏示例。

资料参考：<https://developer.riotgames.com/docs/lol>、<https://www.riotgames.com/en/legal>、<https://github.com/czgreat/aramhex-data/blob/main/LICENSE>。

从独立干净目录准备开源仓库，排除现有私有项目的玩家战绩、数据库、邀请码、登录配置、SSH/LCU 凭据、私有历史提交及未获再分发授权的缓存。此调查没有更改现有 GitHub 仓库可见性。

## 本次证据

- 公共接口响应、官方前端核验和公告原文仅保存在忽略目录 `tmp/data-source-audit-20261127/`。
- 不含响应正文的摘要与哈希：`docs/verification/data-sources-20261127.json`。
- 未修改线上页面、后端数据及现有账户。下一次实现可以直接沿用这里的接口与边界，不需要再次靠 AI 搜索资料。
