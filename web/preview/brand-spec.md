# HEXTECH DATA 本地预览素材与视觉约定

本目录服务于用户提供的“美漫赛璐璐 × 街头涂鸦硬核街机”前端方案，供朋友间使用的战绩资料库进行本地视觉评审。预览中的战绩、排名和分析结果为演示数据，应在页面明确标注；不代表真实玩家表现或正式产品功能已上线。

## 视觉方向

- 基础画布：`#F2F2EC`，卡片：`#FFFFFF`，次级槽位：`#E8E8E0`。
- 墨线与硬阴影：`#111111`；主要描边2px，框架分隔3px；阴影4px 4px 0，无模糊。
- 主CTA酸橙绿：`#CCFF00`；胜利/当前版本青蓝：`#00C2FF`；失败/拦截洋红：`#FF2A55`。
- 旧攻略警示：黄黑 `#FACC15` / `#111111` 斜纹。
- 强化品质：棱彩 `#A855F7`、黄金 `#F59E0B`、白银 `#94A3B8`；六边形框与方形装备框区分。
- 锐利直角、45度切角、轻量半调网点；不使用大圆角、柔光阴影或装饰性渐变。
- 数字/英文使用 Barlow Condensed Bold / ExtraBold Italic，开启 tabular-nums；中文优先系统中文黑体。
- HEXTECH DATA / 海斗数据使用原创文字品牌标识，不能冒充 Riot、LOL 或 2XKO 的官方品牌。

## 已保存素材

所有图片均来自 Riot 官方 Data Dragon。英雄头像与装备图标固定版本 `16.23.1`，避免运行时依赖网络。`assets/manifest.json` 提供单文件打包映射，`assets/sources.json` 保存每个文件的完整来源和下载大小。

| 素材 | 本地文件 | 官方来源 |
| --- | --- | --- |
| 10个英雄头像 | `assets/{Jinx,Ahri,Ekko,Sett,Yasuo,Vi,Lucian,Lux,Zed,Leona}.png` | `https://ddragon.leagueoflegends.com/cdn/16.23.1/img/champion/{name}.png` |
| 12个装备图标 | `assets/item{id}.png` | `https://ddragon.leagueoflegends.com/cdn/16.23.1/img/item/{id}.png` |
| 金克丝默认原画 | `assets/hero.jpg` | `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/Jinx_0.jpg` |
| Barlow Condensed Bold | `assets/barlow-bold.ttf` | `https://raw.githubusercontent.com/google/fonts/main/ofl/barlowcondensed/BarlowCondensed-Bold.ttf` |
| Barlow Condensed ExtraBold Italic | `assets/barlow-italic.ttf` | `https://raw.githubusercontent.com/google/fonts/main/ofl/barlowcondensed/BarlowCondensed-ExtraBoldItalic.ttf` |
| 字体许可 | `assets/OFL.txt` | Google Fonts 官方仓库同目录 SIL Open Font License |

装备 ID：3031、3006、3085、3072、3094、6676、3089、3020、3157、3137、3153、3078。所有请求成功，无替换素材。

游戏美术与商标的权利属于 Riot Games 及对应权利人。本地预览不表示得到官方认可。公开发布前需按 Riot [Legal Jibber Jabber](https://www.riotgames.com/en/legal) 及相关产品规则核对展示方式；不要在界面宣称“官方认证”或已获得接口授权。字体分发应保留 OFL 许可文件；打包时可将许可作为 HTML 注释一并嵌入。
