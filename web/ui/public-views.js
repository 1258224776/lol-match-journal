/* Public game reference views for versioned snapshots. */
(() => {
  'use strict';
  const U=window.GameUI, esc=U.esc, fmt=U.fmt;
  const state={section:'leaderboard',tab:'overall',hero:'14',patch:'latest',notePatch:'',noteMajor:'',rarity:'all',search:'',sort:'win_rate',min:'100'};
  let generation=0, requestedHero=0;
  const patchName=p=>window.PatchLabels?.name(p)||p;
  const majorName=p=>window.PatchLabels?.major(p)||p;
  const atlasTabs=['heroes','items','notices'];
  const arr=v=>Array.isArray(v)?v:[];
  const rate=v=>typeof v==='number'&&Number.isFinite(v)?fmt(v,2)+'%':'—';
  const patchSort=(a,b)=>{const x=a.split('.').map(Number),y=b.split('.').map(Number);return y[0]-x[0]||y[1]-x[1];};
  const option=(v,n,current)=>`<option value="${esc(v)}"${String(v)===String(current)?' selected':''}>${esc(n)}</option>`;
  function link(url,label){try{const u=new URL(url);if(u.protocol==='https:'&&['lol.qq.com','101.qq.com','mlol.qt.qq.com','game.gtimg.cn','github.com','creativecommons.org'].includes(u.hostname))return `<a href="${esc(u.href)}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>`;}catch{}return '';}
  const shell=()=>'<section class="public-lab" id="publicLab" aria-busy="true"><div class="public-loading"><span class="num">LOADING /</span> 正在读取游戏资料…</div></section>';
  const title=(b,kind,id)=>b.catalogue?.[kind]?.[id]?.name||U.asset(kind==='augments'?'augment':kind==='champions'?'champion':'item',id,b.game_patch).name;
  const rarity=(b,id)=>{const raw=b.catalogue?.augments?.[id]?.tier;const value=({kSilver:'silver',kGold:'gold',kPrismatic:'prism',prismatic:'prism'})[raw]||raw||U.asset('augment',id,b.game_patch).rarity;return ['silver','gold','prism'].includes(value)?value:'unknown';};
  const tierName=v=>({silver:'白银',gold:'黄金',prism:'棱彩'}[v]||'未知品质');
  const heroName=(b,id)=>title(b,'champions',id);
  function heroSelect(b){return Object.values(b.catalogue.champions||{}).sort((a,b)=>a.name.localeCompare(b.name,'zh-CN')).map(h=>option(h.id,h.name,state.hero)).join('');}
  const beijingTime=value=>new Date(value).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false,dateStyle:'short',timeStyle:'short'});
  function statsPeriod(stats,community){
    const parts=[];
    if(community){
      parts.push(`国服${stats.regions?.length?' '+stats.regions.length+' 个大区':'样本'}`);
      if(stats.ruleset)parts.push(stats.ruleset==='normal'?'常规规则':stats.ruleset);
      if(stats.window_start&&stats.window_end)parts.push(`北京时间 ${beijingTime(stats.window_start)} 至 ${beijingTime(stats.window_end)}`);
      else if(stats.snapshot_at)parts.push('截至 '+beijingTime(stats.snapshot_at)+'（北京时间）');
      else if(stats.stat_date)parts.push('统计日期 '+stats.stat_date);
    }else if(stats.stat_date)parts.push('统计日期 '+stats.stat_date);
    if(stats.game_patch)parts.push(`版本 ${patchName(stats.game_patch)}${stats.patch_inferred?'（按日期推定）':''}`);
    return parts.length?`<div class="public-period">${parts.map(esc).join(' · ')}</div>`:'';
  }
  function augmentCell(b,id,expanded=false){
    const effect=esc(U.description(b.catalogue.augments?.[id]));
    return `<div class="public-augment">${U.tile('augment',id,b.game_patch)}<div><strong>${esc(title(b,'augments',id))}</strong><small>${esc(tierName(rarity(b,id)))} · #${esc(id)}</small>${expanded?`<p>${effect}</p>`:`<details><summary>强化效果</summary><p>${effect}</p></details>`}</div></div>`;
  }
  function controls(b,idx){
    const patches=[...new Set([idx.current,...idx.history].map(x=>x.game_patch).filter(Boolean))].sort(patchSort);
    const hero=state.tab==='hero'||state.tab==='builds';
    return `<div class="public-controls"><label>统计快照<select data-public="patch">${option('latest','最新已保存 · '+(patchName(idx.current.game_patch)||'版本未确认'),state.patch)}${patches.map(p=>option(p,patchName(p)+' 版本',state.patch)).join('')}</select></label>${hero?`<label>选择英雄<select data-public="hero">${heroSelect(b)}</select></label>`:''}${['overall','hero'].includes(state.tab)?`<label>品质<select data-public="rarity">${[['all','全部品质'],['silver','白银'],['gold','黄金'],['prism','棱彩']].map(([v,n])=>option(v,n,state.rarity)).join('')}</select></label><label class="public-search">查找强化<input data-public="search" type="search" placeholder="海克斯名称 / ID" value="${esc(state.search)}"></label>`:''}${['overall','hero'].includes(state.tab)?`<label>排序<select data-public="sort">${[['win_rate','胜率从高到低'],['pick_rate','选取率从高到低'],['id','强化编号']].filter(([v])=>!(state.tab==='hero'&&v==='pick_rate')).map(([v,n])=>option(v,n,state.sort)).join('')}</select></label>`:''}${state.tab==='hero'?`<label>最少样本<select data-public="min">${[1,30,100,1000,10000].map(n=>option(n,n+' 次持有',state.min)).join('')}</select></label>`:''}</div>`;
  }
  function matches(b,row){const id=row.id,q=state.search.trim().toLowerCase();return !window.MayhemEras?.isRuleSlot?.(id,b.game_patch)&&(state.rarity==='all'||rarity(b,id)===state.rarity)&&(!q||(title(b,'augments',id)+' '+id).toLowerCase().includes(q));}
  function rates(b){
    const community=state.tab==='hero',s=community?b.community:b.official;
    if(!s)return '<div class="public-empty"><h3>英雄细分统计尚未就绪</h3><p>可以先查看整体胜率，或选择其他版本。</p></div>';
    if(s.game_patch!==b.game_patch)return `<div class="public-empty"><h3>本版本没有对应统计</h3><p>请选择已有统计的版本 ${esc(patchName(s.game_patch)||'')}。</p></div>`;
    const all=arr(community?s.champion_augments?.[state.hero]:s.augments).filter(x=>!x.provenance?.game_patch||x.provenance.game_patch===b.game_patch);
    const rows=all.filter(x=>matches(b,x)&&(!community||typeof x.games==='number'&&x.games>=Number(state.min))).sort((a,b)=>state.sort==='id'?a.id-b.id:(b[state.sort]??-1)-(a[state.sort]??-1)||a.id-b.id);
    const best=rows.find(x=>typeof x.win_rate==='number');
    return `${statsPeriod(s,community)}<div class="public-score-strip"><div><small>${community?'CHAMPION / 英雄':'SCOPE / 范围'}</small><strong>${community?esc(heroName(b,state.hero)):'海克斯大乱斗 · 整体榜'}</strong></div><div><small>RESULTS / 符合筛选</small><strong class="num">${rows.length}<em> 项强化</em></strong></div><div><small>${state.sort==='win_rate'?'TOP / 当前最高胜率':'FIRST / 当前排序首项'}</small><strong class="num">${best?rate(best.win_rate):'—'}<em>${best?esc(title(b,'augments',best.id)):''}</em></strong></div></div><div class="public-table-scroll" tabindex="0" aria-label="海克斯胜率表，可横向滚动"><table class="public-table"><thead><tr><th>#</th><th>海克斯强化 / AUGMENT</th><th>观察胜率</th><th>${community?'获胜 / 持有次数':'选取率'}</th>${community?'':'<th>推荐英雄</th>'}</tr></thead><tbody>${rows.map((r,i)=>`<tr><td class="public-rank num">${String(i+1).padStart(2,'0')}</td><td>${augmentCell(b,r.id)}</td><td><strong class="public-rate num">${rate(r.win_rate)}</strong><span class="public-rate-bar"><i style="width:${Math.max(0,Math.min(100,Number(r.win_rate)||0))}%"></i></span></td><td class="num">${community?`${fmt(r.wins)} / ${fmt(r.games)}`:rate(r.pick_rate)}${community&&(r.low_sample||r.games<100)?' <span class="public-chip is-small">小样本</span>':''}</td>${community?'':`<td>${arr(r.recommended_heroes).length?`<div class="public-hero-strip">${r.recommended_heroes.slice(0,4).map(id=>`<button data-public-hero="${esc(id)}" title="查看${esc(heroName(b,id))}搭配">${U.tile('champion',id,b.game_patch)}<span>${esc(heroName(b,id))}</span></button>`).join('')}</div>`:'—'}</td>`}</tr>`).join('')||`<tr><td colspan="${community?4:5}" class="public-empty">暂无符合条件的样本。请调整筛选条件。</td></tr>`}</tbody></table></div>`;
  }
  const buildLabels={core:'核心装备组合',core_items:'核心装备组合',final:'最终装备组合',complete:'最终装备组合',completed:'最终装备组合',itemover_rec:'最终装备组合',held:'持有装备',item:'持有装备',shoes:'鞋子选择',boots:'鞋子选择',starting:'出门装备',start:'出门装备'};
  function builds(b){
    const d=b.official.champion_details?.[state.hero];
    if(!d)return '<div class="public-empty"><h3>此英雄的搭配资料尚未收录</h3><p>可以选择其他英雄或版本。</p></div>';
    const version=d.provenance?.game_patch||b.game_patch;
    const groups=new Map();for(const row of arr(d.builds)){const rows=groups.get(row.kind)||[];rows.push(row);groups.set(row.kind,rows);}
    return `<div class="public-champion-head">${U.tile('champion',Number(state.hero),b.game_patch)}<div><span class="eyebrow">CHAMPION LOADOUT / 装备与强化</span><h3>${esc(heroName(b,state.hero))}</h3><div class="public-hero-actions"><p>装备组合按选取率排列。</p><button type="button" class="atlas-source" data-open-atlas-hero="${esc(state.hero)}">英雄资料与原画 ↗</button></div></div></div>${statsPeriod({...d.provenance,game_patch:version},false)}<div class="public-build-grid">${[...groups].map(([kind,rows])=>`<article class="public-build-card"><header><span class="num">BUILD /</span><h3>${esc(buildLabels[kind]||kind)}</h3></header>${rows.sort((a,b)=>b.pick_rate-a.pick_rate).slice(0,6).map((r,i)=>`<div class="public-build-row"><b class="num">${i+1}</b><div>${U.itemRow(r.items,r.provenance?.game_patch||version)}<small>${r.items.map(id=>esc(title(b,'items',id))).join(' / ')}</small></div><div><strong class="num">${rate(r.win_rate)}</strong><small>胜率 · 选取 ${rate(r.pick_rate)}</small>${r.provenance?.game_patch&&r.provenance.game_patch!==version?`<small>版本 ${esc(patchName(r.provenance.game_patch))}</small>`:''}</div></div>`).join('')}</article>`).join('')||'<p>暂无装备组合。</p>'}</div><section class="public-recommendations"><header><span class="eyebrow">AUGMENT PICKS</span><h3>${esc(heroName(b,state.hero))}的海克斯推荐</h3></header><div class="public-recommend-grid">${arr(d.augments).filter(r=>!window.MayhemEras?.isRuleSlot?.(r.id,version)).sort((a,b)=>a.rank-b.rank).slice(0,12).map(r=>`<article><span class="public-grade num">${esc(r.rating||'—')}</span>${augmentCell(b,r.id)}<div class="public-recommend-meta">选取率 <b class="num">${rate(r.pick_rate)}</b><span>推荐 #${esc(r.rank)}</span></div></article>`).join('')}</div><button class="btn btn-lime" data-public-tab="hero">查看该英雄的强化胜率 →</button></section>`;
  }
  function notes(b){
    const patches=[...b.patches].sort((a,b)=>patchSort(a.patch,b.patch));
    const majors=[...new Set(patches.map(p=>p.patch.split('.')[0]))];
    if(!majors.includes(state.noteMajor))state.noteMajor=majors[0]||'';
    const choices=patches.filter(p=>p.patch.split('.')[0]===state.noteMajor);
    if(!choices.some(p=>p.patch===state.notePatch))state.notePatch=choices[0]?.patch||'';
    const p=choices.find(p=>p.patch===state.notePatch);
    return `<div class="public-controls"><label>大版本<select data-public="noteMajor">${majors.map(v=>option(v,majorName(v)+' 系列',state.noteMajor)).join('')}</select></label><label>小版本<select data-public="notePatch">${choices.map(v=>option(v.patch,patchName(v.patch)+' · '+v.released_at,state.notePatch)).join('')}</select></label><span class="public-chip">已收录 ${patches.length} 个版本</span></div>${!p?'<div class="public-empty">版本公告尚未就绪。</div>':`<div class="public-patch-hero ${p!==patches[0]?'archive-mode':''}"><div><span class="eyebrow">PATCH NOTES / 版本档案</span><h3 class="num">${esc(patchName(p.patch))}</h3><p>发布日期 ${esc(p.released_at)}</p></div><div><span class="public-chip ${p.returned_mode!=='海克斯大乱斗'?'is-old':''}">${p.returned_mode==='海克斯大乱斗'?'海克斯大乱斗专区':'全模式公告'}</span><p>${link(p.source_url,'阅读完整公告')}</p></div></div><div class="public-note-sections">${arr(p.sections).map(s=>`<section><header><span class="num">↗</span><h3>${esc(s.title)}</h3><small>${arr(s.entries).length} 项</small></header>${arr(s.entries).map(e=>`<details class="public-note-entry"${s.key==='rune'?' open':''}><summary>${esc(e.title||e.id||'版本调整')}</summary><div>${esc(e.text||'暂无详细内容。')}</div></details>`).join('')||'<p>此分类暂无条目。</p>'}</section>`).join('')||'<p class="public-empty">本版本暂无分项调整。</p>'}</div>`}`;
  }
  async function mount(ctx){
    const target=document.getElementById('publicLab');if(!target)return;
    const token=++generation;InsightsUI.invalidate();target.setAttribute('aria-busy','true');
    if(state.section!==ctx.section){state.section=ctx.section;state.tab=ctx.section==='guides'?'builds':'overall';state.search='';}
    const guides=ctx.section==='guides';
    const tabs=guides?[['builds','英雄搭配'],['heroes','英雄与皮肤'],['items','装备图鉴'],['catalog','海克斯图鉴'],['notes','版本改动'],['notices','官方公告']]:[['overall','整体胜率'],['hero','英雄细分'],['personal','我的样本']];
    const tabID=state.tab;
    const independent=atlasTabs.includes(tabID);
    ctx.onTab?.(tabID);
    const current=()=>token===generation&&target.isConnected;
    // Keep the library navigable when a stats snapshot or the announcement service is offline.
    target.innerHTML=`<header class="public-banner"><div><span class="eyebrow">${guides?'THE PLAYBOOK / 选好，再开打':'AUGMENT LAB / 数据说话'}</span><h2>${guides?'翻开你的海斗手册。':'选强化，先看这一页。'}</h2></div><span class="public-stamp num">${guides?'READ.<br>PLAY.<br>REPEAT.':'KNOW<br>YOUR<br>POWER.'}</span></header><nav class="public-tabs ${guides?'library-tabs':''}" aria-label="${guides?'资料分类':'胜率统计分类'}">${tabs.map(([id,label])=>`<button data-public-tab="${id}" class="${id===tabID?'active':''}" aria-pressed="${id===tabID}">${label}<span>↗</span></button>`).join('')}</nav><div id="publicBody"><div class="public-loading" role="status">正在读取资料…</div></div>`;
    const body=target.querySelector('#publicBody');
    let b;
    target.onclick=e=>{
      const tab=e.target.closest('[data-public-tab]');
      if(tab){
        const v=tab.dataset.publicTab;
        if(v==='hero'&&guides){state.section='leaderboard';state.tab='hero';ctx.navigate('leaderboard');return;}
        if(tabs.some(([id])=>id===v)){state.tab=v;state.search='';if(v==='hero')state.sort='win_rate';mount(ctx);}return;
      }
      const openHero=e.target.closest('[data-open-atlas-hero]');
      if(openHero){requestedHero=Number(openHero.dataset.openAtlasHero);state.tab='heroes';mount(ctx);return;}
      const h=e.target.closest('[data-public-hero]');
      if(h){state.hero=h.dataset.publicHero;state.tab='hero';state.sort='win_rate';mount(ctx);return;}
      if(e.target.closest('[data-public-refresh]')){
        target.setAttribute('aria-busy','true');
        PublicData.refresh().then(()=>{if(current())mount(ctx);}).catch(()=>{if(current()){target.setAttribute('aria-busy','false');e.target.textContent='更新暂不可用，稍后重试';}});
      }
    };
    target.onchange=e=>{const key=e.target.dataset.public;if(key&&key!=='search'&&Object.hasOwn(state,key)){state[key]=e.target.value;mount(ctx);}};
    target.oninput=e=>{if(b&&e.target.dataset.public==='search'){state.search=e.target.value;target.querySelector('#publicResults').innerHTML=rates(b);}};
    try{
      await window.PatchLabels?.ready;
      if(!current())return;
      if(tabID==='catalog'){
        await MayhemEras.ready();
        if(!current())return;
        body.innerHTML=MayhemEras.render(null,'all');MayhemEras.bind(body);return;
      }
      if(independent){
        const id=requestedHero;requestedHero=0;
        await GameAtlas.mount(body,tabID,ctx,null,id);
        if(current())target.setAttribute('aria-busy','false');return;
      }
      const latest=await PublicData.ready(),idx=await PublicData.catalog();
      b=tabID==='notes'?latest:await PublicData.snapshot(state.patch);
      if(!current())return;
      if(tabID==='personal'){
        body.innerHTML=ctx.account?'<div id="personalPublicView">'+InsightsUI.leaderboardShell()+'</div>':'<div class="public-empty">登录并绑定游戏账号后查看自己的样本。</div>';
        if(ctx.account)InsightsUI.mountLeaderboard(ctx);
      }else if(tabID==='notes'){
        body.innerHTML=notes(b);
      }else if(b){
        body.innerHTML=controls(b,idx)+'<div id="publicResults">'+(tabID==='builds'?builds(b):rates(b))+'</div>';
      }else{
        body.innerHTML=controls(latest,idx)+'<div class="public-empty">此版本暂无统计，请选择其他版本。</div>';
      }
      target.insertAdjacentHTML('beforeend',`<div class="public-update-line">快照更新 ${esc(new Date((b||latest).generated_at).toLocaleString('zh-CN'))}<button class="text-link" data-public-refresh>检查更新 ↻</button></div>`);
    }catch{
      if(!current())return;
      body.innerHTML='<div class="public-empty"><h3>游戏资料暂时无法读取</h3><p>请稍后重试，或选择其他资料。</p><button class="btn btn-lime" id="publicRetry">重新读取 →</button></div>';
      body.querySelector('#publicRetry').onclick=()=>mount(ctx);
    }finally{if(current())target.setAttribute('aria-busy','false');}
  }
  window.PublicDataViews={shell,mount,invalidate(){generation++;}};
})();
