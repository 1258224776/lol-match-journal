(() => {
  'use strict';
  const esc = GameUI.esc;
  const fmt = (value, decimals = 0) => typeof value === 'number' ? GameUI.fmt(value, decimals) : '—';
  const averageFormat = new Intl.NumberFormat('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  const groups = {
    games: {label:'场数榜', symbol:'↗', metrics:['games']},
    damage: {label:'伤害榜', symbol:'ϟ', metrics:['damage_total','damage_avg']},
    taken: {label:'承伤榜', symbol:'◆', metrics:['taken_total','taken_avg']},
    highlights: {label:'趣味榜', symbol:'★', metrics:['assists_peak','longest_game','champion_pool']},
    skins: {label:'皮肤榜', symbol:'✦', metrics:['skin_count','skin_value']}
  };
  const metrics = {
    games:         {title:'出战场数', unit:'场'},
    damage_total:  {title:'累计伤害', unit:'伤害'},
    damage_avg:    {title:'场均伤害', unit:'伤害', average:true},
    taken_total:   {title:'累计承伤', unit:'承伤'},
    taken_avg:     {title:'场均承伤', unit:'承伤', average:true},
    assists_peak:  {title:'助攻之王', measure:'单局最高助攻', unit:'助攻'},
    longest_game:  {title:'最长鏖战', measure:'单局最长时长', unit:'分:秒'},
    champion_pool: {title:'英雄万花筒', measure:'使用过的不同英雄', unit:'位英雄'},
    skin_count:    {title:'皮肤数量榜', measure:'已拥有皮肤', unit:'款'},
    skin_value:    {title:'皮肤价值榜', measure:'本站藏品分', unit:'分'}
  };

  function gameName(account) {
    const tag = account.tag_line ? '#' + account.tag_line : '';
    return (account.game_name || '游戏名待同步') + tag;
  }

  function score(value, metric) {
    if (metric === 'longest_game' && Number.isFinite(value)) {
      return Math.floor(value / 60) + ':' + String(Math.floor(value % 60)).padStart(2, '0');
    }
    if (metrics[metric].average) {
      if (!Number.isFinite(value)) return '—';
      const [whole, fraction] = averageFormat.format(value).split('.');
      return `<span class="rank-amount">${whole}<span class="rank-fraction">.${fraction}</span></span>`;
    }
    return fmt(value);
  }

  function myStanding(accounts, minimum, collectionBoard) {
    if (!accounts.length) {
      return '<div class="rank-own-card"><span>我的游戏账号</span><strong>尚未绑定</strong></div>';
    }
    function standing(account) {
      if (account.rank > 0) return '第 ' + fmt(account.rank) + ' 名';
      if (collectionBoard) {
        if (!account.collection) return '尚未同步藏品';
        if (account.collection.skin_count === 0 && account.collection.unknown_count > 0) return '藏品待识别';
        return '暂未上榜';
      }
      const missing = Math.max(0, minimum - account.samples);
      return missing ? '还差 ' + fmt(missing) + ' 场有效记录' : '暂未上榜';
    }
    const list = accounts.map(account => {
      const at=collectionBoard && account.collection?.observed_at;
      const observed=Date.parse(at);
      const lastSync=at && Number.isFinite(observed) ? `<br><small>最近采集 <time datetime="${esc(at)}">${esc(snapshotTime.format(observed))}</time></small>` : '';
      return `<li><span>${esc(gameName(account))} <small>${esc(account.platform_id)}</small>${lastSync}</span><b>${standing(account)}</b></li>`;
    }).join('');
    if (accounts.length > 1) {
      return `<details class="rank-own-card"><summary>我的游戏账号 <strong>${fmt(accounts.length)}</strong><span aria-hidden="true"> ▾</span></summary><ul>${list}</ul></details>`;
    }
    return `<div class="rank-own-card"><span>我的游戏账号</span><ul>${list}</ul></div>`;
  }

  function scoreRules(board) {
    const tiers=board.score_tiers.map(t=>`<li><span>${esc(t.label)}</span><b>${fmt(t.points)} 分</b></li>`).join('');
    const bonus=board.score_limited_bonus>0?`<p>带指定国服限定徽章的皮肤，每款额外加 ${fmt(board.score_limited_bonus)} 分，计一次。</p>`:'';
    const source=board.price_basis ? `<p>商城参考价取自${esc(board.price_basis)}${board.price_as_of?'（'+esc(String(board.price_as_of).slice(0,10))+'）':''}。</p>` : '';
    return `<details class="rank-score-rules"><summary>藏品分怎么算？</summary><p>${esc(board.score_basis)}</p><ul>${tiers}</ul>${bonus}${source}</details>`;
  }

  const snapshotDate = new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'numeric',day:'numeric'});
  const snapshotTime = new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  function rankRow(row, metric, priceUnit) {
    let subtitle = fmt(row.wins)+' 胜 / '+fmt(row.games)+' 场';
    let detail = fmt(row.samples)+'<small> 场</small>';
    if (metric === 'skin_count' || metric === 'skin_value') {
      const collection = row.collection;
      const unknown = collection.unknown_count > 0 ? ' · '+fmt(collection.unknown_count)+' 项待识别' : '';
      subtitle = metric === 'skin_value' ? fmt(collection.skin_count)+' 款永久皮肤' : '永久皮肤';
      subtitle += unknown;
      if (metric === 'skin_value' && collection.skin_count > 0) {
        subtitle += collection.priced_count > 0 && Number.isFinite(collection.market_value)
          ? `<br>商城参考 ${fmt(collection.market_value,2)} ${esc(priceUnit)} · ${fmt(collection.priced_count)} / ${fmt(collection.skin_count)} 款有标价`
          : '<br>暂无商城参考价';
      }
      const observed = Date.parse(collection.observed_at);
      detail = Number.isFinite(observed) ? '<small>'+esc(snapshotDate.format(observed))+'</small>' : '—';
    }
    return `<article class="member-rank-row${row.is_self?' is-me':''}${row.rank===1?' is-first':''}">
      <div class="rank-number num" aria-label="第 ${row.rank} 名"><span aria-hidden="true">${row.rank===1?'★':''}</span>${String(row.rank).padStart(2,'0')}</div>
      <div class="rank-player"><div><strong title="${esc(gameName(row))}">${esc(gameName(row))}</strong><small><b class="rank-platform">${esc(row.platform_id||'区服待同步')}</b>${row.is_self?'<b class="rank-you">我的账号</b>':''}${subtitle}</small></div></div>
      <div class="rank-value num">${score(row.value,metric)}<small>${esc(metrics[metric].unit)}</small></div>
      <div class="rank-samples num">${detail}</div>
    </article>`;
  }

  window.MemberRanks = {create({api,getUser,sessionGeneration,onLogin}) {
    let generation = 0, group = 'games', metric = 'games', period = 'all', patch = '', page = 1;
    const shell = () => '<section id="memberRanks" class="member-ranks"></section>';
    function invalidate() { generation++; }

    async function mount(el) {
      const token = ++generation, session = sessionGeneration();
      const current = () => token===generation && session===sessionGeneration() && el.isConnected;
      if (!getUser()) {
        el.setAttribute('aria-busy','false');
        el.innerHTML='<div class="member-empty"><h2>登录查看排行榜</h2><p>和朋友的游戏账号比一比场数、伤害和单局纪录。</p><button class="btn btn-lime">账号登录 ↗</button></div>';
        el.querySelector('button').onclick=onLogin;
        return;
      }
      const g=groups[group], m=metrics[metric], collectionBoard=group==='skins';
      el.className='member-ranks';
      el.dataset.rankMetric=metric;
      el.setAttribute('aria-busy','true');
      el.innerHTML=`<nav class="member-rank-categories" aria-label="排行榜类型">${Object.entries(groups).map(([key,v])=>`<button data-rank-category="${key}" class="${key===group?'active':''}" aria-pressed="${key===group}"><span>${v.label}</span><strong aria-hidden="true">${v.symbol}</strong></button>`).join('')}</nav>
        <div class="member-rank-content"><div class="member-rank-summary"></div>
        <div class="member-rank-controls"><div class="rank-kinds"${g.metrics.length===1?' hidden':''} role="group" aria-label="排名指标">${g.metrics.map(key => `<button data-rank-kind="${key}" class="${metric===key?'active':''}" aria-pressed="${key===metric}">${metrics[key].title}</button>`).join('')}</div>
        ${collectionBoard?'':`<label>时间范围<select data-rank-period><option value="all"${period==='all'?' selected':''}>全部时间</option><option value="30d"${period==='30d'?' selected':''}>近 30 天</option></select></label>
        <label>游戏版本<select data-rank-patch><option value="">全部版本</option></select></label>`}<button class="text-link" data-rank-refresh>刷新 ↻</button></div>
        <div class="rank-results" role="status"><p class="rank-loading">正在读取排行榜…</p></div></div>`;
      el.querySelectorAll('[data-rank-category]').forEach(b=>b.onclick=()=>{
        if (group===b.dataset.rankCategory) return;
        group=b.dataset.rankCategory; metric=groups[group].metrics[0]; page=1; mount(el);
      });
      el.querySelectorAll('[data-rank-kind]').forEach(b=>b.onclick=()=>{metric=b.dataset.rankKind;page=1;mount(el)});
      if (!collectionBoard) {
        el.querySelector('[data-rank-period]').onchange=e=>{period=e.target.value;page=1;mount(el)};
        el.querySelector('[data-rank-patch]').onchange=e=>{patch=e.target.value;page=1;mount(el)};
      }
      el.querySelector('[data-rank-refresh]').onclick=()=>mount(el);
      const body=el.querySelector('.rank-results');
      try {
        const q=new URLSearchParams({metric,period:collectionBoard?'all':period,page:String(page)});
        if (patch && !collectionBoard) q.set('patch',patch);
        const r=await api('member-rankings?'+q);
        if (!current()) return;
        if (!Array.isArray(r.items)||!Array.isArray(r.patches)||!Array.isArray(r.my_accounts)||r.metric!==metric) {
          throw Error('排行榜数据尚未就绪，请刷新重试。');
        }
        const pages=Math.max(1,Math.ceil(r.total/r.page_size));
        if (page>pages) { page=pages; await mount(el); return; }
        if (!collectionBoard) {
          const choices=el.querySelector('[data-rank-patch]'), patches=[...new Set([...r.patches,...(patch?[patch]:[])])];
          choices.innerHTML='<option value="">全部版本</option>'+patches.map(p=>`<option value="${esc(p)}"${p===patch?' selected':''}>${esc(window.PatchLabels?.name(p)||p)}</option>`).join('');
        }
        const measure=m.measure||m.title;
        const scope=collectionBoard?'最近一次藏品同步':(period==='30d'?'近 30 天':'全部时间')+(patch?' · '+esc(window.PatchLabels?.name(patch)||patch):'')+(r.minimum_games>1?' · 至少 '+fmt(r.minimum_games)+' 场有效记录':'');
        if (metric==='skin_value' && (!r.score_basis || !Array.isArray(r.score_tiers) || !r.score_tiers.length)) throw Error('皮肤评分资料尚未就绪，请稍后刷新。');
        const basis=metric==='skin_value'?'<p>按永久皮肤的品质累计本站藏品分</p>':'';
        let emptyTitle=r.participants?'本榜暂无达标账号':'当前范围还没有海斗战绩';
        let emptyText=r.participants?'可以切换榜单或扩大时间范围。':'同步战绩，或切换版本和时间范围。';
        if (collectionBoard) {
          emptyTitle=r.participants?'暂无可排名的藏品':'还没有游戏账号同步藏品';
          emptyText=r.participants?'已同步的藏品类别尚待识别。':'在 LOL 客户端登录后同步藏品，即可按游戏账号上榜。';
        }
        const emptyAction=`<button class="btn btn-lime" data-action="sync">${collectionBoard?'同步藏品':'同步战绩'} ↗</button>`;
        el.querySelector('.member-rank-summary').innerHTML=`<span class="rank-splash" aria-hidden="true"></span><div class="rank-metric"><h2>${m.title}</h2><p><b>${fmt(r.total)} 个游戏账号上榜</b> · ${scope}</p>${basis}</div>${myStanding(r.my_accounts,r.minimum_games,collectionBoard)}`;
        body.innerHTML=`${metric==='skin_value'?scoreRules(r):''}${r.items.length?`<div class="member-rank-list"><header><span>名次</span><span>游戏账号 / 区服</span><span>${measure}${m.average?' <span title="由高到低" aria-label="由高到低">↓</span>':''}</span><span>${collectionBoard?'藏品更新':'有效场数'}</span></header>${r.items.map(row=>rankRow(row,metric,r.price_unit)).join('')}</div>`:
          `<div class="rank-empty-callout"><h3>${emptyTitle}</h3><p>${emptyText}</p>${emptyAction}</div>`}
          <div class="member-rank-bottom"><span>每个绑定游戏账号独立排名 · 同分并列</span><div><button class="btn" data-rank-prev${page<=1?' disabled':''} aria-label="上一页">←</button><span class="num">${page} / ${pages}</span><button class="btn" data-rank-next${page>=pages?' disabled':''} aria-label="下一页">→</button></div></div>`;
        body.querySelector('[data-rank-prev]').onclick=()=>{page--;mount(el)};
        body.querySelector('[data-rank-next]').onclick=()=>{page++;mount(el)};
      } catch(e) {
        if (!current()) return;
        body.innerHTML=`<div class="member-empty"><h3>排行榜暂时无法读取</h3><p>${esc(e.message)}</p><button class="btn btn-lime" data-rank-retry>重新读取 →</button></div>`;
        body.querySelector('[data-rank-retry]').onclick=()=>mount(el);
      } finally {
        if (current()) el.setAttribute('aria-busy','false');
      }
    }
    return {shell,mount,invalidate};
  }};
})();
