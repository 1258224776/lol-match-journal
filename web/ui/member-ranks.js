(() => {
 'use strict';
 const esc=GameUI.esc,fmt=(n,d=0)=>typeof n==='number'?GameUI.fmt(n,d):'—';
 const definitions={games:{title:'场数',en:'PLAY TOGETHER',unit:'场',color:'lime'},damage:{title:'伤害',en:'MAKE AN IMPACT',unit:'伤害',color:'red'},taken:{title:'承伤',en:'HOLD THE LINE',unit:'承伤',color:'cyan'}};
 window.MemberRanks={create({api,getUser,sessionGeneration,onLogin}){
  let generation=0,target=null,category='games',kind='total',period='all',patch='',page=1;
  const shell=()=>'<section id="memberRanks" class="member-ranks"></section>';
  function invalidate(){generation++;target=null;}
  async function mount(el){
   target=el;const token=++generation,session=sessionGeneration(),current=()=>token===generation&&session===sessionGeneration()&&el.isConnected;
   if(!getUser()){el.innerHTML='<div class="member-empty"><span class="num">FRIENDS / LEAGUE</span><h2>这里，都是一起玩的朋友。</h2><p>登录后查看本站成员的场数、伤害和承伤排行。</p><button class="btn btn-lime">登录查看 ↗</button></div>';el.querySelector('button').onclick=onLogin;return;}
   const d=definitions[category],metric=category==='games'?'games':category+'_'+kind;
   el.className='member-ranks rank-'+d.color;el.setAttribute('aria-busy','true');
   el.innerHTML=`<nav class="member-rank-categories" aria-label="排行榜类型">${Object.entries(definitions).map(([key,v],i)=>`<button data-rank-category="${key}" class="${key===category?'active':''}" aria-pressed="${key===category}"><b class="num">0${i+1}</b><span>${v.title}榜<small>${v.en}</small></span><strong aria-hidden="true">${['↗','ϟ','◆'][i]}</strong></button>`).join('')}</nav><div class="member-rank-controls"><div class="rank-kinds"${category==='games'?' hidden':''}>${[['total','累计'],['avg','场均']].map(([k,n])=>`<button data-rank-kind="${k}" class="${kind===k?'active':''}" aria-pressed="${kind===k}">${n}${d.title}</button>`).join('')}</div><label>时间范围<select data-rank-period><option value="all"${period==='all'?' selected':''}>全部时间</option><option value="30d"${period==='30d'?' selected':''}>近 30 天</option></select></label><label>游戏版本<select data-rank-patch><option value="">全部版本</option></select></label><button class="text-link" data-rank-refresh>刷新 ↻</button></div><div class="member-rank-content" role="status">正在排出真实名次…</div>`;
   el.querySelectorAll('[data-rank-category]').forEach(b=>b.onclick=()=>{category=b.dataset.rankCategory;page=1;mount(el)});
   el.querySelectorAll('[data-rank-kind]').forEach(b=>b.onclick=()=>{kind=b.dataset.rankKind;page=1;mount(el)});
   el.querySelector('[data-rank-period]').onchange=e=>{period=e.target.value;page=1;mount(el)};
   el.querySelector('[data-rank-patch]').onchange=e=>{patch=e.target.value;page=1;mount(el)};
   el.querySelector('[data-rank-refresh]').onclick=()=>mount(el);
   const body=el.querySelector('.member-rank-content');
   try{
    const q=new URLSearchParams({metric,period,page:String(page)});if(patch)q.set('patch',patch);
    const r=await api('member-rankings?'+q);if(!current())return;
    if(!Array.isArray(r.items)||!Array.isArray(r.patches)||r.metric!==metric)throw Error('排行榜返回格式不正确，请稍后重试。');
    const choices=el.querySelector('[data-rank-patch]'),patches=[...new Set([...r.patches,...(patch?[patch]:[])])];
    choices.innerHTML='<option value="">全部版本</option>'+patches.map(p=>`<option value="${esc(p)}"${p===patch?' selected':''}>${esc(window.PatchLabels?.name(p)||p)}</option>`).join('');
    const mine=r.mine,missing=Math.max(0,r.minimum_games-(mine?.samples||0)),average=category!=='games'&&kind==='avg';
    const measure=category==='games'?'已记录场数':(average?'场均':'累计')+d.title;
    const own=mine?.rank?`<b class="num">#${fmt(mine.rank)}</b><span>我的${d.title}排名</span>`:`<b class="num">${fmt(mine?.samples||0)}<small> / ${r.minimum_games}</small></b><span>${missing?'再记录 '+missing+' 场即可入榜':'等待我的首场战绩'}</span>`;
    body.innerHTML=`<div class="member-rank-summary"><div><span class="eyebrow">FRIENDS ON THE BOARD</span><h2>${r.total===0?'下一位，上榜的是你。':r.total===1?'第一位，已就位。':'一起开黑，各有高光。'}</h2><p><b>${fmt(r.total)}</b> 位成员入榜${average?' · 至少 5 场有效数据':''} · ${period==='30d'?'近 30 天':'全部时间'}${patch?' · '+esc(window.PatchLabels?.name(patch)||patch):''}</p></div><div class="rank-own-card">${own}</div></div>${r.items.length?`<div class="member-rank-list"><header><span>名次 / RANK</span><span>本站玩家 / PLAYER</span><span>${measure}</span><span>有效场次</span></header>${r.items.map(row=>`<article class="member-rank-row${row.is_self?' is-me':''}${row.rank===1?' is-first':''}"><div class="rank-number num"><span>${row.rank===1?'★':''}</span>${String(row.rank).padStart(2,'0')}</div><div class="rank-player">${MemberUI.avatar(row)}<div><strong title="${esc(row.nickname)}">${esc(row.nickname)}</strong><small>${row.is_self?'<b class="rank-you">我</b>':''}${fmt(row.wins)} 胜 / ${fmt(row.games)} 场</small></div></div><div class="rank-value num">${fmt(row.value,average?1:0)}<small>${d.unit}</small></div><div class="rank-samples num">${fmt(row.samples)}<small> 场</small></div></article>`).join('')}</div>`:`<div class="rank-empty-callout"><span class="num" aria-hidden="true">READY?</span><h3>${r.participants?'再打几场，就能上榜。':'还没有成员同步战绩。'}</h3><p>${r.participants?'也可以切换累计榜，查看已经积累的成绩。':'登录 LOL 客户端，在网页同步一次战绩。'}</p><button class="btn btn-lime" data-action="sync">同步我的战绩 ↗</button></div>`}<div class="member-rank-bottom"><span>${r.total>0&&r.total<3?'现在人少，先把自己的记录留下。':'同分并列 · 仅统计本站成员绑定账号'}</span><div><button class="btn" data-rank-prev${page<=1?' disabled':''} aria-label="上一页">←</button><span class="num">${page} / ${Math.max(1,Math.ceil(r.total/r.page_size))}</span><button class="btn" data-rank-next${page*r.page_size>=r.total?' disabled':''} aria-label="下一页">→</button></div></div>`;
    body.querySelector('[data-rank-prev]').onclick=()=>{page--;mount(el)};body.querySelector('[data-rank-next]').onclick=()=>{page++;mount(el)};
   }catch(e){if(current())body.innerHTML=`<div class="member-empty"><h3>排行榜暂时无法读取</h3><p>${esc(e.message)}</p><button class="btn btn-lime" data-rank-retry>重新读取 →</button></div>`;body.querySelector('[data-rank-retry]')?.addEventListener('click',()=>mount(el));}
   finally{if(current())el.setAttribute('aria-busy','false')}
  }
  return {shell,mount,invalidate};
 }};
})();
