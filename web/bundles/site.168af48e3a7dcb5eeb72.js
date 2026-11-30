window.SiteResources=Object.freeze({"/game-assets/manifest.json": "/game-assets/snapshots/81951102fab6f599f1e3754c29a57f5a63e559659af2de36658db910b72d50b0.json", "/ui/mayhem-archive.json": "/game-assets/snapshots/2219c96ca4281396ce5bf4400832a4cdea566965544c040091c1511e167aa8f9.json"});
/* /ui/patch-labels.js */
/* Client keys stay unchanged; release labels use one season numbering system. */
(() => {
  const labels = new Map(), majors = new Map();
  // Product naming: 2025 uses client 15.x, 2026 uses 26.x.
  // Client/API/resource keys remain 15.x / 16.x; never rewrite stored data.
  const seasons = {'15':'15','16':'26','25':'15','26':'26'};
  function release(value) {
    const match=/^(15|16|25|26)\.(\d+)(?:\.\d+)*$/.exec(String(value));
    return match ? seasons[match[1]]+'.'+Number(match[2]) : '';
  }
  const ready = fetch('/data-catalog/announcements/patches.json', {signal:AbortSignal.timeout(5000)})
    .then(response => response.ok ? response.json() : null)
    .then(patches => {
      for (const [key, label] of Object.entries(patches || {})) {
        if (!/^\d+\.\d+$/.test(key) || typeof label !== 'string' || !/^\d+[.\dA-Za-z-]*$/.test(label)) continue;
        labels.set(key, label);
        majors.set(key.split('.')[0], label.split('.')[0]);
      }
    }).catch(() => {});
  function major(value) { return seasons[String(value)] || majors.get(String(value)) || String(value); }
  function name(value) {
    if (value === 'all') return '全部版本';
    if (value === 'unknown') return '版本未知';
    if (!value) return '—';
    if (String(value).endsWith('.*')) return major(value.split('.')[0])+' 系列';
    return release(value) || labels.get(value) || String(value);
  }
  function series(value) {
    const m=String(value).split('.')[0],label=major(m);
    return (['15','25'].includes(m)?'2025 · ':['16','26'].includes(m)?'2026 · ':'')+label+' 系列';
  }
  window.PatchLabels = {ready, name, major, series};
})();

;
/* /ui/mayhem-eras.js */
/* Public KIWI mode catalogues. Display versions are separate from game file versions. */
(() => {
  'use strict';
  const D=window.MayhemDesign;
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const tier = {silver:'白银',gold:'黄金',prism:'棱彩'};
  const latest = '16.23';
  const eras = [
    {start:'15.21',end:'16.2',name:'15.21',topic:'海斗首发',date:'2025-10-23',about:'双方五人争夺一条兵线。出门先从三个强化符文中选一个，到 7、11、15 级各再选一次。阵亡回到商店时，即可领取已解锁的选择。',cn:37070614},
    {start:'16.3',end:'16.11',name:'26.3',topic:'强化符文套装',date:'2026-02-04',about:'收集同一套装中的 2 至 4 个强化，可以解锁新的加成。九组套装各有成员和触发门槛。海克斯乱斗通行证还会随游玩进度解锁更多强化。',cn:37076766},
    {start:'16.12',end:'16.20',name:'26.12',topic:'技能与任务符文',date:'2026-06-11',about:'技能强化会改变英雄的招式，例如让布里茨的 Q 发射三个钩爪。多阶任务可以在一局内反复进化。套装在这一版退场，大法师、叠角龙等加成成为独立强化。',cn:37088140},
    {start:'16.21',end:latest,name:'巨星之路',topic:'赛季之星',date:'2026-10-22',about:'每局都有一组赛季之星登台，双方共享这支乐队带来的规则。完成乐队任务会积累名气，提高巨星咖位，解锁更多乐队任务与奖励。',cn:37099805},
  ];
  const notes = {'16.21':'八组赛季之星登台。屠夫之桥和莲华栈桥暂时移出轮换。',
    '16.22':'超级粉丝加入，等级上限升至 21 级。屠夫之桥与莲华栈桥恢复轮换。',
    '16.23':'比特狂飙、执事乐队、彼岸灵花和音乐大师加入。超级粉丝经验加成提高到 60%，真实伤害每队每局最多掉落一个棱彩锻造器。'};
  const notices = {'16.21':37099805,'16.22':37101296,'16.23':37102797};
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
  const bandIntroductions=new Map();
  function ready() {
    if (!request) request = fetch(window.SiteResources?.['/ui/mayhem-archive.json']||'/ui/mayhem-archive.json',{signal:AbortSignal.timeout(15000)}).then(r=>{
      if(!r.ok) throw Error('模式图鉴暂时读取失败');
      return r.json();
    }).then(value=>{
      if(value.schema!==1 || !value.patches?.[latest] || !value.mapArt?.abyss || !value.mapReferences || !Array.isArray(value.cards)) throw Error('模式图鉴格式无效');
      for(const patch of Object.keys(value.patches).sort((a,b)=>rank(a)-rank(b))) {
        for(const band of value.patches[patch].bands)if(!bandIntroductions.has(band.key))bandIntroductions.set(band.key,patch);
      }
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
  // Literal old-match identifiers remain readable; they do not populate the library.
  const maps = {'mapskin_ha_bilgewater':'屠夫之桥','mapskin_map12_bloom':'莲华栈桥','mapskin_map12_jade':'经典主题地图'};
  const bridgeCards = [
    {key:'abyss',name:'嚎哭深渊',feature:'海克斯飞门',effect:'从基地乘海克斯飞门直达己方外塔。外塔被摧毁后，飞门落点后移到己方水晶塔。'},
    {key:'bloom',name:'莲华栈桥',feature:'灵花传送门',effect:'灵花传送门连接基地与前线。桥中央也有传送门，靠近时会短暂加速，可借此突进或撤退。'},
    {key:'bilgewater',name:'屠夫之桥',feature:'基地大炮 · 能量花',effect:'基地大炮将英雄发射到前线，还能击飞落点的敌人。争夺桥中央的能量花，可回复部分技能冷却并获得护盾。'},
  ];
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
  function panelHeading(title, count = '') {
    return '<header class="era-section-heading"><h3>'+escape(title)+'</h3>'+(count?'<small>'+escape(count)+'</small>':'')+'</header>';
  }

  function artButton(art) {
    return '<button type="button" class="era-art-button" data-era-zoom="'+escape(art.image)+'" data-era-caption="'+escape(art.caption)+'" aria-label="放大原画：'+escape(art.caption)+'">'+image(art.image,art.caption,'era-band-art')+'<span class="era-art-caption">'+escape(art.caption)+' ⤢</span></button>';
  }
  const bandTags={Arcade:['机制 · 复活','经济 · 代币'],Debonair:['经济 · 金币'],LaIlusion:['保护 · 护盾'],Maestro:['强化 · 四选一'],Worlds:['成长 · 等级','成长 · 经验'],TrueDamage:['奖励 · 锻造器'],Pentakill:['战斗 · 技能强化'],KDA:['任务 · 奖励'],Heartsteel:['强化 · 贴纸加成'],Disco:['互动 · 跳舞','经济 · 金币'],CafeCuties:['团队 · 补给'],Bees:['经济 · 金币','回复 · 蜂蜜'],CommandLine:['强化 · 升级刷新']};
  function bandCard(b,p,index) {
    const debut=bandIntroductions.get(b.key),fresh=debut===p;
    return '<article class="era-band" data-band-batch="'+debut+'" data-new="'+fresh+'"><div class="era-band-copy"><span class="era-watermark" aria-hidden="true">'+String(index+1).padStart(2,'0')+'</span><span class="era-band-batch">'+escape(display(debut))+' '+(debut==='16.21'?'首发':'新增')+'</span><div class="era-band-main"><h4>'+escape(b.name)+'</h4><p>'+D.rich(b.effect,[],['复活','护盾','额外经验','金币','强化','代币'])+'</p></div><div class="era-mechanism-tags">'+(bandTags[b.key]||['赛季 · 规则']).map(t=>'<span>'+t+'</span>').join('')+'</div></div>'+artButton(b.art)+'</article>';
  }

  function bridges(snap,p) {
    const available = bridgeCards.filter(b=>snap.maps?.includes(b.key));
    if(!available.length)return '';
    const description=p==='16.21'?'本版海斗仅开放嚎哭深渊。屠夫之桥、莲华栈桥在 26.22 回归。':
      '本版海斗会随机进入下列一张地图。'+(snap.bands.length?'赛季之星为本局额外规则，可以出现在不同地图上。':'');
    const references=[...(snap.mapSources||[]),'map-mechanics'].map(key=>archive.mapReferences[key]).filter(Boolean);
    return '<section class="era-rules" data-era-maps>'+panelHeading('本版海斗地图',available.length+' 张地图')+
      '<p class="era-section-lead">'+escape(description)+'</p><div class="era-band-grid">'+
      available.map(b=>'<article class="era-map-card"><div><small>'+escape(b.feature)+'</small><h4>'+escape(b.name)+'</h4><p>'+escape(b.effect)+'</p></div>'+artButton(archive.mapArt[b.key])+'</article>').join('')+'</div>'+
      '<div class="era-footnotes">'+references.map(ref=>sourceLink(ref.url,ref.label)).join('')+'</div></section>';
  }

  function renderBands(snapshot,p) {
    const newestFirst=[...snapshot.bands].sort((a,b)=>rank(bandIntroductions.get(b.key))-rank(bandIntroductions.get(a.key)));
    const batches=new Map();for(const b of newestFirst){const debut=bandIntroductions.get(b.key);batches.set(debut,(batches.get(debut)||0)+1);}
    return '<section class="era-rules era-bands"><header class="era-band-heading"><h3>赛季之星 <span>'+snapshot.bands.length+' 支乐队</span></h3><div class="era-batch-filters" role="group" aria-label="乐队上线批次"><button type="button" data-era-batch="all" aria-pressed="true">全部 '+snapshot.bands.length+'</button>'+[...batches].map(([patch,n])=>'<button type="button" data-era-batch="'+patch+'" aria-pressed="false">'+display(patch)+' '+(patch==='16.21'?'首发':'新增')+' '+n+'</button>').join('')+'</div></header><div class="era-band-grid">'+newestFirst.map((b,i)=>bandCard(b,p,i)).join('')+'</div></section>';
  }

  function options(values,current,describe) {
    return values.map(v=>'<option value="'+escape(v)+'"'+(current===v?' selected':'')+'>'+escape(describe(v))+'</option>').join('');
  }

  function ruleControls(p,mode) {
    const patches=Object.keys(archive.patches).sort((a,b)=>rank(b)-rank(a)),majors=[...new Set(patches.map(v=>v.split('.')[0]))];
    const choices=majors.map(m=>'<optgroup label="'+escape(window.PatchLabels.series(m))+'">'+options(patches.filter(v=>v.startsWith(m+'.')),p,display)+'</optgroup>').join('');
    return '<header class="era-view-controls"><nav class="era-mode-tabs" aria-label="地图与城邦视图"><button type="button" data-era-mode="maps" aria-pressed="'+(mode==='maps')+'">查看地图</button><button type="button" data-era-mode="bands" aria-pressed="'+(mode==='bands')+'">查看城邦乐队</button></nav><label class="era-patch-select"><span>资料版本</span><select data-era-version>'+choices+'</select></label></header>';
  }
  function updates(era,p) {
    const dates={'16.21':'10.22','16.22':'11.05','16.23':'11.19'},patches=Object.keys(notes).filter(k=>inEra(k,era)).reverse();
    if(!patches.length)return '';
    const head=notes[p]?p:patches[0];
    return '<details class="era-updates"><summary><b>'+escape(display(head))+' · '+dates[head]+'</b><span>'+escape(notes[head])+'</span><small>全部增补 ('+patches.length+') ▾</small></summary><div class="era-update-timeline">'+patches.map(k=>'<article class="era-update-entry"><button type="button" data-era-pick="'+k+'" aria-pressed="'+(p===k)+'">'+escape(display(k))+'</button><div><small>2026.'+dates[k]+'</small><p>'+D.rich(notes[k])+'</p></div></article>').join('')+'</div></details>';
  }
  function rules(snap,era,p,mode) {
    const body=mode==='maps'?bridges(snap,p):snap.bands.length?
      '<header class="era-band-season"><span>HEADLINERS / 城邦乐队</span><h2>巨星之路</h2><p>每局一支乐队登台，双方共享这支乐队带来的规则。</p></header>'+updates(era,p)+renderBands(snap,p):
      '<div class="era-no-bands"><h3>'+escape(display(p))+' 尚未推出城邦乐队</h3><p>城邦乐队从 26.21 起登台。本版本可以查看海斗地图。</p><button type="button" data-era-mode="maps">查看本版地图 →</button></div>';
    return ruleControls(p,mode)+body+'<footer class="era-reference"><details><summary>资料说明与公告</summary>'+sourceLink(notice(notices[p]||era.cn),'相关国服公告')+'</details></footer><dialog class="era-lightbox" aria-label="完整原画"><button type="button" data-era-close aria-label="关闭原画">关闭 ×</button><figure><img alt=""><figcaption></figcaption></figure></dialog>';
  }

  function render(bundle,rawPatch,opts={}) {
    const view=opts.view==='augments'?'augments':'rules';
    const p=clientPatch(rawPatch)||(!rawPatch||rawPatch==='all'||rawPatch==='latest'?latest:'');
    const era=phase(p),mode=opts.mode==='maps'?'maps':'bands';
    const root='<section class="mayhem-era'+(view==='rules'?' mayhem-rules':'')+'" data-era-archive data-era-view="'+view+'" data-era-patch="'+escape(p)+'" data-era-request="'+escape(rawPatch||'all')+'" data-era-mode="'+mode+'">';
    if(!archive)return root+'<div class="era-empty" role="status">模式图鉴暂未载入。<button type="button" data-era-retry>重新读取</button></div></section>';
    const snap=archive.patches[p];
    if(!era||!snap)return root+'<p class="era-empty">当前所选版本没有可核验的模式档案。请选择一个已收录的版本。</p></section>';
    if(view==='augments')return window.AugmentBrowser.render(archive,rawPatch==='all'?'all':p,eras,display);
    return root+rules(snap,era,p,mode)+'</section>';
  }

  const bound=new WeakSet();
  function bind(container) {
    if(!container||bound.has(container))return;
    bound.add(container);
    window.AugmentBrowser?.bind(container);
    function switchPatch(root,value,focus,mode=root.dataset.eraMode) {
      const next=render(null,value,{view:root.dataset.eraView,mode});
      root.outerHTML=next;
      window.AugmentBrowser?.bind(container);
      if(focus)container.querySelector('[data-era-archive] '+focus)?.focus({preventScroll:true});
    }
    container.addEventListener('click',event=>{
      const dialog=event.target.closest('.era-lightbox');
      if(dialog){if(event.target===dialog||event.target.closest('[data-era-close]'))dialog.close();return;}
      const button=event.target.closest('button'),root=button?.closest('[data-era-archive]');
      if(!root)return;
      if(button.hasAttribute('data-era-mode'))switchPatch(root,root.dataset.eraPatch,'[data-era-mode][aria-pressed=true]',button.dataset.eraMode);
      if(button.hasAttribute('data-era-pick'))switchPatch(root,button.dataset.eraPick,'[data-era-pick][aria-pressed=true]');
      if(button.hasAttribute('data-era-batch')){
        const batch=button.dataset.eraBatch;root.querySelectorAll('[data-band-batch]').forEach(b=>b.hidden=batch!=='all'&&b.dataset.bandBatch!==batch);
        root.querySelectorAll('[data-era-batch]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
      }
      if(button.hasAttribute('data-era-zoom')){
        const modal=root.querySelector('.era-lightbox'),img=modal.querySelector('img');img.src=button.dataset.eraZoom;img.alt=button.dataset.eraCaption;modal.querySelector('figcaption').textContent=button.dataset.eraCaption;modal.showModal();
      }
      if(button.hasAttribute('data-era-retry'))ready().then(ok=>{if(ok && root.isConnected)switchPatch(root,root.dataset.eraRequest||root.dataset.eraPatch||latest);});
    });
    container.addEventListener('change',event=>{
      const root=event.target.closest('[data-era-archive]');
      if(!root)return;
      if(event.target.matches('[data-era-version]'))switchPatch(root,event.target.value,'[data-era-version]');
    });
  }
  const bandIcon=(key,p)=>archive?.patches[clientPatch(p)]?.bands.find(b=>b.key===key)?.icon;
  window.MayhemEras=Object.freeze({ready,render,bind,isRuleSlot,ruleSlot,ordinary,augment,identify,matchRules,clientPatch,bandIcon,hasPatch:p=>Boolean(archive?.patches[clientPatch(p)])});
})();

;
/* /game-assets/assets.js */
(() => {
  'use strict';
  const unknownIcon = '/game-assets/unknown.svg';
  const names = {champion:'英雄',item:'装备',augment:'强化',spell:'召唤师技能',rune:'符文'};
  let data = null;
  let load = null;
  const ready = () => load || (load = Promise.all([window.MayhemEras?.ready(), fetch(window.SiteResources?.['/game-assets/manifest.json']||'/game-assets/manifest.json', {credentials:'same-origin',signal:AbortSignal.timeout(15000)})
    .then(response => { if (!response.ok) throw new Error('游戏素材暂不可用'); return response.json(); })
    .then(value => { if (value.schemaVersion !== 1 || !value.current) throw new Error('游戏素材格式不支持'); data = value; return true; })
    .catch(() => false)]).then(([,ok])=>{if(!ok)load=null;return ok;}));
  function lookup(kind, id, patch) {
    const key = String(Number(id) || 0);
    const rawPatch = String(patch || '');
    const normalizedPatch = /^\d+\.\d+/.exec(rawPatch)?.[0] || '';
    if(kind==='augment') {
      const archive=window.MayhemEras, p=archive?.clientPatch(normalizedPatch);
      const rule=archive?.ruleSlot(id,p);
      if(rule) return {id:Number(id),name:rule.name,description:'五杀乐队的赛季之星技能升级。',icon:archive.bandIcon('Pentakill',p)||unknownIcon,kind:'rule',rarityLabel:'乐队规则',sourcePatch:p};
      const row=archive?.augment(id,p);
      if(row) return {...row,sourcePatch:p,sourceVersion:p,iconSourceVersion:p,descriptionSourcePatch:p,descriptionSource:'版本客户端档案',rarityLabel:({prism:'棱彩',gold:'黄金',silver:'白银'})[row.rarity],fallback:false};
      if(archive?.hasPatch(p) && Number(id)>0) return {id:Number(id),name:'未识别强化 #'+key,description:'本版海斗强化档案未收录该 ID。',icon:unknownIcon,unknown:true,rarity:'unknown',sourcePatch:p};
    }
    const reference = kind==='augment'?window.PublicData?.augment(key,normalizedPatch):null;
    const current = data?.current?.[kind]?.[key] || (reference?{id:Number(id),name:reference.name,description:'',icon:unknownIcon,sourceVersion:reference.sourcePatch,sourcePatch:reference.sourcePatch,rarity:({kPrismatic:'prism',kGold:'gold',kSilver:'silver'})[reference.tier]||reference.tier}:null);
    if (!current) return {id:Number(id)||0,name:(Number(id)===0?'未选择':'未知'+names[kind]+' #'+key),title:'',description:'',icon:unknownIcon,splash:unknownIcon,sourceVersion:'unknown',sourcePatch:'',iconSourceVersion:'unknown',fallback:true,unknown:true,rarity:'unknown',rarityLabel:'未知品质'};
    const historical = data?.versions?.[normalizedPatch]?.[kind]?.[key];
    const exact = normalizedPatch && (historical || normalizedPatch === current.sourcePatch);
    const result = {...current,...historical,fallback:Boolean(normalizedPatch&&!exact),unknown:false};
    // Client label is “标记”; use the familiar snowball name while retaining its exact meaning.
    if(kind==='spell' && key==='32') result.name='雪球（标记）';
    if(reference && (!historical?.description || reference.sourcePatch===normalizedPatch)) {
      const description=reference.description||reference.tooltip;
      if(description){
        result.description=description;
        result.descriptionSource='腾讯游戏静态资料';
        result.descriptionSourcePatch=reference.sourcePatch||'版本未声明 · '+String(reference.fetchedAt).slice(0,10)+' 采集';
      }
      if(reference.name&&!historical?.name)result.name=reference.name;
    }
    if (!String(result.name || '').trim()) result.name = names[kind]+' #'+key+'（名称待补充）';
    const iconPatch = /^\d+\.\d+/.exec(String(result.iconSourceVersion || ''))?.[0] || '';
    result.iconFallback = Boolean(normalizedPatch && normalizedPatch !== iconPatch);
    return result;
  }
  const api = {ready,version:()=>data?.currentVersion||'',currentPatch:()=>data?.currentPatch||'',unknownIcon};
  for (const kind of Object.keys(names)) api[kind]=(id,patch)=>lookup(kind,id,patch);
  window.HextechAssets=Object.freeze(api);
})();

;
/* /ui/game-ui.js */
/* Shared presentation helpers. Assets and descriptions are always treated as data. */
(() => {
 'use strict';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const number=v=>typeof v==='number'&&Number.isFinite(v);
 const fmt=(v,d=0)=>v===null||v===undefined||v===''?'—':number(Number(v))?Number(v).toLocaleString('zh-CN',{maximumFractionDigits:d}):String(v);
 const seconds=v=>number(v)?`${Math.floor(v/60)}:${String(Math.floor(v%60)).padStart(2,'0')}`:'—';
 const text=html=>new DOMParser().parseFromString(String(html||''),'text/html').body.textContent.replace(/\s+/g,' ').trim();
 const local=url=>typeof url==='string'&&url.startsWith('/')&&!url.startsWith('//')?url:'/game-assets/unknown.svg';
 const asset=(kind,id,patch)=>window.HextechAssets?.[kind]?.(id,patch)||{id,name:({champion:'英雄',item:'装备',augment:'强化',spell:'技能',rune:'符文'}[kind]||'素材')+' #'+id,icon:'/game-assets/unknown.svg',fallback:true};
 const description=a=>String(a?.description||a?.tooltip||'').replace(/%i:[^%\s]+%/gi,'').replace(/@[^@\n]+@|\{\{[^}\n]+\}\}|〔动态数值〕/g,'（动态数值）').trim()||'暂无说明。';
 function tile(kind,id,patch,{className='',label=false,empty=false}={}){
  const rule=kind==='augment'&&window.MayhemEras?.ruleSlot(id,patch);
  if(rule) return '<span class="era-skill-rule" title="'+esc(rule.name)+'">'+esc(rule.name)+'</span>';
  if(id===null||id===undefined)return '<span class="asset-uncollected">—</span>';
  if(Number(id)===0)return `<span class="asset-tile asset-${esc(kind)} asset-empty ${esc(className)}" aria-label="空槽位"><span>·</span></span>`;
  const a=asset(kind,id,patch),rarity=['silver','gold','prism'].includes(a.rarity)?a.rarity:'unknown';
  return `<span class="asset-wrap${label?' asset-with-label':''} ${esc(className)}"><span class="asset-tile asset-${esc(kind)} rarity-${rarity}" tabindex="0" role="img" aria-label="${esc(a.name)}" data-asset-kind="${esc(kind)}" data-asset-id="${esc(id)}" data-asset-patch="${esc(patch)}"><img src="${esc(local(a.icon))}" alt="" loading="lazy" decoding="async"><span class="asset-id-fallback">${esc(id)}</span></span>${label?`<span class="asset-label">${esc(a.name)}</span>`:''}</span>`;
 }
 const itemRow=(list,patch)=>!Array.isArray(list)?'<span class="asset-uncollected">装备尚未采集</span>':`<span class="equipment-row">${list.map(id=>tile('item',id,patch)).join('')}</span>`;
 const augmentRow=(list,patch,label=false)=>!Array.isArray(list)?'<span class="asset-uncollected">强化尚未采集</span>':!list.length?'<span class="asset-uncollected">本局未选择强化</span>':`<span class="augment-row">${list.map(a=>tile('augment',a.augment_id??a,patch,{label})).join('')}</span>`;
 function details(p){const d=p?.details||{};return {...(d.stats||{}),...d};}
 const get=(p,key,fallback)=>{const d=details(p);return d[key]??(fallback?p?.[fallback]:null)??null;};
 function name(p){const d=details(p);return d.riotIdGameName?(d.riotIdGameName+(d.riotIdTagline?'#'+d.riotIdTagline:'')):d.summonerName||d.gameName||'玩家 '+String(p?.puuid||'未知').slice(0,7);}
 function flatten(value,prefix='',result={}){if(value===null||typeof value!=='object'){result[prefix]=value;return result;}const entries=Array.isArray(value)?value.map((v,i)=>[String(i),v]):Object.entries(value);if(!entries.length)result[prefix]=Array.isArray(value)?'无记录':'无字段';for(const [key,v]of entries)flatten(v,prefix?prefix+'.'+key:key,result);return result;}
 let tooltip,active;
 function hide(){if(tooltip)tooltip.hidden=true;active?.removeAttribute('aria-describedby');active=null;}
 function show(el){
  if(active===el&&!tooltip?.hidden)return;
  hide();active=el;const a=asset(el.dataset.assetKind,Number(el.dataset.assetId),el.dataset.assetPatch);
  if(!tooltip){tooltip=document.createElement('div');tooltip.id='gameAssetTooltip';tooltip.className='game-asset-tooltip';tooltip.role='tooltip';document.body.append(tooltip);}
  tooltip.innerHTML=`<div class="asset-tooltip-heading"><img src="${esc(local(a.icon))}" alt=""><div><strong>${esc(a.name)}</strong>${el.dataset.assetKind==='augment'&&a.rarityLabel?`<small>${esc(a.rarityLabel)}</small>`:''}</div></div><p>${esc(description(a))}</p><span class="asset-tooltip-id">${esc(el.dataset.assetKind.toUpperCase())} / ${esc(a.id??el.dataset.assetId)}</span>`;
  tooltip.hidden=false;el.setAttribute('aria-describedby',tooltip.id);
  const r=el.getBoundingClientRect(),width=Math.min(330,innerWidth-24);tooltip.style.width=width+'px';tooltip.style.left=Math.min(innerWidth-width-12,Math.max(12,r.left))+'px';tooltip.style.top=Math.max(12,Math.min(innerHeight-tooltip.offsetHeight-12,r.bottom+9))+'px';
 }
 document.addEventListener('pointerover',e=>{const el=e.target.closest('[data-asset-kind]');if(el)show(el);});
 document.addEventListener('pointerout',e=>{if(e.target.closest('[data-asset-kind]')&&!e.relatedTarget?.closest('[data-asset-kind]'))hide();});
 document.addEventListener('focusin',e=>{const el=e.target.closest('[data-asset-kind]');if(el)show(el);});
 document.addEventListener('focusout',hide);document.addEventListener('keydown',e=>{if(e.key==='Escape')hide();});window.addEventListener('scroll',hide,true);window.addEventListener('resize',hide);
 document.addEventListener('error',e=>{if(e.target instanceof HTMLImageElement&&e.target.closest('.asset-tile'))e.target.remove();},true);
 window.GameUI={esc,fmt,seconds,text,description,local,asset,tile,itemRow,augmentRow,details,get,name,flatten,number,hideTooltip:hide};
})();

;
/* /ui/match-fields.js */
/* Labels for post-game fields. Missing values are never coerced to zero. */
(() => {
 const F=(key,label,unit='',help='',fallback='')=>({key,label,unit,help,fallback});
 const groups=[
 {key:'combat',label:'战斗表现',en:'COMBAT',fields:[F('kills','击杀','次','','kills'),F('deaths','死亡','次','','deaths'),F('assists','助攻','次','','assists'),F('$kda','KDA','', '（击杀 + 助攻）÷ 死亡；0 次死亡显示完美。'),F('$participation','参团率','%','（击杀 + 助攻）÷ 队伍总击杀；仅在己方 5 人击杀齐全时计算。'),F('largestKillingSpree','最大连续击杀','次'),F('killingSprees','连杀次数','次'),F('largestMultiKill','最高多杀','杀'),F('doubleKills','双杀','次'),F('tripleKills','三杀','次'),F('quadraKills','四杀','次'),F('pentaKills','五杀','次'),F('unrealKills','超五杀','次'),F('largestCriticalStrike','最大暴击','伤害'),F('firstBloodKill','第一滴血'),F('firstBloodAssist','一血助攻'),F('totalTimeSpentDead','死亡总时长','秒'),F('longestTimeSpentLiving','最长存活','秒')]},
 {key:'damage',label:'伤害输出',en:'DAMAGE',fields:[F('totalDamageDealtToChampions','对英雄总伤害','', '', 'damage_to_champions'),F('physicalDamageDealtToChampions','对英雄物理伤害'),F('magicDamageDealtToChampions','对英雄魔法伤害'),F('trueDamageDealtToChampions','对英雄真实伤害'),F('$damagePerMinute','每分钟英雄伤害','/ 分','英雄伤害 ÷ 对局分钟数。'),F('$damageShare','队伍伤害占比','%','本人对英雄伤害 ÷ 队伍已完整收录的对英雄总伤害。'),F('totalDamageDealt','造成总伤害','', '包括英雄、小兵、野怪等目标。'),F('physicalDamageDealt','造成物理伤害'),F('magicDamageDealt','造成魔法伤害'),F('trueDamageDealt','造成真实伤害'),F('damageDealtToObjectives','对目标伤害'),F('damageDealtToTurrets','对防御塔伤害'),F('damageDealtToBuildings','对建筑伤害')]},
 {key:'defense',label:'承伤、治疗与控制',en:'SURVIVAL / UTILITY',fields:[F('totalDamageTaken','承受总伤害','','','damage_taken'),F('physicalDamageTaken','承受物理伤害'),F('magicDamageTaken','承受魔法伤害'),F('trueDamageTaken','承受真实伤害'),F('damageSelfMitigated','自我减免伤害','', '游戏结算记录的自我减免量，与实际承受伤害为不同指标。'),F('totalHeal','总治疗量','','','healing'),F('totalHealsOnTeammates','给予队友的治疗'),F('totalDamageShieldedOnTeammates','给予队友的护盾'),F('totalUnitsHealed','治疗单位数','个'),F('timeCCingOthers','控制英雄时长','秒'),F('totalTimeCCDealt','总控制时长','秒'),F('totalTimeCrowdControlDealt','总群体控制时长','秒')]},
 {key:'economy',label:'经济与发育',en:'ECONOMY',fields:[F('goldEarned','获得金币','','','gold_earned'),F('goldSpent','花费金币'),F('$goldPerMinute','每分钟金币','/ 分'),F('totalMinionsKilled','小兵补刀','个'),F('neutralMinionsKilled','野怪击杀','个'),F('$csPerMinute','每分钟总补刀','/ 分'),F('totalAllyJungleMinionsKilled','己方野区补刀','个'),F('totalEnemyJungleMinionsKilled','敌方野区补刀','个'),F('champLevel','英雄等级','级'),F('champExperience','英雄经验'),F('itemsPurchased','购买装备次数','次'),F('consumablesPurchased','购买消耗品','个')]},
 {key:'objectives',label:'目标与视野',en:'OBJECTIVES / VISION',fields:[F('turretKills','摧毁防御塔','座'),F('turretTakedowns','参与摧毁防御塔','次'),F('inhibitorKills','摧毁水晶','座'),F('inhibitorTakedowns','参与摧毁水晶','次'),F('nexusKills','摧毁枢纽','次'),F('nexusTakedowns','参与摧毁枢纽','次'),F('baronKills','纳什男爵击杀','次'),F('dragonKills','巨龙击杀','次'),F('firstTowerKill','首塔击杀'),F('firstTowerAssist','首塔助攻'),F('firstInhibitorKill','首水晶击杀'),F('firstInhibitorAssist','首水晶助攻'),F('objectivesStolen','抢夺史诗野怪','次'),F('objectivesStolenAssists','抢夺史诗野怪助攻','次'),F('visionScore','视野得分'),F('wardsPlaced','放置守卫','个'),F('wardsKilled','摧毁守卫','个'),F('visionWardsBoughtInGame','购买控制守卫','个'),F('sightWardsBoughtInGame','购买侦查守卫','个'),F('detectorWardsPlaced','放置控制守卫','个')]},
 {key:'skills',label:'技能与对局状态',en:'SPELLS / GAME STATE',fields:[F('spell1Casts','Q 技能施放','次'),F('spell2Casts','W 技能施放','次'),F('spell3Casts','E 技能施放','次'),F('spell4Casts','R 技能施放','次'),F('summoner1Casts','召唤师技能 1 使用','次'),F('summoner2Casts','召唤师技能 2 使用','次'),F('timePlayed','实际游戏时长','秒'),F('gameEndedInSurrender','对局以投降结束'),F('gameEndedInEarlySurrender','对局提前投降结束'),F('teamEarlySurrendered','本队提前投降'),F('eligibleForProgression','计入进度'),F('teamId','队伍标识'),F('participantId','参与者编号'),F('playerSubteamId','子队伍标识'),F('subteamPlacement','子队伍名次')]}
 ];
 const labels={
 assists:'助攻',kills:'击杀',deaths:'死亡',win:'胜利',championId:'英雄 ID',championName:'英雄代号',champLevel:'英雄等级',champExperience:'英雄经验',summonerName:'召唤师名',riotIdGameName:'游戏昵称',riotIdTagline:'游戏标签',profileIcon:'头像 ID',summonerLevel:'召唤师等级',teamId:'队伍 ID',participantId:'参与者编号',spell1Id:'召唤师技能 1',spell2Id:'召唤师技能 2',role:'角色',lane:'分路',teamPosition:'队伍位置',individualPosition:'个人位置',puuid:'玩家标识',playerSubteamId:'子队伍 ID',subteamPlacement:'子队伍名次',placement:'名次',endOfGameResult:'结束类型',gameName:'对局名',gameCreation:'创建时间',gameCreationDate:'创建时间',gameDuration:'对局时长',gameStartTimestamp:'开始时间戳',gameEndTimestamp:'结束时间戳',gameVersion:'游戏版本',gameMode:'游戏模式',gameType:'对局类型',queueId:'队列 ID',mapId:'地图 ID',platformId:'区服',seasonId:'赛季 ID',gameModeMutators:'模式变体',teams:'队伍',objectives:'队伍目标',champion:'英雄',baron:'纳什男爵',dragon:'巨龙',horde:'虚空巢虫',riftHerald:'峡谷先锋',tower:'防御塔',inhibitor:'水晶',atakhan:'厄塔汗',nexus:'枢纽',vilemaw:'卑鄙之喉',bans:'禁用英雄',pickTurn:'禁用顺序',first:'首次击杀',perks:'符文',styles:'符文路线',selections:'符文选择',style:'路线 ID',description:'路线说明',perk:'符文 ID',var1:'结算计数 1',var2:'结算计数 2',var3:'结算计数 3',statPerks:'属性碎片',offense:'进攻碎片',flex:'灵活碎片',defense:'防御碎片',perkPrimaryStyle:'主系符文',perkSubStyle:'副系符文',statPerk0:'属性碎片 1',statPerk1:'属性碎片 2',statPerk2:'属性碎片 3',challenges:'额外结算指标',missions:'任务计数',stats:'结算统计',timeline:'分段结算',combatPlayerScore:'战斗评分（游戏字段）',objectivePlayerScore:'目标评分（游戏字段）',totalPlayerScore:'总评分（游戏字段）',totalScoreRank:'评分名次（游戏字段）',roleBoundItem:'角色绑定物品',highestAchievedSeasonTier:'赛季最高段位',playerScore0:'内部评分 0',playerScore1:'内部评分 1',playerScore2:'内部评分 2',playerScore3:'内部评分 3',playerScore4:'内部评分 4',playerScore5:'内部评分 5',playerScore6:'内部评分 6',playerScore7:'内部评分 7',playerScore8:'内部评分 8',playerScore9:'内部评分 9',causedEarlySurrender:'触发提前投降',causedGameEndFromIGNBSurrender:'触发特殊投降结束',earlySurrenderAccomplice:'参与提前投降',gameEndedInIGNBSurrender:'特殊投降结束',wasSevereTransgressor:'游戏行为状态',allInPings:'进攻信号',assistMePings:'请求协助信号',baitPings:'诱敌信号',basicPings:'基础信号',commandPings:'指令信号',dangerPings:'危险信号',enemyMissingPings:'敌人消失信号',enemyVisionPings:'敌方视野信号',getBackPings:'撤退信号',holdPings:'坚守信号',needVisionPings:'需要视野信号',onMyWayPings:'正在路上信号',pushPings:'推进信号',retreatPings:'撤退信号',visionClearedPings:'视野已清除信号',damagePerMinute:'每分钟伤害',damageTakenOnTeamPercentage:'队伍承伤占比',teamDamagePercentage:'队伍伤害占比',goldPerMinute:'每分钟金币',kda:'KDA',killParticipation:'参团率',maxCsAdvantageOnLaneOpponent:'最大对位补刀优势',maxLevelLeadLaneOpponent:'最大对位等级优势',skillshotsDodged:'躲避技能数',skillshotsHit:'技能命中数',snowballsHit:'雪球命中',soloKills:'单杀',abilityUses:'技能使用次数',buffsStolen:'偷取增益',controlWardsPlaced:'放置控制守卫',effectiveHealAndShielding:'有效治疗与护盾',enemyChampionImmobilizations:'使敌方英雄无法移动次数',epicMonsterSteals:'史诗野怪抢夺',epicMonsterStealAssists:'史诗野怪抢夺助攻',epicMonsterKillsNearEnemyJungler:'敌方打野附近史诗野怪击杀',epicMonsterKillsWithin30SecondsOfSpawn:'刷新后 30 秒内史诗野怪击杀',firstTurretKilled:'首座防御塔击杀',firstTurretKilledTime:'首塔时间',fullTeamTakedown:'全队参与击杀',gameLength:'对局时长',immobilizeAndKillWithAlly:'控制后配合队友击杀',initialBuffCount:'前期增益数',initialCrabCount:'前期河蟹数',jungleCsBefore10Minutes:'10 分钟前野怪补刀',junglerKillsEarlyJungle:'早期野区击杀打野',junglerTakedownsNearDamagedEpicMonster:'史诗野怪附近击杀打野',killsNearEnemyTurret:'敌塔附近击杀',killsOnLanersEarlyJungleAsJungler:'打野早期击杀线上英雄',killsOnOtherLanesEarlyJungleAsLaner:'线上英雄早期跨路击杀',killsOnRecentlyHealedByAramPack:'击杀刚获治疗包的英雄',killsUnderOwnTurret:'己方塔下击杀',laneMinionsFirst10Minutes:'10 分钟前线上补刀',legendaryCount:'超神次数',lostAnInhibitor:'己方水晶被摧毁',multiKillOneSpell:'单次技能多杀',multikills:'多杀次数',multikillsAfterAggressiveFlash:'进攻闪现后多杀',mythicItemUsed:'神话装备 ID',outerTurretExecutesBefore10Minutes:'10 分钟前外塔处决',perfectDragonSoulsTaken:'完美龙魂',perfectGame:'完美对局',pickKillWithAlly:'配合队友抓单',poroExplosions:'魄罗爆炸',quickCleanse:'快速净化',quickFirstTurret:'快速首塔',quickSoloKills:'快速单杀',riftHeraldTakedowns:'峡谷先锋参与击杀',saveAllyFromDeath:'挽救队友',scuttleCrabKills:'河道蟹击杀',shortestTimeToAceFromFirstTakedown:'首次击杀至团灭最短时间',soloBaronKills:'单人男爵',soloTurretsLategame:'后期单人拆塔',stealthWardsPlaced:'放置隐形守卫',survivedSingleDigitHpCount:'个位数生命存活',survivedThreeImmobilizesInFight:'团战承受三次控制存活',takedownOnFirstTurret:'参与首塔',takedowns:'参与击杀',takedownsAfterGainingLevelAdvantage:'等级优势后参与击杀',takedownsBeforeJungleMinionSpawn:'野怪出生前参与击杀',takedownsFirstXMinutes:'早期参与击杀',takedownsInAlcove:'凹室参与击杀',takedownsInEnemyFountain:'敌方泉水参与击杀',teamBaronKills:'队伍男爵击杀',teamElderDragonKills:'队伍远古龙击杀',teamRiftHeraldKills:'队伍峡谷先锋击杀',threeWardsOneSweeperCount:'一次扫描排三眼',totalDamageTaken:'承受伤害',turretPlatesTaken:'获得塔皮',turretTakedowns:'参与拆塔',turretsTakenWithRiftHerald:'先锋参与拆塔',twentyMinionsIn3SecondsCount:'3 秒内 20 补刀',unseenRecalls:'未被发现的回城',visionScoreAdvantageLaneOpponent:'对位视野优势',visionScorePerMinute:'每分钟视野分',wardTakedowns:'摧毁守卫',wardTakedownsBefore20M:'20 分钟前摧毁守卫',wardsGuarded:'保护守卫',12:'12',fistBumpPings:'碰拳信号'
 };
 Object.assign(labels,{
 '12AssistStreakCount':'连续 12 次助攻次数',HealFromMapSources:'地图来源治疗',InfernalScalePickup:'拾取炼狱余烬',SWARM_DefeatAatrox:'无尽狂潮：击败亚托克斯',SWARM_DefeatBriar:'无尽狂潮：击败贝蕾亚',SWARM_DefeatMiniBosses:'无尽狂潮：击败小首领',SWARM_EvolveWeapon:'无尽狂潮：进化武器',SWARM_Have3Passives:'无尽狂潮：拥有 3 项被动',SWARM_KillEnemy:'无尽狂潮：击杀敌人',SWARM_PickupGold:'无尽狂潮：拾取金币',SWARM_ReachLevel50:'无尽狂潮：达到 50 级',SWARM_Survive15Min:'无尽狂潮：存活 15 分钟',SWARM_WinWith5EvolvedWeapons:'无尽狂潮：5 把进化武器获胜',acesBefore15Minutes:'15 分钟前团灭敌方',alliedJungleMonsterKills:'己方野区野怪击杀',baronTakedowns:'参与击杀男爵',blastConeOppositeOpponentCount:'爆炸果实与敌人反向位移',bountyGold:'赏金收入',completeSupportQuestInTime:'及时完成辅助任务',dancedWithRiftHerald:'与峡谷先锋共舞',deathsByEnemyChamps:'被敌方英雄击杀',dodgeSkillShotsSmallWindow:'短时间内躲避技能',doubleAces:'双方同时团灭',dragonTakedowns:'参与击杀巨龙',elderDragonKillsWithOpposingSoul:'敌方龙魂下击杀远古龙',elderDragonMultikills:'远古龙增益期间多杀',enemyJungleMonsterKills:'敌方野区野怪击杀',epicMonsterStolenWithoutSmite:'未用惩戒抢夺史诗野怪',fastestLegendary:'最快超神时间',fistBumpParticipation:'参与碰拳',flawlessAces:'己方无人阵亡团灭敌方',getTakedownsInAllLanesEarlyJungleAsLaner:'早期各路参与击杀',hadOpenNexus:'枢纽曾暴露',highestChampionDamage:'最高英雄伤害标识',kTurretsDestroyedBeforePlatesFall:'塔皮消失前摧毁防御塔',killAfterHiddenWithAlly:'与队友埋伏后击杀',killedChampTookFullTeamDamageSurvived:'承受全队伤害后击杀并存活',killsWithHelpFromEpicMonster:'借助史诗野怪击杀',knockEnemyIntoTeamAndKill:'将敌人击入己方并击杀',landSkillShotsEarlyGame:'早期技能命中',legendaryItemUsed:'使用传说装备',maxKillDeficit:'最大击杀落后',mejaisFullStackInTime:'及时叠满梅贾的窃魂卷',moreEnemyJungleThanOpponent:'敌方野区补刀超过对手',multiTurretRiftHeraldCount:'先锋连续摧毁多塔',outnumberedKills:'以少打多击杀',outnumberedNexusKill:'以少打多摧毁枢纽',tookLargeDamageSurvived:'承受大量伤害后存活',twoWardsOneSweeperCount:'一次扫描排两眼',voidMonsterKill:'击杀虚空生物',highestCrowdControlScore:'最高控制得分标识',championTransform:'英雄形态',damageDealtToEpicMonsters:'对史诗野怪伤害',inhibitorsLost:'失去水晶数量',nexusLost:'失去枢纽',positionAssignedByMatchmaking:'匹配分配位置',selectedRolePreferences:'选择位置偏好',teamIGNBSurrendered:'队伍特殊投降',turretsLost:'失去防御塔数量',PlayerBehavior:'游戏行为标识'
 });
 for(const group of groups)for(const field of group.fields)labels[field.key]=field.label;
 for(let i=0;i<7;i++)labels['item'+i]='装备槽 '+(i+1);
 for(let i=1;i<=6;i++)labels['playerAugment'+i]='海克斯槽 '+i;
 for(let i=0;i<6;i++){labels['perk'+i]='符文槽 '+(i+1);for(let j=1;j<=3;j++)labels['perk'+i+'Var'+j]='符文 '+(i+1)+' 结算计数 '+j;}
 function label(path){return String(path).split('.').map(k=>/^\d+$/.test(k)?'第 '+(Number(k)+1)+' 项':labels[k]||(/^PlayerScore\d+$/.test(k)?'内部任务计数 '+k.replace('PlayerScore',''):k)).join(' / ');}
 window.MatchFields={groups,labels,label};
})();



;
/* /ui/comic.js */
(() => {
 'use strict';
 function frame(root){
  if(!root)return;
  for(const panel of root.querySelectorAll('.overview-panel,.radar-panel,.insights-panel,.augment-lab,.report-hero,.public-lab')){
   if(panel.parentElement.classList.contains('comic-shell'))continue;
   const shell=document.createElement('div');shell.className='comic-shell';
   if(panel.matches('.insights-panel'))shell.classList.add('comic-shell-wide');
   if(panel.matches('.radar-panel'))shell.classList.add('comic-shell-radar');
   panel.before(shell);shell.append(panel);
  }
 }
 window.ComicUI={frame};
})();

;
/* /ui/user-notice.js */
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

;
/* /ui/site-navigation.js */
/* The rail is an ordinary landmark; only the expanded menu is a native dialog. */
(() => {
 'use strict';
 window.SiteNavigation={create(){
  const drawer=document.querySelector('#navDrawer'),toggle=document.querySelector('#navToggle');
  const fold=drawer.querySelector('[data-close-drawer]'),textButton=drawer.querySelector('#largeText'),desktop=matchMedia('(min-width:1000px)');
  const rail=document.createElement('aside');rail.id='navRail';rail.className='nav-drawer nav-rail';rail.setAttribute('aria-label','快捷导航');
  for(const child of drawer.children)rail.appendChild(child.cloneNode(true));
  rail.querySelectorAll('[id]').forEach(el=>el.removeAttribute('id'));
  rail.querySelectorAll('.nav-sections .nav-entry:not([data-nav-rail]),.nav-bottom [data-view=about],.nav-bottom [data-admin-entry],.nav-bottom-tools').forEach(el=>el.remove());
  document.body.appendChild(rail);
  // Keep the auxiliary rail below the original full-width header, including when it wraps.
  const header=document.querySelector('.topbar');
  new ResizeObserver(()=>document.documentElement.style.setProperty('--site-header-height',Math.ceil(header.getBoundingClientRect().height)+'px')).observe(header);
  const railToggle=rail.querySelector('[data-close-drawer]');
  railToggle.removeAttribute('data-close-drawer');railToggle.setAttribute('data-open-navigation','');
  let menuOpen=false,opener=null,large=false,route={view:'dashboard',tab:'',title:'个人看板'};
  try{large=localStorage.getItem('haidou.largeText')==='1'}catch{}
  function paintRoute(){
   document.querySelector('#navPageLabel').textContent=route.title;
   document.querySelectorAll('[data-view]').forEach(b=>{
    const onRail=b.closest('#navRail .nav-sections');
    const current=b.dataset.view===route.view&&(onRail?b.hasAttribute('data-nav-rail'):!b.dataset.sectionTab||b.dataset.sectionTab===route.tab);
    b.classList.toggle('active',!!current);
    if(b.closest('nav')){if(current)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');}
   });
  }
  function controls(){
   document.body.classList.toggle('nav-docked',desktop.matches);
   document.body.classList.toggle('nav-modal-open',menuOpen);
   [toggle,railToggle].forEach(b=>{b.setAttribute('aria-expanded',String(menuOpen));b.setAttribute('aria-label','展开完整导航');b.title='展开完整导航';});
   fold.setAttribute('aria-label','关闭完整导航');fold.title='关闭完整导航';fold.querySelector('span').textContent='×';railToggle.querySelector('span').textContent='»';
  }
  function closeMenu(){if(!menuOpen)return;menuOpen=false;drawer.close();controls();(opener?.getClientRects().length?opener:desktop.matches?railToggle:toggle).focus({preventScroll:true});}
  function openMenu(e){if(menuOpen)return;opener=e.currentTarget;menuOpen=true;drawer.showModal();controls();}
  toggle.addEventListener('click',openMenu);railToggle.addEventListener('click',openMenu);fold.addEventListener('click',closeMenu);
  drawer.addEventListener('click',e=>{if(!menuOpen||e.target!==drawer)return;const r=drawer.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeMenu();});
  drawer.addEventListener('cancel',e=>{e.preventDefault();closeMenu();});
  drawer.addEventListener('keydown',e=>{
   if(!menuOpen||e.key!=='Tab')return;
   const items=[...drawer.querySelectorAll('button, [href], input, select, textarea, [tabindex]')].filter(el=>el.tabIndex>=0&&!el.disabled&&el.getClientRects().length);
   if(e.shiftKey&&document.activeElement===items[0]){e.preventDefault();items.at(-1)?.focus();}
   else if(!e.shiftKey&&document.activeElement===items.at(-1)){e.preventDefault();items[0]?.focus();}
  });
  desktop.addEventListener('change',()=>{closeMenu();controls();});
  function textSize(){document.body.classList.toggle('library-large-text',large);textButton.setAttribute('aria-pressed',String(large));}
  textButton.addEventListener('click',()=>{large=!large;try{localStorage.setItem('haidou.largeText',large?'1':'0')}catch{}textSize();});
  textSize();controls();
  return {closeMenu,updateRoute(view,tab,title){route={view,tab,title};paintRoute();}};
 }};
})();

;
/* /ui/account-menu.js */
/* Shared account disclosure. All mutations remain in the authenticated page client. */
(() => {
 'use strict';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const name=u=>u?.nickname||('玩家·'+String(u?.id||'NEW').slice(-4));
 window.AccountMenu={create({button,onAction}){
  const wrapper=document.createElement('div');wrapper.className='account-menu';button.before(wrapper);wrapper.append(button);
  const menu=document.createElement('div');menu.id='accountMenu';menu.className='account-menu-panel';menu.hidden=true;
  menu.innerHTML='<div class="account-menu-card"><div class="account-menu-heading"><small>PLAYER / 我的账号</small><strong></strong><p class="account-menu-username"></p></div><div role="menu" aria-label="账号菜单">'+[['profile','个人中心','01'],['security','安全设置','02'],['admin','站长管理','★'],['logout','退出登录','↗']].map(([action,label,mark])=>'<button type="button" role="menuitem" tabindex="-1" data-account-menu-action="'+action+'"><span aria-hidden="true">'+mark+'</span><b>'+label+'</b><i aria-hidden="true">↗</i></button>').join('')+'</div></div>';
  wrapper.append(menu);button.setAttribute('aria-controls',menu.id);
  let user=null,opened=false,mode='',leaveTimer=0;
  const items=()=>[...menu.querySelectorAll('[role="menuitem"]')].filter(item=>!item.hidden&&!item.disabled);
  function close(restore=false){clearTimeout(leaveTimer);if(!opened)return;opened=false;mode='';menu.hidden=true;button.setAttribute('aria-expanded','false');if(restore)button.focus({preventScroll:true});}
  function open(reason,focusIndex){if(!user)return;clearTimeout(leaveTimer);opened=true;mode=reason;menu.hidden=false;menu.style.transform='';const bounds=menu.getBoundingClientRect(),width=document.documentElement.clientWidth;menu.style.transform='translateX('+(bounds.left<12?12-bounds.left:bounds.right>width-12?width-12-bounds.right:0)+'px)';button.setAttribute('aria-expanded','true');if(focusIndex!==undefined){const list=items();list[focusIndex<0?list.length-1:focusIndex]?.focus();}}
  wrapper.addEventListener('pointerenter',event=>{clearTimeout(leaveTimer);if(event.pointerType==='mouse'&&matchMedia('(hover:hover)').matches&&!opened)open('hover');});
  wrapper.addEventListener('pointerleave',event=>{if(event.pointerType==='mouse'&&mode!=='keyboard')leaveTimer=setTimeout(()=>close(),140);});
  wrapper.addEventListener('focusout',event=>{if(!wrapper.contains(event.relatedTarget))close();});
  button.addEventListener('click',event=>{if(!user)return;if(opened&&mode!=='hover')close();else open(event.detail===0?'keyboard':'click',event.detail===0?0:undefined);});
  button.addEventListener('keydown',event=>{if(!user||!['ArrowDown','ArrowUp'].includes(event.key))return;event.preventDefault();open('keyboard',event.key==='ArrowUp'?-1:0);});
  wrapper.addEventListener('keydown',event=>{
   if(!opened)return;
   if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close(true);return;}
   if(event.key==='Tab'){close(true);return;}
   if(!menu.contains(event.target)||!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
   event.preventDefault();mode='keyboard';const list=items(),index=list.indexOf(document.activeElement);
   list[event.key==='Home'?0:event.key==='End'?list.length-1:(index+(event.key==='ArrowDown'?1:list.length-1))%list.length]?.focus();
  });
  document.addEventListener('pointerdown',event=>{if(!wrapper.contains(event.target))close();});
  window.addEventListener('resize',()=>close());
  menu.addEventListener('click',event=>{const item=event.target.closest('[data-account-menu-action]');if(!user||!item||item.hidden||item.disabled)return;const action=item.dataset.accountMenuAction;if(action==='admin'&&(!user.is_admin||user.setup_required))return;close(true);onAction(action,item);});
  return {close,update(next){
   const changed=user?.id!==next?.id;user=next;if(changed||!user)close();
   button.classList.toggle('member-session',!!user);button.classList.toggle('account-menu-trigger',!!user);
   button.dataset.action=user?'account-menu':'login';
   button.setAttribute('aria-label',user?'账号菜单，'+name(user):'账号登录');
   if(!user){button.textContent='账号登录';button.removeAttribute('aria-haspopup');button.removeAttribute('aria-expanded');return;}
   button.setAttribute('aria-haspopup','menu');button.setAttribute('aria-expanded',String(opened));
   const avatar=window.MemberUI?.avatar(user)||'<span class="member-avatar"><b aria-hidden="true">'+esc([...name(user)][0])+'</b>'+(/^[a-f0-9]{64}$/.test(user.avatar_version||'')?'<img class="member-avatar-image" src="/api/v2/members/'+encodeURIComponent(user.id)+'/avatar?v='+user.avatar_version+'" alt="">':'')+'</span>';
   button.innerHTML=avatar+'<span><strong>'+esc(name(user))+'</strong><small>我的账号 ▾</small></span><i class="account-menu-chevron" aria-hidden="true">▾</i>';
   menu.querySelector('.account-menu-heading strong').textContent=name(user);
   const username=menu.querySelector('.account-menu-username');username.textContent=user.username?'网站账号：'+user.username:'';username.hidden=!user.username;
   menu.querySelector('[data-account-menu-action="admin"]').hidden=!user.is_admin||!!user.setup_required;
   if(changed)menu.querySelectorAll('button').forEach(item=>item.disabled=false);
  }};
 }};
})();

;
/* /ui/page-performance.js */
/* Load optional charting only when a chart exists; warm public data on navigation intent. */
(() => {
  'use strict';
  let chartRequest=null, intentTimer;
  function charts() {
    if(window.echarts)return Promise.resolve(window.echarts);
    if(chartRequest)return chartRequest;
    chartRequest=new Promise((resolve,reject)=>{
      const script=document.createElement('script');script.src='/vendor/echarts/echarts.min.js';script.async=true;
      const timer=setTimeout(()=>finish(Error('图表加载超时，请重试')),20000);
      function finish(error){clearTimeout(timer);script.onload=script.onerror=null;if(error){script.remove();chartRequest=null;reject(error);}else resolve(window.echarts);}
      script.onload=()=>finish(window.echarts?null:Error('图表未能加载'));script.onerror=()=>finish(Error('图表未能加载'));document.head.append(script);
    });
    return chartRequest;
  }
  function warm(view,tab){
    if(navigator.connection?.saveData)return;
    let work;
    if(view==='library')work=tab==='items'?window.ItemsBook?.prefetch():window.GameAtlas?.prefetch(tab||'heroes');
    else if(view==='guides')work=window.MayhemEras?.ready();
    else if(view==='leaderboard')work=Promise.all([window.PublicData?.ready(),window.PublicData?.historyCatalog(),window.HextechAssets?.ready()]);
    // Public reference data only. Never prefetch sessions, account details, or mutations.
    Promise.resolve(work).catch(()=>{});
  }
  function intent(event){
    const link=event.target.closest?.('[data-view], [data-public-tab], a[href^="#/"]');
    clearTimeout(intentTimer);if(!link)return;
    const parts=(link.getAttribute('href')||location.hash).replace(/^#\/?/,'').split('/');
    const view=link.dataset.view||parts[0],tab=link.dataset.publicTab||link.dataset.sectionTab||link.dataset.tab||(!link.dataset.view?parts[1]:'');
    intentTimer=setTimeout(()=>warm(view,tab),100);
  }
  document.addEventListener('pointerover',intent,{passive:true});document.addEventListener('focusin',intent);
  document.addEventListener('pointerout',event=>{if(event.target.closest?.('[data-view], [data-public-tab], a[href^="#/"]')&&!event.target.contains(event.relatedTarget))clearTimeout(intentTimer);},{passive:true});
  window.PagePerformance=Object.freeze({charts});
})();

;
/* /ui/icons.js */
/* Shared line icons for the dashboard and standalone report. */
(() => {
'use strict';
  const icons = {trophy:'<path d="M7 3h10v6a5 5 0 0 1-10 0zM7 5H3v3a4 4 0 0 0 5 4M17 5h4v3a4 4 0 0 1-5 4M12 14v6M7 21h10"/>',sync:'<path d="M20 7v5h-5"/><path d="M19.1 12a7.5 7.5 0 1 1-2.2-5.3L20 10"/>',close:'<path d="m6 6 12 12M6 18 18 6"/>',arrow:'<path d="M5 12h14M13 6l6 6-6 6"/>',grid:'<path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z"/>',hex:'<path d="m12 2 9 5v10l-9 5-9-5V7z"/><path d="m12 7 4 2v6l-4 2-4-2V9z"/>',book:'<path d="M3 4h7l2 2 2-2h7v16h-7l-2 2-2-2H3zM12 6v16"/>',user:'<circle cx="12" cy="7" r="4"/><path d="M4 22v-4a8 8 0 0 1 16 0v4"/>',download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',shield:'<path d="m12 2 8 4v6c0 5-8 10-8 10S4 17 4 12V6z"/><path d="m8 12 3 3 5-6"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>'};
  Object.assign(icons,{
    chart:'<path d="M4 20V4M4 20h17M8 16v-4M13 16V8M18 16V3"/>',
    wardrobe:'<path d="m8 3-5 4 3 5 2-2v11h8V10l2 2 3-5-5-4M8 3q4 5 8 0"/>',
    map:'<path d="m3 5 6-3 6 3 6-3v17l-6 3-6-3-6 3zM9 2v17M15 5v17"/>',
    swords:'<path d="m4 3 5 2 11 13-2 2L5 9zM3 18l4 4M5 20l3-3M15 7l4-4 2 1-1 4-3 3M13 15l-5 5M15 18l4-4"/>',
    notice:'<path d="M5 3h14v18H5zM8 7h8M8 11h8M8 15h5M8 18h8"/>',
    info:'<path d="m7 3 10 0 4 4v10l-4 4H7l-4-4V7zM12 10v7M12 6v1"/>',
    feedback:'<path d="M3 3h18v14H11l-6 5v-5H3zM7 8h10M7 12h7"/>'
  });
  const icon = (name, size = 18) => `<svg class="ui-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square" aria-hidden="true">${icons[name] || icons.hex}</svg>`;
window.SiteIcons=Object.freeze({icon,paint(root=document){root.querySelectorAll('[data-icon]').forEach(el=>{el.innerHTML=icon(el.dataset.icon);});}});
})();

;
/* /match.js */
/* Independent, authenticated match report. No fabricated account or match data. */
(() => {
 'use strict';
 const U=window.GameUI,{esc,fmt,asset,tile,itemRow,augmentRow,details,get,number,seconds}=U,$=s=>document.querySelector(s);
 const params=new URLSearchParams(location.search),id=params.get('id')||'',requestedAccount=params.get('account_id')||'';
 const state={match:null,accounts:[],account:requestedAccount,tab:'overview',runePlayer:0,metric:'damage',perMinute:false,sort:'team',query:''};
 let charts=[],requestVersion=0,chartPaintVersion=0;
 const navigation=window.SiteNavigation.create();navigation.updateRoute('dashboard','','对局结算');window.SiteIcons.paint();
 const sessionButton=document.createElement('button');sessionButton.id='sessionButton';sessionButton.type='button';sessionButton.className='login-button';sessionButton.textContent='账号登录';document.querySelector('.report-topbar').append(sessionButton);
 const accountMenu=AccountMenu.create({button:sessionButton,onAction(action){location.assign(action==='logout'?'/?logout=1':action==='admin'?'/#/admin':'/#/settings/'+action);}});accountMenu.update(null);
 sessionButton.addEventListener('click',()=>{if(sessionButton.dataset.action==='login')location.assign('/');});
 document.addEventListener('click',e=>{const link=e.target.closest('[data-view]');if(!link)return;navigation.closeMenu();location.assign('/#/'+encodeURIComponent(link.dataset.view)+(link.dataset.sectionTab?'/'+encodeURIComponent(link.dataset.sectionTab):''));});
 const baseFields={kills:'kills',deaths:'deaths',assists:'assists',totalDamageDealtToChampions:'damage_to_champions',totalDamageTaken:'damage_taken',goldEarned:'gold_earned',totalHeal:'healing'};
 const participants=()=>Array.isArray(state.match?.participants)?state.match.participants:[];
 const ownAccount=()=>state.accounts.find(a=>a.id===state.account);
 const mine=p=>p?.puuid===ownAccount()?.puuid;
 const participantName=p=>U.name(p);
 const champion=p=>asset('champion',p.champion_id,state.match.patch);
 const teamKey=p=>get(p,'teamId')??(p.is_win===true?'win':p.is_win===false?'loss':'unknown');
 function teams(){const groups=new Map();participants().forEach(p=>{const k=teamKey(p);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(p);});return [...groups].map(([key,players])=>({key,players,win:players[0]?.is_win===true,own:players.some(mine)})).sort((a,b)=>Number(b.own)-Number(a.own)||Number(b.win)-Number(a.win));}
 const ordered=()=>teams().flatMap(t=>t.players);
 const sum=(list,key)=>{const values=list.map(p=>get(p,key,baseFields[key]));return values.length===5&&values.every(number)?values.reduce((a,b)=>a+b,0):null;};
 const teamSum=(p,key)=>{const players=participants().filter(x=>teamKey(x)===teamKey(p));return players.length===5?sum(players,key):null;};
 const ratio=(value,total)=>number(value)&&number(total)&&total>0?value/total*100:null;
 const duration=()=>number(state.match?.duration_seconds)&&state.match.duration_seconds>0?state.match.duration_seconds:null;
 const value=(p,key,fallback)=>{
  const k=get(p,'kills','kills'),a=get(p,'assists','assists'),d=get(p,'deaths','deaths');
  if(key==='$kda')return [k,a,d].every(number)?d===0?'完美':(k+a)/d:null;
  if(key==='$participation')return number(k)&&number(a)?ratio(k+a,teamSum(p,'kills')):null;
  if(key==='$damageShare')return ratio(get(p,'totalDamageDealtToChampions','damage_to_champions'),teamSum(p,'totalDamageDealtToChampions'));
  if(key==='$damagePerMinute')return duration()&&number(get(p,'totalDamageDealtToChampions','damage_to_champions'))?get(p,'totalDamageDealtToChampions','damage_to_champions')*60/duration():null;
  if(key==='$goldPerMinute')return duration()&&number(get(p,'goldEarned','gold_earned'))?get(p,'goldEarned','gold_earned')*60/duration():null;
  if(key==='$csPerMinute'){const x=get(p,'totalMinionsKilled'),y=get(p,'neutralMinionsKilled');return duration()&&number(x)&&number(y)?(x+y)*60/duration():null;}
  return get(p,key,fallback||baseFields[key]);
 };
 const display=(v,d=0)=>v===true?'是':v===false?'否':v===null||v===undefined?'—':number(v)?fmt(v,d):String(v);
 const plainDesc=a=>U.description(a).replace(/\n\s*\n+/g,'\n\n');
 const when=v=>v&&!Number.isNaN(Date.parse(v))?new Date(v).toLocaleString('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):'时间未知';
 const winText=p=>p?.is_win===true?'胜利':p?.is_win===false?'失利':'结算';
 function clearCharts(){chartPaintVersion++;charts.forEach(c=>c.dispose());charts=[];U.hideTooltip();}
 window.addEventListener('resize',()=>charts.forEach(c=>c.resize()));
 async function api(path){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);try{const r=await fetch('/api/v2/'+path,{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'},signal:controller.signal});if(!r.ok){const e=new Error(r.status===401?'请先登录海斗数据，再刷新此页。':r.status===404?'该对局不存在，或你绑定的账号没有参与此对局。':r.status===429?'请求较频繁，请稍后重试。':'暂时无法读取对局，请稍后重试。');e.status=r.status;throw e;}return await r.json();}catch(e){if(e.status)throw e;throw new Error(location.hostname==='127.0.0.1'?'测试连接已断开，请双击桌面“打开海斗测试站”后刷新。':'网络连接失败，请检查网络后重试。');}finally{clearTimeout(timer);}}
 function errorScreen(error){clearCharts();$('#reportContent').setAttribute('aria-busy','false');$('#reportContent').innerHTML=`<section class="panel report-empty"><span class="num">${error.status===401?'SIGN IN TO CONTINUE':'REPORT UNAVAILABLE'}</span><h1>${error.status===401?'登录后，继续复盘。':'暂时无法打开这一局。'}</h1><p>${esc(error.message)}</p><div><a class="btn btn-lime" href="/">${error.status===401?'打开首页登录 ↗':'返回个人看板'}</a><button class="btn" data-action="reload">重新读取 ↻</button></div></section>`;}
 async function load(){
  const request=++requestVersion;$('#reportContent').setAttribute('aria-busy','true');
  if(!id||id.length>128||!id.includes(':')){errorScreen(new Error('对局链接缺少有效 ID，请从个人看板打开一场战绩。'));return;}
  try{
   const sessionRequest=api('auth/me');
   // Start reads together, but let onboarding/auth decide the page before data errors.
   const dataRequest=Promise.all([api('matches/'+encodeURIComponent(id)),api('accounts'),Promise.resolve(window.HextechAssets?.ready()).catch(()=>false)]).then(value=>({value}),error=>({error}));
   const session=await sessionRequest;if(request!==requestVersion)return;
   if(session.user?.setup_required){location.replace('/');return;}
   accountMenu.update(session.user||null);document.querySelectorAll('[data-admin-entry]').forEach(el=>el.hidden=!session.user?.is_admin);
   const response=await dataRequest;if(request!==requestVersion)return;if(response.error)throw response.error;
   const [m,a]=response.value;state.match=m;state.accounts=(a.items||[]).filter(account=>account.platform_id===m.platform_id&&(m.participants||[]).some(p=>p.puuid===account.puuid));if(!state.accounts.some(a=>a.id===state.account))state.account=state.accounts[0]?.id||'';state.runePlayer=Math.max(0,participants().findIndex(mine));render();}catch(error){if(request===requestVersion){if(error.status===401){accountMenu.update(null);document.querySelectorAll('[data-admin-entry]').forEach(el=>el.hidden=true);}errorScreen(error);}}
 }
 function render(){clearCharts();const m=state.match,me=participants().find(mine),hero=me?champion(me):null;document.title=`${me?champion(me).name+' · '+winText(me)+' · ':''}对局结算 · 海斗数据`;
  $('#reportContent').innerHTML=`<div class="report-breadcrumb"><a href="/">个人看板</a><span>/</span><span>完整对局结算</span><span class="num">${esc(m.game_id)}</span></div><section class="report-hero ${me?.is_win===false?'report-loss':''}">${hero?.splash?`<img class="report-splash" src="${esc(U.local(hero.splash))}" alt="${esc(hero.name)}原画">`:''}<div class="report-hero-grid"><div class="report-hero-identity"><div class="report-result"><span class="num">${me?.is_win===true?'VICTORY':me?.is_win===false?'DEFEAT':'MATCH REPORT'}</span><b>${winText(me)}</b></div><div class="report-player">${me?tile('champion',me.champion_id,m.patch,{className:'asset-portrait-large'}):''}<div><span class="eyebrow">THE POST-GAME / YOUR STORY</span><h1>${esc(me?participantName(me):'本场完整结算')}</h1><p>${esc(hero?.name||'已同步对局')}${hero?.title?' / '+esc(hero.title):''}</p></div></div><div class="report-game-tags"><span>${esc(m.platform_id)}</span><span>海克斯大乱斗</span><span class="num">PATCH ${esc(PatchLabels.name(m.patch))}</span><span class="num">${seconds(m.duration_seconds)}</span><span>${when(m.game_created_at)}</span></div></div><div class="report-hero-numbers"><div class="report-kda"><span>K / D / A</span><strong class="num">${fmt(me?.kills)}<i>/</i>${fmt(me?.deaths)}<i>/</i>${fmt(me?.assists)}</strong><small>击杀 / 死亡 / 助攻</small></div><div class="report-contribution"><div><span>英雄伤害</span><strong class="num">${fmt(value(me||{},'totalDamageDealtToChampions'))}</strong></div><div><span>队伍伤害占比</span><strong class="num">${fmt(me?value(me,'$damageShare'):null,1)}<small>%</small></strong></div><div><span>参团率</span><strong class="num">${fmt(me?value(me,'$participation'):null,1)}<small>%</small></strong></div></div></div></div><div class="report-hero-bottom"><span class="tag ${m.data_complete?'tag-lime':''}">${m.data_complete?'完整基础结算':'基础结算待补齐'}</span><span>${participants().length} / 10 位参与者 · ${m.detail_version===1?'已采集详细字段':'部分详细字段尚未同步'}</span>${state.accounts.length>1?`<label>查看账号 <select id="reportAccount">${state.accounts.map(a=>`<option value="${esc(a.id)}"${a.id===state.account?' selected':''}>${esc(a.game_name||a.puuid.slice(0,8))}</option>`).join('')}</select></label>`:'<span>本人高亮</span>'}</div></section>${window.MayhemEras?.matchRules(m)||''}<nav class="report-tabs" role="tablist" aria-label="结算分类">${[['overview','总览','01'],['stats','完整统计','02'],['charts','数据图表','03'],['builds','符文与强化','04']].map(([key,label,n])=>`<button id="tab-${key}" role="tab" data-tab="${key}" aria-controls="reportPanel" aria-selected="${state.tab===key}" tabindex="${state.tab===key?'0':'-1'}" class="${state.tab===key?'active':''}"><span class="num">${n}</span>${label}</button>`).join('')}</nav><section id="reportPanel" class="report-panel" role="tabpanel" aria-labelledby="tab-${state.tab}" tabindex="0">${state.tab==='overview'?overview():state.tab==='stats'?statistics():state.tab==='charts'?chartPanel():buildPanel()}</section>`;
  ComicUI.frame($('#reportContent'));$('#reportContent').setAttribute('aria-busy','false');$('#reportStatus').textContent='已打开'+({overview:'对局总览',stats:'完整统计',charts:'数据图表',builds:'符文与强化'})[state.tab];if(state.tab==='charts')drawCharts();
 }
 function objectiveStrip(team){const d=state.match.details||{},data=(d.teams||[]).find(t=>String(t.teamId)===String(team.key));if(!data)return '';const o=data.objectives||{};return `<div class="team-objectives">${[['champion','击杀','kills'],['tower','推塔','towerKills'],['inhibitor','水晶','inhibitorKills'],['dragon','巨龙','dragonKills'],['baron','男爵','baronKills']].map(([key,label,fallback])=>`<span>${label}<b class="num">${fmt(o[key]?.kills??data[fallback])}</b></span>`).join('')}</div>`;}
 function overview(){const teamList=teams();return `<div class="report-section-head"><div><span class="eyebrow">01 / THE SCOREBOARD</span><h2>十个人，同一场战斗。</h2></div><span class="tag">悬停图标查看说明 · 点击玩家查看构筑</span></div><div class="scoreboards">${teamList.map(t=>`<section class="panel scoreboard ${t.win?'winning':'losing'}"><header class="team-heading"><div><span class="num">${t.win?'VICTORY':'DEFEAT'}</span><h3>${t.own?'我的队伍':'对方队伍'}</h3><span>${t.players.length} 位玩家</span></div><strong class="num">${fmt(sum(t.players,'kills'))}<span> / </span>${fmt(sum(t.players,'deaths'))}<span> / </span>${fmt(sum(t.players,'assists'))}</strong></header>${objectiveStrip(t)}<div class="scoreboard-labels"><span>玩家 / 英雄</span><span>K / D / A</span><span>英雄伤害</span><span>金币</span><span>装备与强化</span></div>${t.players.map(p=>scoreRow(p,t)).join('')}<footer class="team-total"><span>队伍总伤害 <b class="num">${fmt(sum(t.players,'totalDamageDealtToChampions'))}</b></span><span>队伍总金币 <b class="num">${fmt(sum(t.players,'goldEarned'))}</b></span></footer></section>`).join('')}</div><div class="report-overview-bottom"><section class="panel report-meta-panel"><div class="panel-head"><h2>这一局的数据范围</h2><span class="tag">SOURCE CHECK</span></div><dl><div><dt>对局 ID</dt><dd class="num">${esc(state.match.game_id)}</dd></div><div><dt>原始游戏版本</dt><dd class="num">${esc(state.match.game_version_raw||'未知')}</dd></div><div><dt>队列 / 地图</dt><dd class="num">${esc(state.match.queue_id)} / ${esc(state.match.map_id??'—')}</dd></div><div><dt>详细结算覆盖</dt><dd>${participants().filter(p=>p.detail_version===1).length} / ${participants().length} 位玩家</dd></div></dl><p>回到个人看板可同步最新结算。</p></section><section class="panel report-howto"><span class="eyebrow">GO A LITTLE DEEPER</span><h2>选一个指标，<br>重新看一场。</h2><p>伤害只是结算的一部分。把承伤、治疗、控制和团队贡献放在一起看，再决定下一局如何调整。</p><button class="btn btn-dark" data-tab="stats">打开完整统计 →</button></section></div>`;}
 function scoreRow(p,t){const idx=participants().indexOf(p),d=details(p),damage=value(p,'totalDamageDealtToChampions'),max=Math.max(1,...t.players.map(x=>value(x,'totalDamageDealtToChampions')).filter(number)),share=ratio(damage,teamSum(p,'totalDamageDealtToChampions'));
  return `<article class="score-row ${mine(p)?'is-me':''}"><div class="score-player"><button class="player-build-button" data-player="${idx}" aria-label="查看${esc(participantName(p))}的符文与强化">${tile('champion',p.champion_id,state.match.patch)}<span class="level-badge num">${fmt(d.champLevel)}</span></button><div><strong>${esc(participantName(p))}${mine(p)?'<em>你</em>':''}</strong><small>${esc(champion(p).name)}</small><span class="score-spells">${tile('spell',d.spell1Id??d.summoner1Id,state.match.patch)}${tile('spell',d.spell2Id??d.summoner2Id,state.match.patch)}</span></div></div><div class="score-kda"><strong class="num">${fmt(p.kills)}<i>/</i>${fmt(p.deaths)}<i>/</i>${fmt(p.assists)}</strong><small>参团 ${fmt(value(p,'$participation'),1)}%</small></div><div class="score-damage"><strong class="num">${fmt(damage)}</strong><span class="score-bar"><i style="width:${number(damage)?Math.max(0,Math.min(100,damage/max*100)):0}%"></i></span><small>队伍占比 ${fmt(share,1)}%</small></div><div class="score-gold"><strong class="num">${fmt(value(p,'goldEarned'))}</strong><small>补刀 ${fmt(d.totalMinionsKilled)}</small></div><div class="score-build"><div>${itemRow(p.items,state.match.patch)}</div><div>${augmentRow(p.augments,state.match.patch)}</div></div></article>`;
 }
 function tableHead(players){return `<thead><tr><th scope="col" class="metric-label">数据指标 <small>★ 表示本行最高值</small></th>${players.map(p=>`<th scope="col" class="player-column ${mine(p)?'my-column':''} ${p.is_win?'win-column':'loss-column'}">${tile('champion',p.champion_id,state.match.patch)}<span title="${esc(participantName(p))}">${esc(participantName(p))}</span><small>${esc(champion(p).name)}${mine(p)?' · 你':''}</small></th>`).join('')}</tr></thead>`;}
 function statRow(field,players,values){const max=Math.max(...values.filter(number)),highlight=Number.isFinite(max)&&max>0;return `<tr data-stat-label="${esc((field.label+' '+field.key).toLowerCase())}"><th scope="row"><span>${esc(field.label)}</span>${field.unit?`<small>${esc(field.unit)}</small>`:''}${field.help?`<button class="metric-help" aria-label="${esc(field.label+'：'+field.help)}" title="${esc(field.help)}">?</button>`:''}</th>${values.map((v,i)=>`<td class="${mine(players[i])?'my-column ':''}${highlight&&v===max?'row-highest':''}">${highlight&&v===max?'<span class="highest-star" aria-hidden="true">★</span>':''}<span class="num">${esc(field.raw&&number(v)?String(v):display(v,field.unit==='%'||field.key.startsWith('$')?1:0))}</span></td>`).join('')}</tr>`;}
 function statistics(){const players=ordered();return `<div class="report-section-head"><div><span class="eyebrow">02 / EVERY NUMBER COUNTS</span><h2>把细节，摆在同一张表上。</h2></div><div class="stats-tools"><label class="stat-search"><span>查找指标</span><input id="statSearch" type="search" placeholder="伤害 / 治疗 / 金币…" value="${esc(state.query)}"></label><button class="btn small" data-action="expand-groups">展开全部</button></div></div><p class="stats-explanation">左右滑动查看双方数据，黄色列为本人。</p><div class="stats-scroll panel" tabindex="0" role="region" aria-label="十人完整统计表，可横向滚动"><table class="full-stats">${tableHead(players)}${MatchFields.groups.map((g,i)=>`<tbody class="stat-group" data-group="${g.key}"><tr class="group-heading"><th colspan="${players.length+1}"><button data-group-toggle="${g.key}" aria-expanded="true"><span class="num">${String(i+1).padStart(2,'0')} /</span> ${g.label}<small>${g.en}</small><b>−</b></button></th></tr>${g.fields.filter(f=>f.key.startsWith('$')||players.some(p=>value(p,f.key,f.fallback)!==null)||['kills','deaths','assists','totalDamageDealtToChampions','totalDamageTaken','goldEarned','totalHeal'].includes(f.key)).map(f=>statRow(f,players,players.map(p=>value(p,f.key,f.fallback)))).join('')}</tbody>`).join('')}</table></div><p id="statSearchStatus" class="stats-explanation" role="status"></p><details class="panel advanced-data" id="advancedStats"><summary><span><b>其他已采集字段</b><small>额外成就、信号、符文计数、任务与内部字段；保留实际含义或原字段名</small></span><span class="num">MORE DATA +</span></summary><div id="advancedContent"></div></details><details class="panel advanced-data" id="matchMetadata"><summary><span><b>队伍与对局记录</b><small>队伍目标、禁选、结束类型与版本信息</small></span><span class="num">MATCH DATA +</span></summary><div class="metadata-table-wrap">${metadataTable()}</div></details>`;}
 function metadataTable(){const fields=U.flatten(state.match.details||{});return Object.keys(fields).length?`<table class="metadata-table"><tbody>${Object.entries(fields).map(([key,v])=>`<tr><th>${esc(MatchFields.label(key))}<small>${esc(key)}</small></th><td>${esc(display(v,3))}</td></tr>`).join('')}</tbody></table>`:'<p class="report-inline-empty">尚未采集额外对局字段。</p>';}
 function advancedStats(){const players=ordered(),flat=players.map(p=>U.flatten(p.details||{})),known=new Set(MatchFields.groups.flatMap(g=>g.fields.map(f=>f.key))),keys=[...new Set(flat.flatMap(p=>Object.keys(p)))].filter(k=>!known.has(k)).sort((a,b)=>a.localeCompare(b));const sections=[['其他结算与成就',keys.filter(k=>!k.startsWith('missions.'))],['游戏内部任务计数',keys.filter(k=>k.startsWith('missions.'))]];return `<p class="advanced-note"></p>${sections.map(([label,rows])=>rows.length?`<details class="advanced-subgroup"${label==='其他结算与成就'?' open':''}><summary>${label} <span class="num">${rows.length} 项</span></summary><div class="stats-scroll advanced-scroll"><table class="full-stats">${tableHead(players)}<tbody>${rows.map(key=>statRow({key,label:MatchFields.label(key),unit:/Percentage|Participation/.test(key)?'原始比例（1 = 100%）':'',raw:true,help:'来源字段：'+key},players,flat.map(p=>p[key]??null))).join('')}</tbody></table></div></details>`:'').join('')||'<p class="report-inline-empty">暂无额外字段。</p>'}`;}
 const chartMetrics={damage:{label:'英雄伤害',key:'totalDamageDealtToChampions',unit:'伤害'},taken:{label:'承受伤害',key:'totalDamageTaken',unit:'伤害'},gold:{label:'获得金币',key:'goldEarned',unit:'金币'},healing:{label:'总治疗量',key:'totalHeal',unit:'治疗'},shield:{label:'队友护盾',key:'totalDamageShieldedOnTeammates',unit:'护盾'},control:{label:'控制英雄时长',key:'timeCCingOthers',unit:'秒'}};
 function chartPanel(){return `<div class="report-section-head"><div><span class="eyebrow">03 / SEE THE DIFFERENCE</span><h2>让差异，一眼看清。</h2></div><span class="tag">十人对比</span></div><section class="panel comparison-panel"><div class="chart-controls"><div class="metric-chips">${Object.entries(chartMetrics).map(([key,m])=>`<button data-chart="${key}" aria-pressed="${state.metric===key}" class="${state.metric===key?'active':''}">${m.label}</button>`).join('')}</div><div><label><input id="perMinute" type="checkbox"${state.perMinute?' checked':''}> 每分钟</label><label>排列 <select id="chartOrder"><option value="team"${state.sort==='team'?' selected':''}>按队伍</option><option value="value"${state.sort==='value'?' selected':''}>按数值</option></select></label></div></div><div class="chart-legend"><span><i class="cyan"></i>获胜方</span><span><i class="pink"></i>失利方</span><span><i class="lime"></i>本人</span></div><div id="comparisonChart" class="report-chart" role="img" aria-label="十人${esc(chartMetrics[state.metric].label)}柱状图"></div><div class="chart-values" id="chartValues"></div></section><section class="panel damage-composition"><div class="panel-head"><h2>对英雄伤害构成</h2><span class="tag">物理 / 魔法 / 真实</span></div><div id="damageChart" class="report-chart" role="img" aria-label="十人物理、魔法与真实伤害堆叠图"></div></section>`;}
 async function drawCharts(){const paint=++chartPaintVersion;if(!window.echarts){try{await window.PagePerformance.charts();}catch{if(paint===chartPaintVersion&&state.tab==='charts')$('#comparisonChart').innerHTML='<p class="report-inline-empty">图表暂时未加载。<button class="btn small" data-action="retry-charts">重试图表</button></p>';return;}if(paint!==chartPaintVersion||state.tab!=='charts')return;}const metric=chartMetrics[state.metric],players=ordered().slice(),val=p=>{const v=value(p,metric.key);return state.perMinute&&number(v)&&duration()?v*60/duration():v;};if(state.sort==='value')players.sort((a,b)=>(val(b)??-Infinity)-(val(a)??-Infinity));const labels=players.map(p=>champion(p).name+(mine(p)?' · 你':'')),values=players.map(val);$('#chartValues').innerHTML=players.map((p,i)=>`<div class="${mine(p)?'is-me':''}">${tile('champion',p.champion_id,state.match.patch)}<span>${esc(participantName(p))}</span><strong class="num">${fmt(values[i],state.perMinute?1:0)}</strong></div>`).join('');if(!window.echarts){$('#comparisonChart').innerHTML='<p class="report-inline-empty">图表组件暂时无法加载，下方保留真实数值。</p>';$('#damageChart').innerHTML='<p class="report-inline-empty">可在完整统计中查看伤害分项。</p>';return;}const chart=echarts.init($('#comparisonChart'));charts.push(chart);chart.setOption({animation:false,textStyle:{fontFamily:'Microsoft YaHei'},grid:{top:20,bottom:35,left:105,right:55},tooltip:{trigger:'axis',renderMode:'richText',axisPointer:{type:'shadow'},valueFormatter:v=>fmt(v,1)+(state.perMinute?' / 分':'')},xAxis:{type:'value',splitLine:{lineStyle:{color:'#e5e5dd'}},axisLabel:{color:'#777',fontFamily:'Barlow'}},yAxis:{type:'category',inverse:true,data:labels,axisLine:{show:false},axisTick:{show:false},axisLabel:{color:'#111',fontSize:11}},series:[{type:'bar',barMaxWidth:25,data:values.map((v,i)=>({value:v,itemStyle:{color:mine(players[i])?'#ccff00':players[i].is_win?'#00c2ff':'#ff2a55',borderColor:'#111',borderWidth:1.5}})),label:{show:true,position:'right',color:'#111',fontFamily:'Barlow',fontSize:13,formatter:p=>p.value==null?'—':fmt(p.value,1)}}]});
 const breakdown=ordered(),fields=[['physicalDamageDealtToChampions','物理','#ffad39'],['magicDamageDealtToChampions','魔法','#a78bfa'],['trueDamageDealtToChampions','真实','#00c2ff']];const available=breakdown.filter(p=>fields.every(([k])=>number(value(p,k))));if(!available.length){$('#damageChart').innerHTML='<p class="report-inline-empty">本场尚未采集完整伤害分项。可先查看英雄伤害总量。</p>';return;}const damage=echarts.init($('#damageChart'));charts.push(damage);damage.setOption({animation:false,textStyle:{fontFamily:'Microsoft YaHei'},legend:{data:fields.map(x=>x[1]),bottom:2},grid:{top:20,left:105,right:25,bottom:55},tooltip:{trigger:'axis',renderMode:'richText',axisPointer:{type:'shadow'}},xAxis:{type:'value',splitLine:{lineStyle:{color:'#e5e5dd'}}},yAxis:{type:'category',inverse:true,data:available.map(p=>champion(p).name+(mine(p)?' · 你':'')),axisLine:{show:false},axisTick:{show:false}},series:fields.map(([key,name,color])=>({name,type:'bar',stack:'damage',barMaxWidth:25,itemStyle:{color,borderWidth:1,borderColor:'#111'},data:available.map(p=>value(p,key))}))});}
 function selectedRunes(p){const d=details(p),perks=d.perks;let styles=Array.isArray(perks?.styles)?perks.styles:[];if(!styles.length&&d.perk0!=null)styles=[{style:d.perkPrimaryStyle,description:'primaryStyle',selections:[0,1,2,3].map(i=>({perk:d['perk'+i],var1:d['perk'+i+'Var1'],var2:d['perk'+i+'Var2'],var3:d['perk'+i+'Var3']}))},{style:d.perkSubStyle,description:'subStyle',selections:[4,5].map(i=>({perk:d['perk'+i],var1:d['perk'+i+'Var1'],var2:d['perk'+i+'Var2'],var3:d['perk'+i+'Var3']}))}];return {styles,statPerks:perks?.statPerks||{}};}
 function buildPanel(){const list=participants(),p=list[state.runePlayer]||list[0];if(!p)return '<p class="report-inline-empty">本场暂无玩家记录。</p>';const d=details(p),runes=selectedRunes(p),selected=window.MayhemEras?.ordinary(p.augments,state.match.patch)??p.augments;const rules=(p.augments||[]).filter(a=>window.MayhemEras?.isRuleSlot(a,state.match.patch));return `<div class="report-section-head"><div><span class="eyebrow">04 / THE BUILD BEHIND THE GAME</span><h2>出装与强化，都是选择。</h2></div><span class="tag">选择一位玩家，查看完整构筑</span></div><div class="build-player-picker" role="group" aria-label="选择构筑玩家">${list.map((player,i)=>`<button data-player="${i}" class="${state.runePlayer===i?'active ':''}${player.is_win?'winner':'loser'}" aria-pressed="${state.runePlayer===i}">${tile('champion',player.champion_id,state.match.patch)}<span>${esc(champion(player).name)}</span>${mine(player)?'<b>你</b>':''}</button>`).join('')}</div><div class="build-player-caption"><h3>${esc(participantName(p))}</h3><span>${esc(champion(p).name)} · ${winText(p)} · ${fmt(d.champLevel)} 级</span></div><section class="panel build-augments"><div class="panel-head"><h2>海克斯强化</h2><span class="tag">${Array.isArray(selected)?selected.length+' 项选择':'尚未采集'}</span></div><div class="augment-card-grid">${Array.isArray(selected)&&selected.length?selected.map(a=>{const info=asset('augment',a.augment_id,state.match.patch);return `<article class="augment-card rarity-${esc(info.rarity||'unknown')}"><header><span class="augment-slot num">${String(a.slot).padStart(2,'0')} /</span>${tile('augment',a.augment_id,state.match.patch)}<div><small>${esc(info.rarityLabel||'强化')}</small><h3>${esc(info.name)}</h3></div></header><p>${esc(plainDesc(info))}</p></article>`;}).join(''):`<p class="report-inline-empty">${Array.isArray(p.augments)?'本局没有强化选择。':'本场尚未采集强化选择。'}</p>`}</div>${rules.length?`<div class="era-rule-choices"><b>乐队技能强化</b> ${augmentRow(rules,state.match.patch,true)}</div>`:''}</section><div class="build-columns"><section class="panel build-equipment"><div class="panel-head"><h2>结算装备</h2><span class="tag">7 个槽位</span></div><div class="item-card-grid">${Array.isArray(p.items)?p.items.map((id,i)=>{const a=id?asset('item',id,state.match.patch):null;return `<article class="build-item-card">${tile('item',id,state.match.patch)}<div><small>槽位 ${i+1}</small><h3>${esc(a?.name||'空装备槽')}</h3>${a?`<p>${esc(plainDesc(a))}</p>`:''}</div></article>`;}).join(''):'<p class="report-inline-empty">装备尚未采集。</p>'}</div></section><div class="build-side"><section class="panel build-spells"><div class="panel-head"><h2>召唤师技能</h2></div><div>${[d.spell1Id??d.summoner1Id,d.spell2Id??d.summoner2Id].map((id,i)=>{const a=id?asset('spell',id,state.match.patch):null;return `<article class="spell-card">${tile('spell',id,state.match.patch)}<div><h3>${esc(a?.name||'尚未采集')}</h3>${a?`<p>${esc(plainDesc(a))}</p>`:''}<small>本场使用 ${fmt(d['summoner'+(i+1)+'Casts'])} 次</small></div></article>`;}).join('')}</div></section><section class="panel build-runes"><div class="panel-head"><h2>符文页</h2><span class="tag">真实选择</span></div>${runes.styles.length?runes.styles.map((s,i)=>`<section class="rune-tree"><h3>${tile('rune',s.style,state.match.patch)}${i===0?'主系':'副系'} · ${esc(asset('rune',s.style,state.match.patch).name)}</h3>${(s.selections||[]).map(r=>{const a=asset('rune',r.perk,state.match.patch);return `<article class="rune-selection">${tile('rune',r.perk,state.match.patch)}<div><strong>${esc(a.name)}</strong><p>${esc(plainDesc(a))}</p><small>结算计数 ${fmt(r.var1)} / ${fmt(r.var2)} / ${fmt(r.var3)}</small></div></article>`;}).join('')}</section>`).join(''):'<p class="report-inline-empty">本场尚未采集符文选择。</p>'}${Object.keys(runes.statPerks).length?`<div class="rune-shards">${Object.entries(runes.statPerks).map(([key,id])=>`<div><span>${esc(MatchFields.labels[key]||key)}</span>${tile('rune',id,state.match.patch,{label:true})}</div>`).join('')}</div>`:''}</section></div></div>`;}
 function filterStats(){const query=state.query.trim().toLowerCase();let visible=0;document.querySelectorAll('.stat-group').forEach(group=>{let hits=0;group.querySelectorAll('tr[data-stat-label]').forEach(row=>{const matched=!query||row.dataset.statLabel.includes(query);row.hidden=!matched||(!query&&group.dataset.collapsed==='true');if(matched)hits++;});group.hidden=!!query&&!hits;visible+=hits;});$('#statSearchStatus').textContent=query?'匹配 '+visible+' 个指标':'';}
 function changeTab(tab){if(!['overview','stats','charts','builds'].includes(tab))return;state.tab=tab;render();if(tab==='stats')filterStats();}
 document.addEventListener('click',e=>{const button=e.target.closest('button');if(!button)return;if(button.dataset.tab){changeTab(button.dataset.tab);return;}if(button.dataset.player!==undefined){const i=Number(button.dataset.player);if(Number.isInteger(i)&&i>=0&&i<participants().length){state.runePlayer=i;changeTab('builds');}return;}if(button.dataset.chart){state.metric=button.dataset.chart;render();return;}if(button.dataset.groupToggle){const group=document.querySelector('[data-group="'+button.dataset.groupToggle+'"]');group.dataset.collapsed=group.dataset.collapsed==='true'?'false':'true';button.setAttribute('aria-expanded',String(group.dataset.collapsed!=='true'));button.querySelector('b').textContent=group.dataset.collapsed==='true'?'+':'−';filterStats();return;}if(button.dataset.action==='retry-charts'){clearCharts();drawCharts();}if(button.dataset.action==='reload')load();if(button.dataset.action==='expand-groups'){document.querySelectorAll('.stat-group').forEach(g=>{g.dataset.collapsed='false';g.querySelector('button').setAttribute('aria-expanded','true');g.querySelector('button b').textContent='−';});filterStats();}});
 document.addEventListener('change',e=>{if(e.target.id==='reportAccount'){state.account=e.target.value;state.runePlayer=Math.max(0,participants().findIndex(mine));render();}if(e.target.id==='perMinute'){state.perMinute=e.target.checked;clearCharts();drawCharts();}if(e.target.id==='chartOrder'){state.sort=e.target.value;clearCharts();drawCharts();}});
 document.addEventListener('input',e=>{if(e.target.id==='statSearch'){state.query=e.target.value;filterStats();}});
 document.addEventListener('toggle',e=>{if(e.target.id==='advancedStats'&&e.target.open&&!$('#advancedContent').children.length)$('#advancedContent').innerHTML=advancedStats();},true);
 document.addEventListener('keydown',e=>{const tab=e.target.closest('[role="tab"]');if(!tab||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const names=['overview','stats','charts','builds'],i=names.indexOf(state.tab),next=e.key==='Home'?0:e.key==='End'?3:(i+(e.key==='ArrowRight'?1:3))%4;changeTab(names[next]);$('#tab-'+names[next]).focus();});
 const back=document.querySelector('#backToHistory');back?.addEventListener('click',event=>{let previous;try{previous=new URL(document.referrer)}catch{};if(previous?.origin===location.origin&&previous.pathname==='/'&&history.length>1){event.preventDefault();history.back();}});
 load();
})();


;
