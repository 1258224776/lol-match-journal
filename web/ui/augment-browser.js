/* Versioned augment catalogue: compact cards and an explicit historical workbench. */
(() => {
  'use strict';
  const D=window.MayhemDesign,esc=D.escape;
  const normal=v=>String(v??'').normalize('NFKC').toLocaleLowerCase('zh-CN').trim();
  const rank=p=>{const [a,b]=p.split('.').map(Number);return a*100+b;};
  const tiers={silver:'白银',gold:'黄金',prism:'棱彩'};
  const models=new WeakMap(),states=new WeakMap();let lastContext;
  const title=p=>p.topic==='赛季之星'?p.name:p.topic;
  function model(archive){
    if(models.has(archive))return models.get(archive);
    const patches=Object.keys(archive.patches).sort((a,b)=>rank(a)-rank(b)),items=new Map(),names=new Set();
    for(const p of patches)for(const index of archive.patches[p].cards){
      const c=archive.cards[index],key=c.key||c.id+':'+c.name;
      // Site-owner removal. Keep source archives and actual match records intact.
      if(c.key==='quest_sneakerhead')continue;
      if(!items.has(key))items.set(key,{key,revisions:new Map(),terms:[]});
      const item=items.get(key);item.revisions.set(p,c);item.terms.push(c.id,c.name,c.description);
      for(const m of c.description.matchAll(/【([^【】]+)】/g))names.add(m[1]);
    }
    for(const item of items.values()){item.terms=normal(item.terms.join(' '));item.first=[...item.revisions.keys()][0];item.last=[...item.revisions.keys()].at(-1);}
    const result={patches,items,latest:patches.at(-1),equipment:[...names]};models.set(archive,result);return result;
  }
  function stateFor(ctx,rawPatch){
    const data=model(ctx.archive),p=data.patches.includes(rawPatch)?rawPatch:data.latest;
    return {...ctx,data,scope:'current',patch:p,query:'',tier:'',selected:'',revision:'',mobile:false,section:'catalog',menuPhase:'',menuMajor:p.split('.')[0]};
  }
  function scopedPatches(s){
    const phase=s.phases.find(p=>p.start===s.scope);
    return phase?s.data.patches.filter(p=>rank(p)>=rank(phase.start)&&rank(p)<=rank(phase.end)):s.data.patches;
  }
  function rowsFor(s,ignoreTier=false){
    const allowed=s.patch==='all'?scopedPatches(s):[s.patch],q=normal(s.query),rows=[];
    for(const item of s.data.items.values()){
      const revisions=allowed.filter(p=>item.revisions.has(p));if(!revisions.length)continue;
      const patch=revisions.at(-1),card=item.revisions.get(patch);
      if(q&&!item.terms.includes(q))continue;if(!ignoreTier&&s.tier&&card.rarity!==s.tier)continue;
      rows.push({item,card,patch,revisions});
    }
    return rows.sort((a,b)=>Number(b.item.revisions.has(s.data.latest))-Number(a.item.revisions.has(s.data.latest))||Number(b.item.first===s.patch)-Number(a.item.first===s.patch)||a.card.name.localeCompare(b.card.name,'zh-CN')||a.item.key.localeCompare(b.item.key));
  }
  const hex=c=>'<span class="era-hex"><img src="'+esc(c.icon)+'" loading="lazy" decoding="async" alt=""></span>';
  const phaseFor=(s,p)=>s.phases.find(e=>rank(p)>=rank(e.start)&&rank(p)<=rank(e.end));
  function years(s,attr,selected) {
    return [...new Set(s.data.patches.map(p=>p.split('.')[0]))].reverse().map(m=>'<button type="button" '+attr+'="'+m+'" aria-pressed="'+(m===selected)+'">'+esc(window.PatchLabels.series(m))+'</button>').join('');
  }
  function picker(s){
    const phase=s.phases.find(e=>e.start===s.menuPhase);
    const versions=s.data.patches.filter(p=>phase?rank(p)>=rank(phase.start)&&rank(p)<=rank(phase.end):p.startsWith(s.menuMajor+'.'));
    return '<div class="ab-pop-heading"><b>版本档案 <small>PATCH ARCHIVE</small></b><button type="button" data-ab-close aria-label="关闭版本选择">×</button></div><div class="ab-pop-columns"><nav class="ab-pop-phases" aria-label="选择历史阶段">'+[...s.phases].reverse().map(e=>'<button type="button" data-ab-phase="'+e.start+'" aria-pressed="'+(e===phase)+'"><strong>'+esc(title(e))+'</strong><small>'+esc(s.display(e.start)+' — '+s.display(e.end))+'</small><span>'+esc(e.about.split('。')[0])+'。</span></button>').join('')+'</nav><div class="ab-pop-versions"><button type="button" class="ab-all-history" data-ab-scope="all" aria-pressed="'+(s.patch==='all'&&s.scope==='all')+'">查看全部历程 <small>含已移除 · '+s.data.items.size+' 项</small></button><div class="ab-pop-years" aria-label="版本年份">'+years(s,'data-ab-menu-year',phase?'':s.menuMajor)+'</div><h4>'+esc(phase?title(phase):window.PatchLabels.series(s.menuMajor))+'</h4><div class="ab-patch-grid">'+versions.map(p=>'<button type="button" data-ab-version="'+p+'" aria-pressed="'+(s.patch===p)+'">'+esc(s.display(p))+'</button>').join('')+'</div>'+(phase?'<button type="button" class="ab-phase-all" data-ab-scope="'+phase.start+'">查看本阶段全部强化 →</button>':'')+'<button type="button" class="ab-current" data-ab-scope="current">返回 '+esc(s.display(s.data.latest))+' 当前版本</button></div></div>';
  }
  function controls(s){
    const all=rowsFor(s,true),counts={};for(const r of all)counts[r.card.rarity]=(counts[r.card.rarity]||0)+1;
    const live=s.patch===s.data.latest,label=live?'LIVE · '+s.display(s.patch)+' 当前版本':s.patch==='all'?(s.scope==='all'?'ARCHIVE · 全部历程':title(s.phases.find(p=>p.start===s.scope))):'ARCHIVE · '+s.display(s.patch);
    return '<header class="ab-controls"><div class="ab-toolbar"><h2>海克斯图鉴 <small>'+s.data.items.size+'</small></h2><label class="ab-search"><span class="sr-only">搜索海克斯</span><input type="search" data-ab-search placeholder="搜索名称、效果或编号…" value="'+esc(s.query)+'"></label><button type="button" class="ab-version-trigger" data-ab-toggle popovertarget="abVersionPanel" aria-haspopup="dialog" aria-expanded="false"><i class="ab-live-dot'+(live?' is-live':'')+'"></i><span>'+esc(label)+'</span><b>▾</b></button></div><div id="abVersionPanel" class="ab-version-popover" popover="auto" role="dialog" aria-label="版本与活动阶段">'+picker(s)+'</div><div class="ab-library-nav"><div class="ab-section-tabs" aria-label="海克斯资料类型"><button type="button" data-ab-section="catalog" aria-pressed="'+(s.section==='catalog')+'">强化图鉴</button><button type="button" data-ab-section="mechanics" aria-pressed="'+(s.section==='mechanics')+'">强化机制与套装</button></div><div class="ab-years" aria-label="海克斯资料年份">'+years(s,'data-ab-year',s.patch==='all'?'':s.patch.split('.')[0])+'</div></div><div class="ab-tiers"'+(s.section==='mechanics'?' hidden':'')+' role="group" aria-label="强化品质">'+Object.entries({'':'全部品质',prism:'棱彩',gold:'黄金',silver:'白银'}).map(([key,name])=>'<button type="button" data-ab-tier="'+key+'" aria-pressed="'+(s.tier===key)+'" data-rarity="'+key+'">'+(key?'<i></i>':'')+name+' <small>'+(key?(counts[key]||0):all.length)+'</small></button>').join('')+'</div></header>';
  }
  function warning(s){
    if(s.patch===s.data.latest)return '';
    const phase=s.patch!=='all'?phaseFor(s,s.patch):s.phases.find(e=>e.start===s.scope);
    const label=s.patch==='all'?(phase?title(phase)+' · 全阶段':'全部历程（含已移除）'):s.display(s.patch)+' '+title(phase);
    return '<div class="ab-history-warning"><span>当前正在浏览历史档案：<b>'+esc(label)+'</b></span><button type="button" data-ab-scope="current">回到 '+esc(s.display(s.data.latest))+' 当前版本</button></div>';
  }
  function tile(row,s){
    const {item,card}=row,old=!item.revisions.has(s.data.latest),fresh=item.first===(s.patch==='all'?s.data.latest:s.patch);
    return '<button type="button" class="ab-card era-card" data-rarity="'+card.rarity+'" data-retired="'+old+'" data-ab-pick="'+esc(item.key)+'" aria-pressed="'+(s.selected===item.key)+'" aria-controls="augmentDetail">'+hex(card)+'<span class="ab-card-copy"><span class="ab-card-title"><strong>'+esc(card.name)+'</strong>'+(old?'<small class="ab-old" title="当前版本已移除">已移除</small>':fresh?'<small class="ab-new">NEW</small>':'')+'</span><span class="ab-summary">'+esc(card.description)+'</span></span></button>';
  }
  function footsteps(item,s,selected){
    const records=[...item.revisions],nodes=new Map();let previous=null,lastIndex=-2;
    for(const [p,c] of records){
      const idx=s.data.patches.indexOf(p),fingerprint=JSON.stringify([c.name,c.description,c.rarity,c.icon]);
      const label=!previous?'首发':idx>lastIndex+1?'回归':previous!==fingerprint?'调整':'';
      if(label)nodes.set(p,label);previous=fingerprint;lastIndex=idx;
    }
    nodes.set(item.last,item.last===s.data.latest?'当前':nodes.get(item.last)||'最后收录');
    if(!nodes.has(selected))nodes.set(selected,'所选版本');
    return '<section class="ab-footsteps"><h4>版本足迹</h4><div class="ab-timeline" tabindex="0" aria-label="强化历史版本，可横向滚动">'+[...nodes].sort(([a],[b])=>rank(a)-rank(b)).map(([p,label])=>'<button type="button" data-ab-revision="'+p+'" aria-pressed="'+(selected===p)+'"><b>'+esc(s.display(p))+'</b><small>'+label+'</small></button>').join('')+'</div></section>';
  }
  function detail(s,rows){
    const row=rows.find(r=>r.item.key===s.selected);if(!row)return '<p class="ab-empty">选择一个海克斯查看完整效果。</p>';
    const {item}=row,p=item.revisions.has(s.revision)?s.revision:row.patch,c=item.revisions.get(p);
    const link='#/leaderboard/overall?augment='+c.id+'&patch='+encodeURIComponent(p);
    return '<header class="ab-detail-bar" data-rarity="'+c.rarity+'"><b>强化档案 <small>AUGMENT FILE</small></b><span>#'+c.id+'</span><button type="button" data-ab-list>← 列表</button></header><div class="ab-detail" data-ab-patch="'+p+'" data-rarity="'+c.rarity+'"><header>'+hex(c)+'<div><span class="era-tier">'+tiers[c.rarity]+'</span><h3 tabindex="-1">'+esc(c.name)+'</h3></div></header><div class="ab-effect-heading"><h4>强化效果</h4><span>'+esc(s.display(p))+'</span></div><div class="ab-effect">'+D.effect(c.description,s.data.equipment)+'</div>'+footsteps(item,s,p)+'</div><div class="ab-detail-cta"><a href="'+link+'" data-augment-rates>查看该海克斯胜率与适配英雄 →</a></div>';
  }
  function mechanics(s){
    const phase=phaseFor(s,s.patch==='all'?s.data.latest:s.patch),p=s.patch==='all'?s.data.latest:s.patch,snap=s.archive.patches[p];
    const intro=phase.topic==='赛季之星'?'巨星之路的强化档案。查看本阶段新增的强化，以及历次效果调整。':phase.about;
    const cards=new Map(snap.cards.map(i=>[s.archive.cards[i].id,s.archive.cards[i]]));
    return '<section class="ab-mechanics"><nav class="ab-mechanic-phases" aria-label="强化机制阶段">'+s.phases.map(e=>'<button type="button" data-ab-mechanic="'+(e===s.phases.at(-1)?s.data.latest:e.start)+'" aria-pressed="'+(e===phase)+'"><strong>'+esc(title(e))+'</strong><small>'+esc(s.display(e.start))+' 起</small></button>').join('')+'</nav><header><div><span class="ab-mechanic-stamp">AUGMENT SYSTEM / '+esc(s.display(p))+'</span><h3>'+esc(phase.topic==='赛季之星'?'巨星之路强化':phase.topic)+'</h3><p>'+esc(intro)+'</p></div><button type="button" data-ab-open-catalog>查看本版强化 →</button></header>'+(snap.sets.length?'<div class="ab-set-grid">'+snap.sets.map(set=>'<article class="ab-set"><header><img src="'+esc(set.icon)+'" alt="" loading="lazy"><h4>'+esc(set.name)+'</h4></header><div>'+D.effect(set.effect)+'</div><h5>套装成员</h5><div class="ab-set-members">'+set.members.map(id=>{const c=cards.get(id);return '<button type="button" data-ab-member="'+id+'">'+(c?'<img src="'+esc(c.icon)+'" alt="" loading="lazy">':'')+'<span>'+esc(c?.name||'#'+id)+'</span></button>';}).join('')+'</div></article>').join('')+'</div>':'')+'</section>';
  }
  function contents(s){
    const rows=rowsFor(s);if(!rows.some(r=>r.item.key===s.selected)){s.selected=rows[0]?.item.key||'';s.revision='';}
    if(s.section==='mechanics')return controls(s)+warning(s)+mechanics(s);
    return controls(s)+warning(s)+'<div class="ab-split"><section class="era-cards ab-browser"><div class="ab-count"><span role="status">'+rows.length+' 项海克斯</span><small>选择卡片查看完整效果</small></div><div class="ab-list-scroll" tabindex="0" aria-label="全部匹配海克斯，可滚动浏览"><div class="ab-grid">'+(rows.length?rows.map(r=>tile(r,s)).join(''):'<p class="ab-empty">没有找到，试试其他关键词或在版本档案中选择全部历程。</p>')+'</div></div></section><aside id="augmentDetail" class="ab-workbench">'+detail(s,rows)+'</aside></div><footer class="ab-footer"><details><summary>资料说明</summary><p>按 '+s.data.patches.length+' 个补丁归档。版本足迹展示首次收录、内容调整、回归及当前/最后收录；历史强化仍可通过全部历程查阅。乐队技能槽位单独展示在地图与城邦规则中。</p></details></footer>';
  }
  function render(archive,rawPatch,phases,display){
    lastContext={archive,phases,display};const s=stateFor(lastContext,rawPatch);
    return '<section class="mayhem-era augments-book" data-augment-browser data-era-archive data-era-view="augments" data-era-patch="'+esc(s.patch)+'">'+contents(s)+'</section>';
  }
  function bind(container){
    const root=container.querySelector('[data-augment-browser]');if(!root||states.has(root)||!lastContext)return;
    const s=stateFor(lastContext,root.dataset.eraPatch);states.set(root,s);root.innerHTML=contents(s);
    const panel=()=>root.querySelector('#abVersionPanel');
    function positionPanel(){
      const box=root.querySelector('[data-ab-toggle]').getBoundingClientRect(),p=panel(),width=Math.min(560,innerWidth-24);
      p.style.width=width+'px';p.style.left=Math.max(12,Math.min(box.right-width,innerWidth-width-12))+'px';
      p.style.top=Math.min(box.bottom+8,Math.max(12,innerHeight-420))+'px';p.style.maxHeight=(innerHeight-parseFloat(p.style.top)-12)+'px';
    }
    function draw(focus){root.innerHTML=contents(s);root.classList.toggle('ab-detail-active',s.mobile);root.querySelector(focus||'[data-ab-toggle]')?.focus({preventScroll:true});}
    function updateDetail(){root.querySelector('.ab-workbench').innerHTML=detail(s,rowsFor(s));}
    function select(scope,patch){s.scope=scope;s.patch=patch;s.revision='';s.mobile=false;if(patch!=='all'){s.menuPhase='';s.menuMajor=patch.split('.')[0];}draw();}
    root.addEventListener('toggle',e=>{if(e.target.id==='abVersionPanel')root.querySelector('[data-ab-toggle]')?.setAttribute('aria-expanded',String(e.newState==='open'));},true);
    root.addEventListener('input',e=>{if(e.target.matches('[data-ab-search]')){s.query=e.target.value;s.mobile=false;draw('[data-ab-search]');}});
    root.addEventListener('click',e=>{
      const b=e.target.closest('button');if(!b)return;
      if(b.hasAttribute('data-ab-toggle'))positionPanel();
      if(b.hasAttribute('data-ab-close')){panel().hidePopover();root.querySelector('[data-ab-toggle]').focus({preventScroll:true});}
      if(b.hasAttribute('data-ab-menu-year')){s.menuMajor=b.dataset.abMenuYear;s.menuPhase='';panel().innerHTML=picker(s);panel().querySelector('[data-ab-menu-year][aria-pressed=true]').focus({preventScroll:true});}
      if(b.hasAttribute('data-ab-year'))select('current',s.data.patches.filter(p=>p.startsWith(b.dataset.abYear+'.')).at(-1));
      if(b.hasAttribute('data-ab-section')){s.section=b.dataset.abSection;s.mobile=false;draw('[data-ab-section][aria-pressed=true]');}
      if(b.hasAttribute('data-ab-mechanic'))select('current',b.dataset.abMechanic);
      if(b.hasAttribute('data-ab-open-catalog')){s.section='catalog';draw('[data-ab-section=catalog]');}
      if(b.hasAttribute('data-ab-member')){s.section='catalog';s.query=b.dataset.abMember;s.tier='';s.revision='';draw('[data-ab-search]');}
      if(b.hasAttribute('data-ab-phase')){s.menuPhase=b.dataset.abPhase;panel().innerHTML=picker(s);panel().querySelector('[data-ab-phase][aria-pressed=true]').focus({preventScroll:true});}
      if(b.hasAttribute('data-ab-version'))select('current',b.dataset.abVersion);
      if(b.hasAttribute('data-ab-scope'))select(b.dataset.abScope,b.dataset.abScope==='current'?s.data.latest:'all');
      if(b.hasAttribute('data-ab-pick')){
        s.selected=b.dataset.abPick;s.revision='';updateDetail();root.querySelectorAll('[data-ab-pick]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.abPick===s.selected)));
        if(matchMedia('(max-width:899px)').matches){s.mobile=true;root.classList.add('ab-detail-active');root.querySelector('.ab-detail h3').focus({preventScroll:true});}
      }
      if(b.hasAttribute('data-ab-revision')){s.revision=b.dataset.abRevision;updateDetail();root.querySelector('[data-ab-revision][aria-pressed=true]').focus({preventScroll:true});}
      if(b.hasAttribute('data-ab-tier')){s.tier=b.dataset.abTier;s.mobile=false;draw('[data-ab-tier][aria-pressed=true]');}
      if(b.hasAttribute('data-ab-list')){s.mobile=false;root.classList.remove('ab-detail-active');root.querySelector('[data-ab-pick][aria-pressed=true]')?.focus({preventScroll:true});}
    });
  }
  window.AugmentBrowser=Object.freeze({render,bind});
})();
