/* Public game reference views for versioned snapshots. */
(() => {
  'use strict';
  const U=window.GameUI, esc=U.esc, fmt=U.fmt;
  const state={section:'leaderboard',tab:'overall',hero:'14',patch:'latest',source:'auto',notePatch:'',noteMajor:'',rarity:'all',search:'',sort:'win_rate',min:'100'};
  let generation=0, requestedHero=0, routeQuery='', exactAugment='';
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
      parts.push('社区样本');
      parts.push(`国服${stats.regions?.length?' '+stats.regions.length+' 个大区':'样本'}`);
      if(stats.ruleset)parts.push(stats.ruleset==='normal'?'常规规则':stats.ruleset);
      if(stats.matches)parts.push(fmt(stats.matches)+' 场有效对局');
      if(stats.window_start&&stats.window_end)parts.push(`北京时间 ${beijingTime(stats.window_start)} 至 ${beijingTime(stats.window_end)}`);
      else if(stats.snapshot_at)parts.push('截至 '+beijingTime(stats.snapshot_at)+'（北京时间）');
      else if(stats.stat_date)parts.push('统计日期 '+stats.stat_date);
    }else if(stats.stat_date)parts.push('公开整体榜','统计日期 '+stats.stat_date);
    if(stats.game_patch)parts.push(`版本 ${patchName(stats.game_patch)}${stats.patch_inferred?'（按日期推定）':''}`);
    return parts.length?`<div class="public-period">${parts.map(esc).join(' · ')}</div>`:'';
  }
  function augmentCell(b,id,expanded=false){
    const effect=esc(U.description(window.MayhemEras?.augment(id,b.game_patch)||b.catalogue.augments?.[id]));
    return `<div class="public-augment">${U.tile('augment',id,b.game_patch)}<div><strong>${esc(title(b,'augments',id))}</strong><small>${esc(tierName(rarity(b,id)))} · #${esc(id)}</small>${expanded?`<p>${effect}</p>`:`<details><summary>强化效果</summary><p>${effect}</p></details>`}</div></div>`;
  }
  function controls(b,idx,history=[]){
    const patches=[...new Set([idx.current,...idx.history,...history].map(x=>x.game_patch).filter(Boolean))].sort(patchSort);
    if(state.patch!=='latest'&&!patches.includes(state.patch))patches.unshift(state.patch);
    const hero=state.tab==='hero',community=hero||b.statsSource==='community';
    return `<div class="public-controls"><label>统计版本<select data-public="patch">${option('latest','最新已保存 · '+(patchName(idx.current.game_patch)||'版本未确认'),state.patch)}${patches.map(p=>option(p,patchName(p)+' 版本',state.patch)).join('')}</select></label>${state.tab==='overall'?`<label>统计范围<select data-public="source">${[['auto','自动匹配'],['official','公开整体榜'],['community','社区样本']].map(([v,n])=>option(v,n,state.source)).join('')}</select></label>`:''}${hero?`<label>选择英雄<select data-public="hero">${heroSelect(b)}</select></label>`:''}${['overall','hero'].includes(state.tab)?`<label>品质<select data-public="rarity">${[['all','全部品质'],['silver','白银'],['gold','黄金'],['prism','棱彩']].map(([v,n])=>option(v,n,state.rarity)).join('')}</select></label><label class="public-search">查找强化<input data-public="search" type="search" placeholder="海克斯名称 / ID" value="${esc(state.search)}"></label>`:''}${['overall','hero'].includes(state.tab)?`<label>排序<select data-public="sort">${[['win_rate','胜率从高到低'],['pick_rate','选取率从高到低'],['id','强化编号']].filter(([v])=>!(community&&v==='pick_rate')).map(([v,n])=>option(v,n,state.sort)).join('')}</select></label>`:''}${community?`<label>最少样本<select data-public="min">${[1,30,100,1000,10000].map(n=>option(n,n+' 次持有',state.min)).join('')}</select></label>`:''}</div>`;
  }
  function matches(b,row){const id=row.id,q=state.search.trim().toLowerCase();return !window.MayhemEras?.isRuleSlot?.(id,b.game_patch)&&(state.rarity==='all'||rarity(b,id)===state.rarity)&&(exactAugment?String(id)===exactAugment:(!q||(title(b,'augments',id)+' '+id).toLowerCase().includes(q)));}
  function rates(b){
    const hero=state.tab==='hero',community=hero||b.statsSource==='community',s=community?b.community:b.official;
    if(!s)return '<div class="public-empty"><h3>英雄细分统计尚未就绪</h3><p>可以先查看整体胜率，或选择其他版本。</p></div>';
    if(s.game_patch!==b.game_patch)return `<div class="public-empty"><h3>本版本没有对应统计</h3><p>请选择已有统计的版本 ${esc(patchName(s.game_patch)||'')}。</p></div>`;
    const all=arr(hero?s.champion_augments?.[state.hero]:s.augments).filter(x=>!x.provenance?.game_patch||x.provenance.game_patch===b.game_patch);
    const rows=all.filter(x=>matches(b,x)&&(!community||typeof x.games==='number'&&x.games>=Number(state.min))).sort((a,b)=>state.sort==='id'?a.id-b.id:(b[state.sort]??-1)-(a[state.sort]??-1)||a.id-b.id);
    const best=rows.find(x=>typeof x.win_rate==='number');
    return `${statsPeriod(s,community)}<div class="public-score-strip"><div><small>${hero?'CHAMPION / 英雄':'SCOPE / 范围'}</small><strong>${hero?esc(heroName(b,state.hero)):community?'海克斯大乱斗 · 社区整体榜':'海克斯大乱斗 · 整体榜'}</strong></div><div><small>RESULTS / 符合筛选</small><strong class="num">${rows.length}<em> 项强化</em></strong></div><div><small>${state.sort==='win_rate'?'TOP / 当前最高胜率':'FIRST / 当前排序首项'}</small><strong class="num">${best?rate(best.win_rate):'—'}<em>${best?esc(title(b,'augments',best.id)):''}</em></strong></div></div><div class="public-table-scroll" tabindex="0" aria-label="海克斯胜率表，可横向滚动"><table class="public-table"><thead><tr><th>#</th><th>海克斯强化 / AUGMENT</th><th>观察胜率</th><th>${community?'获胜 / 持有次数':'选取率'}</th>${community?'':'<th>推荐英雄</th>'}</tr></thead><tbody>${rows.map((r,i)=>`<tr><td class="public-rank num">${String(i+1).padStart(2,'0')}</td><td>${augmentCell(b,r.id)}</td><td><strong class="public-rate num">${rate(r.win_rate)}</strong><span class="public-rate-bar"><i style="width:${Math.max(0,Math.min(100,Number(r.win_rate)||0))}%"></i></span></td><td class="num">${community?`${fmt(r.wins)} / ${fmt(r.games)}`:rate(r.pick_rate)}${community&&(r.low_sample||r.games<100)?' <span class="public-chip is-small">小样本</span>':''}</td>${community?'':`<td>${arr(r.recommended_heroes).length?`<div class="public-hero-strip">${r.recommended_heroes.slice(0,4).map(id=>`<button data-public-hero="${esc(id)}" title="查看${esc(heroName(b,id))}搭配">${U.tile('champion',id,b.game_patch)}<span>${esc(heroName(b,id))}</span></button>`).join('')}</div>`:'—'}</td>`}</tr>`).join('')||`<tr><td colspan="${community?4:5}" class="public-empty">暂无符合条件的样本。请调整筛选条件。</td></tr>`}</tbody></table></div>`;
  }
  function notes(b){
    const patches=[...b.patches].sort((a,b)=>patchSort(a.patch,b.patch));
    const majors=[...new Set(patches.map(p=>p.patch.split('.')[0]))];
    if(!majors.includes(state.noteMajor))state.noteMajor=majors[0]||'';
    const choices=patches.filter(p=>p.patch.split('.')[0]===state.noteMajor);
    if(!choices.some(p=>p.patch===state.notePatch))state.notePatch=choices[0]?.patch||'';
    const p=choices.find(p=>p.patch===state.notePatch);
    return `<div class="public-controls"><label>大版本<select data-public="noteMajor">${majors.map(v=>option(v,window.PatchLabels.series(v),state.noteMajor)).join('')}</select></label><label>小版本<select data-public="notePatch">${choices.map(v=>option(v.patch,patchName(v.patch)+' · '+v.released_at,state.notePatch)).join('')}</select></label><span class="public-chip">已收录 ${patches.length} 个版本</span></div>${!p?'<div class="public-empty">版本公告尚未就绪。</div>':`<div class="public-patch-hero ${p!==patches[0]?'archive-mode':''}"><div><span class="eyebrow">PATCH NOTES / 版本档案</span><h3 class="num">${esc(patchName(p.patch))}</h3><p>发布日期 ${esc(p.released_at)}</p></div><div><span class="public-chip ${p.returned_mode!=='海克斯大乱斗'?'is-old':''}">${p.returned_mode==='海克斯大乱斗'?'海克斯大乱斗专区':'全模式公告'}</span><p>${link(p.source_url,'阅读完整公告')}</p></div></div><div class="public-note-sections">${arr(p.sections).map(s=>`<section><header><span class="num">↗</span><h3>${esc(s.title)}</h3><small>${arr(s.entries).length} 项</small></header>${arr(s.entries).map(e=>`<details class="public-note-entry"${s.key==='rune'?' open':''}><summary>${esc(e.title||e.id||'版本调整')}</summary><div>${esc(e.text||'暂无详细内容。')}</div></details>`).join('')||'<p>此分类暂无条目。</p>'}</section>`).join('')||'<p class="public-empty">本版本暂无分项调整。</p>'}</div>`}`;
  }
  async function mount(ctx){
    const target=document.getElementById('publicLab');if(!target)return;
    const token=++generation;InsightsUI.invalidate();target.setAttribute('aria-busy','true');
    const guides=ctx.section==='guides', library=ctx.section==='library';
    const tabs=guides?[['catalog','海克斯图鉴'],['rules','地图与城邦规则'],['notes','海斗版本改动']]:
      library?[['heroes','英雄图鉴'],['items','装备图鉴'],['notices','官方公告']]:
      [['overall','整体胜率'],['hero','英雄细分'],['personal','我的样本']];
    const previous=state.tab;
    state.tab=tabs.some(([id])=>id===ctx.tab)?ctx.tab:tabs[0][0];
    if(state.section!==ctx.section||previous!==state.tab){state.search='';exactAugment='';routeQuery='';}
    state.section=ctx.section;
    const query=location.hash.split('?')[1]||'';
    if(ctx.section==='leaderboard'&&query!==routeQuery){
      routeQuery=query;exactAugment='';
      const params=new URLSearchParams(query),id=params.get('augment'),patch=window.MayhemEras?.clientPatch(params.get('patch'));
      if(/^[1-9]\d{0,7}$/.test(id||'')&&patch){exactAugment=id;state.search=id;state.patch=patch;state.rarity='all';}
    }
    const tabID=state.tab;
    const independent=atlasTabs.includes(tabID);
    ctx.onTab?.(tabID);
    const current=()=>token===generation&&target.isConnected;
    // Keep the library navigable when a stats snapshot or the announcement service is offline.
    target.innerHTML=`<nav class="public-tabs library-tabs" aria-label="资料分类">${tabs.map(([id,name])=>`<button data-public-tab="${id}" class="${id===tabID?'active':''}" aria-pressed="${id===tabID}"><b>${name}</b></button>`).join('')}</nav><div id="publicBody"><div class="public-loading" role="status">正在读取资料…</div></div>`;
    const body=target.querySelector('#publicBody');
    let b;
    target.onclick=e=>{
      const tab=e.target.closest('[data-public-tab]');
      if(tab){
        const v=tab.dataset.publicTab;
        if(v==='hero'&&guides){ctx.navigate('leaderboard','hero');return;}
        if(tabs.some(([id])=>id===v)){if(v==='hero')state.sort='win_rate';ctx.navigate(ctx.section,v);}return;
      }
      const openHero=e.target.closest('[data-open-atlas-hero]');
      if(openHero){requestedHero=Number(openHero.dataset.openAtlasHero);ctx.navigate('library','heroes');return;}
      const h=e.target.closest('[data-public-hero]');
      if(h){state.hero=h.dataset.publicHero;state.sort='win_rate';ctx.navigate('leaderboard','hero');return;}
      if(e.target.closest('[data-public-refresh]')){
        target.setAttribute('aria-busy','true');
        PublicData.refresh().then(()=>{if(current())mount(ctx);}).catch(()=>{if(current()){target.setAttribute('aria-busy','false');e.target.textContent='更新暂不可用，稍后重试';}});
      }
    };
    target.onchange=e=>{const key=e.target.dataset.public;if(key&&key!=='search'&&Object.hasOwn(state,key)){state[key]=e.target.value;mount(ctx);}};
    target.oninput=e=>{if(b&&e.target.dataset.public==='search'){exactAugment='';state.search=e.target.value;target.querySelector('#publicResults').innerHTML=rates(b);}};
    try{
      if(!current())return;
      if(tabID==='catalog'||tabID==='rules'){
        await MayhemEras.ready();
        if(!current())return;
        body.innerHTML=MayhemEras.render(null,'all',{view:tabID==='rules'?'rules':'augments'});MayhemEras.bind(body);return;
      }
      if(tabID==='items'){await ItemsBook.mount(body);return;}
      if(independent){
        const id=requestedHero;requestedHero=0;
        await GameAtlas.mount(body,tabID,ctx,null,id);
        if(current())target.setAttribute('aria-busy','false');return;
      }
      const [latest,idx,historyIndex]=await Promise.all([PublicData.ready(),PublicData.catalog(),['overall','hero'].includes(tabID)?PublicData.historyCatalog().catch(()=>({snapshots:[]})):null,window.HextechAssets?.ready()]);
      let history=[];
      if(['overall','hero'].includes(tabID)){
        history=historyIndex.snapshots;
        if(!current())return;
        const patch=state.patch==='latest'?idx.current.game_patch:state.patch;
        const official=await PublicData.snapshot(patch,tabID==='hero'?'hero-'+state.hero:'summary');
        const hasOfficial=official?.official?.game_patch===patch&&arr(official.official.augments).length>0;
        const community=tabID==='hero'||state.source==='community'||state.source==='auto'&&!hasOfficial;
        if(community){
          b=history.some(e=>e.game_patch===patch)?await PublicData.communitySnapshot(patch,tabID==='hero'?'hero-'+state.hero:'summary'):
            tabID==='hero'&&official?.community?.game_patch===patch?official:null;
        }else b=hasOfficial?official:null;
        if(b)b={...b,statsSource:community?'community':'official'};
        if(community&&state.sort==='pick_rate')state.sort='win_rate';
        if(b)await window.MayhemEras?.ready();
      }else b=await PublicData.snapshot(tabID==='notes'?'latest':state.patch,tabID==='notes'?'notes':'summary');
      if(!current())return;
      if(tabID==='personal'){
        body.innerHTML=ctx.account?'<div id="personalPublicView">'+InsightsUI.leaderboardShell()+'</div>':'<div class="public-empty">登录并绑定游戏账号后查看自己的样本。</div>';
        if(ctx.account)InsightsUI.mountLeaderboard(ctx);
      }else if(tabID==='notes'){
        body.innerHTML=notes(b);
      }else if(b){
        body.innerHTML=controls(b,idx,history)+'<div id="publicResults">'+rates(b)+'</div>';
      }else{
        body.innerHTML=controls(latest,idx,history)+'<div class="public-empty">此版本暂无统计，请切换统计范围或选择其他版本。</div>';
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
