(() => {
  const notice = document.createElement('template');
  notice.innerHTML = `
    <details class="user-notice">
      <summary>用户须知</summary>
      <p><b>账号与同步</b>　账号由站长提供。同步时请在 Windows 登录 LOL 并回到大厅，首次同步需确认绑定。同步器读取客户端可查的战绩、好友标识与昵称，以及已拥有的英雄与皮肤编号，完成后退出。</p>
      <p><b>伙伴记录</b>　伙伴榜按共同对局统计。好友连续两次完整同步缺席后记为历史好友。「最有缘的陌生人」只在点击时查找至少同队两次、没有已知好友关系的玩家，可能包括首次同步前删掉的好友。</p>
      <p><b>分数与胜率</b>　个人六维比较同局十人，伙伴贡献比较同队五人。胜率分版本、规则和样本范围展示。英雄评级、装备胜率分别统计，空白项以「—」表示。</p>
      <p><b>排行榜</b>　每个绑定的游戏账号单独排名，同一账号的同一局只计一次。统计已收录且时长至少 4 分钟的海斗对局，排除明确未正常结束的记录。缺失指标跳过，场均榜需 5 场有效记录，同分并列。游戏名、标签、区服和成绩仅向已登录成员展示。</p>
      <p><b>问题反馈</b>　程序故障提交到 GitHub Issues，资料纠错与优化建议在网站提交。站内反馈会保存反馈内容、提交者昵称和处理状态，并邮件通知站长；无需填写邮箱。请勿提交密码、授权码或客户端凭据。</p>
      <p><b>版本与署名</b>　海斗资料及公告见<a href="https://101.qq.com/" target="_blank" rel="noopener noreferrer">腾讯英雄联盟资料站</a>。英雄与道具素材取自 Data Dragon 和 CommunityDragon。历史对局可能使用现行素材，强化数值以对应版本游戏内效果为准。</p>
      <p>社区整体榜与英雄细分采用 <a href="https://github.com/czgreat/aramhex-data" target="_blank" rel="noopener noreferrer">czgreat / AramHex</a> 国服常规样本，整体榜按各英雄获胜人次之和除以持有人次之和计算，不平均英雄胜率；属于采集样本而非全服全量。公开整体榜采用腾讯公开统计，两者独立展示。社区数据采用 <a href="https://creativecommons.org/licenses/by-nc/4.0/" target="_blank" rel="noopener noreferrer">CC BY-NC 4.0</a> 许可。海斗数据为独立非商业项目，与 Riot Games 无隶属关系，未获其认可或赞助。游戏名称、美术与商标归相应权利人所有。<a href="https://www.riotgames.com/en/legal" target="_blank" rel="noopener noreferrer">Riot Games 使用条款</a></p>
    </details>`;
  document.querySelectorAll('[data-user-notice]').forEach(slot => {
    slot.replaceChildren(notice.content.cloneNode(true));
  });
})();
