# 游戏静态素材

本目录的资源只用于展示游戏名称、说明与图像，不包含玩家身份、PUUID、登录凭据或原始对局。数据入口是 Riot Data Dragon 与当前已安装腾讯客户端的只读 `lol-game-data/assets` 静态资源。

本次校验覆盖 933 场、19 个 patch（15.24 至 16.23）。样本中的 173 位英雄、203 件装备、307 个强化和 8 个召唤师技能均已映射，缺失 ID 为 0；173 位英雄均有本地原画。当前完整目录另提供 103 个符文。1,430 个被引用图像全部可解码，图像约 8.1 MiB，含元数据与追溯清单的总资源约 10.6 MiB。样本没有实际符文 ID，因此符文目录完整性来自客户端静态表，不宣称已经过该历史样本验证。

当前已移除的装备 3097 保留官方 16.12.1 图标与对应历史版本说明；不会把它错误标成未知装备。

## 页面接口

先加载 `/game-assets/assets.js`，再 `await window.HextechAssets.ready()`。页面只访问本站的 `manifest.json` 与 `images/*.webp`，不依赖外部图片 CDN。

```js
await HextechAssets.ready();
const hero = HextechAssets.champion(222, '16.23');
// hero.name: 金克丝；hero.title: 暴走萝莉
const item = HextechAssets.item(3031, '15.24');
const augment = HextechAssets.augment(1205, '16.23');
const spell = HextechAssets.spell(4, '16.23');
const rune = HextechAssets.rune(8369, '16.23');
```

返回对象均有 `id/name/description/icon/sourceVersion/sourcePatch/iconSourceVersion/fallback/unknown`；英雄另有 `title/alias/splash`，强化另有 `rarity/rarityLabel`。`rarity` 是 `silver/gold/prism/event/unknown`。ID 未识别时保留 ID，使用本地 `unknown.svg`，不编造名称。`ready()` 失败会返回 `false`，查询函数仍能给出安全的占位图。

## 历史版本规则

- 游戏原始 patch 不改写。Data Dragon 各 patch 的中文英雄、装备、技能、符文元数据优先匹配；没有精确历史映射时按同 ID 使用当前展示资料，`fallback=true`。
- 图片经过统一压缩去重，使用当前客户端原图。`iconSourceVersion` 给出来源；历史 patch 与当前不同则 `iconFallback=true`。原画也属于当前展示素材，不宣称是历史客户端原画。
- 历史装备数值来自对应版本的说明文本；退回当前说明时接口会自动加“当前展示资料，不是该历史版本数值”提示。
- 任何 `@变量@` 或 `{{变量}}` 模板都替换为“〔动态数值〕”，不会猜测实际效果数值。
- 当前客户端 `cherry-augments.json` 含 600 个强化的中文名称、图标和品质，但全部 `summaryDescription` 为空，并无 `description/tooltip/desc` 字段。强化说明返回明确缺失提示。已检查独立说明、字符串及地图资源路径，未获得可核验文字；不会把斗魂竞技场的同名说明冒充海斗说明。
- 完整当前目录包含历史样本之外的英雄、装备、强化、技能与符文；未见过的历史 ID 仍能按当前同 ID 回退，不因 patch 不一致整体隐藏图片。

## 构建与验证

```powershell
python scripts/build-game-assets.py --samples samples/private/depth-20261126T063336Z-b1a12410
```

构建需要 Python 3 与 Pillow，以及已启动的当前用户英雄联盟客户端。脚本只读取同 Windows 用户、同会话进程的必要认证参数，并只请求本机静态素材与版本端点；凭据只在内存中使用。样本处理仅聚合资源 ID 和 patch，不输出或保存玩家信息。

- `coverage.json`：933 场样本的 19 个 patch、各类 ID 覆盖率、精确历史元数据覆盖及缺失清单。
- `sources.json`：原始官方静态路径或 Data Dragon URL、版本、源文件 SHA-256、压缩后 SHA-256 与图片尺寸。
- `manifest.json`：页面展示目录与历史覆盖。
- 图标限制 128×128，原画限制 960×540，WebP 去重；每个引用图像都经过 Pillow 解码验证。

资源版权归 Riot Games 及相关权利人所有。项目展示用途及法律说明见网站页脚。来源参考：[Riot Data Dragon 文档](https://developer.riotgames.com/docs/lol?from=20423&from_column=20423)、[Data Dragon 版本目录](https://ddragon.leagueoflegends.com/api/versions.json)、[CommunityDragon 静态资源路径文档](https://www.communitydragon.org/docs/assets)。本次优先使用客户端实际安装版本，CommunityDragon 相应路径访问失败时不以未知来源替代。
