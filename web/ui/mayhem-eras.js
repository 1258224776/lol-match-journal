/* Public KIWI mode catalogues. Display versions are separate from game file versions. */
(() => {
  'use strict';
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const tier = {silver:'白银',gold:'黄金',prism:'棱彩'};
  const latest = '16.23';
  const eras = [
    {start:'15.21',end:'16.2',name:'15.21',topic:'海斗首发',date:'2025-10-23',about:'双方五人争夺一条兵线。出门先从三个强化符文中选一个，到 7、11、15 级各再选一次。阵亡回到商店时，即可领取已解锁的选择。',cn:37070614},
    {start:'16.3',end:'16.11',name:'26.3',topic:'强化符文套装',date:'2026-02-04',about:'收集同一套装中的 2 至 4 个强化，可以解锁新的加成。九组套装各有成员和触发门槛。海克斯乱斗通行证还会随游玩进度解锁更多强化。',cn:37076766},
    {start:'16.12',end:'16.20',name:'26.12',topic:'技能与任务符文',date:'2026-06-11',about:'技能强化会改变英雄的招式，例如让布里茨的 Q 发射三个钩爪。多阶任务可以在一局内反复进化。套装在这一版退场，大法师、叠角龙等加成成为独立强化。',cn:37088140},
    {start:'16.21',end:latest,name:'巨星之路',topic:'赛季之星',date:'2026-10-22',about:'每局都有一组赛季之星登台，双方共享这支乐队带来的规则。完成乐队任务会积累名气，提高巨星咖位，解锁更多乐队任务与奖励。',cn:37099805},
  ];
  const classic = {start:'16.15',end:'16.16',name:'经典模式版',topic:'海斗限时队列',date:'2026-07-30',about:'独立队列开放经典主题地图、老装备与专属强化。可选阵容是经典模式的首发 60 名英雄，使用各自的现代技能组。',cn:37092739};
  const notes = {'16.21':'八组赛季之星登台。屠夫之桥和莲华栈桥暂时移出轮换。',
    '16.22':'超级粉丝加入，等级上限升至 21 级。屠夫之桥与莲华栈桥恢复轮换。',
    '16.23':'比特狂飙、执事乐队、彼岸灵花和音乐大师加入。超级粉丝经验加成提高到 60%，真实伤害每队每局最多掉落一个棱彩锻造器。'};
  const notices = {'16.21':37099805,'16.22':37101296,'16.23':37102797};
  const bridgeSource = 'https://www.leagueoflegends.com/zh-tw/news/dev/dev-all-random-all-mid-blind-bridge/';
  const subeventSource = 'https://www.leagueoflegends.com/zh-tw/news/dev/tldw-classic-mayhem-more-dev-update/';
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
    if (!request) request = fetch('/ui/mayhem-archive.json',{cache:'no-cache'}).then(r=>{
      if(!r.ok) throw Error('模式图鉴暂时读取失败');
      return r.json();
    }).then(value=>{
      if(value.schema!==1 || !value.patches?.[latest] || !value.mapArt?.progress || !Array.isArray(value.cards)) throw Error('模式图鉴格式无效');
      for(const patch of Object.keys(value.patches).filter(p=>!p.endsWith('-classic')).sort((a,b)=>rank(a)-rank(b))) {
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
  const maps = {'mapskin_ha_bilgewater':'屠夫之桥','mapskin_map12_bloom':'莲华栈桥','mapskin_map12_jade':'经典主题地图'};
  const bridgeCards = [
    {key:'abyss',name:'嚎哭深渊',region:'弗雷尔卓德',effect:'从基地乘海克斯飞门直达己方外塔。外塔被摧毁后，飞门落点后移到己方水晶塔。'},
    {key:'bloom',name:'莲华栈桥',region:'艾欧尼亚',effect:'灵花传送门连接基地与前线。桥中央也有传送门，靠近时会短暂加速，可借此突进或撤退。'},
    {key:'bilgewater',name:'屠夫之桥',region:'比尔吉沃特',effect:'基地大炮将英雄发射到前线，还能击飞落点的敌人。争夺桥中央的能量花，可回复部分技能冷却并获得护盾。'},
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

  function artCard(title, effect, art, meta, icon = '') {
    return `<article class="era-band">
      <div class="era-band-copy">
        <div class="era-band-meta">${icon?image(icon,'','era-band-icon'):''}<span>${escape(meta)}</span></div>
        <h4>${escape(title)}</h4><p>${escape(effect)}</p>
      </div>
      <figure>${image(art.image,art.caption,'era-band-art')}<figcaption>${escape(art.caption)}</figcaption></figure>
    </article>`;
  }

  function bridges(p) {
    const available = p==='16.21' ? bridgeCards.slice(0,1) : bridgeCards;
    return '<section class="era-rules">'+panelHeading('地图与地区机制',available.length+' 张地图')+
      '<div class="era-band-grid">'+available.map(b=>artCard(b.name,b.effect,archive.mapArt[b.key],b.region)).join('')+'</div>'+
      '<div class="era-footnotes">'+sourceLink(notice(37064044),'国服地图公告')+sourceLink(bridgeSource,'Riot 地图机制说明')+'</div></section>';
  }

  function renderSets(snapshot) {
    const cards = new Map(snapshot.cards.map(i=>[archive.cards[i].id,archive.cards[i].name]));
    return '<section class="era-rules">'+panelHeading('强化符文套装',snapshot.sets.length+' 组套装')+'<div class="era-set-grid">'+snapshot.sets.map(set=>
      '<article class="era-set"><header>'+image(set.icon)+'<h4>'+escape(set.name)+'</h4></header><p>'+escape(set.effect)+'</p><details><summary>套装成员 · '+set.members.length+' 项</summary><p>'+set.members.map(id=>escape(cards.get(id)||'#'+id)).join('、')+'</p></details></article>'
    ).join('')+'</div></section>';
  }

  function renderBands(snapshot) {
    const newestFirst=[...snapshot.bands].sort((a,b)=>rank(bandIntroductions.get(b.key))-rank(bandIntroductions.get(a.key)));
    return '<section class="era-rules">'+panelHeading('赛季之星',snapshot.bands.length+' 组乐队')+'<div class="era-band-grid">'+newestFirst.map(b=>
      artCard(b.name,b.effect,b.art,display(bandIntroductions.get(b.key))+' 登场',b.icon)
    ).join('')+'</div></section>';
  }

  function options(values,current,describe) {
    return values.map(v=>'<option value="'+escape(v)+'"'+(current===v?' selected':'')+'>'+escape(describe(v))+'</option>').join('');
  }

  function phaseNav(era, view, historical=false) {
    const sequence=[eras[3],classic,eras[2],eras[1],eras[0]];
    const buttons=sequence.map(e=>{
      const value=e===classic?'16.15-classic':e===eras[3]?latest:e.start;
      const caption=e===classic?'26.15 · 独立队列':e.name===display(e.start)?e.topic:display(e.start)+' 起';
      return '<button type="button" data-era-pick="'+value+'" aria-pressed="'+(e===era)+'"><strong>'+escape(e.name)+'</strong><small>'+escape(caption)+'</small></button>';
    });
    if(view==='rules') buttons.push('<button type="button" data-era-pick="history" aria-pressed="'+historical+'"><strong>进步之桥</strong><small>14.22 · 极地大乱斗</small></button>');
    return '<nav class="era-nav" aria-label="选择活动阶段">'+buttons.join('')+'</nav>';
  }

  function stageHeader(era,p,patches,view,snapshot) {
    const isRules=view==='rules';
    const title=isRules && era.name===display(era.start)?era.topic:isRules?era.name:'海克斯强化';
    const date=era.date.replaceAll('-','.');
    const stamp=isRules?'国服上线 '+date:era.name+' · '+display(p);
    const notesDate={'16.21':'10.22','16.22':'11.05','16.23':'11.19'};
    const patchNote=isRules && notes[p]?'<p class="era-change"><b>2026.'+notesDate[p]+'</b>'+escape(notes[p])+'</p>':'';
    const special=isRules && p==='16.7'?'<p class="era-change">愚人节期间，魄罗会追着囤积零食的玩家讨食，闪现会留下表情残影。 '+sourceLink('https://www.leagueoflegends.com/zh-tw/news/game-updates/league-of-legends-patch-26-7-notes/','活动说明')+'</p>':'';
    const subtitle=isRules?'<p>'+escape(era.about)+'</p>'+patchNote+special:'';
    const source=isRules
      ?sourceLink(notice(notices[p]||era.cn),notes[p]?'本版国服公告':'阶段国服公告')+(era===classic?sourceLink(subeventSource,'Riot 玩法说明'):'')
      :sourceLink(archive.sources[snapshot.sources[0]].url,'本版客户端档案');
    return `<header class="era-intro"><div><span class="era-stamp">${escape(stamp)}</span><h2>${escape(title)}</h2>${subtitle}</div>
      <div class="era-source"><label>资料版本<select data-era-version>${options(patches,p,display)}</select></label>
      <div class="era-footnotes">${source}</div></div></header>`;
  }

  function historyRules() {
    const text='2024 年《双城之战》联动期间，治疗包会按阵营提供不同增益。摧毁敌方召唤水晶还会获得阵营奖励。14.23 将水晶奖励从 180 秒缩短至 60 秒。';
    return '<header class="era-intro"><div><span class="era-stamp">国服上线 2024.11.07</span><h2>进步之桥</h2><p>极地大乱斗历史活动，开放于 14.22 至 14.24。皮尔特沃夫与祖安在桥上争夺治疗包、加速通道和敌方水晶。</p></div>'+
      '<div class="era-footnotes">'+sourceLink(notice(37054142),'14.22 国服公告')+sourceLink(notice(37054680),'14.23 平衡调整')+'</div></header>'+
      '<section class="era-rules">'+panelHeading('城邦规则')+artCard('皮尔特沃夫与祖安',text,archive.mapArt.progress,'极地大乱斗 · 历史活动')+'</section>';
  }

  function rules(snap,era,p) {
    if(era===classic)return '<section class="era-rules">'+panelHeading('经典主题地图')+
      artCard('经典模式版','在经典风格的战场上争夺一条兵线，使用老版装备和经典主题强化。与同期常规海斗分别匹配。',archive.mapArt.classic,'独立限时队列')+'</section>';
    return (snap.bands.length?renderBands(snap):'')+(snap.sets.length?renderSets(snap):'')+bridges(p);
  }

  function augmentShelf(snap) {
    return '<section class="era-cards" aria-label="强化图鉴">'+
      '<div class="era-filters"><label>搜索强化<input type="search" data-era-search placeholder="名称、效果或 ID"></label><label>品质<select data-era-tier><option value="">全部品质</option>'+
      options(Object.keys(tier),'',k=>tier[k])+'</select></label></div><div data-era-results>'+cardResults(snap,'','',1)+'</div></section>';
  }

  function render(bundle,rawPatch,opts={}) {
    const view=opts.view==='augments'?'augments':'rules';
    const p=clientPatch(rawPatch)||(!rawPatch||rawPatch==='all'||rawPatch==='latest'?latest:'');
    const isClassic=Boolean(opts.classic && archive?.patches[p+'-classic']);
    const historical=view==='rules'&&rawPatch==='history';
    const era=isClassic?classic:phase(p);
    const root='<section class="mayhem-era" data-era-archive data-era-view="'+view+'" data-era-patch="'+escape(historical?'history':p)+'" data-era-classic="'+(archive?isClassic:Boolean(opts.classic))+'">';
    if(!archive)return root+'<div class="era-empty" role="status">模式图鉴暂未载入。<button type="button" data-era-retry>重新读取</button></div></section>';
    const nav=phaseNav(era,view,historical);
    if(historical)return root+nav+historyRules()+'</section>';
    const snap=archive.patches[p+(isClassic?'-classic':'')];
    if(!era||!snap)return root+nav+'<p class="era-empty">当前所选版本没有可核验的模式档案。请选择一个已收录的活动阶段。</p></section>';
    const patches=Object.keys(archive.patches).filter(key=>!key.endsWith('-classic')&&inEra(key,era)).reverse();
    return root+nav+stageHeader(era,p,patches,view,snap)+(view==='rules'?rules(snap,era,p):augmentShelf(snap))+'</section>';
  }

  function cardResults(snap,q,rarity,page) {
    const query=q.trim().toLowerCase();
    const cards=snap.cards.map(i=>archive.cards[i]).filter(c=>(!rarity||c.rarity===rarity)&&(!query||[c.name,c.description,c.id].join(' ').toLowerCase().includes(query)));
    const last=Math.max(1,Math.ceil(cards.length/24));
    page=Math.min(Math.max(1,page),last);
    const summary=cards.length+' 项'+(cards.length?' · 第 '+page+' / '+last+' 页':'');
    const pager=last<=1?'':'<div class="era-pager"><button type="button" data-era-page="'+(page-1)+'" '+(page===1?'disabled':'')+'>上一页</button><button type="button" data-era-page="'+(page+1)+'" '+(page===last?'disabled':'')+'>下一页</button></div>';
    return '<div class="era-list-header"><span role="status" tabindex="-1" data-era-count>'+escape(summary)+'</span>'+pager+'</div>'+
      '<div class="era-card-grid">'+cards.slice((page-1)*24,page*24).map(c=>
        `<article class="era-card" data-rarity="${escape(c.rarity)}"><div class="era-card-top">
          <div class="era-hex">${image(c.icon)}</div><div><span class="era-tier">${tier[c.rarity]}</span><h4>${escape(c.name)}</h4>
          <small>#${c.id}</small></div></div><p>${escape(c.description||'本版客户端未提供效果说明。')}</p></article>`
      ).join('')+'</div>'+(cards.length?pager:'<p class="era-empty">没有匹配的强化。试试名称、效果关键词或其他品质。</p>');
  }

  const bound=new WeakSet();
  function bind(container) {
    if(!container||bound.has(container))return;
    bound.add(container);
    function switchPatch(root,value,focus) {
      const next=render(null,value.split('-')[0],{classic:value.endsWith('-classic'),view:root.dataset.eraView});
      root.outerHTML=next;
      if(focus)container.querySelector('[data-era-archive] '+focus)?.focus({preventScroll:true});
    }
    function filter(root,page) {
      const snap=archive?.patches[root.dataset.eraPatch+(root.dataset.eraClassic==='true'?'-classic':'')];
      if(!snap || root.dataset.eraView!=='augments')return;
      root.querySelector('[data-era-results]').innerHTML=cardResults(snap,root.querySelector('[data-era-search]').value,root.querySelector('[data-era-tier]').value,page);
    }
    container.addEventListener('click',event=>{
      const button=event.target.closest('button'),root=button?.closest('[data-era-archive]');
      if(!root)return;
      if(button.hasAttribute('data-era-pick'))switchPatch(root,button.dataset.eraPick,'[data-era-pick][aria-pressed=true]');
      if(button.hasAttribute('data-era-page')){
        filter(root,Number(button.dataset.eraPage));
        root.querySelector('[data-era-count]')?.focus();
      }
      if(button.hasAttribute('data-era-retry'))ready().then(ok=>{if(ok && root.isConnected)switchPatch(root,(root.dataset.eraPatch||latest)+(root.dataset.eraClassic==='true'?'-classic':''));});
    });
    container.addEventListener('change',event=>{
      const root=event.target.closest('[data-era-archive]');
      if(!root)return;
      if(event.target.matches('[data-era-version]'))switchPatch(root,event.target.value+(root.dataset.eraClassic==='true'?'-classic':''),'[data-era-version]');
      if(event.target.matches('[data-era-tier]'))filter(root,1);
    });
    container.addEventListener('input',event=>{
      if(event.target.matches('[data-era-search]'))filter(event.target.closest('[data-era-archive]'),1);
    });
  }
  const bandIcon=(key,p)=>archive?.patches[clientPatch(p)]?.bands.find(b=>b.key===key)?.icon;
  window.MayhemEras=Object.freeze({ready,render,bind,isRuleSlot,ruleSlot,ordinary,augment,identify,matchRules,clientPatch,bandIcon,hasPatch:p=>Boolean(archive?.patches[clientPatch(p)])});
})();
