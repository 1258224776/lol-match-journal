# 海斗数据 · 交互视觉预览

直接用浏览器打开 `hextech-data.html`。单文件约2.6MB，已内嵌字体、图片、ECharts、样式、交互脚本及第三方许可证；不需要安装Node、联网加载CDN或启动后端。

这是根据用户提交的 [视觉规范](../../docs/frontend-preview-spec.md) 制作的本地交互原型。所有账号、战绩、胜率、强化机制文案、攻略和任务回执均为演示数据，不代表真实玩家、游戏当前数值或已完成云端同步。

可预览的操作：

- 四页切换：个人看板、海克斯胜率榜、AI攻略库、账号设置。
- 看板：账号/版本切换、版本雷达对比、胜负筛选、展开10人结算、加载更多。
- 榜单：英雄、品质、样本量筛选，胜率/选取率/伤害排序。
- 攻略：关键词搜索、版本/T0筛选、BV格式检查、模拟提炼进度与阅读弹窗。
- 同步：四步状态演示、防串号拦截、取消与确认演示。下载/绑定/解绑入口提供明确的预览说明，不执行真实操作。
- 适配桌面和平板，手机使用底部导航；支持键盘焦点、Escape关闭弹窗和减少动画设置。

维护源文件：`index.template.html`、`preview.css`、`preview.js`、`sections.css`、`sections.js`、`assets/`。更新后运行 `python scripts/build-preview.py` 重新生成单文件。原有生产网页与云端服务不使用此文件。

素材来源见 `brand-spec.md` 和 `assets/sources.json`。Riot素材来自官方Data Dragon，归原权利人所有；字体Barlow遵循SIL OFL，ECharts遵循Apache-2.0。原型不宣称获得Riot或腾讯认可。
