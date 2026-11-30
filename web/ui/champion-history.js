/* Account-scoped champion ranking and a same-window, paginated history page. */
(() => {
  'use strict';
  const U=GameUI, {esc,fmt}=U;
  let generation=0;
  const ranking=profile=>Array.isArray(profile?.champions)?profile.champions:[];
  const minimumDecided = 6;
  const orderKey = 'haidou.champions.sort';
  let order = 'games';
  try { if (sessionStorage.getItem(orderKey) === 'winrate') order = 'winrate'; } catch {}
  function rankedChampions(profile) {
    const list = ranking(profile);
    if (order === 'games') return list;
    return list.filter(c => c.decided_games >= minimumDecided).sort((a,b) =>
      b.wins * a.decided_games - a.wins * b.decided_games ||
      b.decided_games - a.decided_games || a.champion_id - b.champion_id);
  }
  const href=id=>'#/champions/'+id;
  const portrait=(id,patch)=>{const hero=U.asset('champion',id,patch);return `<img src="${esc(U.local(hero.icon))}" alt="" loading="lazy">`;};
  function rankEntry(c,i,patch,wide=false){
    const hero=U.asset('champion',c.champion_id,patch);
    const winrate = order === 'winrate';
    const record = winrate ? `<small class="champion-rank-record">${fmt(c.wins)} 胜 · ${fmt(c.decided_games - c.wins)} 负</small>` : '';
    const value = winrate ? `${fmt(100*c.wins/c.decided_games,1)}<small>%</small>` : `${fmt(c.games)}<small> 场</small>`;
    return `<a class="champion-rank-entry${wide?' champion-rank-wide':''}" data-champion-history="${esc(c.champion_id)}" href="${href(c.champion_id)}"><span class="champion-rank-number num">${String(i+1).padStart(2,'0')}</span>${portrait(c.champion_id,patch)}<span class="champion-rank-name">${esc(hero.name)}${record}</span><strong class="num">${value}</strong></a>`;
  }
  function rankContents(profile,patch,wide,{loading=false,error=''}={}) {
    const list = rankedChampions(profile), winrate = order === 'winrate';
    const title = wide ? (winrate?'我的英雄胜率榜':'你玩过的英雄') : (winrate?'英雄胜率':'常用英雄');
    const count = wide ? `${fmt(list.length)} 位` : `TOP ${Math.min(8,list.length)}`;
    const badge = list.length ? `<span class="champion-rank-stamp">${count}</span>` : '';
    const scope = esc(PatchLabels.name(patch))+' · '+(winrate?`至少 ${minimumDecided} 场有胜负的对局`:'按出场次数排序');
    const toggle = `<div class="champion-sort" role="group" aria-label="个人英雄排名方式">${[['games','场数榜'],['winrate','胜率榜']].map(([key,label]) =>
      `<button type="button" data-champion-order="${key}" aria-pressed="${key===order}"><span>${label}</span></button>`).join('')}</div>`;
    let rows;
    if (loading) rows = '<p class="champion-rank-empty">正在统计…</p>';
    else if (error) rows = '<p class="champion-rank-empty">统计暂时未能读取。<button class="text-link" data-action="refresh">重试 ↻</button></p>';
    else if (list.length) rows = (wide?list:list.slice(0,8)).map((c,i)=>rankEntry(c,i,patch,wide)).join('');
    else rows = `<p class="champion-rank-empty">${winrate?`还没有英雄在此范围内打满 ${minimumDecided} 场有胜负的对局。`:'这个范围还没有英雄战绩。'}</p>`;
    const footer = wide || loading || error || !list.length ? '' : `<a class="champion-rank-all" data-champion-history="0" href="${href(0)}">全部 ${list.length} 位${winrate?'上榜英雄':'英雄'} <span aria-hidden="true">→</span></a>`;
    return `<header><div><span class="eyebrow">YOUR CHAMPIONS</span><h2>${title}${badge}</h2><small>${scope}</small></div>${toggle}</header><div class="${wide?'champion-all-grid':'champion-ranking'}">${rows}</div>${footer}`;
  }
  function sidebar(profile,patch,status) {
    return `<aside class="champion-sidebar panel" data-personal-champions aria-label="个人英雄排行榜">${rankContents(profile,patch,false,status)}</aside>`;
  }
  function changeOrder(button, profile, patch, status) {
    const board = button.closest('[data-personal-champions]');
    const next = button.dataset.championOrder;
    if (!board || next === order || !['games','winrate'].includes(next)) return;
    order = next;
    try { sessionStorage.setItem(orderKey,order); } catch {}
    board.innerHTML = rankContents(profile,patch,board.classList.contains('champion-all'),status);
    board.querySelector('[aria-pressed="true"]').focus({preventScroll:true});
  }
  function invalidate(){generation++;}
  async function mount(root,{api,profile,account,patch,championId=0,onUnauthorized}){
    const run=++generation;
    const current=()=>run===generation&&root.isConnected;
    root.innerHTML='<div class="panel loading-state">正在读取英雄资料…</div>';
    await Promise.resolve(window.HextechAssets?.ready()).catch(()=>false);
    if(!current())return;
    const list=ranking(profile), selected=list.find(c=>Number(c.champion_id)===championId);
    const hero=U.asset('champion',championId,patch);
    const back='<a class="champion-back" href="#/dashboard" data-champion-back>← 返回个人看板</a>';
    if(!championId){
      root.innerHTML=`${back}<section class="panel champion-all" data-personal-champions aria-label="完整个人英雄排行榜">${rankContents(profile,patch,true)}</section>`;
      return;
    }
    const decided=Number(selected?.decided_games),winRate=decided>0?fmt(selected.wins/decided*100,1)+'%':'—';
    root.innerHTML=`${back}<section class="champion-history-cover"><img class="champion-history-art" src="${esc(U.local(hero.splash))}" alt="${esc(hero.name)}原画"><div class="champion-history-title"><span class="eyebrow">YOUR CHAMPION / ${esc(PatchLabels.name(patch))}</span><h2>${esc(hero.name)}</h2><p>${esc(account.game_name||'当前账号')}${account.tag_line?'#'+esc(account.tag_line):''}</p><div class="champion-history-stats"><span><strong class="num">${fmt(selected?.games??0)}</strong> 场</span><span><strong class="num">${winRate}</strong> 胜率</span></div></div></section><section class="panel champion-games"><header class="champion-games-head"><h2>英雄战绩</h2><label>切换英雄 <select aria-label="切换战绩英雄" data-champion-select>${!selected?`<option value="${championId}">${esc(hero.name)} · 0 场</option>`:''}${list.map(c=>`<option value="${esc(c.champion_id)}"${Number(c.champion_id)===championId?' selected':''}>${esc(U.asset('champion',c.champion_id,patch).name)} · ${fmt(c.games)} 场</option>`).join('')}</select></label><a data-champion-history="0" href="${href(0)}">全部英雄 ↗</a></header><div data-champion-games></div><div class="champion-history-more" data-champion-more></div></section>`;
    let items=[],cursor='',busy=false,error='',finished=false;
    const snapshotKey='haidou.champion-history.'+JSON.stringify([account.id,patch,championId]);
    let restore=null;
    try{restore=JSON.parse(sessionStorage.getItem(snapshotKey)||'null');sessionStorage.removeItem(snapshotKey);if(!restore||Date.now()-restore.at>3600000)restore=null;}catch{}
    const date=v=>v&&!Number.isNaN(Date.parse(v))?new Date(v).toLocaleString('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):'—';
    function row(m){
      const payload=m.payload||m, result=m.is_win===true?'胜利':m.is_win===false?'失败':'待结算';
      const url='/match.html?'+new URLSearchParams({id:m.game_id,account_id:account.id});
      return `<article class="champion-game-row"><a class="champion-game-open" data-record-link href="${esc(url)}"><span class="champion-game-result${m.is_win===true?' is-win':m.is_win===false?' is-loss':''}">${result}</span><span>${portrait(m.champion_id,m.patch)}</span><span class="champion-game-time">${date(m.game_created_at)}<small>${esc(PatchLabels.name(m.patch))} · ${U.seconds(m.duration_seconds)}</small></span><strong class="champion-game-kda num">${fmt(m.kills)} <i>/</i> ${fmt(m.deaths)} <i>/</i> ${fmt(m.assists)}</strong><span class="champion-game-arrow" aria-label="查看完整结算">→</span></a><div class="champion-game-build">${U.itemRow(m.items??payload.items,m.patch)}${U.augmentRow(payload.augments,m.patch)}</div></article>`;
    }
    function paint(){
      if(!current())return;
      root.querySelector('[data-champion-games]').innerHTML=items.map(row).join('')||(!busy&&!error?'<p class="champion-rank-empty">当前版本范围没有这位英雄的对局</p>':'');
      root.querySelector('[data-champion-more]').innerHTML=`<span role="status">${busy?'正在读取…':`已加载 ${items.length} / ${fmt(selected?.games??0)} 场`}</span>${error?`<p role="alert">${esc(error)}</p>`:''}${!finished?`<button class="btn btn-lime small" data-champion-load${busy?' disabled':''}>${busy?'加载中…':error?'重试读取 ↻':'加载更多 ↓'}</button>`:'<span>全部已加载 ✓</span>'}`;
    }
    async function more(){
      if(!current()||busy||finished)return;
      busy=true;error='';paint();
      const q=new URLSearchParams({account_id:account.id,queue_id:'2400',champion_id:String(championId),limit:'50'});
      if(patch!=='all')q.set('patch',patch);
      if(cursor)q.set('cursor',cursor);
      try{
        const data=await api('matches?'+q,{auth:false});
        if(!current())return;
        const seen=new Set(items.map(m=>m.game_id));
        items.push(...(Array.isArray(data.items)?data.items:[]).filter(m=>Number(m.champion_id)===championId&&!seen.has(m.game_id)));
        const next=data.next_cursor||'';
        if(next&&next===cursor)throw new Error('后续战绩暂时无法读取，请重试。');
        cursor=next;finished=!cursor;
      }catch(e){if(!current())return;if(e.status===401){onUnauthorized();return;}error=e.message;}
      finally{if(current()){busy=false;paint();}}
    }
    root.onclick=e=>{if(e.target.closest('[data-champion-load]'))more();if(e.target.closest('a[data-record-link]')){try{sessionStorage.setItem(snapshotKey,JSON.stringify({at:Date.now(),count:items.length,scroll:scrollY}));}catch{}}};
    root.onchange=e=>{if(e.target.matches('[data-champion-select]'))location.hash=href(e.target.value);};
    (async()=>{await more();if(!restore)return;const count=Math.min(1000,Number(restore.count)||0);while(current()&&!error&&!finished&&items.length<count)await more();if(current())requestAnimationFrame(()=>{if(current())scrollTo(0,Math.max(0,Number(restore.scroll)||0));});})();
  }
  window.ChampionHistory={sidebar,mount,invalidate,changeOrder};
})();
