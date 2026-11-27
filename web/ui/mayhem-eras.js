/* Public KIWI mode catalogues. Display versions are separate from game file versions. */
(() => {
  'use strict';
  const D=window.MayhemDesign;
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const tier = {silver:'白银',gold:'黄金',prism:'棱彩'};
  const latest = '16.23';
  const eras = [
    {start:'15.21',end:'16.2',name:'25.21',topic:'海斗首发',date:'2025-10-23',about:'双方五人争夺一条兵线。出门先从三个强化符文中选一个，到 7、11、15 级各再选一次。阵亡回到商店时，即可领取已解锁的选择。',cn:37070614},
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
  const verifiedLabels = {'15.21':'25.21','16.3':'26.3','16.12':'26.12','16.15':'26.15','16.21':'26.21','16.22':'26.22','16.23':'26.23'};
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
    if (!request) request = fetch('/ui/mayhem-archive.json',{cache:'no-cache'}).then(r=>{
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

  function renderSets(snapshot) {
    const cards = new Map(snapshot.cards.map(i=>[archive.cards[i].id,archive.cards[i].name]));
    return '<section class="era-rules">'+panelHeading('强化符文套装',snapshot.sets.length+' 组套装')+'<div class="era-set-grid">'+snapshot.sets.map(set=>
      '<article class="era-set"><header>'+image(set.icon)+'<h4>'+escape(set.name)+'</h4></header><p>'+escape(set.effect)+'</p><details><summary>套装成员 · '+set.members.length+' 项</summary><p>'+set.members.map(id=>escape(cards.get(id)||'#'+id)).join('、')+'</p></details></article>'
    ).join('')+'</div></section>';
  }

  function renderBands(snapshot,p) {
    const newestFirst=[...snapshot.bands].sort((a,b)=>rank(bandIntroductions.get(b.key))-rank(bandIntroductions.get(a.key)));
    const batches=new Map();for(const b of newestFirst){const debut=bandIntroductions.get(b.key);batches.set(debut,(batches.get(debut)||0)+1);}
    return '<section class="era-rules era-bands"><header class="era-band-heading"><h3>赛季之星 <span>'+snapshot.bands.length+' 支乐队</span></h3><div class="era-batch-filters" role="group" aria-label="乐队上线批次"><button type="button" data-era-batch="all" aria-pressed="true">全部 '+snapshot.bands.length+'</button>'+[...batches].map(([patch,n])=>'<button type="button" data-era-batch="'+patch+'" aria-pressed="false">'+display(patch)+' '+(patch==='16.21'?'首发':'新增')+' '+n+'</button>').join('')+'</div></header><div class="era-band-grid">'+newestFirst.map((b,i)=>bandCard(b,p,i)).join('')+'</div></section>';
  }

  function options(values,current,describe) {
    return values.map(v=>'<option value="'+escape(v)+'"'+(current===v?' selected':'')+'>'+escape(describe(v))+'</option>').join('');
  }

  function phaseNav(era) {
    const sequence=[...eras].reverse();
    const buttons=sequence.map(e=>{
      const value=e===eras[3]?latest:e.start;
      const name=e.topic==='赛季之星'?e.name:e.topic;
      return '<button type="button" data-era-pick="'+value+'" aria-pressed="'+(e===era)+'"><strong>'+escape(name)+'</strong><small>'+escape(display(e.start))+' 起</small></button>';
    });
    return '<nav class="era-nav" aria-label="选择活动阶段">'+buttons.join('')+'</nav>';
  }

  function stageHeader(era,p,patches) {
    const name=era.topic==='赛季之星'?era.name:era.topic;
    return '<header class="era-intro">'+phaseNav(era)+'<div class="era-season-title"><div><span class="era-stamp">SEASON FILE / '+escape(display(p))+'</span><h2>'+escape(name)+'</h2></div><label class="era-patch-select"><span>资料版本</span><select data-era-version>'+options(patches,p,display)+'</select></label></div><p>'+escape(era.about)+'</p></header>';
  }
  function updates(era,p) {
    const dates={'16.21':'10.22','16.22':'11.05','16.23':'11.19'},patches=Object.keys(notes).filter(k=>inEra(k,era)).reverse();
    if(!patches.length)return '';
    const head=notes[p]?p:patches[0];
    return '<details class="era-updates"><summary><b>'+escape(display(head))+' · '+dates[head]+'</b><span>'+escape(notes[head])+'</span><small>全部增补 ('+patches.length+') ▾</small></summary><div class="era-update-timeline">'+patches.map(k=>'<article class="era-update-entry"><button type="button" data-era-pick="'+k+'" aria-pressed="'+(p===k)+'">'+escape(display(k))+'</button><div><small>2026.'+dates[k]+'</small><p>'+D.rich(notes[k])+'</p></div></article>').join('')+'</div></details>';
  }
  function rules(snap,era,p,patches) {
    const basic='<details class="era-base"><summary><span>◈ 常驻地图与基础规则 <small>'+snap.maps.map(k=>bridgeCards.find(b=>b.key===k)?.name).join(' · ')+'</small></span><b>展开查看 ▾</b></summary>'+bridges(snap,p)+'</details>';
    return basic+stageHeader(era,p,patches)+updates(era,p)+(snap.bands.length?renderBands(snap,p):'')+(snap.sets.length?renderSets(snap):'')+'<footer class="era-reference"><details><summary>资料说明与版本公告</summary>'+sourceLink(notice(notices[p]||era.cn),'本阶段国服公告')+'</details></footer><dialog class="era-lightbox" aria-label="完整原画"><button type="button" data-era-close aria-label="关闭原画">关闭 ×</button><figure><img alt=""><figcaption></figcaption></figure></dialog>';
  }

  function render(bundle,rawPatch,opts={}) {
    const view=opts.view==='augments'?'augments':'rules';
    const p=clientPatch(rawPatch)||(!rawPatch||rawPatch==='all'||rawPatch==='latest'?latest:'');
    const era=phase(p);
    const root='<section class="mayhem-era'+(view==='rules'?' mayhem-rules':'')+'" data-era-archive data-era-view="'+view+'" data-era-patch="'+escape(p)+'" data-era-request="'+escape(rawPatch||'all')+'">';
    if(!archive)return root+'<div class="era-empty" role="status">模式图鉴暂未载入。<button type="button" data-era-retry>重新读取</button></div></section>';
    const nav=phaseNav(era);
    const snap=archive.patches[p];
    if(!era||!snap)return root+nav+'<p class="era-empty">当前所选版本没有可核验的模式档案。请选择一个已收录的活动阶段。</p></section>';
    const patches=Object.keys(archive.patches).filter(key=>inEra(key,era)).reverse();
    if(view==='augments')return window.AugmentBrowser.render(archive,rawPatch==='all'?'all':p,eras,display);
    return root+rules(snap,era,p,patches)+'</section>';
  }

  const bound=new WeakSet();
  function bind(container) {
    if(!container||bound.has(container))return;
    bound.add(container);
    window.AugmentBrowser?.bind(container);
    function switchPatch(root,value,focus) {
      const next=render(null,value,{view:root.dataset.eraView});
      root.outerHTML=next;
      window.AugmentBrowser?.bind(container);
      if(focus)container.querySelector('[data-era-archive] '+focus)?.focus({preventScroll:true});
    }
    container.addEventListener('click',event=>{
      const dialog=event.target.closest('.era-lightbox');
      if(dialog){if(event.target===dialog||event.target.closest('[data-era-close]'))dialog.close();return;}
      const button=event.target.closest('button'),root=button?.closest('[data-era-archive]');
      if(!root)return;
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
