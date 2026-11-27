/* Complete, version-aware augment browsing. Catalogue identity is not the numeric match ID. */
(() => {
  'use strict';
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const normal=v=>String(v??'').normalize('NFKC').toLocaleLowerCase('zh-CN').trim();
  const rank=p=>{const [a,b]=p.split('.').map(Number);return a*100+b;};
  const tiers={silver:'白银',gold:'黄金',prism:'棱彩'};
  const models=new WeakMap(),states=new WeakMap();
  let lastContext;
  function model(archive){
    if(models.has(archive))return models.get(archive);
    const patches=Object.keys(archive.patches).sort((a,b)=>rank(a)-rank(b)),items=new Map();
    for(const p of patches)for(const index of archive.patches[p].cards){
      const c=archive.cards[index],key=c.key||c.id+':'+c.name;
      if(!items.has(key))items.set(key,{key,revisions:new Map(),terms:[]});
      const item=items.get(key);item.revisions.set(p,c);item.terms.push(c.id,c.name,c.description);
    }
    for(const item of items.values()){item.terms=normal(item.terms.join(' '));item.first=[...item.revisions.keys()][0];item.last=[...item.revisions.keys()].at(-1);}
    const result={patches,items,latest:patches.at(-1)};models.set(archive,result);return result;
  }
  function stateFor(ctx,rawPatch){
    const data=model(ctx.archive),p=data.patches.includes(rawPatch)?rawPatch:'all';
    return {...ctx,data,scope:'all',patch:p,query:'',tier:'',selected:'',revision:'',mobile:false};
  }
  function scopedPatches(s){
    if(s.scope==='current')return [s.data.latest];
    const phase=s.phases.find(p=>p.start===s.scope);
    return phase?s.data.patches.filter(p=>rank(p)>=rank(phase.start)&&rank(p)<=rank(phase.end)):s.data.patches;
  }
  function rowsFor(s,ignoreTier=false){
    const allowed=s.patch==='all'?scopedPatches(s):[s.patch],q=normal(s.query),rows=[];
    for(const item of s.data.items.values()){
      const revisions=allowed.filter(p=>item.revisions.has(p));if(!revisions.length)continue;
      const patch=revisions.at(-1),card=item.revisions.get(patch);
      if(q&&!item.terms.includes(q))continue;
      if(!ignoreTier&&s.tier&&card.rarity!==s.tier)continue;
      rows.push({item,card,patch,revisions});
    }
    return rows.sort((a,b)=>Number(b.item.revisions.has(s.data.latest))-Number(a.item.revisions.has(s.data.latest))||a.card.name.localeCompare(b.card.name,'zh-CN')||a.item.key.localeCompare(b.item.key));
  }
  const hex=c=>'<span class="era-hex"><img src="'+esc(c.icon)+'" loading="lazy" decoding="async" alt=""></span>';
  const option=(p,label,sel)=>'<option value="'+esc(p)+'"'+(p===sel?' selected':'')+'>'+esc(label)+'</option>';
  function controls(s){
    const scopes=[['all','全部历程'],['current','当前版本'],...s.phases.map(p=>[p.start,p.topic==='赛季之星'?'巨星之路':p.topic])];
    const available=scopedPatches(s),all=rowsFor(s,true),counts={};for(const r of all)counts[r.card.rarity]=(counts[r.card.rarity]||0)+1;
    return '<header class="ab-controls"><div class="ab-toolbar"><h2>海克斯图鉴 <small>'+s.data.items.size+'</small></h2><label class="ab-search"><span class="sr-only">搜索海克斯</span><input type="search" data-ab-search placeholder="搜索名称、效果或编号…" value="'+esc(s.query)+'"></label><label class="ab-version"><span class="sr-only">资料版本</span><select data-ab-version>'+option('all',s.scope==='all'?'全部版本':s.scope==='current'?s.display(s.data.latest):'阶段全部版本',s.patch)+[...available].reverse().map(p=>option(p,s.display(p),s.patch)).join('')+'</select></label></div>'+
      '<nav class="ab-scopes" aria-label="活动阶段">'+scopes.map(([key,name])=>'<button type="button" data-ab-scope="'+key+'" aria-pressed="'+(s.scope===key)+'">'+name+'</button>').join('')+'</nav>'+
      '<div class="ab-tiers" role="group" aria-label="强化品质">'+Object.entries({'':'全部品质',...tiers}).map(([key,name])=>'<button type="button" data-ab-tier="'+key+'" aria-pressed="'+(s.tier===key)+'" data-rarity="'+key+'">'+name+' <small>'+ (key?(counts[key]||0):all.length)+'</small></button>').join('')+'</div></header>';
  }
  function tile(row,s){
    const {item,card}=row,old=!item.revisions.has(s.data.latest);
    return '<button type="button" class="ab-card era-card" data-rarity="'+card.rarity+'" data-ab-pick="'+esc(item.key)+'" aria-pressed="'+(s.selected===item.key)+'" aria-controls="augmentDetail">'+hex(card)+'<span class="ab-card-copy"><strong>'+esc(card.name)+'</strong><span class="ab-card-meta"><span>'+tiers[card.rarity]+'</span>'+(old?'<span class="ab-old">历史收录</span>':'')+'</span></span></button>';
  }
  function detail(s,rows){
    const row=rows.find(r=>r.item.key===s.selected);if(!row)return '<p class="ab-empty">选择一个海克斯查看完整效果。</p>';
    const {item}=row,p=row.revisions.includes(s.revision)?s.revision:row.patch,c=item.revisions.get(p);
    const phases=s.phases.filter(e=>[...item.revisions.keys()].some(v=>rank(v)>=rank(e.start)&&rank(v)<=rank(e.end)));
    return '<header class="ab-detail-bar"><b>强化档案 <small>AUGMENT FILE</small></b><button type="button" data-ab-list>← 返回列表</button></header>'+
      '<div class="ab-detail" data-ab-patch="'+p+'" data-rarity="'+c.rarity+'"><header>'+hex(c)+'<div><span class="era-tier">'+tiers[c.rarity]+'</span><h3 tabindex="-1">'+esc(c.name)+'</h3><small>'+ (item.revisions.has(s.data.latest)?'当前收录':'历史收录')+' · #'+c.id+'</small></div></header>'+
      '<div class="ab-effect-heading"><h4>强化效果</h4><label><span class="sr-only">查看效果版本</span><select data-ab-revision>'+[...row.revisions].reverse().map(v=>option(v,s.display(v),p)).join('')+'</select></label></div><p class="ab-effect">'+esc(c.description)+'</p>'+
      '<dl class="ab-history"><div><dt>首次收录</dt><dd>'+esc(s.display(item.first))+'</dd></div><div><dt>最近收录</dt><dd>'+esc(s.display(item.last))+'</dd></div></dl>'+
      '<section class="ab-phases"><h4>出现阶段</h4>'+phases.map(e=>'<span>'+esc(e.topic==='赛季之星'?'巨星之路':e.topic)+'</span>').join('')+'</section></div>';
  }
  function contents(s){
    const rows=rowsFor(s);if(!rows.some(r=>r.item.key===s.selected)){s.selected=rows[0]?.item.key||'';s.revision='';}
    return controls(s)+'<div class="ab-split"><section class="era-cards ab-browser"><div class="ab-count"><span role="status">'+rows.length+' 项海克斯</span><small>'+ (s.patch!=='all'?esc(s.display(s.patch)):s.scope==='all'?'全历史收录':s.scope==='current'?'当前版本收录':'阶段完整收录')+'</small></div><div class="ab-list-scroll" tabindex="0" aria-label="全部匹配海克斯，可滚动浏览"><div class="ab-grid">'+(rows.length?rows.map(r=>tile(r,s)).join(''):'<p class="ab-empty">没有找到，试试其他关键词或选择全部历程。</p>')+'</div></div></section><aside id="augmentDetail" class="ab-workbench">'+detail(s,rows)+'</aside></div>'+
      '<footer class="ab-footer"><details><summary>资料说明</summary><p>按 '+s.data.patches.length+' 个客户端补丁归档。同一强化按历史版本保留效果；退出当前列表的强化仍可通过全部历程查阅。乐队技能槽位在地图与城邦规则中单独展示。</p></details></footer>';
  }
  function render(archive,rawPatch,phases,display){
    lastContext={archive,phases,display};const s=stateFor(lastContext,rawPatch);
    return '<section class="mayhem-era augments-book" data-augment-browser data-era-archive data-era-view="augments" data-era-patch="'+esc(s.patch)+'">'+contents(s)+'</section>';
  }
  function bind(container){
    const root=container.querySelector('[data-augment-browser]');if(!root||states.has(root)||!lastContext)return;
    const s=stateFor(lastContext,root.dataset.eraPatch);states.set(root,s);root.innerHTML=contents(s);
    function draw(focus){
      const input=root.querySelector('[data-ab-search]'),cursor=input?.selectionStart;
      root.innerHTML=contents(s);root.classList.toggle('ab-detail-active',s.mobile);
      if(focus){const node=root.querySelector(focus);node?.focus({preventScroll:true});if(node?.matches('[data-ab-search]')){try{node.setSelectionRange(cursor,cursor);}catch{}}}
    }
    function pick(key){
      s.selected=key;s.revision='';const rows=rowsFor(s);
      root.querySelector('.ab-workbench').innerHTML=detail(s,rows);
      root.querySelectorAll('[data-ab-pick]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.abPick===key)));
      if(matchMedia('(max-width:899px)').matches){s.mobile=true;root.classList.add('ab-detail-active');root.querySelector('.ab-detail h3')?.focus({preventScroll:true});}
    }
    root.addEventListener('input',e=>{if(e.target.matches('[data-ab-search]')){s.query=e.target.value;s.mobile=false;draw('[data-ab-search]');}});
    root.addEventListener('change',e=>{
      if(e.target.matches('[data-ab-version]')){s.patch=e.target.value;s.revision='';s.mobile=false;draw('[data-ab-version]');}
      if(e.target.matches('[data-ab-revision]')){s.revision=e.target.value;root.querySelector('.ab-workbench').innerHTML=detail(s,rowsFor(s));root.querySelector('[data-ab-revision]').focus({preventScroll:true});}
    });
    root.addEventListener('click',e=>{
      const b=e.target.closest('button');if(!b)return;
      if(b.hasAttribute('data-ab-pick'))pick(b.dataset.abPick);
      if(b.hasAttribute('data-ab-scope')){s.scope=b.dataset.abScope;s.patch='all';s.revision='';s.mobile=false;draw('[data-ab-scope][aria-pressed=true]');}
      if(b.hasAttribute('data-ab-tier')){s.tier=b.dataset.abTier;s.mobile=false;draw('[data-ab-tier][aria-pressed=true]');}
      if(b.hasAttribute('data-ab-list')){s.mobile=false;root.classList.remove('ab-detail-active');root.querySelector('[data-ab-pick][aria-pressed=true]')?.focus({preventScroll:true});}
    });
  }
  window.AugmentBrowser=Object.freeze({render,bind});
})();
