/* Public KIWI mode catalogues. Display versions are separate from game file versions. */
(() => {
  'use strict';
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const tier = {silver:'白银',gold:'黄金',prism:'棱彩'};
  const latest = '16.23';
  const eras = [
    {start:'15.21',end:'16.2',name:'海斗初登场',about:'出门时选择第一个强化，随后在 7、11、15 级继续选择。桥上的装备和强化共同决定这一局的打法。',cn:37070614},
    {start:'16.3',end:'16.11',name:'强化套装',about:'同一套装的强化可以激活额外效果。局外进度也能解锁新的强化选项。',cn:37076766},
    {start:'16.12',end:'16.20',name:'技能与任务',about:'技能强化直接改变英雄的招式，多阶任务强化随局内目标进化。原有套装退场，大法师、叠角龙等效果改为独立强化。',cn:37088140},
    {start:'16.21',end:latest,name:'巨星之路',about:'每局由一组赛季之星改变全场规则。乐队任务推进局外巨星咖位，局内仍然分别选择英雄强化。',cn:37099805},
  ];
  const classic = {start:'16.15',end:'16.16',name:'经典限时海斗',about:'独立队列采用经典主题地图、装备和强化，英雄使用现代技能组。本页收录该队列开放时的两版客户端档案。'};
  const notes = {'16.21':'八组赛季之星登台。屠夫之桥和莲华栈桥暂时移出轮换。',
    '16.22':'超级粉丝加入，等级上限升至 21 级。屠夫之桥与莲华栈桥恢复轮换。',
    '16.23':'比特狂飙、执事乐队、彼岸灵花和音乐大师加入。超级粉丝经验加成提高到 60%，真实伤害每队每局最多掉落一个棱彩锻造器。'};
  const notices = {'16.21':37099805,'16.22':37101296,'16.23':37102797};
  const bridgeSource = 'https://www.leagueoflegends.com/en-us/news/dev/dev-all-random-all-mid-blind-bridge/';
  const subeventSource = 'https://www.leagueoflegends.com/en-us/news/dev/tldw-classic-mayhem-more-dev-update/';
  const notice = id => 'https://lol.qq.com/gicp/news/410/'+id+'.html';
  const rank = patch => {const [major,minor]=String(patch).split('.').map(Number);return major*100+minor;};
  function clientPatch(raw) {
    const match = /^(15|16|25|26)\.(\d{1,2})(?:\.\d+)*$/.exec(String(raw||'').trim());
    return match ? (Number(match[1]) >= 25 ? Number(match[1])-10 : Number(match[1]))+'.'+Number(match[2]) : '';
  }
  const verifiedLabels = {'15.21':'15.21','16.3':'26.3','16.12':'26.12','16.15':'26.15','16.21':'26.21','16.22':'26.22','16.23':'26.23'};
  const display = patch => {
    const label=window.PatchLabels?.name(patch);
    return label && !label.startsWith('客户端 ') ? label : verifiedLabels[patch]||'客户端 '+patch;
  };
  const inEra = (p,e) => rank(p)>=rank(e.start) && rank(p)<=rank(e.end);
  const phase = p => eras.find(e=>inEra(p,e));
  const slotID = slot => Number(slot?.augment_id??slot);
  // Verified against the 3 shipped KIWI archives. The generic option has no localized name.
  const pentakillSlots = {3170:'Q',3171:'W',3172:'E',3173:'R',3176:'Generic'};
  function ruleSlot(id,patch) {
    const p=clientPatch(patch), key=pentakillSlots[slotID(id)];
    if(!key || !Object.hasOwn(notes,p)) return null;
    return {key:'Pentakill',name:key==='Generic'?'五杀乐队 · 技能强化槽':'五杀乐队 · '+key+' 技能强化',skill:key};
  }
  const isRuleSlot = (id,p) => Boolean(ruleSlot(id,p));
  let archive, request;
  function ready() {
    if (!request) request = fetch('/ui/mayhem-archive.json').then(r=>{
      if(!r.ok) throw Error('模式图鉴暂时读取失败');
      return r.json();
    }).then(value=>{
      if(value.schema!==1 || !value.patches?.[latest] || !Array.isArray(value.cards)) throw Error('模式图鉴格式无效');
      archive=value;return true;
    }).catch(()=>{request=null;return false;});
    return request;
  }
  const indices = new Map();
  function augment(id,patch) {
    const p=clientPatch(patch), snapshot=archive?.patches[p];
    if(!snapshot) return null;
    if(!indices.has(p)) {
      const group=new Map();
      for(const i of snapshot.cards) {
        const card=archive.cards[i], previous=group.get(card.id);
        if(!previous)group.set(card.id,card);
        else group.set(card.id,{id:card.id,name:'同号强化 #'+card.id,rarity:'unknown',icon:'/game-assets/unknown.svg',description:'本版客户端对「'+previous.name+'」和「'+card.name+'」使用同一 ID，无法根据结算编号判定。'});
      }
      indices.set(p,group);
    }
    return indices.get(p).get(Number(id))||null;
  }
  const maps = {'mapskin_ha_bilgewater':'屠夫之桥','mapskin_map12_bloom':'莲华栈桥','mapskin_map12_jade':'经典主题地图'};
  const mapEffects = {'屠夫之桥':'基地大炮可发射英雄并击飞落点敌人。桥中央的能量花可返还部分技能冷却并给予护盾。','莲华栈桥':'基地和桥中央设有灵花传送门，可快速切换位置。','嚎哭深渊':'从基地通过海克斯飞门前往前线。'};
  function identify(match,patch) {
    const p=clientPatch(patch||match.patch);
    const mutators = Array.isArray(match.details?.gameModeMutators)?match.details.gameModeMutators:[];
    const mapKeys = mutators.map(v=>String(v).toLowerCase());
    const mapName = mapKeys.map(k=>maps[k]).find(Boolean)||'';
    const bandKeys=new Set();
    const snapshot=archive?.patches[p];
    for(const band of snapshot?.bands||[]) {
      // Both are literal identifiers supplied by the mode's GuestOfHonor resources.
      const names = ['kiwis3_goh_'+band.key.toLowerCase(), ('Kiwi_GoH_'+band.key+'_Title').toLowerCase()];
      if(names.some(k=>mapKeys.includes(k))) bandKeys.add(band.key);
    }
    for(const participant of match.participants||[]){
      if((participant.augments||[]).some(a=>isRuleSlot(a,p))) bandKeys.add('Pentakill');
    }
    const band=bandKeys.size===1?(snapshot?.bands||[]).find(b=>b.key===[...bandKeys][0]):null;
    return {mapName,band,patch:p,conflict:bandKeys.size>1};
  }
  function matchRules(match,patch) {
    const {mapName,band,patch:p,conflict}=identify(match,patch);
    if (!mapName && !Object.hasOwn(notes,p)) return '';
    const result = band?escape(band.name):conflict?'乐队记录不一致':'本局乐队未记录';
    return '<div class="mayhem-match-rules">'+(mapName?'<span>地图 <b>'+escape(mapName)+'</b></span>':'')+
      (Object.hasOwn(notes,p)?'<span>赛季之星 '+(band?'<img src="'+escape(band.icon)+'" alt="">':'')+'<b>'+result+'</b></span>':'')+
      (band?'<small>'+escape(band.effect)+'</small>':'')+'</div>';
  }
  const image = (src,alt='',cls='')=>'<img class="'+cls+'" loading="lazy" decoding="async" src="'+escape(src)+'" alt="'+escape(alt)+'">';
  const sourceLink = (link,label)=>'<a href="'+escape(link)+'" target="_blank" rel="noopener noreferrer">'+escape(label)+' ↗</a>';
  const ordinary = (list,p)=>Array.isArray(list)?list.filter(s=>!isRuleSlot(s,p)):list;
  function bridges(p) {
    const available = p==='16.21'?['嚎哭深渊']:Object.keys(mapEffects);
    return '<details class="era-bridges"><summary>地图与地区机制 · '+available.join(' / ')+'</summary><dl>'+available.map(name=>
      '<dt>'+name+'</dt><dd>'+mapEffects[name]+'</dd>').join('')+'</dl>'+sourceLink(bridgeSource,'Riot 地图玩法说明')+'</details>';
  }
  function renderSets(snapshot) {
    if(!snapshot.sets.length) return '';
    const cards = new Map(snapshot.cards.map(i=>[archive.cards[i].id,archive.cards[i].name]));
    return '<section class="era-rules"><h3 id="mayhemRules" tabindex="-1">强化套装 <small>'+snapshot.sets.length+' 组</small></h3><div class="era-set-grid">'+snapshot.sets.map(set=>
      '<details class="era-set"><summary>'+image(set.icon)+'<strong>'+escape(set.name)+'</strong></summary><p>'+escape(set.effect)+'</p><small>套装成员</small><p>'+set.members.map(id=>escape(cards.get(id)||'#'+id)).join('、')+'</p></details>'
    ).join('')+'</div></section>';
  }
  function renderBands(snapshot) {
    if(!snapshot.bands.length)return '';
    return '<section class="era-rules"><h3 id="mayhemRules" tabindex="-1">赛季之星 <small>'+snapshot.bands.length+' 组乐队</small></h3><div class="era-band-grid">'+snapshot.bands.map(b=>
      '<article class="era-band"><figure>'+image(b.art.image,b.art.caption,'era-band-art')+'<figcaption>'+escape(b.art.caption)+'</figcaption></figure><div class="era-band-copy"><header>'+image(b.icon,'','era-band-icon')+'<h4>'+escape(b.name)+'</h4></header><p>'+escape(b.effect)+'</p></div></article>'
    ).join('')+'</div></section>';
  }
  function options(values,current,describe) {return values.map(v=>'<option value="'+escape(v)+'"'+(current===v?' selected':'')+'>'+escape(describe(v))+'</option>').join('');}
  const rootState=new WeakMap();
  function render(bundle, rawPatch, opts={}) {
    const p=clientPatch(rawPatch)||(!rawPatch||rawPatch==='all'||rawPatch==='latest'?latest:'');
    if(!archive) return '<div class="era-empty" role="status">模式图鉴暂未载入。<button type="button" data-era-retry>重新读取</button></div>';
    const initialClassic=opts.classic===true && archive.patches[p+'-classic'];
    const snapshot=archive.patches[p+(initialClassic?'-classic':'')], era=initialClassic?classic:phase(p);
    const navigation='<nav class="era-nav" aria-label="按活动阶段浏览">'+eras.map(e=>
      '<button type="button" data-era-pick="'+(e===eras[3]?latest:e.start)+'" aria-pressed="'+Boolean(e===era)+'">'+escape(e.name)+' <small>'+display(e.start)+' 起</small></button>'
    ).join('')+'<button type="button" data-era-pick="16.15-classic" aria-pressed="'+Boolean(initialClassic)+'">经典限时海斗 <small>独立队列</small></button></nav>';
    if(!era||!snapshot) return '<section class="mayhem-era" data-era-archive>'+navigation+'<p class="era-empty">当前所选版本没有可核验的模式档案。请选择一个已收录的活动阶段。</p></section>';
    const patches=Object.keys(archive.patches).filter(k=>!k.endsWith('-classic')&&inEra(k,era));
    const link=initialClassic?subeventSource:notice(notices[p]||era.cn);
    const guidance = (!initialClassic && p==='16.15')?'<p><button type="button" data-era-pick="16.15-classic">查看同期独立队列 · 经典限时海斗 →</button></p>':'';
    const archiveLink=archive.sources[snapshot.sources[0]].url;
    return '<section class="mayhem-era" data-era-archive data-era-patch="'+p+'" data-era-classic="'+Boolean(initialClassic)+'">'+navigation+
      '<div class="era-intro"><div><h2>'+escape(era.name)+'</h2><p>'+escape(era.about)+'</p>'+
      (notes[p]?'<p>'+escape(notes[p])+'</p>':'')+(p==='16.7'?'<p>愚人节期间，魄罗会追着囤积零食的玩家讨食，闪现会留下表情残影。 '+sourceLink('https://www.leagueoflegends.com/en-us/news/game-updates/league-of-legends-patch-26-7-notes/','活动说明')+'</p>':'')+guidance+'</div><div class="era-source"><label>资料版本 <select data-era-version>'+options(patches,p,display)+'</select></label>'+
      sourceLink(link,initialClassic?'Riot 开发者公告':'国服活动公告')+sourceLink(archiveLink,'本版客户端档案')+'</div></div>'+
      (initialClassic?'':bridges(p))+
      (snapshot.bands.length || snapshot.sets.length?'<div class="era-jumps"><button type="button" data-era-jump="mayhemRules">'+(snapshot.bands.length?'查看乐队规则':'查看套装效果')+'</button><button type="button" data-era-jump="mayhemAugments">跳到强化图鉴 ↓</button></div>':'')+
      renderBands(snapshot)+renderSets(snapshot)+'<section class="era-cards"><h3 id="mayhemAugments" tabindex="-1">本版强化图鉴 <small>'+snapshot.cards.length+' 项</small></h3>'+
      '<div class="era-filters"><label>搜索强化<input type="search" data-era-search placeholder="名称、效果或 ID"></label><label>品质<select data-era-tier><option value="">全部品质</option>'+options(Object.keys(tier),'',k=>tier[k])+'</select></label></div>'+
      '<div data-era-results>'+cardResults(snapshot,'','',1)+'</div></section></section>';
  }
  function cardResults(snap,q,rarity,page) {
    const query=q.trim().toLowerCase();
    const cards=snap.cards.map(i=>archive.cards[i]).filter(c=>(!rarity||c.rarity===rarity)&&(!query||[c.name,c.description,c.id].join(' ').toLowerCase().includes(query)));
    const last=Math.max(1,Math.ceil(cards.length/24));
    page=Math.min(Math.max(1,page),last);
    return '<div class="era-list-header"><span role="status">'+cards.length+' 项 · 第 '+page+' / '+last+' 页</span></div><div class="era-card-grid">'+cards.slice((page-1)*24,page*24).map(c=>
      '<article class="era-card"><div class="era-hex '+c.rarity+'">'+image(c.icon)+'</div><div><small>'+tier[c.rarity]+' · #'+c.id+'</small><h4>'+escape(c.name)+'</h4><p>'+escape(c.description||'本版客户端未提供效果说明。')+'</p></div></article>'
    ).join('')+'</div>'+(cards.length?'':'<p class="era-empty">没有匹配的强化。</p>')+
      (last>1?'<div class="era-pager"><button type="button" data-era-page="'+(page-1)+'" '+(page===1?'disabled':'')+'>上一页</button><button type="button" data-era-page="'+(page+1)+'" '+(page===last?'disabled':'')+'>下一页</button></div>':'');
  }
  function bind(container) {
    if(!container||rootState.has(container)) return;
    rootState.set(container,true);
    function switchPatch(value) {
      const root=container.querySelector('[data-era-archive]'), replacement=render(null,value.split('-')[0],{classic:value.endsWith('-classic')});
      if(root) root.outerHTML=replacement;else container.innerHTML=replacement;
    }
    function filter(page) {
      const root=container.querySelector('[data-era-archive]');
      const s=archive?.patches[root?.dataset.eraPatch+(root?.dataset.eraClassic==='true'?'-classic':'')];
      if(!s)return;
      root.querySelector('[data-era-results]').innerHTML=cardResults(s,root.querySelector('[data-era-search]').value,root.querySelector('[data-era-tier]').value,page);
    }
    container.addEventListener('click',event=>{
      const button=event.target.closest('button');
      if(!button)return;
      if(button.hasAttribute('data-era-pick')) switchPatch(button.dataset.eraPick);
      if(button.hasAttribute('data-era-page')) filter(Number(button.dataset.eraPage));
      if(button.hasAttribute('data-era-jump')) container.querySelector('#'+button.dataset.eraJump)?.focus();
      if(button.hasAttribute('data-era-retry'))ready().then(ok=>{if(ok)switchPatch(latest);});
    });
    container.addEventListener('change',event=>{
      if(event.target.matches('[data-era-version]')) switchPatch(event.target.value+(event.target.closest('[data-era-classic]').dataset.eraClassic==='true'?'-classic':''));
      if(event.target.matches('[data-era-tier]')) filter(1);
    });
    container.addEventListener('input',event=>{if(event.target.matches('[data-era-search]'))filter(1);});
  }
  const bandIcon=(key,p)=>archive?.patches[clientPatch(p)]?.bands.find(b=>b.key===key)?.icon;
  window.MayhemEras=Object.freeze({ready,render,bind,isRuleSlot,ruleSlot,ordinary,augment,identify,matchRules,clientPatch,bandIcon,hasPatch:p=>Boolean(archive?.patches[clientPatch(p)])});
})();
