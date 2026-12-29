window.SiteResources=Object.freeze({"/game-assets/manifest.json": "/game-assets/snapshots/81951102fab6f599f1e3754c29a57f5a63e559659af2de36658db910b72d50b0.json", "/ui/mayhem-archive.json": "/game-assets/snapshots/2219c96ca4281396ce5bf4400832a4cdea566965544c040091c1511e167aa8f9.json"});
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
/* /ui/public-data.js */
/* Read-only public snapshots. No player credentials or third-party requests. */
(() => {
  'use strict';
  let index = null, indexRequest = null, historyRequest = null, current = null;
  const bundles = new Map(), requests = new Map(), viewRequests = new Map();
  const pathPattern = /^snapshots\/[a-f0-9]{64}\.json$/;
  async function json(path, limit, hash) {
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch('/data-catalog/' + path, {credentials:'same-origin', cache:'default', signal:controller.signal});
      if (!response.ok) throw Error('资料快照暂未就绪，请稍后重试。');
      if (Number(response.headers.get('content-length')) > limit) throw Error('资料文件超过大小限制。');
      const buffer = await response.arrayBuffer();
      if (buffer.byteLength > limit) throw Error('资料文件超过大小限制。');
      if (hash && globalThis.crypto?.subtle) {
        const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256',buffer))].map(v=>v.toString(16).padStart(2,'0')).join('');
        if (digest !== hash) throw Error('资料校验未通过，请稍后重试。');
      }
      return JSON.parse(new TextDecoder().decode(buffer));
    } finally { clearTimeout(timer); }
  }
  const validEntry = e => e && pathPattern.test(e.file) && /^[a-f0-9]{64}$/.test(e.sha256) && e.file === 'snapshots/' + e.sha256 + '.json';
  function catalog() {
    return indexRequest || (indexRequest = json('index.json',2*1024*1024).then(value=>{
      if(value.schema !== 'haidou-data-index/v1' || !validEntry(value.current)) throw Error('资料目录格式不支持。');
      index = {...value,history:(Array.isArray(value.history)?value.history:[]).filter(validEntry)};
      return index;
    }).catch(error=>{indexRequest=null;throw error;}));
  }
  function historyCatalog() {
    return historyRequest || (historyRequest = json('history/index.json',2*1024*1024).then(value=>{
      if(value.schema !== 'haidou-data-history/v1' || !Array.isArray(value.snapshots)) throw Error('历史统计目录格式不支持。');
      if(value.snapshots.some(e=>!validEntry(e)||!/^\d+\.\d+$/.test(e.game_patch)||e.ruleset!=='normal')) throw Error('历史统计版本无效。');
      return value;
    }).catch(error=>{historyRequest=null;throw error;}));
  }
  async function communitySnapshot(patch,view='summary') {
    const manifest=await historyCatalog();
    const entry=manifest.snapshots.find(e=>e.game_patch===patch);
    if(!entry)return null;
    const value=await read(entry,'history/',view);
    if(value.community?.game_patch!==patch||value.community?.ruleset!==entry.ruleset) throw Error('历史统计范围不一致。');
    return value;
  }
  function browserViews(entry,prefix) {
    const key=prefix+entry.sha256;
    if(!viewRequests.has(key))viewRequests.set(key,fetch('/data-catalog/'+prefix+'browser-v1/'+entry.sha256+'.json',{signal:AbortSignal.timeout(10000)}).then(async r=>{
      if(r.status===404)return null; // Older exports remain compatible.
      if(!r.ok)throw Error('资料索引暂时无法读取');
      const v=await r.json();
      if(v.schema!=='haidou-browser-views/v1'||v.source_sha256!==entry.sha256||!validEntry(v.summary)||!validEntry(v.notes)||Object.values(v.heroes||{}).some(e=>!validEntry(e)))throw Error('资料视图校验失败');
      return v;
    }).catch(error=>{viewRequests.delete(key);throw error;}));
    return viewRequests.get(key);
  }
  async function read(entry,prefix='',view='summary') {
    const key=entry.sha256+':'+view;
    if(bundles.has(key))return bundles.get(key);
    if(requests.has(key))return requests.get(key);
    const request=(async()=>{
      const views=await browserViews(entry,prefix);
      let value;
      if(!views){value=await json(prefix+entry.file,40*1024*1024,entry.sha256);}
      else if(view==='summary'){value=await json(prefix+views.summary.file,4*1024*1024,views.summary.sha256);}
      else {
        const base=await read(entry,prefix,'summary');
        const part=view==='notes'?views.notes:views.heroes[view.replace(/^hero-/, '')];
        const rows=part?await json(prefix+part.file,8*1024*1024,part.sha256):[];
        if(!Array.isArray(rows))throw Error('资料分项格式不支持');
        value=view==='notes'?{...base,patches:rows}:{...base,community:base.community?{...base.community,champion_augments:{[view.replace(/^hero-/, '')]:rows}}:null};
      }
      if(value.schema!=='haidou-data/v1'||!value.catalogue||!value.official||!Array.isArray(value.patches))throw Error('资料快照格式不支持。');
      if(entry.game_patch&&value.game_patch!==entry.game_patch)throw Error('资料目录与快照版本不一致。');
      bundles.set(key,value);if(bundles.size>24)bundles.delete(bundles.keys().next().value);return value;
    })().finally(()=>requests.delete(key));
    requests.set(key,request);return request;
  }
  async function ready() {
    const manifest=await catalog();
    current=await read(manifest.current);
    return current;
  }
  async function snapshot(patch,view='summary') {
    const manifest=await catalog();
    if(!patch || patch==='latest') return read(manifest.current,'',view);
    const entry=[manifest.current,...manifest.history].find(e=>e.game_patch===patch);
    return entry?read(entry,'',view):null;
  }
  function augment(id,patch) {
    const normalized=/^\d+\.\d+$/.test(String(patch))?String(patch):'';
    const exact=current?.game_patch===normalized?current:[...bundles.values()].filter(b=>b.game_patch===normalized).sort((a,b)=>String(b.generated_at).localeCompare(String(a.generated_at)))[0];
    const bundle=exact?.catalogue.augments?.[id]?exact:current;
    const a=bundle?.catalogue.augments?.[id];
    const sourcePatch=a?.provenance?.game_patch||'';
    const fetchedAt=bundle?.sources?.[a?.provenance?.source_id]?.fetched_at||bundle?.generated_at||'';
    return a?{...a,sourcePatch,fetchedAt,fallback:!sourcePatch||!!normalized&&normalized!==sourcePatch}:null;
  }
  window.PublicData=Object.freeze({ready,snapshot,augment,catalog,historyCatalog,communitySnapshot,refresh(){indexRequest=null;historyRequest=null;return ready();}});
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
/* /ui/match-brief.js */
/* Authenticated inline reports: fetch only expanded cards, scoped to one identity/account. */
(() => {
  'use strict';
  const U = window.GameUI;
  const {esc, fmt, number, get} = U;
  const value = (p, key) => {
    const v = get(p, key, ({kills:'kills', deaths:'deaths', assists:'assists', totalDamageDealtToChampions:'damage_to_champions', goldEarned:'gold_earned'})[key]);
    return number(v) ? v : null;
  };
  const mine = (p, account) => !!account?.puuid && p.puuid === account.puuid;
  function teams(players, account) {
    const groups = new Map(), known = new Map();
    const teamID = p => {
      const id = get(p, 'teamId');
      return number(id) || typeof id === 'string' && id.trim() ? String(id).trim() : null;
    };
    // Result-only records join an explicit team only when the association is unique.
    for (const p of players) {
      const id = teamID(p);
      if (id === null) continue;
      if (!known.has(id)) known.set(id, new Set());
      if (typeof p.is_win === 'boolean') known.get(id).add(p.is_win);
    }
    for (const p of players) {
      const id = teamID(p), hasResult = typeof p.is_win === 'boolean';
      const candidates = hasResult ? [...known].filter(([, outcomes]) => outcomes.has(p.is_win)) : [];
      const associated = candidates.length === 1 && candidates[0][1].size === 1 ? candidates[0][0] : null;
      const soleKnownOutcome = known.size === 1 ? [...known.values()][0] : null;
      const distinctOpposite = candidates.length === 0 && soleKnownOutcome?.size === 1 && soleKnownOutcome.has(!p.is_win);
      const resultOnlyTeam = hasResult && (!known.size || distinctOpposite);
      const key = id !== null ? 'id:' + id : associated !== null ? 'id:' + associated : resultOnlyTeam ? 'result:' + p.is_win : 'unknown';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(p);
    }
    const list = [...groups].map(([key, members]) => {
      const outcomes = new Set(members.map(p => p.is_win).filter(v => typeof v === 'boolean'));
      return {key, players:members, own:members.some(p => mine(p, account)), uncertain:key === 'unknown', win:key !== 'unknown' && outcomes.size === 1 ? [...outcomes][0] : undefined};
    });
    list.sort((a, b) => Number(b.own) - Number(a.own));
    while (list.length < 2) list.push({key:'uncollected-' + list.length, players:[], own:false});
    return list;
  }
  function playerRow(p, account, patch) {
    const isMe = mine(p, account), name = U.name(p);
    return `<article class="brief-player${isMe ? ' is-me' : ''}" aria-label="${esc(name)}${isMe ? '，本人' : ''}">
      <div class="brief-player-head">${U.tile('champion', p.champion_id, patch)}<div class="brief-identity"><strong class="brief-player-id" title="${esc(name)}">${esc(name)}</strong>${isMe ? '<span class="brief-you">你</span>' : ''}</div><strong class="brief-kda num" aria-label="击杀 ${fmt(value(p,'kills'))}，死亡 ${fmt(value(p,'deaths'))}，助攻 ${fmt(value(p,'assists'))}">${['kills','deaths','assists'].map(key => fmt(value(p, key))).join('<i>/</i>')}</strong></div>
      <div class="brief-build"><div role="group" aria-label="结算装备">${U.itemRow(p.items, patch)}</div><div role="group" aria-label="海克斯强化">${U.augmentRow(p.augments, patch)}</div></div>
    </article>`;
  }
  function render(match, account, summary = {}) {
    const players = Array.isArray(match.participants) ? match.participants : [];
    const groups = teams(players, account), patch = match.patch ?? summary.patch;
    const href = '/match.html?' + new URLSearchParams({id:summary.game_id || match.game_id, account_id:account?.id || ''});
    return `<header class="brief-heading"><span class="brief-heading-label">对局阵容</span><span class="brief-heading-rule" aria-hidden="true"></span><a class="brief-report-link" data-record-link href="${esc(href)}">完整结算 →</a></header>
      <div class="brief-scoreboard" tabindex="0" role="region" aria-label="十人对局简报，可左右滑动查看双方队伍">
        <div class="brief-teams">${groups.map((team, i) => {
          const label = team.uncertain ? '队伍未知' : team.own ? '我方' : groups.some(t => t.own && !t.uncertain) && groups.length === 2 ? '敌方' : '队伍 ' + (i + 1);
          return `<section class="brief-team${team.own ? ' is-own' : ''}${team.uncertain ? ' is-uncertain' : ''}" aria-label="${label}"><h3 class="brief-team-head"><span>${label}</span><small class="num" aria-hidden="true">${String(i+1).padStart(2,'0')} / TEAM</small></h3>${team.players.map(p => playerRow(p, account, patch)).join('')}${!team.players.length ? '<p class="brief-roster-missing">暂无队员记录</p>' : ''}</section>`;
        }).join('')}</div>
      </div>${players.length !== 10 ? `<p class="brief-footnote">已收录 ${players.length} / 10 位玩家</p>` : ''}`;
  }
  const loading = () => '<div class="brief-status" role="status"><span class="loader" aria-hidden="true"></span><span>正在读取十人结算…</span></div>';
  const failed = (id, error) => `<div class="brief-status brief-error" role="alert"><div><strong>简报暂时读取失败</strong><p>${esc(error?.message || '请稍后重试。')}</p></div><button class="btn small" data-brief-retry="${esc(id)}">重试读取 ↻</button></div>`;
  function create({request, onUnauthorized}) {
    let scope = '', generation = 0, account = null, root = null;
    const cache = new Map();
    function invalidate() {generation++; cache.clear();}
    function setScope(userID, selectedAccount) {
      const next = userID && selectedAccount?.id ? JSON.stringify([userID, selectedAccount.id]) : '';
      const changed = scope !== next, hadScope = !!scope;
      if (changed) {invalidate(); scope = next;}
      account = selectedAccount;
      return changed && hadScope;
    }
    function content(summary) {
      const entry = cache.get(summary.game_id);
      return entry?.status === 'ready' ? render(entry.data, account, summary) : entry?.status === 'error' ? failed(summary.game_id, entry.error) : loading();
    }
    function paint(id) {
      const entry = cache.get(id);
      if (!root || !entry) return;
      for (const box of root.querySelectorAll('[data-match-brief]')) {
        if (box.dataset.matchBrief !== id || box.hidden) continue;
        box.dataset.briefState = entry.status;
        box.setAttribute('aria-busy', String(entry.status === 'loading'));
        box.innerHTML = content(entry.summary);
      }
    }
    function load(summary, retry = false) {
      if (!scope || !summary) return;
      const id = summary.game_id, previous = cache.get(id);
      if (previous && !(retry && previous.status === 'error')) return;
      const version = generation, entry = {status:'loading', summary};
      cache.set(id, entry); paint(id);
      Promise.resolve().then(() => request(id)).then(data => {
        if (generation !== version || cache.get(id) !== entry) return;
        entry.status = 'ready'; entry.data = data || {}; paint(id);
      }).catch(error => {
        if (generation !== version || cache.get(id) !== entry) return;
        entry.status = 'error'; entry.error = error;
        if (error.status === 401 && onUnauthorized) {onUnauthorized(); return;}
        paint(id);
      });
    }
    function mount(container, matches) {
      root = container;
      if (!root || !scope) return;
      const summaries = new Map(matches.map(m => [String(m.game_id), m]));
      for (const box of root.querySelectorAll('[data-match-brief]')) {
        if (box.hidden) continue;
        const summary = summaries.get(box.dataset.matchBrief);
        if (!summary) continue;
        if (!cache.has(summary.game_id)) load(summary);
        else if (box.dataset.briefState !== cache.get(summary.game_id).status) paint(summary.game_id);
        else {
          // A pending request is rebound to this freshly rendered node on completion.
          box.setAttribute('aria-busy', String(cache.get(summary.game_id).status === 'loading'));
        }
      }
    }
    return {setScope, invalidate, content, mount, retry:summary => load(summary, true)};
  }
  window.MatchBriefUI = {create, render};
})();

;
/* /ui/friends.js */
/* Account-scoped teammate highlights and on-demand stranger honors. */
(() => {
  'use strict';
  const {esc, fmt, tile} = GameUI;
  const honorByInsights = new WeakMap();
  const peerName = peer => peer.name ? peer.name + (peer.tag ? '#' + peer.tag : '') : '同队玩家';
  const winRate = peer => peer.games ? fmt(peer.wins / peer.games * 100, 1) + '%' : '—';
  const when = value => value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString('zh-CN') : '';
  const status = peer => peer.friend_status || (peer.is_friend ? 'manual' : 'unconfirmed');
  const clientStatuses = ['current', 'historical', 'pending_absence'];
  const sources = {
    current: ['当前好友', '出现在最近一次完整的客户端好友列表中'],
    historical: ['历史好友', '曾在客户端好友列表中，连续两次完整同步未见'],
    pending_absence: ['本次未见', '曾在客户端好友列表中，最近一次完整同步未见'],
    manual: ['手动标记', '来自你在网站上的标记'],
    unconfirmed: ['仅共同对局', '来自已同步的同队记录']
  };

  function relation(peer) {
    const key = status(peer), [label, source] = sources[key] || ['关系未知', ''];
    return `<span class="friend-state friend-state-${esc(key)}" title="${esc(source)}">${esc(label)}</span>`;
  }

  function relationshipCell(peer) {
    const fromClient = clientStatuses.includes(status(peer));
    const lastSeen = fromClient && when(peer.friend_last_seen_at);
    const mark = !fromClient || peer.is_friend ? `<button class="btn small friend-mark" data-peer="${esc(peer.puuid)}" data-friend="${!peer.is_friend}">${peer.is_friend ? '取消手动标记' : '手动标记为好友'}</button>` : '';
    return relation(peer) + (lastSeen ? `<small>最近见于 ${esc(lastSeen)}</small>` : '') +
      (fromClient && peer.is_friend ? '<small>另有手动标记</small>' : '') + mark;
  }

  function emptyCard(kind, highlights, minimum) {
    if (kind === 'most' || highlights.reason === 'no_companions') return ['暂无同队记录', '同步战绩，或切换版本看看。'];
    const ties = highlights[kind + '_tie_count'];
    if (ties > 1) return [`${fmt(ties)} 位贡献分并列`, '可以展开同队名单查看各自得分。'];
    if (highlights.reason === 'tied') return ['贡献分并列', '可以展开同队名单查看得分。'];
    if (highlights.reason === 'single_candidate') return ['仅 1 位符合条件', '再有一位队友达到评分门槛即可比较。'];
    return ['评分样本不足', `至少需要 2 位队友各有 ${fmt(minimum)} 场完整评分。`];
  }

  function card(peer, title, kind, highlights, minimum) {
    let content;
    if (peer) {
      const most = kind === 'most';
      content = `<div class="insight-peer">${tile('champion', peer.champion_id, 'all')}<div><strong>${esc(peerName(peer))}</strong>${relation(peer)}</div></div>
        <div class="insight-big num">${most ? fmt(peer.games) : fmt(peer.score, 1)}<small>${most ? '场共同对局' : '/ 100 同队贡献'}</small></div>
        <p>${most ? '' : fmt(peer.games) + ' 场同队 · '}${winRate(peer)} 胜率${most ? '' : ' · ' + fmt(peer.score_games) + ' 场评分'}</p>`;
    } else {
      const [heading, body] = emptyCard(kind, highlights, minimum);
      content = `<h3>${heading}</h3><p>${body}</p>`;
    }
    return `<article class="insight-card ${kind}"><span class="eyebrow">${title}</span>${content}</article>`;
  }

  function syncSummary(sync = {}) {
    const last = when(sync.last_complete_at);
    let title = '客户端好友尚未同步';
    let detail = '登录游戏客户端后，点击同步。';
    if (last) {
      title = '客户端好友';
      detail = `${fmt(sync.current_count || 0)} 位当前好友 · ${fmt(sync.historical_count || 0)} 位历史好友 · ${fmt(sync.pending_count || 0)} 位待复核`;
    }
    if (sync.last_attempt_status === 'unavailable') {
      title = '本次好友列表读取失败';
      detail = last ? '当前显示上次完整同步的好友记录。' : '请登录游戏客户端后重新同步。';
    }
    return `<div class="friend-sync-summary"><div><h3>${title}</h3><p>${detail}</p>${last ? `<small>最近完整同步 ${esc(last)}</small>` : ''}</div><button class="btn small" data-action="sync">同步好友与战绩 ↗</button></div>`;
  }

  function honorContent(honor) {
    if (!honor) return '<p>找出至少同队 2 场、没有好友记录的队友中，与你相遇最多的人。</p>';
    if (honor.reason === 'loading') return '<p>正在查找当前范围的同队记录…</p>';
    if (honor.reason === 'error') return `<p>${esc(honor.message)} <button class="text-link" data-stranger-honor>重新检测</button></p>`;
    if (honor.reason === 'friends_unavailable') return '<p>需要一份完整的客户端好友列表。<button class="text-link" data-action="sync">同步好友与战绩 ↗</button></p>';
    if (honor.reason === 'no_matches') return '<p>当前范围没有符合条件的队友。试试其他版本，或同步更多战绩。</p>';
    const list = honor.items.map(peer => `<li><strong>${esc(peerName(peer))}</strong><span>${fmt(peer.games)} 场同队</span></li>`).join('');
    return `<p>${honor.items.length > 1 ? fmt(honor.items.length) + ' 位队友并列第一' : '与你相遇最多的队友'}</p><ul class="stranger-winners">${list}</ul>`;
  }

  function strangerHonor(data) {
    const honor = honorByInsights.get(data), busy = honor?.reason === 'loading';
    return `<section class="stranger-honor" aria-label="最有缘的陌生人" aria-busy="${busy}"><button type="button" class="stranger-stamp" data-stranger-honor aria-controls="stranger-result"${busy ? ' disabled' : ''}><span class="stranger-spark" aria-hidden="true">✦</span>最有缘的陌生人<span class="stranger-arrow" aria-hidden="true">↗</span></button><div class="stranger-result" id="stranger-result" role="status" aria-live="polite" aria-atomic="true">${honorContent(honor)}</div></section>`;
  }

  function setHonor(data, honor) {
    if (!data) return;
    if (honor) honorByInsights.set(data, honor);
    else honorByInsights.delete(data);
    const result = document.querySelector('#stranger-result');
    if (result) {
      result.innerHTML = honorContent(honor);
      const busy = honor?.reason === 'loading';
      result.parentElement.setAttribute('aria-busy', String(busy));
      result.parentElement.querySelector('.stranger-stamp').disabled = busy;
    }
  }

  function render(data) {
    const highlights = data.highlights || {}, peers = data.companions || [], minimum = data.minimum_games || 5;
    const candidates = highlights.candidate_count ?? peers.filter(peer => peer.games > 0).length;
    const eligible = highlights.eligible_count ?? peers.filter(peer => peer.score_games >= minimum && peer.score != null).length;
    const ranked = eligible >= 2 && (!highlights.reason || highlights.reason === 'ranked');
    const table = peers.map(peer => `<tr><td><span class="inline-hero">${tile('champion', peer.champion_id, 'all')}<span>${esc(peerName(peer))}</span></span></td><td class="num">${fmt(peer.games)}</td><td class="num">${winRate(peer)}</td><td>${peer.score_games >= minimum && peer.score != null ? fmt(peer.score, 1) : '样本不足'}<small>${fmt(peer.score_games)} 场有效</small></td><td class="num">${fmt(peer.kda, 2)}</td><td>${relationshipCell(peer)}</td></tr>`).join('');
    return `<p class="insight-caption friend-ranking-scope">全部同队玩家 · ${fmt(candidates)} 位队友，${fmt(eligible)} 位达到贡献评分门槛</p>
      <div class="insight-cards">${card(highlights.most, '陪你最多', 'most', highlights, minimum)}${card(ranked && highlights.carry, '最 C 伙伴', 'carry', highlights, minimum)}${card(ranked && highlights.rough, '低谷伙伴 · 拉 TA 一把', 'rough', highlights, minimum)}</div>
      ${strangerHonor(data)}
      <details class="insight-method"><summary>贡献分怎么算？</summary><p>输出、承伤、参团、经济、友军治疗护盾和控制各占六分之一。每场与同队玩家比较，至少有 ${fmt(minimum)} 场六项齐全的同队记录才参与排名。</p></details>
      ${syncSummary(data.friend_sync)}
      <details class="companion-list"><summary>查看同队名单 <b>${fmt(peers.length)}</b></summary><p class="friend-update-status" role="status" hidden>正在保存好友标记…</p>
      ${peers.length ? `<div class="insight-table-scroll"><table><thead><tr><th>队友</th><th aria-sort="descending">共同场数 ↓</th><th>共同胜率</th><th>综合贡献</th><th>合计 KDA</th><th>关系来源</th></tr></thead><tbody>${table}</tbody></table></div><p class="insight-caption">按共同场数排序，最多显示 50 位。${data.unknown_team_games ? '另有 ' + fmt(data.unknown_team_games) + ' 场缺少队伍信息。' : ''}</p>` : '<p>暂无同队记录。同步战绩，或切换版本看看。</p>'}</details>`;
  }

  window.FriendsUI = {render, setHonor};
})();

;
/* /ui/insights.js */
/* Account insights and selected augment statistics. */
(() => {
 'use strict';
 const U=GameUI,{esc,fmt,tile}=U;
 const name=p=>p?.name?(p.name+(p.tag?'#'+p.tag:'')):'同队玩家';
 const rate=(w,n)=>n?fmt(w/n*100,1)+'%':'—';
 let tab='companions',leaderToken=0,publicPromise;
 const leader={source:'personal',hero:'0',rarity:'all',min:'5',sort:'games',search:'',account:''};
 const link=(m,account)=>'/match.html?'+new URLSearchParams({id:m.game_id,account_id:account});
 function companions(d){return FriendsUI.render(d);}
 function records(d,account){return `<p class="insight-caption">从当前筛选范围的 ${d.games} 场中取纪录，点击在本页进入详情。</p><div class="record-grid">${[['longest','最长鏖战','TIME'],['damage','输出巅峰','DAMAGE'],['taken','承伤之最','TANK']].map(([key,title,en])=>`<article class="record-category"><header><span class="num">${en}</span><h3>${title}</h3><small>TOP 3</small></header>${d.records[key].map((m,i)=>`<a class="record-row" href="${esc(link(m,account))}" data-record-link><b class="num">0${i+1}</b>${tile('champion',m.champion_id,m.patch)}<span><strong>${esc(U.asset('champion',m.champion_id,m.patch).name)}</strong><small>${new Date(m.game_created_at).toLocaleDateString('zh-CN')} · ${esc(PatchLabels.name(m.patch))} · ${m.is_win?'胜利':'失败'}</small></span><em class="num">${key==='longest'?U.seconds(m.duration_seconds):fmt(m[key])}<small>${key==='longest'?'时长':key==='damage'?'英雄伤害':'承受伤害'} ↗</small></em></a>`).join('')||'<p>暂无可用对局。</p>'}</article>`).join('')}</div>`;}
 function preferences(d,profile){const top=d.heroes[0];const reliable=d.heroes.filter(h=>h.games>=10).sort((a,b)=>b.wilson_low-a.wilson_low);const best=reliable[0];const radar=profile?.radar?.dimensions||[];const low=[...radar].filter(x=>typeof x.score==='number'&&x.samples>=10).sort((a,b)=>a.score-b.score)[0];
  return `<p class="insight-caption">以下统计来自当前筛选的 ${fmt(d.games)} 场对局。</p><div class="insight-cards"><article class="insight-card"><span class="eyebrow">YOUR COMFORT PICK</span><h3>${top?esc(U.asset('champion',top.champion_id,'all').name):'等待偏好样本'}</h3><p>${top?`出场 ${top.games} 次，占 ${fmt(top.games/d.games*100,1)}%，是你最常玩的英雄。`:'同步战绩后即可查看常用英雄。'}</p></article><article class="insight-card"><span class="eyebrow">REVIEW A FAMILIAR PICK</span><h3>${best?esc(U.asset('champion',best.champion_id,'all').name)+'值得复盘':'先积累熟悉的英雄'}</h3><p>${best?`${best.games} 场，胜率 ${rate(best.wins,best.games)}。在使用至少 10 场的英雄中，这位英雄的胜率区间下界最高。`:'同一英雄打满 10 场后即可比较。'}</p></article><article class="insight-card"><span class="eyebrow">ONE THING TO REVIEW</span><h3>${low?'下一次关注「'+esc(low.label)+'」':'先从一场完整结算开始'}</h3><p>${low?`在 ${low.samples} 场有效记录中，这一项的同局分位均值为 ${fmt(low.score,1)}。复盘时可对照同类型英雄的表现。`:'每局看一次伤害、经济、控制和团队贡献，比单看 KDA 更完整。'}</p></article></div><div class="preference-grid">${d.heroes.slice(0,12).map(h=>`<div>${tile('champion',h.champion_id,'all')}<span><strong>${esc(U.asset('champion',h.champion_id,'all').name)}</strong><small>${h.games} 场 · ${rate(h.wins,h.games)} 胜率</small><small>95% 区间 ${fmt(h.wilson_low,1)}–${fmt(h.wilson_high,1)}%</small></span></div>`).join('')}</div>`;
 }
 function dashboard(data,error,account,profile){return `<section class="panel insights-panel"><div class="panel-head"><h2><span class="section-no">02 /</span> 你的海斗档案</h2></div><nav class="insight-tabs" aria-label="个人分析分类">${[['companions','开黑伙伴'],['records','个人纪录'],['preferences','偏好与建议']].map(([id,label])=>`<button data-insight-tab="${id}" class="${tab===id?'active':''}" aria-pressed="${tab===id}">${label}</button>`).join('')}</nav><div class="insight-body">${error?`<p role="alert">${esc(error)} <button class="text-link" data-action="refresh">重试读取</button></p>`:!data?'<div class="loading-state">正在整理你的同队伙伴与个人纪录…</div>':tab==='companions'?companions(data):tab==='records'?records(data,account):preferences(data,profile)}</div></section>`;}
 const leaderboardShell=()=>'<section class="panel augment-lab" id="augmentLab" aria-busy="true"><div class="loading-state">正在读取海克斯样本…</div></section>';
 function interval(w,n){if(!n)return[0,0];const p=w/n,z=1.959963984540054,den=1+z*z/n,mid=(p+z*z/(2*n))/den,delta=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/den;return[(mid-delta)*100,(mid+delta)*100];}
 async function publicData(){return publicPromise||(publicPromise=fetch('/public-stats/snapshot.json').then(r=>{if(!r.ok)throw Error('外部统计快照暂不可用');return r.json()}).catch(e=>{publicPromise=null;throw e}));}
 function heroOptions(){const m=window.HextechAssets;return Array.from({length:1001},(_,id)=>id).map(id=>m.champion(id,'all')).filter(x=>!x.unknown&&x.id>0).sort((a,b)=>a.name.localeCompare(b.name,'zh-CN')).map(h=>`<option value="${h.id}"${String(h.id)===leader.hero?' selected':''}>${esc(h.name)}</option>`).join('');}
 async function mountLeaderboard(ctx){const target=document.querySelector('#augmentLab');if(!target)return;const token=++leaderToken;if(leader.account!==ctx.account){leader.account=ctx.account;leader.hero='0';leader.source='personal'}
  const broad=ctx.patch==='all'||ctx.patch.endsWith('.*'),major=ctx.patch.split('.')[0];
  const patch=broad?[...ctx.patches].filter(x=>/^\d+\.\d+$/.test(x)&&(ctx.patch==='all'||x.split('.')[0]===major)).sort((a,b)=>{const x=a.split('.').map(Number),y=b.split('.').map(Number);return y[0]-x[0]||y[1]-x[1]})[0]||'unknown':ctx.patch;
  try{let items=[],external=null;
   if(leader.source==='external'){external=await publicData();if(external.patch===patch){const agg=new Map();for(const [hero,id,games,wins]of external.rows){if(leader.hero!=='0'&&hero!==Number(leader.hero))continue;const v=agg.get(id)||{augment_id:id,games:0,wins:0};v.games+=games;v.wins+=wins;agg.set(id,v)};items=[...agg.values()].map(v=>{const [lo,hi]=interval(v.wins,v.games);return{...v,win_rate:v.wins/v.games*100,wilson_low:lo,wilson_high:hi}})}}
   else {const q=new URLSearchParams({account_id:ctx.account,queue_id:'2400',patch,champion_id:leader.hero,scope:leader.source});const d=await ctx.api('augments?'+q);items=d.items;}
   if(token!==leaderToken||!target.isConnected)return;
   const scope=external?`国服${external.mode_label}规则 · ${fmt(external.matches)} 局 · 截至 ${new Date(external.snapshot_at).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})}（北京时间）`:'已同步对局，含当前版本内的各类活动规则';
   target.setAttribute('aria-busy','false');target.innerHTML=`<div class="lab-banner"><span class="eyebrow">AUGMENT LAB / 选过，才有故事</span><h2>海克斯选择记录</h2><p>${broad?'范围内最新版本':'版本'} <b>${esc(PatchLabels.name(patch))}</b> · ${esc(scope)}</p></div><div class="lab-controls"><label>样本范围<select id="labSource"><option value="personal"${leader.source==='personal'?' selected':''}>我的选择</option><option value="observed"${leader.source==='observed'?' selected':''}>我的对局十人样本</option><option value="external"${leader.source==='external'?' selected':''}>国服常规规则样本</option></select></label><label>英雄<select id="labHero"><option value="0">全部英雄</option>${heroOptions()}</select></label><label>品质<select id="labRarity">${[['all','全部品质'],['silver','白银'],['gold','黄金'],['prism','棱彩']].map(([v,n])=>`<option value="${v}"${leader.rarity===v?' selected':''}>${n}</option>`).join('')}</select></label><label>最少样本<select id="labMin">${[1,5,10,30,100,1000].map(n=>`<option value="${n}"${leader.min===String(n)?' selected':''}>${n} 次选择</option>`).join('')}</select></label><label>排序<select id="labSort"><option value="games"${leader.sort==='games'?' selected':''}>样本数</option><option value="win_rate"${leader.sort==='win_rate'?' selected':''}>观察胜率</option><option value="wilson_low"${leader.sort==='wilson_low'?' selected':''}>区间下界</option></select></label><label class="lab-search">查找强化<input id="labSearch" placeholder="输入名称或 ID" value="${esc(leader.search)}"></label></div>${external&&external.patch!==patch?`<p class="lab-no-snapshot">国服常规规则样本仅收录版本 ${esc(PatchLabels.name(external.patch))}。请切换版本或样本范围。</p>`:''}<div class="lab-result-caption" id="labResultCaption" role="status"></div><div class="lab-table-scroll"><table class="lab-table"><thead><tr><th>海克斯强化</th><th>观察胜率</th><th>获胜 / 选择次数</th><th>95% 胜率区间</th></tr></thead><tbody id="labRows"></tbody></table></div><p class="lab-footnote">每位玩家每局持有同一强化计一次选择。胜率区间按 Wilson 方法估算。</p>`;
   const draw=()=>{const q=leader.search.trim().toLowerCase();const filtered=items.map(v=>({...v,asset:(()=>{const a=U.asset('augment',v.augment_id,patch),b=external?.augments?.[v.augment_id];return a.unknown&&b?{...a,name:b.name,rarity:b.rarity==='prismatic'?'prism':b.rarity,rarityLabel:({silver:'白银',gold:'黄金',prismatic:'棱彩'})[b.rarity]||'未知'}:a})()})).filter(v=>v.games>=Number(leader.min)&&(leader.rarity==='all'||v.asset.rarity===leader.rarity)&&(!q||(v.asset.name+' '+v.augment_id).toLowerCase().includes(q))).sort((a,b)=>b[leader.sort]-a[leader.sort]||b.games-a.games||a.augment_id-b.augment_id);target.querySelector('#labResultCaption').textContent=`${filtered.length} 项强化符合筛选 · ${fmt(items.reduce((n,v)=>n+v.games,0))} 条选择样本`;
    target.querySelector('#labRows').innerHTML=filtered.map(v=>`<tr><td><span class="inline-hero">${tile('augment',v.augment_id,patch)}<span><strong>${esc(v.asset.name)}</strong><small>${esc(v.asset.rarityLabel)} · #${v.augment_id}</small></span></span></td><td><strong class="num lab-win">${fmt(v.win_rate,1)}%</strong><span class="lab-bar"><i style="width:${Math.max(0,Math.min(100,v.win_rate))}%"></i></span></td><td class="num">${fmt(v.wins)} / ${fmt(v.games)}${v.games<30?' <small>小样本</small>':''}</td><td class="num">${fmt(v.wilson_low,1)}–${fmt(v.wilson_high,1)}%</td></tr>`).join('')||'<tr><td colspan="4" class="empty-state">暂无符合条件的样本，试试减少样本门槛或切换英雄。</td></tr>';};draw();
   for(const [id,key,reload]of [['labSource','source',true],['labHero','hero',true],['labRarity','rarity',false],['labMin','min',false],['labSort','sort',false]])target.querySelector('#'+id).addEventListener('change',e=>{leader[key]=e.target.value;if(reload)mountLeaderboard(ctx);else draw()});target.querySelector('#labSearch').addEventListener('input',e=>{leader.search=e.target.value;draw()});
  }catch(e){if(token===leaderToken&&target.isConnected){target.setAttribute('aria-busy','false');target.innerHTML=`<div class="empty-state"><h3>暂时无法读取统计</h3><p>${esc(e.message)}</p><button class="btn" id="labRetry">重新读取</button></div>`;target.querySelector('#labRetry').onclick=()=>mountLeaderboard(ctx)}}
 }
 window.InsightsUI={getTab:()=>tab,dashboard,leaderboardShell,mountLeaderboard,setTab(value){if(['companions','records','preferences'].includes(value))tab=value},invalidate(){leaderToken++}};
})();

;
/* /ui/mayhem-design.js */
/* Shared presentation helpers. Input remains plain text; only generated markup is trusted. */
(() => {
  'use strict';
  const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const regex=value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  function rich(text,items=[],keywords=[]) {
    const names=[...new Set(items)].filter(Boolean).sort((a,b)=>b.length-a.length);
    const words=[...new Set(keywords)].filter(Boolean).sort((a,b)=>b.length-a.length);
    const pattern=new RegExp('【[^【】\\n]+】'+(names.length?'|'+names.map(regex).join('|'):'')+'|[+−-]?\\d+(?:\\.\\d+)?(?:%|秒|金币|代币|级|点|次)?'+(words.length?'|'+words.map(regex).join('|'):''),'g');
    let out='',last=0;
    for(const match of String(text??'').matchAll(pattern)){
      out+=escape(text.slice(last,match.index));
      const value=match[0],kind=value.startsWith('【')||names.includes(value)?'item':words.includes(value)?'keyword':'number';
      out+='<strong class="md-'+kind+'">'+escape(value)+'</strong>';last=match.index+value.length;
    }
    return out+escape(String(text??'').slice(last));
  }
  function effect(text,items=[]) {
    const input=String(text??''),labels=[...input.matchAll(/(即刻|即时|任务|奖励|被动|主动)[：:]/g)];
    if(input.includes('\n\n'))return input.split(/\n\n+/).filter(Boolean).map(p=>effect(p,items)).join('');
    if(!labels.length)return '<p>'+rich(input,items)+'</p>';
    let out=labels[0].index?'<p>'+rich(input.slice(0,labels[0].index),items)+'</p>':'';
    labels.forEach((m,i)=>{const body=input.slice(m.index+m[0].length,labels[i+1]?.index??input.length).trim();out+='<p><span class="md-effect-label">'+escape(m[1])+'</span>'+rich(body,items)+'</p>';});
    return out;
  }
  window.MayhemDesign=Object.freeze({escape,rich,effect});
})();

;
/* /ui/augment-browser.js */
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
/* /ui/atlas.js */
/* Public champion, equipment and official announcement views. */
(() => {
  'use strict';
  const esc = window.GameUI.esc;
  const root = '/ui/atlas-data/';
  const archiveRoot = '/data-catalog/announcements/';
  const fallback = '/game-assets/unknown.svg';
  const cdn = 'https://ddragon.leagueoflegends.com';
  const imageHosts = new Set(['ddragon.leagueoflegends.com', 'game.gtimg.cn']);
  const newsHosts = new Set(['lol.qq.com', 'www.lol.qq.com', '101.qq.com', 'mlol.qt.qq.com', 'lolm.qq.com', 'www.leagueoflegends.com', 'leagueoflegends.com']);
  const catalogCache = new Map();
  const patchLabel = p => window.PatchLabels?.name(p) || p || '';
  const size = 30;
  const state = {
    heroes: {query:'', role:'', lane:'', page:0},
    notices: {query:'', kind:'', year:'', page:0}, detailID:0
  };
  const lanes={top:'上路',jungle:'打野',mid:'中路',bottom:'下路',support:'辅助'};
  const kinds = {patch:'版本更新',maintenance:'维护公告',notice:'系统公告'};
  const option = (v, label, selected) => `<option value="${esc(v)}"${String(v)===String(selected)?' selected':''}>${esc(label)}</option>`;
  const label = (title, control) => `<label>${esc(title)}${control}</label>`;
  const select = (key, values, value) => `<select data-atlas-filter="${key}">${values.map(([v,t])=>option(v,t,value)).join('')}</select>`;
  const search = (value, placeholder) => `<input type="search" data-atlas-filter="query" value="${esc(value)}" placeholder="${esc(placeholder)}">`;
  const empty = text => `<p class="atlas-empty" role="status">${esc(text)}</p>`;
  const busy = () => '<div class="public-loading" role="status">正在读取资料…</div>';
  const norm = value => String(value ?? '').normalize('NFKC').toLocaleLowerCase('zh-CN').trim();
  function httpsURL(raw, hosts) {
    try {
      const url = new URL(raw);
      return url.protocol === 'https:' && !url.username && !url.password && !url.port && hosts.has(url.hostname) ? url.href : '';
    } catch { return ''; }
  }
  function imgSrc(src) {
    if (/^\/skin-art\/[0-9a-f]{2}\/[0-9a-f]{64}\.webp$/.test(src)) return src;
    return /^\/game-assets\/images\/[a-zA-Z0-9-]+\.(?:webp|png|jpg)$/.test(src) ? src : httpsURL(src,imageHosts) || fallback;
  }
  function img(src, alt='', lazy=true) {
    return `<img data-atlas-img src="${esc(imgSrc(src))}" alt="${esc(alt)}" loading="${lazy?'lazy':'eager'}" decoding="async" referrerpolicy="no-referrer">`;
  }
  function link(url, name, hosts=newsHosts) {
    const href = httpsURL(url, hosts);
    return href ? `<a class="atlas-source" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(name)} ↗</a>` : '';
  }
  async function json(url, refresh=false) {
    if (!refresh && catalogCache.has(url)) return catalogCache.get(url);
    const request = (async () => {
      const r = await fetch(url, {credentials:'same-origin',cache:refresh?'no-cache':'default',signal:AbortSignal.timeout(20000)});
      if (!r.ok) throw Error('资料暂时不可用');
      return r.json();
    })();
    catalogCache.set(url,request);
    try { return await request; }
    catch (e) { if (catalogCache.get(url)===request) catalogCache.delete(url); throw e; }
  }
  function archive(refresh=false) {
    return json(archiveRoot+'index.json',refresh).then(index=>{
      if(index.schema!=='haidou-announcements/v1'||!Array.isArray(index.notices)) throw Error('公告目录格式错误');
      return index;
    });
  }
  function sourceURL(alias, num) {
    return `${cdn}/cdn/img/champion/splash/${encodeURIComponent(alias)}_${Number(num)}.jpg`;
  }
  function pager(rows, filters, noun) {
    const pages = Math.max(1, Math.ceil(rows.length/size));
    filters.page = Math.max(0, Math.min(filters.page,pages-1));
    const start = filters.page*size;
    return {
      page: rows.slice(start,start+size),
      bar: `<div class="atlas-pager"><span role="status">共 <b class="num">${rows.length}</b> ${esc(noun)}</span>${pages>1?`<div><button type="button" data-atlas-page="-1" aria-label="上一页"${start===0?' disabled':''}>←</button><span class="num">${filters.page+1} / ${pages}</span><button type="button" data-atlas-page="1" aria-label="下一页"${filters.page+1===pages?' disabled':''}>→</button></div>`:''}</div>`
    };
  }
  function browser(host, filters, controls, rows, ctx) {
    host.innerHTML=`<div class="public-controls atlas-controls">${controls}</div><div data-atlas-results></div>`;
    const results=host.querySelector('[data-atlas-results]');
    const render=()=>{ results.innerHTML=rows(); };
    host.oninput=e=>{
      if (e.target.dataset.atlasFilter==='query') { filters.query=e.target.value;filters.page=0;render(); }
    };
    host.onchange=e=>{
      const key=e.target.dataset.atlasFilter;
      if(key&&key!=='query'&&Object.hasOwn(filters,key)){filters[key]=e.target.value;filters.page=0;render();}
    };
    host.onclick=e=>{
      const page=e.target.closest('[data-atlas-page]');
      if (page) {
        filters.page+=Number(page.dataset.atlasPage);render();
        results.scrollIntoView({block:'nearest'});
        (results.querySelector(`[data-atlas-page="${Number(page.dataset.atlasPage)}"]:not(:disabled)`)||results.querySelector('[data-atlas-page]:not(:disabled)'))?.focus({preventScroll:true});
      } else { ctx?.(e); }
    };
    render();
  }
  function localPath(index, file) {
    if (!/^\d+\.\d+\.\d+$/.test(index.version)) throw Error('图鉴版本格式错误');
    return root+index.version+'/'+file+'.json';
  }
  function renderHeroes(host,index,positions,openHero) {
    const filters=state.heroes;
    const sorted=index.champions.slice().sort((a,b)=>a.name.localeCompare(b.name,'zh-CN'));
    const roles=[...new Set(sorted.flatMap(c=>c.roles))];
    function chips(key,title,entries){
      return `<fieldset class="champion-chips"><legend>${title}</legend>${[['','全部'],...entries].map(([v,n])=>
        `<button type="button" data-champ-key="${key}" data-choice="${esc(v)}" aria-pressed="${filters[key]===v}">${esc(n)}</button>`).join('')}</fieldset>`;
    }
    const controls=label('搜索英雄',search(filters.query,'名字、称号或编号'));
    browser(host,filters,controls,()=>{
      const filtered=sorted.filter(h=>(!filters.role||h.roles.includes(filters.role))&&(!filters.lane||positions[h.id]?.includes(filters.lane))&&norm([h.name,h.title,h.alias,h.id].join(' ')).includes(norm(filters.query)));
      const {page,bar}=pager(filtered,filters,'位英雄');
      return chips('lane','分路',Object.entries(lanes))+chips('role','职业',roles.map(r=>[r,r]))+bar+
        (page.length?`<div class="bp-grid">${page.map(h=>`<button class="bp-hero" type="button" data-atlas-hero="${esc(h.id)}">${img(h.image,h.name)}<span><strong>${esc(h.name)}</strong><small>${esc((positions[h.id]||[]).map(v=>lanes[v]).join(' / '))}</small></span></button>`).join('')}</div>`:empty('当前分路、职业和搜索条件下没有英雄。'));
    },e=>{
      const chip=e.target.closest('[data-champ-key]');
      if(chip){filters[chip.dataset.champKey]=chip.dataset.choice;filters.page=0;renderHeroes(host,index,positions,openHero);host.querySelector(`[data-champ-key="${chip.dataset.champKey}"][aria-pressed="true"]`)?.focus({preventScroll:true});return;}
      const h=e.target.closest('[data-atlas-hero]');if(h)openHero(Number(h.dataset.atlasHero));
    });
  }
  function heroChanges(index, id, patches, hero) {
    const byID=new Map(index?.notices?.map(n=>[n.id,n]));
    const rows=(index?.champions?.[id]||[]).flatMap(change=>{
      const n=byID.get(change.notice_id);
      return n?[{mode:change.mode,date:n.published_at,label:patchLabel(n.client_patch)||n.display_patch||n.title,title:change.title,text:change.text,url:n.source_url}]:[];
    });
    if (!rows.length) {
      for (const p of patches) {
        const mode=p.returned_mode==='海克斯大乱斗'?p.returned_mode:'全模式';
        if(rows.some(r=>r.mode===mode))continue;
        const entries=(p.sections||[]).filter(s=>s.key==='hero').flatMap(s=>s.entries||[]).filter(e=>[hero.name,hero.title].includes(e.title)||e.icon?.endsWith('/'+hero.alias+'.png'));
        if(entries.length)rows.push({mode,date:p.released_at,label:patchLabel(p.patch),title:entries[0].title,text:entries.map(e=>e.text).join('\n'),url:p.source_url});
      }
    }
    return `<section class="atlas-change"><h4>最近的英雄调整</h4>${rows.length?rows.map(r=>`<article><header><strong>${esc(r.label)}</strong><span>${esc(r.mode==='all'?'全模式':r.mode||'全模式')} · ${esc(String(r.date||'').slice(0,10))}</span></header><p>${esc(r.text||r.title)}</p>${link(r.url,'官方公告')}</article>`).join(''):empty(index?'已收录的公告中暂无该英雄的独立调整。':'公告暂时无法读取。')}</section>`;
  }
  function heroDetail(host,hero,detail,positions,news,patches,art,back) {
    host.innerHTML=`<div class="atlas-detail"><button type="button" class="atlas-back" data-atlas-back>← 英雄列表</button><header class="atlas-hero-heading bp-heading">${img(hero.image,hero.name)}<div><small>${esc(hero.title)} · ${esc(hero.roles.join(' / '))}</small><h3 tabindex="-1">${esc(hero.name)}</h3><span>${esc(positions.map(v=>lanes[v]).join(' / '))}</span></div><img class="bp-splash" data-atlas-img src="${esc(imgSrc(art||detail.skins.find(s=>s.num===0)?.art||sourceURL(hero.alias,0)))}" alt="" decoding="async"></header><div class="atlas-detail-grid"><div class="atlas-story"><section><h4>英雄故事</h4><p>${esc(detail.bio)}</p></section><section><h4>英雄技能</h4>${detail.abilities.map(a=>`<article class="atlas-ability">${img(a.image)}<div><h5><kbd>${esc(a.key)}</kbd> ${esc(a.name)}</h5><p>${esc(a.text)}</p></div></article>`).join('')}</section></div>${heroChanges(news,hero.id,patches,hero)}</div></div>`;
    host.querySelector('.bp-splash').dataset.alternates=[detail.skins.find(s=>s.num===0)?.art,sourceURL(hero.alias,0)].filter(Boolean).join(' ');
    host.querySelector('.atlas-hero-heading h3').focus({preventScroll:true});
    host.onclick=e=>{if(e.target.closest('[data-atlas-back]'))back();};
    host.oninput=host.onchange=null;
  }
  function renderNotices(host, index, refresh) {
    const filters=state.notices, notes=index.notices, byID=new Map(notes.map(n=>[String(n.id),n]));
    const years=[...new Set(notes.map(n=>String(n.published_at||'').slice(0,4)).filter(y=>/^\d{4}$/.test(y)))].sort().reverse();
    const controls=label('检索公告',search(filters.query,'标题、版本或日期'))+
      label('公告分类',select('kind',[['','全部公告'],...Object.entries(kinds)],filters.kind))+
      label('发布年份',select('year',[['','全部年份'],...years.map(y=>[y,y+' 年'])],filters.year));
    browser(host,filters,controls,()=>{
      const q=norm(filters.query);
      const filtered=notes.filter(n=>(!filters.kind||n.kind===filters.kind)&&(!filters.year||String(n.published_at).startsWith(filters.year))&&norm([n.title,n.display_patch,n.client_patch,patchLabel(n.client_patch),n.published_at].join(' ')).includes(q));
      const {page,bar}=pager(filtered,filters,'篇公告');
      return `<header class="atlas-heading"><div><h3>官方公告档案</h3><span>最近检查 ${esc(String(index.checked_at||index.updated_at||'').slice(0,10))}</span></div><button type="button" class="atlas-back" data-news-refresh>检查更新 ↻</button></header>${bar}${page.length?`<div class="atlas-notices">${page.map(n=>`<article><div><small>${esc(kinds[n.kind]||'公告')}</small><time>${esc(String(n.published_at||'').slice(0,10))}</time></div><h4>${esc(n.title)}</h4><footer>${n.detail_file?`<button class="atlas-source" data-article="${esc(n.id)}" aria-expanded="false">查看调整</button>`:''}${link(n.source_url,'阅读官方原文')}</footer><div data-article-body></div></article>`).join('')}</div>`:empty('没有符合条件的公告。')}`;
    },async e=>{
      if(e.target.closest('[data-news-refresh]')){refresh();return;}
      const button=e.target.closest('[data-article]');if(!button)return;
      const n=byID.get(button.dataset.article), body=button.closest('article').querySelector('[data-article-body]');
      if(!n||!(/^(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.json$/).test(n.detail_file))return;
      if (button.getAttribute('aria-expanded')==='true') {button.setAttribute('aria-expanded','false');body.innerHTML='';return;}
      button.setAttribute('aria-expanded','true');body.innerHTML=busy();
      try {
        const d=await json(archiveRoot+n.detail_file);
        if(button.getAttribute('aria-expanded')!=='true'||!body.isConnected)return;
        body.innerHTML=(d.sections||[]).map(s=>`<section><h5>${esc(s.title)}</h5>${(s.entries||[]).map(i=>`<div><strong>${esc(i.title||'')}</strong><p>${esc(i.text||'')}</p></div>`).join('')}</section>`).join('')||empty('完整内容见官方原文。');
      }catch{if(body.isConnected && button.getAttribute('aria-expanded')==='true')body.innerHTML=empty('调整详情暂不可用，完整内容见官方原文。');}
    });
  }
  async function mount(host,tab,ctx={},bundle=null,initialHero=0) {
    const token=Symbol();host.atlasToken=token;
    const live=()=>host.isConnected&&host.atlasToken===token;
    host.onclick=host.oninput=host.onchange=null;
    host.innerHTML=busy();

    try {
      if (tab==='notices') {
        const news=await archive();
        if(live())renderNotices(host,news,async()=>{
          try { await archive(true); } catch { if(live())host.querySelector('[data-news-refresh]').textContent='重新检查更新';return; }
          if(live())mount(host,tab,ctx,bundle);
        });
        return;
      }
      const index=await json(root+'index.json');
      if(!live())return;
      if(index.schema!=='haidou-atlas/v1'||!Array.isArray(index.champions))throw Error('图鉴目录格式错误');
      const positionData=await json(localPath(index,'positions'));
      if(!live())return;
      const positions=positionData.champions;
      let navigation=0;
      const list=(restoreID=0)=>{
        navigation++;state.detailID=0;
        renderHeroes(host,index,positions,openHero);
        if(restoreID)host.querySelector(`[data-atlas-hero="${Number(restoreID)}"]`)?.focus({preventScroll:true});
      };
      async function openHero(id) {
        const hero=index.champions.find(h=>h.id===id);if(!hero)return;
        const step=++navigation;state.detailID=id;host.innerHTML=busy();
        try {
          const [detail,news,classics]=await Promise.all([json(localPath(index,'champions/'+id)),archive().catch(()=>null),json('/ui/skin-data/classics.json').catch(()=>({}))]);
          const art=classics[id]?'/skin-art/'+classics[id]:'';
          if(live()&&step===navigation)heroDetail(host,hero,detail,positions[id]||[],news,bundle?.patches||[],art,()=>list(id));
        } catch {if(live()&&step===navigation){host.innerHTML=empty('英雄详情读取失败。')+'<button type="button" class="atlas-back">← 返回英雄列表</button>';host.querySelector('button').onclick=()=>list(id);}}
      }
      if (initialHero)await openHero(Number(initialHero));else list();
    } catch {
      if(!live())return;
      host.innerHTML=empty('资料暂时无法读取。')+'<button type="button" class="atlas-back">重新读取 ↻</button>';
      host.querySelector('button').onclick=()=>mount(host,tab,ctx,bundle,initialHero);
    }
  }
  document.addEventListener('error', event=>{
    const image=event.target;
    if(!(image instanceof HTMLImageElement)||!image.hasAttribute('data-atlas-img')||image.dataset.failed)return;
    if(image.dataset.alternates) {
      const [next,...others]=image.dataset.alternates.split(' ');
      image.dataset.alternates=others.join(' ');
      image.src=imgSrc(next);
      const original=image.closest('figure')?.querySelector('a');
      if(original)original.href=image.src;
      return;
    }
    image.dataset.failed='1';image.src=fallback;
    if(image.closest('figure')){image.closest('figure').classList.add('atlas-art-unavailable');image.alt='原画暂时无法加载';}
  },true);
  async function prefetch(tab='heroes'){if(tab==='notices')return archive();const index=await json(root+'index.json');return json(localPath(index,'positions'));}
  window.GameAtlas=Object.freeze({mount,prefetch});
})();

;
/* /ui/public-views.js */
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
/* /ui/account-tools.js */
/* Website account controls and local-sync instructions. No credentials are persisted. */
(() => {
  'use strict';
  const passwordHint='至少 6 个字符，可以只用数字或字母。';
  const passwordErrors={
    'new password must be at least 6 characters and at most 128 bytes':'新密码至少 6 个字符，最多 128 个 UTF-8 字节。',
    'new password must differ from current password':'新密码不能与当前密码相同。'
  };
  function newPasswordError(value) {
    if (Array.from(value).length < 6) return '新密码' + passwordHint;
    if (new TextEncoder().encode(value).length > 128) return '新密码最多 128 个 UTF-8 字节，请缩短一些。';
    return '';
  }
  const closeIcon='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M5 5l14 14M5 19l14-14"/></svg>';
  const dialogs=`
  <dialog id="passwordDialog" class="account-tool-dialog" aria-labelledby="passwordTitle">
    <div class="dialog-head"><div><span class="eyebrow">YOUR ACCOUNT. YOUR RULES.</span><h2 id="passwordTitle">修改网站密码</h2></div><button type="button" class="close-button" data-account-close="password" aria-label="关闭修改密码">${closeIcon}</button></div>
    <div class="dialog-body"><p class="password-intro">只修改海斗数据的网站密码，不影响你的 LOL 账号。</p>
      <form id="passwordForm" novalidate>
        <label class="form-field">当前密码<input id="currentPassword" name="current_password" type="password" autocomplete="current-password" maxlength="128" required aria-describedby="passwordError"></label>
        <label class="form-field">新密码<input id="newPassword" name="new_password" type="password" autocomplete="new-password" maxlength="128" required aria-describedby="passwordPolicy passwordError"></label>
        <p class="password-policy" id="passwordPolicy">${passwordHint}</p>
        <label class="form-field">再次输入新密码<input id="confirmPassword" name="confirm_password" type="password" autocomplete="new-password" maxlength="128" required aria-describedby="passwordError"></label>
        <p id="passwordError" class="form-error" role="alert"></p>
        <div class="password-session-note"><b>修改后需要重新登录</b><span>当前设备与其他设备的旧登录会失效。游戏账号绑定和已保存的战绩会保留。</span></div>
        <button id="passwordSubmit" type="submit" class="btn btn-lime">保存新密码 <span aria-hidden="true">↗</span></button>
      </form>
    </div>
  </dialog>
  <dialog id="usageDialog" class="account-tool-dialog usage-dialog" aria-labelledby="usageTitle">
    <div class="dialog-head"><div><span class="eyebrow">READY. SET. SYNC.</span><h2 id="usageTitle">开黑之后，战绩归档。</h2></div><button type="button" class="close-button" data-account-close="usage" aria-label="关闭使用介绍">${closeIcon}</button></div>
    <div class="dialog-body usage-body">
      <div class="usage-prerequisite"><span class="usage-stamp num" aria-hidden="true">!</span><div><b>同步前，先登录 LOL 客户端。</b><p>在这台 Windows 电脑上启动《英雄联盟》，登录要同步的游戏账号，停留在客户端大厅。结束对局后再同步。</p></div></div>
      <ol class="usage-steps">
        <li><span class="num">01</span><div><h3>登录海斗数据</h3><p>使用站长提供的网站账号。网站登录和 LOL 登录是两回事，网站不会要求你的 QQ 或游戏密码。</p></div></li>
        <li><span class="num">02</span><div><h3>安装一次同步器</h3><p>下载并运行 Windows 安装包。浏览器需要通过它读取本机客户端，单独打开网页还不能同步。</p></div></li>
        <li><span class="num">03</span><div><h3>点击「同步战绩」</h3><p>确认 LOL 已登录并回到大厅。在网页点击同步；浏览器询问是否打开同步器时，选择「打开」。</p></div></li>
        <li><span class="num">04</span><div><h3>核对身份，确认绑定</h3><p>首次使用，在网页核对检测到的区服、昵称和账号，再确认绑定。若 Windows 弹出读取客户端的权限提示，请确认程序是海斗同步器后允许。</p></div></li>
        <li><span class="num">05</span><div><h3>等进度完成，再看战绩</h3><p>同步期间保持客户端登录，同时读取当前好友标识与昵称，不读取聊天内容。网页会显示战绩进度；完成后同步器自动退出，平时不在后台常驻。</p></div></li>
        <li><span class="num">06</span><div><h3>下次一键，补齐新对局</h3><p>以后打完再点同步即可。已保存的对局会自动去重，好友关系保留历史；查看这些战绩时，无需启动 LOL 客户端。</p></div></li>
      </ol>
      <div class="usage-faq"><h3>卡住了？先看这里。</h3>
        <details><summary>LOL 安装在 D 盘或其他盘，需要设置路径吗？</summary><p>不需要手动选择盘符。同步器会查找正在运行的 LOL 客户端。先启动并登录完整客户端；只有启动器或登录窗口时，还读不到完整游戏身份。遇到权限提示时按页面说明处理。</p></details>
        <details><summary>点击同步没有反应，或提示票据过期？</summary><p>确认安装包已运行安装，再检查浏览器的“打开外部应用”提示。允许打开后若票据已过期，回网页重新发起同步。不要重复打开旧链接。</p></details>
        <details><summary>换了 LOL 账号，怎么同步？</summary><p>网页会显示原选择和当前游戏账号。未绑定时确认新增绑定；已绑定本站账号时确认切换；已绑定其他网站账号时停止同步。若不是你要同步的游戏账号，切换客户端账号后重新发起。</p></details>
        <details><summary>为什么看不到更早的历史战绩？</summary><p>只能同步客户端目前可返回的历史记录，不能保证无限回溯。已入库的战绩会保留；重新同步可以补录当前还能查询到的对局。</p></details>
        <details><summary>换一台电脑，还能查看或同步吗？</summary><p>能访问本站的设备，登录同一网站账号即可查看已保存的战绩。要新增同步，仍需在当前 Windows 电脑安装同步器并登录 LOL 客户端。</p></details>
      </div>
      <div class="usage-actions"><a class="btn btn-dark" href="/downloads/haidou-setup.exe">下载 Windows 同步器 <span aria-hidden="true">↓</span></a><button type="button" class="btn btn-lime" data-account-close="usage">知道了，开始使用 ↗</button></div>
    </div>
  </dialog>`;
  window.AccountTools={passwordHint,passwordErrors,newPasswordError,create({request,isAuthenticated,sessionGeneration,onChanged,onReauthenticate,onLogin}) {
    document.body.insertAdjacentHTML('beforeend',dialogs);
    const password=document.querySelector('#passwordDialog'),usage=document.querySelector('#usageDialog'),form=document.querySelector('#passwordForm');
    const current=document.querySelector('#currentPassword'),next=document.querySelector('#newPassword'),confirm=document.querySelector('#confirmPassword');
    const submit=document.querySelector('#passwordSubmit'),error=document.querySelector('#passwordError'),closer=password.querySelector('.close-button');
    let busy=false,generation=0;
    function lock(value){busy=value;for(const input of form.querySelectorAll('input'))input.disabled=value;submit.disabled=value;closer.disabled=value;submit.textContent=value?'正在修改…':'保存新密码 ↗';}
    function clear(){form.reset();error.textContent='';form.querySelectorAll('[aria-invalid]').forEach(input=>input.removeAttribute('aria-invalid'));}
    function reset(){generation++;lock(false);clear();if(password.open)password.close();}
    function report(message,input){error.textContent=message;if(input){input.setAttribute('aria-invalid','true');input.focus();}}
    function openPassword(){if(!isAuthenticated()){onLogin();return;}if(busy)return;clear();if(!password.open)password.showModal();current.focus();}
    function openUsage(){if(!usage.open)usage.showModal();}
    password.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
    password.addEventListener('close',clear);
    document.addEventListener('click',event=>{
      const button=event.target.closest('[data-account-tool], [data-account-close]');if(!button||button.disabled)return;
      if(button.dataset.accountClose==='password'){if(!busy)password.close();return;}
      if(button.dataset.accountClose==='usage'){usage.close();return;}
      if(button.dataset.accountTool==='usage'){openUsage();return;}
      if(button.dataset.accountTool==='password'){
        openPassword();
      }
    });
    form.addEventListener('submit',async event=>{
      event.preventDefault();if(busy)return;error.textContent='';form.querySelectorAll('[aria-invalid]').forEach(input=>input.removeAttribute('aria-invalid'));
      if(!isAuthenticated()){reset();onLogin();return;}
      if(!current.value)return report('请先输入当前密码。',current);
      if(new TextEncoder().encode(current.value).length>128)return report('当前密码超过 128 字节，请核对。',current);
      const policyError=newPasswordError(next.value);
      if(policyError)return report(policyError,next);
      if(next.value===current.value)return report('新密码不能与当前密码相同。',next);
      if(next.value!==confirm.value)return report('两次输入的新密码不一致，请重新核对。',confirm);
      const version=++generation,scope=sessionGeneration();
      // A background 401 can close this dialog after the password committed.
      // Keep that confirmed result, but never apply it to a newer website login.
      const currentAttempt=()=>scope===sessionGeneration()&&(version===generation||!isAuthenticated());
      const body={current_password:current.value,new_password:next.value};lock(true);
      try{
        const result=await request(body);
        if(!currentAttempt())return;
        if(result?.changed!==true||result?.reauthenticate!==true)throw Object.assign(new Error('无法确认修改结果。'),{status:502});
        reset();onChanged();
      }catch(e){
        if(!currentAttempt())return;
        if(e.status===0||e.status>=500||e.status===409||e.status===401){
          const message=e.status===409?'密码已被另一处修改，请重新登录。':e.status===401?'登录已失效，请重新登录。':'无法确认密码是否已修改。请先用新密码登录；若不成功，再尝试原密码。';
          reset();onReauthenticate(message);return;
        }
        if(version!==generation)return;
        lock(false);
        const messages={...passwordErrors,'current password is incorrect':'当前密码不正确，请重新输入。'};
        report(messages[e.code]||(e.status===409?'密码已被另一处修改，请重新登录。':e.message)||'修改未完成，请稍后重试。',e.code==='current password is incorrect'?current:null);
      }finally{body.current_password='';body.new_password='';if(version===generation)lock(false);}
    });
    return {reset,openPassword,openUsage};
  }};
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
/* /ui/items-book.js */
/* Historical item descriptions, shop tiers and recipe navigation. */
(() => {
  'use strict';
  const root = '/ui/item-history/';
  const riot = 'https://ddragon.leagueoflegends.com/cdn/';
  const fallback = '/game-assets/unknown.svg';
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const tags = {damage:'攻击力',spelldamage:'法术强度',criticalstrike:'暴击',attackspeed:'攻速',onhit:'攻击特效',abilityhaste:'技能急速',cooldownreduction:'冷却缩减',armor:'护甲',spellblock:'魔法抗性',magicresist:'魔法抗性',health:'生命值',healthregen:'生命回复',mana:'法力',manaregen:'法力回复',armorpenetration:'护甲穿透',magicpenetration:'法术穿透',lifesteal:'生命偷取',spellvamp:'法术吸血',vision:'视野',jungle:'野区',lane:'对线',boots:'鞋子',goldper:'金币收入',consumable:'消耗品',trinket:'饰品',active:'主动效果',stealth:'潜行',aura:'光环',tenacity:'韧性',slow:'减速',movement:'移速',nonbootsmovement:'额外移速',bilgewater:'比尔吉沃特'};
  const modes = {all:'全部资料',sr:'峡谷',arena:'斗魂',mayhem:'海斗'};
  const modeNames = {...modes,aram:'普通大乱斗'};
  const stages = {all:'全部',basic:'小件',middle:'中件',final:'成装',special:'起始与消耗'};
  const rarities = {epic:'史诗',legendary:'传说',mythic:'神话'};
  const requests = new Map();
  let indexPromise, savedVersion = '';

  async function fetchJSON(url) {
    if (requests.has(url)) return requests.get(url);
    const request = fetch(url, {signal:AbortSignal.timeout(25000)}).then(r => {
      if (!r.ok) throw Error('资料未能载入');
      return r.json();
    });
    requests.set(url,request);
    if (requests.size > 5) requests.delete(requests.keys().next().value);
    try {return await request;}
    catch (error) {if (requests.get(url)===request) requests.delete(url); throw error;}
  }
  function indexData() {
    if (!indexPromise) indexPromise = Promise.all([fetchJSON(root+'index.json'),fetchJSON(root+'modes/index.json')]).then(([index,modeIndex]) => {
      if (index.schema!=='haidou-item-history/v1' || !index.builds?.length) throw Error('目录格式错误');
      if (modeIndex.schema!=='haidou-item-modes/v1') throw Error('模式目录格式错误');
      index.modeIndex=modeIndex;
      return index;
    }).catch(error => {indexPromise=null; throw error;});
    return indexPromise;
  }
  const patch = v => v.split('.').slice(0,2).join('.');
  function patchLabel(v) {
    const p = patch(v), display = window.PatchLabels?.name(p);
    return display || p;
  }
  function era(v) {
    const [major,minor] = v.split('.').map(Number);
    if (major<10 || (major===10 && minor<23)) return '神话之前';
    return major<14 ? '神话时期' : '移除神话后';
  }
  const normalize = s => String(s ?? '').normalize('NFKC').toLocaleLowerCase('zh-CN').trim();
  const itemKey = s => /^\d+$/.test(s) ? Number(s) : String(s);
  const displayName = i => i.name || '未命名道具';
  function sourceLink(url, name) {
    try {
      const u=new URL(url);
      if (u.protocol!=='https:' || !['ddragon.leagueoflegends.com','raw.communitydragon.org','game.gtimg.cn','lol.qq.com','www.leagueoflegends.com'].includes(u.hostname)) return '';
      return '<a href="'+esc(u.href)+'" target="_blank" rel="noopener noreferrer">'+esc(name)+' ↗</a>';
    } catch {return '';}
  }
  function imageURL(i,v) {
    if (i.image?.startsWith('/game-assets/images/') && /^\/game-assets\/images\/[\w-]+\.(png|webp|jpg)$/.test(i.image)) return i.image;
    if (i.image && /^https:\/\/(game\.gtimg\.cn|ddragon\.leagueoflegends\.com)\//.test(i.image)) return i.image;
    const file=i.iconFile ?? i.id+'.png';
    return /^[\w.-]+\.png$/i.test(file) ? riot+v+'/img/item/'+encodeURIComponent(file) : fallback;
  }
  const image = (i,v) => '<img data-item-icon loading="lazy" decoding="async" alt="" src="'+esc(imageURL(i,v))+'">';
  function unpack(steps,version) {
    const items = new Map();
    for (const step of steps) {
      for (const id of step.del) items.delete(itemKey(id));
      for (const [id,row] of Object.entries(step.set)) items.set(itemKey(id),{...row,id:itemKey(id)});
      if (step.v===version) return items;
    }
    throw Error('装备版本不存在');
  }
  async function recordsFor(index, entry) {
    if (!/^[a-z\d-]+\.json$/.test(entry.file)) throw Error('版本文件名错误');
    const hasAtlas = index.atlas?.version===entry.v;
    const modeEntry=index.modeIndex.patches[patch(entry.v)];
    if (modeEntry && !/^[a-z\d-]+\.json$/.test(modeEntry.file)) throw Error('模式文件名错误');
    const [steps,extra,modeData] = await Promise.all([
      fetchJSON(root+entry.file),hasAtlas ? fetchJSON('/ui/atlas-data/'+entry.v+'/items.json') : null,
      modeEntry ? fetchJSON(root+'modes/'+modeEntry.file) : null,
    ]);
    const items = unpack(steps,entry.v);
    if (items.size!==entry.count) throw Error('装备记录不完整');
    if (extra) for (const row of extra) {
      const source = items.get(row.id) || {};
      items.set(row.id,{...source,...row,tags:(row.tags || source.tags || []).map(t=>t.toLowerCase())});
    }
    if (hasAtlas && items.size!==index.atlas.count) throw Error('国服装备记录不完整');
    if (modeData && modeData.patch!==patch(entry.v)) throw Error('模式补丁不匹配');
    applyModes(items,modeData);
    return prepare(items,entry.v);
  }
  function applyModes(items,data) {
    // Site-owner removal of Sneakerhead and its reward from the catalogue.
    items.delete(1111);
    items.modeSources=data?.sources || [];
    const classic=new Set(data?.modes.classic || []);
    const sets=Object.entries(data?.modes || {}).filter(([mode])=>mode!=='classic').map(([mode,ids])=>[mode,new Set(ids)]);
    for (const i of items.values()) {
      i.modes=sets.filter(([,ids])=>ids.has(i.id)).map(([mode])=>mode);
      i.exclusivityKnown=!!data?.modes.aram;
      i.catalogue=i.buyable===true&&!i.hidden;
      const grant=data?.grants?.[i.id];
      if(grant){i.grant=grant;i.acquisition=grant.text;if(!i.catalogue){i.modes=i.modes.filter(m=>grant.modes.includes(m));i.catalogue=i.modes.length>0;}}
      // These five national-server task records have explicit SR patch notes.
      if (i.reference?.url==='https://lol.qq.com/gicp/news/410/37074870.html' && i.id>=1090 && i.id<=1094){i.modes=['sr'];i.catalogue=true;}
    }
    for (const [id,reward] of Object.entries(data?.rewards || {})) {
      const i=items.get(Number(id));if(!i?.modes.includes('mayhem')) continue;
      i.acquisition=reward.text;i.questFrom=reward.requires || [];i.reward=true;i.catalogue=true;
      i.rewardName=reward.name;
      i.mayhemAugment=reward;
      i.buyable=false;
      i.keywords=(i.keywords || '')+' 海克斯升级 '+reward.name+(i.id===226668?' 终极级九头蛇':'');
      if (i.id===226668) {
        // DD/Tencent repeat the unresolved active template and export its
        // missing cooldown as 0. Preserve the effect without that false value.
        const text=(i.text || '').replace(/\s*[（(]0秒[）)]/g,'');
        const start=text.indexOf(i.name), repeat=start<0?-1:text.indexOf(i.name,start+i.name.length);
        i.text=repeat>=0 && text.slice(start,repeat).trim()===text.slice(repeat).trim()?text.slice(0,repeat).trim():text;
      }
    }
    // Transformations remain equipment even when absent from the shop. A recipe
    // on a retired shop record alone is not evidence that it is still obtainable.
    let changed=true;while(changed){changed=false;for(const i of items.values())if(!i.catalogue&&i.special&&items.get(i.special)?.catalogue){i.catalogue=true;changed=true;}}
    for(const i of items.values())if(!i.modes.length&&classic.has(i.id))i.catalogue=false;
    for(const i of items.values())if(!i.catalogue)i.modes=[];
    for (const upgrade of data?.upgrades || []) for (const baseID of upgrade.bases) {
      const base=items.get(baseID);if(!base?.catalogue||!base.modes.includes('mayhem')) continue;
      if (upgrade.augment===1996 && !/咒刃/.test((base.text || '')+' '+(base.summary || ''))) continue;
      // Runtime augment effects keep the base item ID in game. A stable string
      // key models this view without inventing an official numeric item ID.
      const id='mayhem-'+upgrade.augment+'-'+baseID;
      items.set(id,{...base,id,variantOf:baseID,name:displayName(base)+'（升级）',
        iconFile:base.iconFile ?? baseID+'.png',
        modes:['mayhem'],exclusivityKnown:true,upgradeName:upgrade.name,upgradeText:upgrade.text,catalogue:true,
        mayhemAugment:upgrade,
        from:[],into:[],special:baseID,questFrom:[],reward:false,acquisition:'',
        buyable:false,price:null,sell:null,base:null,hidden:false,
        keywords:(base.keywords || '')+' '+upgrade.name+' 升级'+displayName(base)});
    }
    // The client assigns separate IDs to mode-balanced versions of one item.
    // Same-name active records can disprove exclusivity, but must never merge
    // their availability, stats or recipes. Work only within this snapshot;
    // augment upgrades are distinct forms even when they reuse the base art.
    const families=new Map();
    for (const i of items.values()) {
      if (i.variantOf || !i.modes.length || !normalize(i.name)) continue;
      const key=normalize(i.name), family=families.get(key) || new Set();
      i.modes.forEach(mode=>family.add(mode));families.set(key,family);
    }
    for (const i of items.values()) i.familyModes=i.variantOf || !i.modes.length ? [...i.modes] : [...(families.get(normalize(i.name)) || i.modes)];
  }
  const exclusive = (i,mode) => i.exclusivityKnown && i.familyModes.length===1 && (!mode || i.familyModes[0]===mode);
  function scopeLabel(i) {
    if (!i.modes.length) return '';
    if (exclusive(i)) return modeNames[i.familyModes[0]]+'专属';
    if (i.familyModes.length>1) return (i.modes.length===1?modeNames[i.modes[0]]+'版 · ':'')+i.familyModes.map(m=>modeNames[m]).join(' / ');
    return i.modes.map(m=>modeNames[m]).join(' / ')+'可用';
  }
  function modeBadge(i) {
    if (!i.modes.length) return '';
    return '<span class="ib-mode'+(exclusive(i)?' ib-exclusive':'')+'" title="'+esc('本编号适用：'+i.modes.map(m=>modeNames[m]).join(' / '))+'">'+esc(scopeLabel(i))+'</span>';
  }
  function prepare(items,v) {
    for (const i of items.values()) {
      i.tags ||= [];
      i.upgrades=new Set((i.into || []).filter(id=>items.get(id)?.catalogue));
      i.extraParts=new Set();
    }
    for (const i of items.values()) {
      if(!i.catalogue)continue;
      for (const n of [...(i.from || []),...(i.questFrom || []),i.special].filter(Boolean)) items.get(n)?.upgrades.add(i.id);
      for (const n of i.into || []) {
        const target=items.get(n);
        if (target && target.special!==i.id && !target.from?.includes(i.id)) target.extraParts.add(i.id);
      }
    }
    for (const i of items.values()) {
      const ranks = {4:'epic',5:'legendary'};
      i.rarity = (era(v)==='神话时期' && (i.rank===6 || i.mythicPassive)) ? 'mythic' : ranks[i.rank] || '';
      const hasParts = i.from?.length || i.extraParts.size;
      const shopUpgrades = [...i.upgrades].some(id => {
        const next=items.get(id);
        return !next || (next.buyable!==false && !next.hidden && next.special!==i.id);
      });
      if (i.variantOf) i.stage=items.get(i.variantOf)?.stage || 'special';
      else if (i.reward || i.rarity==='mythic' || i.rarity==='legendary') i.stage='final';
      else if (i.rarity==='epic') i.stage='middle';
      else if (i.tags.includes('consumable') || i.tags.includes('trinket') || i.rank===1 || i.grant?.kind==='consumable') i.stage='special';
      else if (i.rank===7) i.stage='final';
      else if (hasParts && shopUpgrades) i.stage='middle';
      else if (hasParts || i.special) i.stage='final';
      else if (shopUpgrades) i.stage='basic';
      else i.stage='special';
      i.search=normalize([i.id,i.name,i.summary,i.text,i.brawl_text,i.keywords,i.upgradeName,i.upgradeText,...i.tags.map(t=>tags[t] || t)].join(' '));
    }
    return items;
  }
  const attributes={all:'全部属性',attack:'攻击',magic:'法强',health:'生命',defense:'抗性',utility:'功能'};
  const attributeTags={attack:['damage','attackspeed','criticalstrike','onhit','armorpenetration','lifesteal'],magic:['spelldamage','magicpenetration','spellvamp'],health:['health','healthregen'],defense:['armor','spellblock','magicresist','tenacity'],utility:['movement','nonbootsmovement','boots','abilityhaste','cooldownreduction','mana','manaregen','vision','goldper','active','consumable','trinket','jungle']};
  function badges(i) {
    return '<span class="ib-tier">'+esc(stages[i.stage])+'</span>'+(i.rarity?'<span class="ib-rank ib-'+i.rarity+'">'+rarities[i.rarity]+'</span>':'')+
      (i.variantOf || i.reward?'<span class="ib-rank ib-upgraded">'+(i.variantOf?'海克斯升级':'任务奖励')+'</span>':i.grant?'<span class="ib-rank">'+(i.grant.kind==='rune'?'符文赠予':'特殊道具')+'</span>':'');
  }
  const price=i=>i.grant&&i.buyable===false?(i.grant.kind==='rune'?'符文赠予':'特殊获取'):Number.isFinite(i.price)?i.price+' G':i.variantOf?'海克斯升级':'特殊获取';
  const quality=i=>i.variantOf || i.reward?'mayhem':i.rarity || 'normal';
  function coreStats(i) {
    const lines=(i.text || i.summary || '').split('\n').map(s=>s.trim()).filter(Boolean);
    const stats=lines.filter(s=>/^\+?\d/.test(s)&&s.length<30).slice(0,3);
    return stats.length?stats.join(' · '):i.tags.slice(0,3).map(t=>tags[t] || t).join(' · ') || (i.variantOf?'海克斯强化形态':'特殊效果');
  }
  function tile(i,v,selected) {
    return '<button type="button" class="ib-card" data-ib-item="'+esc(i.id)+'" data-ib-open="'+esc(i.id)+'" aria-pressed="'+(i.id===selected)+'" aria-controls="ibWorkbench" title="'+esc(displayName(i))+'">'+
      '<span class="ib-icon ib-quality-'+quality(i)+'">'+image(i,v)+'</span><span class="ib-card-copy"><span class="ib-card-name">'+esc(displayName(i))+'</span>'+(i.modes.length?'<span class="ib-card-scope'+(exclusive(i)?' ib-exclusive':'')+'">'+esc(scopeLabel(i))+'</span>':'')+'<span class="ib-price">'+esc(price(i))+(i.reward?' <small>价值</small>':'')+'</span><span class="ib-core">'+esc(coreStats(i))+'</span></span></button>';
  }
  function node(id,items,v,qty=1,target=false) {
    const i=items.get(id);
    if(!i)return '<span class="ib-node ib-missing">#'+esc(id)+'<small>本版未收录</small></span>';
    if(!i.catalogue)return '<span class="ib-node ib-missing">'+esc(displayName(i))+'<small>本版不可用</small></span>';
    return '<button type="button" class="ib-node'+(target?' ib-target':'')+'" data-ib-open="'+esc(id)+'" title="'+esc(displayName(i)+' · '+price(i))+'" aria-label="查看'+esc(displayName(i))+(qty>1?'，需要'+qty+'件':'')+'">'+image(i,v)+
      (qty>1?'<b class="ib-quantity">×'+qty+'</b>':'')+'<span>'+esc(displayName(i))+'</span><small>'+esc(price(i))+'</small></button>';
  }
  function ingredientBranch(id,qty,items,v,path) {
    const i=items.get(id), face=node(id,items,v,qty);
    if(!i || path.has(id))return '<li>'+face+'</li>';
    const counts=new Map();for(const n of i.from || [])counts.set(n,(counts.get(n)||0)+1);
    const history=new Set(path);history.add(id);
    return '<li>'+face+(counts.size?'<ul>'+[...counts].map(([key,n])=>ingredientBranch(key,n,items,v,history)).join('')+'</ul>':'')+'</li>';
  }
  const mayhemPath=(i,mode)=>i.mayhemAugment&&['all','mayhem'].includes(mode)?i.mayhemAugment:null;
  function augmentFace(a) {
    const icon=/^\/game-assets\/mayhem\/icon-[\w-]+\.png$/.test(a.icon || '')?a.icon:fallback;
    const rarity={silver:'白银',gold:'黄金',prism:'棱彩'}[a.rarity] || '海克斯';
    return '<div class="ib-augment" data-ib-augment="'+esc(a.augment)+'"><img data-item-icon src="'+esc(icon)+'" alt="'+esc(a.name)+'图标"><div><small>'+rarity+'海克斯</small><strong>'+esc(a.name)+'</strong></div></div>';
  }
  function recipeTree(i,items,v,mode) {
    const a=mayhemPath(i,mode);
    if(a)return '<section class="ib-tree ib-quest-tree" aria-label="合成路径"><h5><span>03 /</span> 海斗获取路径</h5><ol class="ib-quest-steps">'+
      '<li><h6>先获得海克斯</h6>'+augmentFace(a)+'</li>'+
      '<li><h6>'+(i.variantOf?'持有基础装备':'完成任务条件')+'</h6>'+effect(a.text)+
      ((i.variantOf?[i.variantOf]:i.questFrom || []).length?'<section class="ib-evolution"><h6>'+(i.variantOf?'基础装备':'任务所需装备')+'</h6><div class="ib-nodes">'+(i.variantOf?[i.variantOf]:i.questFrom).map(id=>node(id,items,v)).join('')+'</div></section>':'')+'</li>'+
      '<li><h6>'+(i.variantOf?'海克斯升级生效':'获得任务奖励')+'</h6>'+node(i.id,items,v)+'</li></ol></section>';
    const counts=new Map();for(const id of i.from || [])counts.set(id,(counts.get(id)||0)+1);
    const extra=(label,ids)=>ids.length?'<section class="ib-evolution"><h6>'+label+'</h6><div class="ib-nodes">'+ids.map(id=>node(id,items,v)).join('')+'</div></section>':'';
    return '<section class="ib-tree" aria-label="合成路径"><h5><span>03 /</span> 合成路径</h5>'+
      (counts.size?'<div class="ib-tree-scroll" tabindex="0" aria-label="完整合成树，可横向滚动"><ul class="ib-branches"><li>'+node(i.id,items,v)+'<ul>'+[...counts].map(([id,n])=>ingredientBranch(id,n,items,v,new Set([i.id]))).join('')+'</ul></li></ul></div>':
        '<p class="ib-note">'+(i.reward?'通过当前模式的海克斯任务获取。':i.special?'由前置装备转化获得。':i.buyable?'可直接购买，无前置材料。':'无商店合成配方。')+'</p>')+
      extra('特殊转化前置',i.special?[i.special]:[])+extra('其他前置装备',[...i.extraParts])+'</section>';
  }
  function effect(text,cls='') {
    return '<p class="ib-description '+cls+'">'+esc(text || '本版暂无效果说明。')+'</p>';
  }
  function fullEffect(text) {
    const lines=String(text || '').trim().split('\n'),stats=[];
    while(lines.length){const m=/^\s*([+\-]?\d+(?:\.\d+)?%?)\s*([^\d]{1,16})\s*$/.exec(lines[0]);if(!m)break;stats.push(m);lines.shift();}
    if(!stats.length)return effect(text);
    return '<div class="ib-description"><dl class="ib-stat-grid">'+stats.map(m=>'<div><dt>'+esc(m[2])+'</dt><dd>'+esc(m[1])+'</dd></div>').join('')+'</dl>'+(lines.join('\n').trim()?effect(lines.join('\n').trim()):'')+'</div>';
  }
  function workbench(i,items,v,mode,canBack) {
    const targets=[...i.upgrades].filter(id=>mode==='all' || items.get(id)?.modes.includes(mode));
    const a=mayhemPath(i,mode);
    const body='<div class="ib-body">'+fullEffect(i.text || i.summary)+
      (i.brawl_text && ['all','mayhem','aram'].includes(mode)?'<h6>大乱斗效果</h6>'+effect(i.brawl_text):'')+
      (Number.isFinite(i.sell)?'<small>出售价格 '+esc(i.sell)+' G</small>':'')+
      (i.reference?'<div>'+sourceLink(i.reference.url,i.reference.label)+'</div>':'')+'</div>';
    const meta=[i.variantOf?'基础装备 #'+i.variantOf:'#'+i.id,i.champion&&'限定英雄 '+i.champion,i.ally&&'限定队友 '+i.ally].filter(Boolean);
    return '<header class="ib-bench-heading"><h4>合成工作台 <span>BUILD LAB</span></h4><div><button type="button" data-ib-back'+(canBack?'':' disabled')+' aria-label="返回上件装备">↶ 上一件</button><button type="button" data-ib-list class="ib-mobile-back">← 列表</button></div></header>'+
      '<div class="ib-bench-scroll"><section class="ib-outcomes"><h5><span>01 /</span> 可合成为 <small>'+targets.length+'</small></h5>'+
      (targets.length?'<div class="ib-nodes">'+targets.map(id=>node(id,items,v,1,true)).join('')+'</div>':'<p class="ib-note">当前模式没有后续升级。</p>')+'</section>'+
      '<section class="ib-detail" data-ib-detail="'+esc(i.id)+'"><h5><span>02 /</span> 当前装备</h5><header><span class="ib-icon ib-quality-'+quality(i)+'">'+image(i,v)+'</span><div><h4 tabindex="-1">'+esc(displayName(i))+'</h4><small>'+esc(meta.join(' · '))+'</small><div class="ib-meta">'+badges(i)+'</div></div></header>'+
      '<div class="ib-money"><strong>'+esc(price(i))+'</strong><span>'+(i.reward?'装备价值 · 任务奖励':i.variantOf?'不可直接购买':i.buyable===false?'不可直接购买':'总价格')+'</span>'+
      (i.from?.length && Number.isFinite(i.base)?'<b>合成费用 <em>'+esc(i.base)+' G</em></b>':'')+'</div>'+modeBadge(i)+
      (a?'<p class="ib-required">所需海克斯 <strong>'+esc(a.name)+'</strong></p>':!i.reward&&i.acquisition?'<div class="ib-upgrade-effect"><b>获取方式</b>'+effect(i.acquisition)+'</div>':'')+
      (a?'':body)+'</section>'+recipeTree(i,items,v,mode)+(a?'<section class="ib-effects"><h5><span>04 /</span> 装备效果</h5>'+body+'</section>':'')+'</div>';
  }
  const option=(val,name,sel)=>'<option value="'+esc(val)+'"'+(val===sel?' selected':'')+'>'+esc(name)+'</option>';
  function filterRow(label,kind,values,sel,available) {
    return '<div class="ib-filter" role="group" aria-label="'+label+'">'+Object.entries(values).map(([id,name])=>'<button type="button" data-ib-'+kind+'="'+id+'" aria-pressed="'+(id===sel)+'"'+(available && id!=='all' && !available.includes(id)?' disabled':'')+'>'+name+'</button>').join('')+'</div>';
  }
  const empty=text=>'<p class="ib-empty" role="status">'+esc(text)+'</p>';
  async function mount(host) {
    const book=document.createElement('section');book.className='items-book';host.replaceChildren(book);
    const alive=()=>book.parentElement===host && host.isConnected;
    const filters={query:'',stage:'all',attribute:'all',mode:'mayhem'};
    let index,version,items,byVersion,navigation=0,selected=null,selectionHistory=[],visibleIDs=new Set();
    function renderFailure(retry) {
      book.innerHTML=empty('装备资料读取失败，请重新载入该版本。')+'<button type="button" class="ib-action">重新载入</button>';
      book.querySelector('button').onclick=retry;
    }
    function versionSelect() {
      const groups=new Map(),seen=new Set();for(const b of index.builds){const key=patch(b.v);if(seen.has(key)&&b.v!==version)continue;seen.add(key);const major=b.v.split('.')[0],g=era(b.v)+' · '+(major==='0'?'早期资料':(window.PatchLabels?.series(major)||major+' 系列'));if(!groups.has(g))groups.set(g,[]);groups.get(g).push(option(b.v,patchLabel(b.v),version));}
      return [...groups].map(([g,opts])=>'<optgroup label="'+g+'">'+opts.join('')+'</optgroup>').join('');
    }
    function controls() {
      const available=index.modeIndex.patches[patch(version)]?.modes || [];
      const offered=modes;
      return '<header class="ib-controls"><div class="ib-toolbar"><div class="ib-identity"><h3>装备图鉴</h3><span class="ib-total" title="本版全部模式的玩家装备、道具与升级形态">'+[...items.values()].filter(i=>i.catalogue).length+'</span></div>'+
        '<label class="ib-search"><span class="sr-only">搜索装备</span><input type="search" data-ib-search placeholder="搜索装备、属性、效果…" value="'+esc(filters.query)+'"></label>'+
        '<label class="ib-version"><span class="sr-only">资料版本</span><select data-ib-version>'+versionSelect()+'</select></label>'+filterRow('游戏模式','mode',offered,filters.mode,available)+'</div>'+
        '<div class="ib-refine">'+filterRow('合成阶段','stage',{all:'全部',basic:'小件',middle:'中件',final:'成装',special:'起始 / 消耗',exclusive:'模式专属'},filters.stage)+
        filterRow('属性','attribute',attributes,filters.attribute)+'</div></header>'+
        '<div class="ib-split"><section class="ib-browser" aria-label="装备列表"><div class="ib-count"><span data-ib-count role="status"></span><span data-ib-hint></span><button type="button" data-ib-show class="ib-mobile-open">查看合成 →</button></div><div class="ib-grid-scroll" tabindex="0" aria-label="全部匹配装备，可滚动浏览"><div class="ib-grid" data-ib-results></div></div></section>'+
        '<aside id="ibWorkbench" class="ib-workbench" aria-label="合成工作台"></aside></div><span class="sr-only" role="status" data-ib-announcement></span>'+
        '<footer class="ib-footer"><details><summary>版本档案与资料说明</summary><p>覆盖 '+index.patchCount+' 个版本。模式归属、装备属性与配方均随版本切换；海斗升级形态保留对应海克斯效果。</p>'+
        '<div class="ib-jumps">'+[['当前版本',index.builds[0]],['神话终章',index.builds.find(b=>patch(b.v)==='13.24')],['神话之前',index.builds.find(b=>patch(b.v)==='10.22')],['最早档案',byVersion.get(index.earliest)]].filter(([,b])=>b).map(([name,b])=>'<button type="button" data-ib-jump="'+b.v+'">'+name+' '+esc(patchLabel(b.v))+'</button>').join('')+'</div>'+sourceLink(index.versionsURL,'Riot 版本目录')+' '+sourceLink(riot+version+'/data/zh_CN/item.json','本版装备资料')+'</details></footer>';
    }
    function updateSelection() {
      for(const card of book.querySelectorAll('.ib-card'))card.setAttribute('aria-pressed',String(itemKey(card.dataset.ibItem)===selected));
      const panel=book.querySelector('.ib-workbench'),i=items.get(selected);
      panel.innerHTML=i?workbench(i,items,version,filters.mode,selectionHistory.length>0):empty('选择装备后查看合成路径。');
      book.querySelector('[data-ib-announcement]').textContent=i?'当前装备：'+displayName(i):'没有匹配装备';
      const show=book.querySelector('[data-ib-show]');show.disabled=!i;
    }
    function showDetail(id,push=true) {
      if(!items.get(id)?.catalogue)return;
      if(push && selected!==null && selected!==id)selectionHistory.push(selected);
      selected=id;updateSelection();
      if(matchMedia('(max-width:899px)').matches){book.classList.add('ib-detail-active');book.querySelector('.ib-detail h4')?.focus({preventScroll:true});}
    }
    function results() {
      const q=normalize(filters.query),filtered=[...items.values()].filter(i=>i.catalogue&&(!q || i.search.includes(q))&&
        (filters.mode==='all' || i.modes.includes(filters.mode))&&
        (filters.stage==='all' || (filters.stage==='exclusive'?exclusive(i,filters.mode==='all'?undefined:filters.mode):i.stage===filters.stage))&&
        (filters.attribute==='all' || attributeTags[filters.attribute].some(t=>i.tags.includes(t))));
      const group=i=>filters.mode==='all'?0:filters.mode==='mayhem'&&i.mayhemAugment?0:exclusive(i,filters.mode)?1:2;
      filtered.sort((a,b)=>group(a)-group(b)||(filters.mode==='all'?0:Number(!!b.reward)-Number(!!a.reward)||Number(!!b.variantOf)-Number(!!a.variantOf))||Number(b.buyable!==false)-Number(a.buyable!==false)||(typeof a.id==='number'&&typeof b.id==='number'?a.id-b.id:String(a.id).localeCompare(String(b.id))));
      visibleIDs=new Set(filtered.map(i=>i.id));
      if(!visibleIDs.has(selected)){selected=filtered[0]?.id??null;selectionHistory=[];}
      book.querySelector('[data-ib-count]').textContent=filtered.length+' 件匹配';
      book.querySelector('[data-ib-hint]').textContent=index.modeIndex.patches[patch(version)]?(filters.mode==='all'?'全部模式资料':(filtered.some(i=>i.exclusivityKnown)?'专属优先':'模式装备')+' · '+patchLabel(version)):'早期版本：全部历史装备仍可浏览，暂无模式分类';
      book.querySelector('[data-ib-results]').innerHTML=filtered.length?filtered.map((i,n)=>(filters.mode!=='all' && (!n || group(filtered[n-1])!==group(i))?'<h4 class="ib-section-title">'+(filters.mode==='mayhem'&&i.mayhemAugment?'海克斯任务与升级':exclusive(i,filters.mode)?modes[filters.mode]+'专属':i.exclusivityKnown?'共用装备':modes[filters.mode]+'可用装备')+'</h4>':'')+tile(i,version,selected)).join(''):empty('没有找到装备，试试其他关键词或筛选。');
      book.querySelector('.ib-grid-scroll').scrollTop=0;updateSelection();
    }
    function layout() {
      book.classList.remove('ib-detail-active');book.innerHTML=controls();
      results();
    }
    async function load(v) {
      const seq=++navigation;book.setAttribute('aria-busy','true');
      if(!items)book.innerHTML=empty('正在读取装备资料…');
      try {
        const result=await recordsFor(index,byVersion.get(v));if(!alive() || seq!==navigation)return;
        items=result;version=v;savedVersion=v;selectionHistory=[];
        if(filters.mode!=='all'&&!index.modeIndex.patches[patch(v)]?.modes.includes(filters.mode))filters.mode='all';
        if(filters.mode==='all'&&filters.stage==='exclusive')filters.stage='all';
        layout();book.setAttribute('aria-busy','false');
      }catch{if(alive()&&seq===navigation){renderFailure(()=>load(v));book.setAttribute('aria-busy','false');}}
    }
    book.addEventListener('error',e=>{const img=e.target;if(img.matches?.('img[data-item-icon]')&&!img.hasAttribute('data-failed')){img.setAttribute('data-failed','');img.src=fallback;}},true);
    book.oninput=e=>{if(e.target.matches('[data-ib-search]')){filters.query=e.target.value;results();}};
    book.onchange=e=>{if(e.target.matches('[data-ib-version]'))load(e.target.value);};
    book.onclick=e=>{
      const b=e.target.closest('button');if(!b)return;
      if(b.hasAttribute('data-ib-jump')){load(b.dataset.ibJump);return;}
      if(b.hasAttribute('data-ib-open')){const fromTree=!b.classList.contains('ib-card');showDetail(itemKey(b.dataset.ibOpen));if(fromTree)book.querySelector('.ib-detail h4')?.focus({preventScroll:true});return;}
      if(b.hasAttribute('data-ib-back')){if(selectionHistory.length)showDetail(selectionHistory.pop(),false);book.querySelector('.ib-detail h4')?.focus({preventScroll:true});return;}
      if(b.hasAttribute('data-ib-list')){book.classList.remove('ib-detail-active');book.querySelector('.ib-card[aria-pressed=true]')?.focus({preventScroll:true});return;}
      if(b.hasAttribute('data-ib-show')){showDetail(selected,false);return;}
      for(const key of ['stage','attribute','mode']){
        const attr='data-ib-'+key;if(!b.hasAttribute(attr))continue;
        filters[key]=b.getAttribute(attr);selectionHistory=[];
        for(const type of ['stage','attribute','mode'])for(const chip of book.querySelectorAll('[data-ib-'+type+']'))chip.setAttribute('aria-pressed',String(chip.getAttribute('data-ib-'+type)===filters[type]));
        results();
      }
    };
    book.innerHTML=empty('正在读取装备版本目录…');
    try{index=await indexData();if(!alive())return;byVersion=new Map(index.builds.map(b=>[b.v,b]));await load(byVersion.has(savedVersion)?savedVersion:index.builds[0].v);}catch{if(alive())renderFailure(()=>mount(host));}
  }
  async function prefetch(){const index=await indexData();const entry=index.builds.find(b=>b.v===savedVersion)||index.builds[0];await recordsFor(index,entry);}
  window.ItemsBook=Object.freeze({mount,prefetch});
})();

;
/* /ui/wardrobe.js */
/* /ui/wardrobe.js */
(() => {
  'use strict';

  const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const normalize = value => String(value ?? '').normalize('NFKC').toLocaleLowerCase('zh-CN').trim();
  const relativeImage = /^[0-9a-f]{2}\/[0-9a-f]{64}\.webp$/;
  const classicSkinIDMin = 60000000;
  const kinds = {skin:'皮肤', chroma:'炫彩', unknown:'未识别'};
  const rarities = {kNoRarity:'无品质标记', kRare:'稀有', kEpic:'史诗', kLegendary:'传说', kMythic:'神话',
    kUltimate:'终极', kExalted:'圣堂', kTranscendent:'Transcendent'};
  // Simplified Chinese captions on the corresponding Riot client v1/emblem-images badges.
  const marks = {common:'普通', base:'经典', Epic:'史诗', Legend:'传说', Limited:'限定', Mythic:'神话',
    Ultimate:'终极', Prestige:'至臻', Exalted:'圣堂', 'Hextech Limited':'海克斯', Snowdown:'冰雪节',
    Valentine:'情人节限定', 'Valentine New':'情人节', 'Champion Limited':'冠军限定', HOL:'名人堂',
    'QQ Blue Diamond':'蓝钻贵族', 'QQ Club':'QQ会员', TGC:'TGC限定', TGA:'TGA限定',
    'PC Bang Championship':'网吧冠军', 'PC Bang Prime':'网吧特权', Halloween_a:'万圣节', Halloween_b:'万圣节',
    'Year of the Monkey':'猴年限定','Year of the Dragon':'龙年限定','Year of Loong 2024':'龙年限定',
    'Year of the Horse':'马年限定','Year of the Horse 2026':'马年限定','Year of the Goat':'羊年限定',
    'Year of the Snake':'蛇年限定','Year of the Snake 2025':'蛇年限定','Year of the Rooster':'鸡年限定',
    'Year of the Dog':'狗年限定','Year of Pig':'金猪限定','Year of mouse':'鼠年限定','Year of Ox':'福牛限定',
    'Year of Tiger':'虎年限定','Year of Bunny':'兔年限定',MSI:'MSI专属','the City Hero':'城市英雄',
    'Last Hit':'补刀大神', LPL:'职业联赛','LPL Limited':'职业联赛限定','LPL 5th Anniversary':'职业联赛5周年',
    'lpl 10 years':'LPL十周年', 'Superior Warrior':'超越勇者专属','Superior Warrior Limited':'超越勇者限定',
    'Glory of Justice':'正义的荣耀','Glory of Harbinger':'先驱者的荣耀','Dignity of Order':'守序者的尊严',
    'Vision of Explorer':'探索者的远见','Wisdom of Pioneer':'开拓者的卓识', Treasures:'典藏', Killer:'杀敌大神',
    'Kindness of Guardian':'守护者的善良','Glory of the Summit':'巅峰的荣耀','Dream Chaser':'逐梦者的初心',
    'Dream Chaser New':'逐梦者的初心','Faith of the Guardian':'守护者的信念','Perseverence of the Guardian':'守护者的坚毅',
    'Pride of Dreamchaser':'筑梦者的骄傲','2021 Worlds Final':'全球总决赛限定','Courage of the Guardian':'守护者的勇气',
    'Esports Manager Limited':'英雄联盟电竞经理限定',PrestigeCrystalsmall:'至臻',RiftSummitLimited:'峡谷之巅限定',
    'Forge of the Guardian':'守护者的奋进',EgameLimitednew:'电竞经理限定',SaverLimited:'拯救者限定',
    'We are Champions':'吾辈英雄', 'Victory Champion':'英雄必胜','Passion of the Guardian':'守护者的热情',
    'Guardians Dedication':'守护者的奉献','Sincerity of the Guardian':'守护者的赤诚'};
  function emblemName(key) {
    if (!key) return '';
    const anniversary = /^(\d+) Years? (?:Celebration|Anniversary)$/i.exec(key);
    if (anniversary) return anniversary[1] + (Number(anniversary[1]) < 8 ? '周年盛典' : '周年限定');
    return marks[key] || key;
  }
  const pageSize = 18;
  const rarityRank = {kTranscendent:8, kExalted:7, kUltimate:6, kMythic:5, kLegendary:4, kEpic:3, kRare:2, kNoRarity:1};
  const sortOptions = [
    ['acquired_desc', '获取顺序（最新在前）'],
    ['acquired_asc', '获取顺序（最早在前）'],
    ['rarity', '品质优先'],
    ['id', '英雄编号'],
  ];
  let catalogRequest;

  function fmtAcquiredShort(ts) {
    if (!ts || !Number.isFinite(ts)) return '';
    const d = new Date(ts * 1000);
    if (!Number.isFinite(d.getTime())) return '';
    return d.getFullYear() + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + String(d.getDate()).padStart(2, '0') + ' 获得';
  }
  function fmtAcquiredFull(ts) {
    if (!ts || !Number.isFinite(ts)) return '';
    const d = new Date(ts * 1000);
    if (!Number.isFinite(d.getTime())) return '';
    return d.toLocaleString('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
  }

  function catalog() {
    if (!catalogRequest) {
      const url = window.SiteResources?.['/ui/skin-data/index.json'] || '/ui/skin-data/index.json';
      const opts = url.includes('/snapshots/') ? {credentials:'omit',cache:'force-cache'} : {credentials:'omit',cache:'default'};
      catalogRequest = fetch(url, opts).then(async response => {
        if (!response.ok) throw Error('catalog');
        const data = await response.json();
        if (data.schema !== 'haidou-wardrobe/v1' || !Array.isArray(data.skins) || !data.heroes || !data.lines) throw Error('catalog');
        const byID = new Map();
        const classicIDs = new Set();
        for (const skin of data.skins) {
          if (skin.edition === 'classic' || skin.id >= classicSkinIDMin) {
            classicIDs.add(skin.id);
            continue;
          }
          byID.set(skin.id, skin);
        }
        for (const [key, link] of Object.entries(data.aliases || {})) {
          const id = Number(key);
          if (Number.isSafeInteger(id) && id > 0 && (link?.edition === 'classic' || id >= classicSkinIDMin)) {
            classicIDs.add(id);
          }
        }
        return {...data, byID, classicIDs};
      }).catch(error => { catalogRequest = null; throw error; });
    }
    return catalogRequest;
  }

  function ownedItems(ids, data, acquiredMap = {}) {
    const acquiredAtOf = id => {
      const v = Number(acquiredMap?.[id] ?? acquiredMap?.[String(id)] ?? 0);
      return Number.isFinite(v) && v > 0 ? v : 0;
    };
    const rows = [];
    for (const id of new Set(ids)) {
      if (!Number.isSafeInteger(id) || id <= 0 || id >= classicSkinIDMin || data.classicIDs.has(id)) continue;
      const skin = data.byID.get(id);
      const acquiredAt = acquiredAtOf(id);
      if (!skin) {
        rows.push({id, name:'未识别藏品 #' + id, kind:'unknown', hero:0, lines:[], heroName:'', terms:String(id), acquiredAt, ownedIDs:[id]});
        continue;
      }
      if (skin.kind === 'base') continue;
      const origin = skin.kind === 'chroma' ? data.byID.get(skin.parent) : skin;
      const hero = data.heroes[skin.hero] || [];
      const lines = (origin?.lines || []).map(key => data.lines[key] || '系列 #' + key);
      const quality = origin?.rarity ? (rarities[origin.rarity] || origin.rarity) : '品质待核实';
      const mark = emblemName(origin?.emblem);
      const label = skin.name;
      rows.push({
        ...skin, name:label, lines, quality, mark, heroName:hero[0] || '', origin, acquiredAt, ownedIDs:[id],
        terms:normalize([id, label, ...hero, ...lines, quality, mark, origin?.name].join(' '))
      });
    }
    return rows;
  }

  function message(root, title, detail, button = '') {
    root.innerHTML = '<section class="wd-status"><h2>' + escape(title) + '</h2><p>' + escape(detail) + '</p>' + button + '</section>';
  }

  const action = (key, label) => '<button type="button" class="wd-action" data-action="' + key + '">' + label + '</button>';

  function artwork(row, eager = false) {
    const model = row.kind === 'chroma';
    const label = model ? '炫彩模型' : '皮肤原画';
    if (!relativeImage.test(row.image || '')) return '<span class="wd-art-missing">图像待补录</span>';
    return '<img data-wd-art src="/skin-art/' + row.image + '" alt="' + escape(row.name + ' · ' + label) +
      '" loading="' + (eager ? 'eager' : 'lazy') + '" decoding="async">';
  }

  const badge = value => '<span class="wd-badge">' + escape(value) + '</span>';

  function render(root, items, snapshot, ctx) {
    const counts = Object.fromEntries(Object.keys(kinds).map(kind => [kind,items.filter(s => s.kind === kind).length]));
    const heroNames = new Map(items.filter(s => s.hero).map(s => [s.hero,s.heroName]));
    const byName = (a,b) => a.localeCompare(b,'zh-CN');
    const distinct = values => [...new Set(values)].filter(Boolean).sort(byName);
    const formatTime = new Date(snapshot.observed_at);
    const syncTime = Number.isFinite(formatTime.getTime()) && snapshot.observed_at
      ? '同步于 ' + formatTime.toLocaleString('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}) : '';
    const accountLabel = ctx.accountName || (typeof ctx.account === 'object' ? ctx.account.game_name : '') || '当前游戏账号';
    const filters = {kind:'', query:'', hero:'', line:'', quality:'', mark:'', sort:'acquired_desc', page:0};
    const choice = (value,label,selected=false) => '<option value="' + escape(value) + '"' + (selected?' selected':'') + '>' + escape(label) + '</option>';
    const select = (key,label,options,includeAll=true) => '<label><span>' + label + '</span><select data-wd-filter="' + key + '">' +
      (includeAll ? choice('', '全部' + label) : '') + options.map(([val,name]) => choice(val,name,filters[key]===val)).join('') + '</select></label>';
    const values = list => list.map(v => [v,v]);
    const counting = (label, value) => '<div><dt>' + label + '</dt><dd>' + value.toLocaleString('zh-CN') + '</dd></div>';
    const tab = (key, label, count) => '<button type="button" data-wd-kind="' + key + '" aria-pressed="' +
      (key === '') + '">' + label + '<span>' + count + '</span></button>';
    const kindOrder = row => Object.keys(kinds).indexOf(row.kind);
    const compareAcquiredDesc = (a,b) => {
      const ta = a.acquiredAt || 0, tb = b.acquiredAt || 0;
      if (ta !== tb) return tb - ta;
      return kindOrder(a) - kindOrder(b) || b.id - a.id;
    };
    const compareAcquiredAsc = (a,b) => {
      const ta = a.acquiredAt || 0, tb = b.acquiredAt || 0;
      if ((ta > 0) !== (tb > 0)) return ta > 0 ? -1 : 1;
      if (ta !== tb) return ta - tb;
      return kindOrder(a) - kindOrder(b) || a.id - b.id;
    };
    const compareRows = (mode) => (a,b) => {
      if (mode === 'acquired_asc') return compareAcquiredAsc(a, b);
      if (mode === 'id') return kindOrder(a) - kindOrder(b) || a.id - b.id;
      if (mode === 'rarity') {
        const ra = rarityRank[a.origin?.rarity || a.rarity] || 0, rb = rarityRank[b.origin?.rarity || b.rarity] || 0;
        if (ra !== rb) return rb - ra;
        return compareAcquiredDesc(a, b);
      }
      return compareAcquiredDesc(a, b);
    };
    const newestSorted = [...items].sort(compareAcquiredDesc);
    const byID = new Map(items.map(row => [row.id,row]));
    const hasAcquiredTime = items.some(s => (s.acquiredAt || 0) > 0);
    const spotlight = newestSorted.find(s => s.kind === 'skin' && (s.acquiredAt || 0) > 0) ||
      newestSorted.find(s => s.kind === 'skin' && ['kExalted','kUltimate','kLegendary','kMythic','kTranscendent'].includes(s.rarity)) ||
      newestSorted.find(s => s.kind === 'skin');
    const cover = spotlight ? '<button type="button" class="wd-cover" data-wd-open="' + spotlight.id +
      '" aria-label="' + escape('放大原画：' + spotlight.name) + '">' + artwork(spotlight,true) +
      '<span><small>' + ((spotlight.acquiredAt || 0) > 0 ? '最新获得' : '馆藏原画') + '</small><b>' + escape(spotlight.name) + ' ↗</b></span></button>' : '';
    const sortControl = '<label style="margin-left:auto;display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:800"><span>排序</span>' +
      '<select data-wd-filter="sort" style="height:34px;background:#fff;color:#111;padding:0 8px;border:2px solid #111;border-radius:0;font-weight:800">' +
      sortOptions.map(([val,name]) => choice(val,name,filters.sort===val)).join('') + '</select></label>';
    const syncTip = '';
    root.innerHTML = '<section class="wd-summary' + (cover ? ' wd-has-cover' : '') + '" aria-label="当前账号收藏概览"><div class="wd-identity"><span class="wd-account">' +
      escape(accountLabel) + '</span><h2>皮肤收藏</h2>' + (syncTime ? '<small>' + escape(syncTime) + '</small>' : '') +
      '</div><dl>' + counting('皮肤',counts.skin) + counting('炫彩',counts.chroma) +
      '</dl>' + cover + '</section><section class="wd-collection" aria-label="已拥有藏品"><div class="wd-tabs" aria-label="藏品类型">' +
      tab('','全部',items.length) + Object.entries(kinds).filter(([k]) => k !== 'unknown' || counts.unknown)
      .map(([key,label]) => tab(key,label,counts[key])).join('') + sortControl +
      '</div><div class="wd-filters"><label class="wd-search"><span>搜索藏品</span><input type="search" data-wd-filter="query" placeholder="皮肤名、英雄或编号"></label>' +
      select('hero','英雄',Array.from(heroNames).sort((a,b) => byName(a[1],b[1]))) +
      select('line','系列',values(distinct(items.flatMap(s => !s.lines.length ? ['系列待核实'] : s.lines)))) +
      select('quality','品质',values(distinct(items.filter(s => s.kind !== 'unknown').map(s => s.quality)))) +
      select('mark','国服标签',values(distinct(items.map(s => s.mark)))) +
      '</div>' + syncTip + '<div class="wd-results" aria-live="polite" aria-atomic="true"></div><div class="wd-gallery"></div>' +
      '<div class="wd-pager"></div></section><dialog class="wd-dialog" aria-labelledby="wd-detail-title"></dialog>';

    const results = root.querySelector('.wd-results'), gallery = root.querySelector('.wd-gallery');
    const pager = root.querySelector('.wd-pager'), dialog = root.querySelector('dialog');
    let filtered = [], selection = null;

    function galleryCard(row, index) {
      const display = row.kind === 'chroma' ? 'wd-model' : 'wd-splash';
      const tags = [kinds[row.kind]];
      if (row.kind === 'skin' && row.quality && row.quality !== '无品质标记') tags.push(row.quality);
      const acq = fmtAcquiredShort(row.acquiredAt);
      const series = row.lines.join(' / ') || (row.kind === 'unknown' ? '图鉴暂缺资料' : '系列待核实');
      const subtitle = acq ? acq + ' · ' + series : series;
      return '<div class="wd-card-frame"><button type="button" class="wd-card ' + display + '" data-wd-open="' + row.id + '"' +
        ' aria-label="' + escape('查看' + row.name) + '"><span class="wd-picture">' + artwork(row,index < 3) +
        '</span><span class="wd-card-copy"><span class="wd-card-top"><small>' + escape(row.heroName || '#' + row.id) +
        '</small><span class="wd-card-tags">' + tags.map(badge).join('') + '</span></span><strong>' + escape(row.name) +
        '</strong><span class="wd-series">' + escape(subtitle) + '</span></span></button></div>';
    }

    function draw() {
      const q = normalize(filters.query);
      filtered = items.filter(s => (!filters.kind || s.kind === filters.kind) && (!q || s.terms.includes(q)) &&
        (!filters.hero || String(s.hero) === filters.hero) &&
        (!filters.line || s.lines.includes(filters.line) || filters.line === '系列待核实' && !s.lines.length) &&
        (!filters.quality || s.quality === filters.quality) && (!filters.mark || s.mark === filters.mark))
        .sort(compareRows(filters.sort));
      const pages = Math.ceil(filtered.length / pageSize);
      filters.page = Math.min(filters.page, Math.max(0, pages-1));
      const start = filters.page * pageSize;
      gallery.innerHTML = filtered.slice(start, start+pageSize).map(galleryCard).join('');
      const orderHint = filters.sort === 'acquired_desc' ? (hasAcquiredTime ? ' · 按获取顺序（最新在前）' : '')
        : filters.sort === 'acquired_asc' ? (hasAcquiredTime ? ' · 按获取顺序（最早在前）' : '') : '';
      results.textContent = filtered.length ? '已拥有 · ' + filtered.length.toLocaleString('zh-CN') + ' 件' + orderHint : '没有符合条件的藏品';
      pager.innerHTML = pages > 1 ? '<button type="button" data-wd-page="-1"' + (!filters.page ? ' disabled' : '') + '>← 上一页</button><span>' +
        (filters.page+1) + ' / ' + pages + '</span><button type="button" data-wd-page="1"' +
        (filters.page >= pages-1 ? ' disabled' : '') + '>下一页 →</button>' : '';
    }

    function detail(id) {
      const row = byID.get(id);
      if (!row) return;
      selection = id;
      const at = filtered.findIndex(item => item.id === id);
      const model = row.kind === 'chroma';
      const meta = [[ '英雄', row.heroName ],[ '获得时间', fmtAcquiredFull(row.acquiredAt) ],[ '系列', row.lines.join(' / ') || ('系列待核实') ],
        [model ? '所属皮肤品质' : '品质',row.quality],
        [model ? '所属皮肤国服标签' : '国服标签',row.mark],[ '皮肤形态',row.stage ? '第 ' + row.stage + ' 阶' : '' ],
        [model ? '所属皮肤' : '',model ? row.origin?.name : ''],['藏品编号',row.ownedIDs.join('、')]];
      dialog.innerHTML = '<div class="wd-dialog-bar"><span>' + kinds[row.kind] +
        '</span><button type="button" data-wd-close aria-label="关闭详情" autofocus>关闭 ×</button></div>' +
        '<figure class="wd-detail-figure ' + (model ? 'wd-model' : '') + '">' + artwork(row,true) + '</figure>' +
        '<div class="wd-detail-copy"><h3 id="wd-detail-title">' + escape(row.name) + '</h3><dl>' +
        meta.filter(([key,value]) => key && value).map(([key,value]) => '<div><dt>' + key + '</dt><dd>' + escape(value) + '</dd></div>').join('') +
        '</dl></div>' + (model && row.origin ? '<details class="wd-parent"><summary>查看所属皮肤原画</summary><figure>' +
        artwork(row.origin) + '<figcaption>' + escape(row.origin.name) + ' · 所属造型参考图</figcaption></figure></details>' : '') +
        (at < 0 ? '' : '<div class="wd-dialog-foot"><button type="button" data-wd-step="-1"' + (at <= 0 ? ' disabled' : '') +
        '>← 上一件</button><span>' + (at+1) + ' / ' + filtered.length + '</span><button type="button" data-wd-step="1"' +
        (at+1 >= filtered.length ? ' disabled' : '') + '>下一件 →</button></div>');
      if (!dialog.open) dialog.showModal();
      dialog.querySelector('[data-wd-close]').focus({preventScroll:true});
    }

    root.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (event.target === dialog) {
        const rect = dialog.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
      }
      if (!button || button.disabled) return;
      if (button.hasAttribute('data-wd-kind')) {
        filters.kind = button.dataset.wdKind; filters.page = 0;
        root.querySelectorAll('[data-wd-kind]').forEach(b => b.setAttribute('aria-pressed',String(b === button)));
        draw();
      } else if (button.hasAttribute('data-wd-page')) {
        filters.page += Number(button.dataset.wdPage); draw();
        const top = gallery.querySelector('button');
        top?.focus({preventScroll:true}); top?.scrollIntoView({block:'nearest'});
      } else if (button.hasAttribute('data-wd-open')) {
        detail(Number(button.dataset.wdOpen));
      } else if (button.hasAttribute('data-wd-close')) {
        dialog.close();
      } else if (button.hasAttribute('data-wd-step')) {
        const next = filtered[filtered.findIndex(s => s.id === selection) + Number(button.dataset.wdStep)];
        if (next) detail(next.id);
      }
    });

    function filter(event) {
      const key = event.target.dataset.wdFilter;
      if (!key || !Object.hasOwn(filters,key) || (event.type === 'input') !== (key === 'query')) return;
      filters[key] = event.target.value; filters.page = 0; draw();
    }
    root.addEventListener('input',filter);
    root.addEventListener('change',filter);
    root.addEventListener('error', event => {
      if (!event.target.matches?.('[data-wd-art]')) return;
      const fallback = document.createElement('span');
      fallback.className = 'wd-art-missing';
      fallback.textContent = '图像暂时无法读取';
      event.target.replaceWith(fallback);
    },true);
    draw();
  }

  async function mount(host, ctx = {}) {
    const root = document.createElement('div');
    root.className = 'wardrobe';
    host.replaceChildren(root);
    const active = () => root.isConnected && root.parentNode === host;
    if (ctx.auth === 'checking') {
      message(root,'正在检查登录状态','确认网站账号后读取藏品。');
      return;
    }
    if (ctx.auth === 'error') {
      message(root,'暂时无法连接服务','重新连接后可查看当前游戏账号的收藏。',action('reconnect','重新连接'));
      return;
    }
    if (!ctx.user || (ctx.auth && ctx.auth !== 'signed-in')) {
      message(root,'登录后查看我的皮肤','登录网站，即可查看已绑定游戏账号的藏品。',action('login','账号登录'));
      return;
    }
    const account = typeof ctx.account === 'object' ? ctx.account?.id : ctx.account;
    if (!account || account === 'all') {
      message(root,'请选择游戏账号','从上方选择一个已绑定账号，或登录游戏客户端后绑定。',action('bind','绑定游戏账号'));
      return;
    }
    message(root,'正在读取收藏','正在核对当前账号的藏品快照。');
    try {
      const catalogPromise = catalog();
      const snapshot = await ctx.api('collection?account_id=' + encodeURIComponent(account));
      if (!active()) return;
      if (snapshot?.available === false) {
        message(root,'藏品尚未同步','登录该账号的游戏客户端，使用同步器读取永久拥有的皮肤和炫彩。',action('sync','同步藏品'));
        return;
      }
      if (snapshot?.available !== true || !Array.isArray(snapshot.skin_ids) ||
          !snapshot.skin_ids.every(id => Number.isSafeInteger(id) && id > 0)) throw Error('collection');
      const data = await catalogPromise;
      const owned = ownedItems(snapshot.skin_ids, data, snapshot.skin_acquired_at || {});
      if (!owned.length) {
        message(root,'尚无已记录的皮肤','当前账号的最近一次同步返回了空的永久皮肤清单。',action('sync','重新同步'));
        return;
      }
      if (active()) render(root, owned, snapshot, ctx);
    } catch {
      if (!active()) return;
      message(root,'收藏读取失败','暂时无法读取当前游戏账号的收藏。','<button type="button" class="wd-action">重新读取</button>');
      root.querySelector('button').onclick = () => { if (active()) mount(host,ctx); };
    }
  }
  function prefetch() { return catalog().catch(() => {}); }
  window.Wardrobe = Object.freeze({mount, prefetch});
})();

;

;
/* /ui/champion-history.js */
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

;
/* /ui/auth-assist.js */
/* Password manager handoff and one-time-code recovery. Never persist secrets. */
(() => {
  'use strict';
  window.AuthAssist={create({requestReset,requestCode,sessionGeneration,onReset,onUncertain}){
    const $=s=>document.querySelector(s),key='haidou.login-preference';
    const username=$('#username'),password=$('#password'),remember=$('#rememberPassword');
    remember.checked=true;
    try{const saved=JSON.parse(localStorage.getItem(key)||'null');if(saved?.remember===false)remember.checked=false;else if(saved?.remember===true&&/^[a-zA-Z0-9_]{3,32}$/.test(saved.username||''))username.value=saved.username;}catch{}
    function clearPreference(){try{localStorage.setItem(key,JSON.stringify({remember:false}));}catch{}}
    remember.addEventListener('change',()=>{if(!remember.checked)clearPreference();});
    function loginSucceeded(name,secret,keep){
      if(!keep){clearPreference();return;}
      try{localStorage.setItem(key,JSON.stringify({username:name,remember:true}));}catch{}
      if(window.isSecureContext&&window.PasswordCredential&&navigator.credentials?.store){
        try{Promise.resolve(navigator.credentials.store(new PasswordCredential({id:name,password:secret}))).catch(()=>{});}catch{}
      }
    }
    function resetLoginFields(){password.type='password';const b=$('[data-password-reveal="password"]');b.textContent='显示';b.setAttribute('aria-pressed','false');}
    $('#authDialog').addEventListener('close',resetLoginFields);
    document.body.insertAdjacentHTML('beforeend',`<dialog id="recoveryDialog" class="account-tool-dialog recovery-dialog" aria-labelledby="recoveryTitle"><div class="dialog-head"><div><span class="eyebrow">BACK IN THE GAME</span><h2 id="recoveryTitle">找回网站密码</h2></div><button type="button" class="close-button" data-recovery-close aria-label="关闭找回密码">×</button></div><div class="dialog-body"><p class="recovery-intro">已验证邮箱的账号可通过验证码找回密码；未绑定邮箱的老用户请联系站长重置。</p><details id="legacyEmailRecovery" open><summary>用邮箱验证码找回密码</summary><p class="recovery-intro">验证码 10 分钟内有效，只能使用一次。</p><form id="recoveryForm" novalidate><label class="form-field">网站用户名<input id="recoveryUsername" name="username" autocomplete="username" maxlength="32" required placeholder="输入网站用户名"></label><label class="form-field">已绑定邮箱<input id="recoveryEmail" type="email" name="email" autocomplete="email" maxlength="254" required placeholder="输入你绑定过的邮箱"></label><label class="form-field">邮箱验证码<span class="email-code-row"><input id="recoveryCode" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required placeholder="6 位数字"><button class="btn" type="button" id="recoverySend">发送验证码</button></span></label><p class="email-feedback" id="recoveryFeedback" role="status"></p><label class="form-field">新密码<input id="recoveryPassword" name="new_password" type="password" autocomplete="new-password" maxlength="128" required placeholder="${window.AccountTools.passwordHint}"></label><label class="form-field">再次输入新密码<input id="recoveryConfirm" name="confirm_password" type="password" autocomplete="new-password" maxlength="128" required></label><p class="form-error" id="recoveryError" role="alert"></p><button class="btn btn-lime" id="recoverySubmit" type="submit">重置密码 →</button></form></details><button class="text-link recovery-back" data-recovery-back type="button">← 返回登录</button></div></dialog>`);
    const dialog=$('#recoveryDialog'),form=$('#recoveryForm'),error=$('#recoveryError'),submit=$('#recoverySubmit');
    let busy=false,run=0,challenge='',sentTo='',until=0,timer;
    const send=$('#recoverySend'),feedback=$('#recoveryFeedback');
    function cooldown(){const remaining=Math.max(0,Math.ceil((until-Date.now())/1000));send.textContent=remaining?`${remaining}s 后重发`:'发送验证码';send.disabled=busy||remaining>0;if(!remaining)clearInterval(timer);}
    function lock(value){busy=value;for(const el of dialog.querySelectorAll('input,button'))el.disabled=value;submit.textContent=value?'正在处理…':'重置密码 →';cooldown();}
    function clear(){clearInterval(timer);$('#legacyEmailRecovery').open=true;challenge='';sentTo='';until=0;form.reset();feedback.textContent='';error.textContent='';cooldown();}
    function reset(){run++;lock(false);clear();if(dialog.open)dialog.close();}
    const back=()=>{const name=$('#recoveryUsername').value;reset();username.value=name;$('#authDialog').showModal();};
    dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
    dialog.addEventListener('close',clear);
    const destination=()=>`${$('#recoveryUsername').value.trim().toLowerCase()}\n${$('#recoveryEmail').value.trim().toLowerCase()}`;
    for(const field of ['#recoveryUsername','#recoveryEmail'])$(field).addEventListener('input',()=>{challenge='';feedback.textContent='';});
    const mailErrors={'email not configured':'邮件找回暂不可用，请联系站长重置密码。','email delivery failed':'邮件发送失败，请稍后重试或联系站长。','email service busy':'邮件服务繁忙，请稍后重试。','email code invalid or expired':'验证码不正确、已过期或已使用，请核对或重新获取。','invalid username or email':'请核对网站用户名和邮箱格式。'};
    send.addEventListener('click',async()=>{
      if(busy||until>Date.now())return;error.textContent='';
      if(!/^[a-zA-Z0-9_]{3,32}$/.test($('#recoveryUsername').value.trim())||!$('#recoveryEmail').validity.valid||!$('#recoveryEmail').value.trim()){error.textContent='先填写正确的网站用户名和已绑定邮箱。';return;}
      const version=++run,scope=sessionGeneration(),target=destination();lock(true);
      try{const result=await requestCode({username:$('#recoveryUsername').value.trim().toLowerCase(),email:$('#recoveryEmail').value.trim().toLowerCase()});if(version!==run||scope!==sessionGeneration())return;
        if(!/^[a-f0-9]{32}$/.test(result?.challenge_id||''))throw new Error('发送未完成，请重试。');
        challenge=result.challenge_id;sentTo=target;until=Date.now()+60000;feedback.textContent='若用户名与绑定邮箱一致，验证码将发到该邮箱；也请查看垃圾邮件。';timer=setInterval(cooldown,1000);
      }catch(e){if(version===run&&scope===sessionGeneration())error.textContent=mailErrors[e.code]||e.message||'发送失败，请重试。';}
      finally{if(version===run&&scope===sessionGeneration())lock(false);}
    });
    document.addEventListener('click',e=>{
      const reveal=e.target.closest('[data-password-reveal]');if(reveal){const input=document.getElementById(reveal.dataset.passwordReveal);if(input){const visible=input.type==='password';input.type=visible?'text':'password';reveal.textContent=visible?'隐藏':'显示';reveal.setAttribute('aria-pressed',String(visible));}return;}
      if(e.target.closest('[data-forgot-password]')){const name=username.value;$('#authDialog').close();reset();$('#recoveryUsername').value=name;dialog.showModal();$('#legacyEmailRecovery summary').focus();}
      if(e.target.closest('[data-recovery-close]')&&!busy)reset();
      if(e.target.closest('[data-recovery-back]')&&!busy)back();
    });
    form.addEventListener('submit',async e=>{
      e.preventDefault();if(busy)return;error.textContent='';
      const name=$('#recoveryUsername').value.trim().toLowerCase(),code=$('#recoveryCode').value.trim(),secret=$('#recoveryPassword').value;
      if(!/^[a-z0-9_]{3,32}$/.test(name)){error.textContent='请填写正确的网站用户名。';return;}
      if(!challenge||destination()!==sentTo){error.textContent='请先向已绑定邮箱发送验证码。';return;}
      if(!/^[0-9]{6}$/.test(code)){error.textContent='请输入邮件中的 6 位验证码。';return;}
      const policyError=window.AccountTools.newPasswordError(secret);
      if(policyError){error.textContent=policyError;return;}
      if(secret!==$('#recoveryConfirm').value){error.textContent='两次输入的新密码不一致。';return;}
      const version=++run,scope=sessionGeneration(),body={username:name,challenge_id:challenge,code,new_password:secret};lock(true);
      const current=()=>version===run&&scope===sessionGeneration();
      try{
        const result=await requestReset(body);if(!current())return;
        if(result?.changed!==true||result?.reauthenticate!==true)throw Object.assign(new Error('无法确认重置结果。'),{status:502});
        reset();username.value=name;onReset();
      }catch(err){
        if(!current())return;
        if(err.status===0||err.status>=500){reset();username.value=name;onUncertain('无法确认重置结果，请先尝试用新密码登录；若失败，请重新获取邮箱验证码。');return;}
        error.textContent=mailErrors[err.code]||window.AccountTools.passwordErrors[err.code]||err.message||'重置未完成，请重试。';
      }finally{body.code='';body.new_password='';if(current())lock(false);}
    });
    return {loginSucceeded,reset};
  }};
})();

;
/* /ui/account-onboarding.js */
/* First-login gate and owner-issued website accounts. */
(() => {
 'use strict';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 window.AccountOnboarding={create({request,getUser,onPassword,onRefresh,onLogout,isCurrent,onProvisioned=()=>{}}){
  const $=s=>document.querySelector(s);
  document.body.insertAdjacentHTML('beforeend',`<dialog id="provisionDialog" class="account-tool-dialog" aria-labelledby="provisionTitle"><div class="dialog-head"><div><span class="eyebrow">INVITE YOUR SQUAD</span><h2 id="provisionTitle">发放网站账号</h2></div><button class="close-button" data-provision-close aria-label="关闭账号管理">×</button></div><div class="dialog-body"><p class="provision-intro">由你创建账号，再交给朋友使用。初始密码与账号相同。</p><form id="provisionForm" novalidate><label class="form-field">新账号<input id="provisionUsername" autocomplete="off" maxlength="32" placeholder="3–32 位字母、数字或下划线"></label><p class="form-error" id="provisionError" role="alert"></p><button class="btn btn-lime" id="provisionSubmit" type="submit">创建账号 ↗</button></form><p id="provisionResult" class="provision-result" role="status"></p><h3 class="provision-list-title">已发放账号</h3><div id="provisionList"></div></div></dialog>`);
  const dialog=$('#provisionDialog'),form=$('#provisionForm');let busy=false,run=0;
  const messages={'administrator required':'只有站长可以发放账号。','invalid username':'账号需为 3–32 位字母、数字或下划线。','conflict':'这个账号已存在，请换一个。','account setup required':'请先完成首次账号设置。'};
  function lock(v){busy=v;dialog.querySelectorAll('input,button').forEach(e=>e.disabled=v);$('#provisionSubmit').textContent=v?'正在创建…':'创建账号 ↗';}
  function reset(){run++;lock(false);form.reset();$('#provisionError').textContent='';$('#provisionResult').textContent='';$('#provisionList').replaceChildren();if(dialog.open)dialog.close();}
  function renderUsers(items){$('#provisionList').innerHTML=items.map(u=>`<div class="provision-user"><strong>${esc(u.username)}</strong><span>${u.is_admin?'站长':u.must_change_password?'待修改初始密码':'已启用'}</span></div>`).join('');}
  async function open(){
   const user=getUser();if(!user?.is_admin||user.setup_required)return;reset();dialog.showModal();const version=++run,scope=isCurrent();
   try{const d=await request('admin/users');if(version===run&&scope===isCurrent())renderUsers(d.items||[]);}
   catch(e){if(version===run&&scope===isCurrent())$('#provisionError').textContent=messages[e.code]||e.message;}
  }
  form.addEventListener('submit',async e=>{
   e.preventDefault();if(busy)return;$('#provisionError').textContent='';$('#provisionResult').textContent='';const name=$('#provisionUsername').value.trim();
   if(!/^[a-zA-Z0-9_]{3,32}$/.test(name)){$('#provisionError').textContent=messages['invalid username'];return;}
   const version=++run,scope=isCurrent();lock(true);
   try{const d=await request('admin/users',{method:'POST',body:{username:name}});if(version!==run||scope!==isCurrent())return;
    if(d?.initial_password_same_as_username!==true||d?.user?.username!==name)throw new Error('无法确认创建结果，请重新打开账号列表核对。');
    $('#provisionResult').textContent=`已创建 ${name}。初始密码与账号相同，首次登录须修改密码。`;form.reset();
    onProvisioned();
    const list=await request('admin/users');if(version===run&&scope===isCurrent())renderUsers(list.items||[]);
   }catch(e){if(version===run&&scope===isCurrent())$('#provisionError').textContent=e.status===0||e.status>=500?'暂时无法确认创建结果，请重新打开列表核对后再试。':messages[e.code]||e.message;}
   finally{if(version===run&&scope===isCurrent())lock(false);}
  });
  dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});dialog.addEventListener('close',()=>{form.reset();$('#provisionResult').textContent='';});
  document.addEventListener('click',e=>{
   if(e.target.closest('[data-provision-open]'))open();if(e.target.closest('[data-provision-close]')&&!busy)reset();
   if(e.target.closest('[data-setup-password]'))onPassword();if(e.target.closest('[data-setup-refresh]'))onRefresh();if(e.target.closest('[data-setup-logout]'))onLogout(e.target.closest('button'));
  });
  function screen(user){
   const admin=!!user?.is_admin;
   const keyIcon='<svg class="setup-symbol" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true"><path d="M36 13a15 15 0 1 1-9 27L10 57H3V45l18-18a15 15 0 0 1 15-14Z"/><path d="m16 39 8 8M38 22h7v7h-7z"/></svg>';
   return `<section class="setup-panel ${admin?'setup-admin':''}" aria-labelledby="setupTitle">
    <div class="entry-kicker"><span class="num">FIRST LOGIN <i>//</i> MAKE IT YOURS</span><b>ACCOUNT SETUP / 账号准备</b></div>
    <div class="setup-cover-shadow"><div class="setup-cover"><div class="setup-cover-inner">
     <div class="setup-banner"><span class="eyebrow">首次登录</span><h1 id="setupTitle">你的账号，<br><em>现在由你接管。</em></h1><div class="setup-account"><span>网站账号</span><strong>${esc(user?.username)}</strong></div></div>
     <div class="setup-count" aria-label="当前第 1 步，共 1 步"><span>账号准备</span><div class="num"><strong>01</strong><small>/ 01</small></div><b>设置你的密码</b></div>
    </div></div></div>
    <div class="setup-body"><div class="setup-steps">
     <section class="setup-step is-current"><header class="setup-step-top"><b class="num">01 /</b><span>现在完成</span></header><div class="setup-step-content">${keyIcon}<div><h2>修改初始密码</h2><p>${admin?'新密码至少 6 个字符。改好后重新登录，即可使用站长后台。':'初始密码与账号名相同。请设置至少 6 个字符的新密码，再用新密码登录。'}</p></div></div><button class="entry-action" data-setup-password>设置新密码<span aria-hidden="true">↗</span></button></section>
    </div><div class="setup-footer"><button class="text-link" data-setup-refresh>刷新进度 ↻</button><button class="text-link" data-setup-logout>退出账号</button></div></div>
   </section>`;
  }
  return {screen,reset,open};
 }};
})();

;
/* /ui/entry-rotation.js */
/* Shared, deterministic rotation logic; local calendar is explicitly Asia/Shanghai. */
((root,factory)=>{const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.EntryRotation=api;})(globalThis,()=>{
 'use strict';
 const DAY=86400000,ZONE=8*3600000;
 function hash(text){let n=2166136261;for(const c of text)n=Math.imul(n^c.charCodeAt(0),16777619);return n>>>0;}
 function rng(seed){let n=seed||1;return ()=>{n^=n<<13;n^=n>>>17;n^=n<<5;return (n>>>0)/4294967296;};}
 function plan(pool,now=Date.now()){
  const date=new Date(now+ZONE).toISOString().slice(0,10),dayStart=Math.floor((now+ZONE)/DAY)*DAY-ZONE;
  const random=rng(hash(date+'/hero-cuts-v1'));
  const cuts=[0,180+Math.floor(random()*180),540+Math.floor(random()*120),840+Math.floor(random()*120),1140+Math.floor(random()*180)].map(m=>dayStart+m*60000);
  const slot=cuts.reduce((n,t,i)=>now>=t?i:n,0),nextAt=cuts[slot+1]||dayStart+DAY;
  const unique=[...new Map(pool.map(h=>[h.id,h])).values()].sort((a,b)=>a.id-b.id),shuffle=rng(hash(date+'/hero-deck-v1'));
  for(let i=unique.length-1;i>0;i--){const j=Math.floor(shuffle()*(i+1));[unique[i],unique[j]]=[unique[j],unique[i]];}
  const size=Math.min(4,unique.length),heroes=Array.from({length:size},(_,i)=>unique[(slot*size+i)%unique.length]);
  return {key:date+'/'+slot+'/'+heroes.map(h=>h.id).join(','),date,slot,nextAt,heroes};
 }
 return Object.freeze({plan});
});

;
/* /ui/entry-comic.js */
/* Entry screens reuse the dashboard's real account and sync actions. */
(() => {
 'use strict';
 const arrow='<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="4" aria-hidden="true"><path d="M6 20h27M20 7l13 13-13 13"/></svg>';
 const roadmap=first=>`<ol class="entry-roadmap" aria-label="开始使用的三个步骤"><li><b class="num">01</b><div><h2>${first?'安装一次同步器':'用你的账号入场'}</h2><p>${first?'打开 Windows 安装包，完成一次安装。':'邮箱验证注册，或使用已有账号登录。'}</p></div></li><li><b class="num">02</b><div><h2>先登录 LOL 客户端</h2><p>进入大厅，再从网页点击同步战绩。</p></div></li><li><b class="num">03</b><div><h2>确认身份，收录战绩</h2><p>核对游戏昵称，回看高光与开黑记录。</p></div></li></ol>`;
 function screen(first=false){return `<div class="entry-screen"><div class="entry-kicker"><span class="num">HEXTECH DATA <i>//</i> YOUR MATCHROOM</span><b>${first?'READY TO SYNC / 首次同步':'FRIENDS ONLY / 朋友专属'}</b></div><div class="entry-shadow"><section class="entry-frame" aria-labelledby="entryTitle"><div class="entry-inner"><div class="entry-copy"><span class="entry-sticker num">${first?'PLAYER READY.':'YOUR GAME. YOUR RECORD.'}</span><h1 id="entryTitle">${first?'你的战绩室，<br><em>等你开场。</em>':'你的海斗，<br><em>值得留名。</em>'}</h1><p>${first?'先登录英雄联盟，停留在客户端大厅。<br>点击同步，核对游戏账号，把战绩带回来。':'留住高光，复盘每一场。<br>也记住，和你一起开黑的人。'}</p><button class="entry-action" data-action="${first?'sync':'login'}"><span>${first?'绑定账号并同步':'进入我的战绩室'}</span>${arrow}</button><div class="entry-links">${first?'<a href="/downloads/haidou-setup.exe">下载 Windows 同步器 ↓</a>':'<button data-register>邮箱注册 →</button>'}<button data-account-tool="usage">使用介绍 ↗</button></div></div><div class="entry-art" aria-hidden="true"><img src="/ui/hero.webp" alt="" width="1215" height="717" fetchpriority="high"><span class="entry-art-mark num">H×</span><div class="entry-burst"><div><span class="num">ONE MORE</span><strong>再来一局！</strong><span class="num">PLAY / SYNC / REPEAT</span></div></div><span class="entry-art-caption num">JINX / THE LOOSE CANNON</span></div><div class="entry-ticker"><strong class="num">PLAY. SYNC. REPEAT.</strong><span>打完尽兴的一局，留下一页你的记录。</span><b aria-hidden="true">↗ ↗ ↗</b></div></div></section></div>${roadmap(first)}</div>`;}

 const fallback={id:222,name:'金克丝',title:'暴走萝莉',alias:'JINX',src:'/ui/hero.webp'};
 let mounted=null,dispose=()=>{},catalogPromise=null;
 function catalog(){
  return catalogPromise||(catalogPromise=fetch('/ui/hero-rotation.json',{cache:'no-cache',signal:AbortSignal.timeout(8000)}).then(r=>{if(!r.ok)throw Error();return r.json();}).then(data=>{
   if(data.schema!==1||!Array.isArray(data.heroes))throw Error();
   return data.heroes.filter(h=>Number.isInteger(h.id)&&h.id>0&&typeof h.name==='string'&&h.name.length<60&&/^\/game-assets\/images\/[a-f0-9]+\.webp$/.test(h.src));
  }).catch(()=>{catalogPromise=null;return [];}));
 }
 function mount(root,{profile}={}){
  if(root===mounted)return;dispose();mounted=root;if(!root)return;
  const abort=new AbortController(),signal=abort.signal,art=root.querySelector('.entry-art'),img=art.querySelector('img'),caption=art.querySelector('.entry-art-caption');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)'),images=new Map(),pendingImages=new Set();
  let fighters=[fallback],pool=[],key='',failedKey='',index=0,elapsed=0,last=0,raf=0,swapTimer=0,endTimer=0,rosterTimer=0,request=0,manual=false,hover=false,focus=false,switching=false,refreshing=false;
  art.removeAttribute('aria-hidden');art.setAttribute('role','region');art.setAttribute('aria-label','英雄原画展示，左右方向键切换');art.tabIndex=0;img.alt='金克丝原画';
  art.insertAdjacentHTML('beforeend','<div class="entry-wipe" aria-hidden="true"></div><div class="entry-select" aria-label="切换英雄原画"><div class="entry-dots"></div><button type="button" class="entry-pause" aria-label="暂停首页动效" aria-pressed="false">Ⅱ</button></div>');
  function controls(){
   const dots=art.querySelector('.entry-dots');dots.replaceChildren();
   fighters.forEach((f,i)=>{const b=document.createElement('button');b.type='button';b.dataset.fighter=String(i);b.setAttribute('aria-label',f.name+'原画');b.title=f.name;b.setAttribute('aria-pressed',String(i===index));b.innerHTML='<i aria-hidden="true"></i>';dots.append(b);});
  }
  controls();
  root.querySelector('.entry-ticker').innerHTML='<div class="entry-ticker-track">'+[0,1].map(n=>`<div${n?' aria-hidden="true"':''}><strong class="num">PLAY. SYNC. REPEAT.</strong><b>///</b><span>打完尽兴的一局，留下一页你的记录。</span><b>↗</b><strong class="num">ONE MORE GAME.</strong><b>///</b></div>`).join('')+'</div>';
  const live=document.createElement('p');live.className='entry-live';live.innerHTML='<i aria-hidden="true"></i><span>登录客户端，随时开始同步</span>';root.querySelector('.entry-kicker').after(live);
  if(Number.isFinite(profile?.games))live.querySelector('span').textContent=`当前账号已收录 ${profile.games.toLocaleString('zh-CN')} 场海斗`;
  else fetch('/data-catalog/index.json',{signal,cache:'no-cache'}).then(r=>r.ok?r.json():null).then(data=>{const at=Date.parse(data?.generated_at);if(Number.isFinite(at)&&!signal.aborted)live.querySelector('span').textContent='资料更新于 '+new Date(at).toLocaleDateString('zh-CN')+' · 登录后同步战绩';}).catch(()=>{});
  const paused=()=>manual||hover||focus||reduced.matches||document.hidden||!!document.querySelector('dialog[open]');
  function preload(hero){
   if(!images.has(hero.src)){images.set(hero.src,new Promise(resolve=>{const picture=new Image();let timer;
    const finish=ok=>{clearTimeout(timer);picture.onload=picture.onerror=null;pendingImages.delete(cancel);resolve(ok);};
    const cancel=()=>{finish(false);picture.src='';};pendingImages.add(cancel);picture.onload=()=>finish(true);picture.onerror=()=>finish(false);timer=setTimeout(cancel,8000);picture.src=hero.src;
   }));}return images.get(hero.src);
  }
  function paint(){art.dataset.paused=String(paused());art.querySelectorAll('[data-fighter]').forEach((b,i)=>{b.setAttribute('aria-pressed',String(i===index));b.querySelector('i').style.setProperty('--progress',Math.min(1,elapsed/6500));});const p=art.querySelector('.entry-pause');p.textContent=manual?'▶':'Ⅱ';p.setAttribute('aria-label',manual?'播放首页动效':'暂停首页动效');p.setAttribute('aria-pressed',String(manual));}
  function show(){const hero=fighters[index];img.src=hero.src;img.alt=hero.name+'原画';img.style.objectPosition='65% 40%';caption.textContent=hero.name+' / '+(hero.title||hero.alias||'');elapsed=0;paint();}
  function step(direction=1){for(let n=1;n<=fighters.length;n++){const next=(index+direction*n+fighters.length)%fighters.length;if(!art.querySelector(`[data-fighter="${next}"]`)?.disabled)return next;}return index;}
  function tick(now){raf=0;if(signal.aborted||paused()||switching||refreshing)return;if(last)elapsed+=Math.min(100,now-last);last=now;paint();if(elapsed>=6500){select(step());return;}raf=requestAnimationFrame(tick);}
  function schedule(){
   cancelAnimationFrame(raf);clearTimeout(rosterTimer);raf=0;last=0;paint();if(signal.aborted||paused()||switching||refreshing)return;
   if(pool.length){const next=EntryRotation.plan(pool);if(next.key!==key&&next.key!==failedKey){refreshRoster();return;}rosterTimer=setTimeout(schedule,Math.max(50,next.nextAt-Date.now()+50));}
   if(fighters.length>1)raf=requestAnimationFrame(tick);
  }
  async function refreshRoster(initial=false){
   if(refreshing||signal.aborted||!pool.length||(!initial&&paused()))return;
   const next=EntryRotation.plan(pool);if(next.key===key||next.key===failedKey)return;
   refreshing=true;cancelAnimationFrame(raf);clearTimeout(rosterTimer);
   const loaded=await Promise.all(next.heroes.map(async hero=>await preload(hero)?hero:null));
   refreshing=false;if(signal.aborted)return;
   if(!initial&&paused()){schedule();return;}
   const valid=loaded.filter(Boolean);if(!valid.length){failedKey=next.key;root.dataset.rotationReady='fallback';schedule();return;}
   request++;clearTimeout(swapTimer);clearTimeout(endTimer);switching=false;art.classList.remove('is-switching');fighters=valid;key=next.key;index=0;controls();show();root.dataset.rotationKey=key;root.dataset.rotationReady='true';schedule();
  }
  async function select(next){
   if(next===index||signal.aborted||refreshing){elapsed=0;schedule();return;}const token=++request,hero=fighters[next];if(!hero)return;
   const loaded=await preload(hero);if(token!==request||signal.aborted)return;if(!loaded){art.querySelector(`[data-fighter="${next}"]`).disabled=true;elapsed=0;schedule();return;}
   cancelAnimationFrame(raf);clearTimeout(swapTimer);clearTimeout(endTimer);switching=true;art.classList.remove('is-switching');void art.offsetWidth;art.classList.add('is-switching');
   const swap=()=>{index=next;show();};
   if(reduced.matches){swap();switching=false;art.classList.remove('is-switching');schedule();return;}
   swapTimer=setTimeout(swap,140);endTimer=setTimeout(()=>{switching=false;art.classList.remove('is-switching');schedule();},420);
  }
  art.addEventListener('click',e=>{const b=e.target.closest('[data-fighter]');if(b)select(Number(b.dataset.fighter));if(e.target.closest('.entry-pause')){manual=!manual;root.dataset.motionPaused=String(manual);schedule();}},{signal});
  art.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();select(step(e.key==='ArrowRight'?1:-1));}},{signal});
  art.addEventListener('pointerenter',()=>{hover=true;schedule();},{signal});art.addEventListener('pointerleave',()=>{hover=false;schedule();},{signal});
  art.addEventListener('focusin',()=>{focus=true;schedule();},{signal});art.addEventListener('focusout',e=>{focus=art.contains(e.relatedTarget);schedule();},{signal});
  document.addEventListener('visibilitychange',schedule,{signal});document.addEventListener('arcade:modal',schedule,{signal});reduced.addEventListener('change',schedule,{signal});
  img.addEventListener('error',()=>{if(img.getAttribute('src')!==fallback.src){fighters=[fallback];index=0;controls();show();schedule();}},{signal});
  schedule();catalog().then(data=>{if(signal.aborted||!window.EntryRotation)return;pool=data;if(pool.length)refreshRoster(true);});
  dispose=()=>{abort.abort();cancelAnimationFrame(raf);clearTimeout(swapTimer);clearTimeout(endTimer);clearTimeout(rosterTimer);for(const cancel of [...pendingImages])cancel();request++;mounted=null;};
 }
 window.EntryComic={screen,mount};
})();

;
/* /ui/admin-console.js */
/* Owner-only console. Passwords are used once and never stored in the page state. */
(() => {
 'use strict';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const number=v=>Number(v||0).toLocaleString('zh-CN');
 const date=v=>v?new Date(v).toLocaleString('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):'暂无记录';
 const bytes=v=>{const n=Number(v||0);return n>=1073741824?(n/1073741824).toFixed(2)+' GB':n>=1048576?(n/1048576).toFixed(1)+' MB':(n/1024).toFixed(1)+' KB';};
 const tableNames={users:'网站账号',user_game_accounts:'游戏账号绑定',matches:'对局',match_participants:'玩家结算',match_augments:'海克斯选择',account_collections:'英雄与皮肤收藏',account_friend_relationships:'好友关系',patch_versions:'版本字典',guides:'攻略资料',sync_tasks:'调度任务',admin_actions:'管理操作记录',content_reports:'反馈与建议'};
 window.AdminConsole={create({request,getUser,isCurrent,onProvision,feedback}){
  let root=null,version=0,page=1,search='',tab='users',overview=null,users=null,target=null,busy=false,notice='';
  document.body.insertAdjacentHTML('beforeend',`<dialog id="adminResetDialog" class="account-tool-dialog admin-reset-dialog" aria-labelledby="adminResetTitle"><div class="dialog-head"><div><span class="eyebrow">ACCOUNT RECOVERY / 站长操作</span><h2 id="adminResetTitle">重置朋友的密码</h2></div><button class="close-button" data-admin-reset-close aria-label="关闭重置窗口">×</button></div><div class="dialog-body"><p class="admin-reset-target">目标账号<strong id="adminResetTarget"></strong></p><p class="admin-reset-note">初始密码恢复为对方的账号名，下一次登录必须改密。原有游戏账号、战绩和皮肤都会保留。</p><form id="adminResetForm"><label class="form-field">你的站长密码<input id="adminResetPassword" type="password" autocomplete="current-password" maxlength="128" required></label><p class="form-error" id="adminResetError" role="alert"></p><button class="btn btn-lime" id="adminResetSubmit" type="submit">确认重置此账号 ↗</button></form></div></dialog>`);
  const dialog=document.querySelector('#adminResetDialog'),form=document.querySelector('#adminResetForm'),pass=document.querySelector('#adminResetPassword'),error=document.querySelector('#adminResetError');
  function lock(v){busy=v;dialog.querySelectorAll('input,button').forEach(e=>e.disabled=v);document.querySelector('#adminResetSubmit').textContent=v?'正在重置…':'确认重置此账号 ↗';}
  function close(){target=null;form.reset();error.textContent='';lock(false);if(dialog.open)dialog.close();}
  function invalidate(){version++;root=null;overview=null;users=null;notice='';close();}
  const current=(v,s)=>root?.isConnected&&v===version&&s===isCurrent()&&getUser()?.is_admin&&!getUser()?.setup_required;
  function shell(){return '<section id="adminConsole" class="admin-console" aria-label="站长后台"><div class="loading-state">正在读取站点概况…</div></section>';}
  async function load(){
   if(!root?.isConnected)return;const v=++version,s=isCurrent();root.setAttribute('aria-busy','true');
   if(!overview)root.innerHTML='<div class="panel loading-state">正在读取用户与数据库概况…</div>';
   try{const [a,b]=await Promise.all([request('admin/overview'),request('admin/usage?'+new URLSearchParams({search,page:String(page)}))]);if(!current(v,s))return;overview=a;users=b;render();}
   catch(e){if(current(v,s))root.innerHTML=`<div class="panel admin-error"><h2>后台暂时无法读取</h2><p>${esc(e.message)}</p><button class="btn btn-lime" data-admin-refresh>重新读取 ↻</button></div>`;}
   finally{if(current(v,s))root.setAttribute('aria-busy','false');}
  }
  function status(u){return u.must_change_password?'待修改密码':u.is_admin?'站长':'已启用';}
  function userTable(){const pages=Math.max(1,Math.ceil(users.total/users.page_size));return `<div class="admin-users-tools"><form id="adminSearchForm"><label for="adminSearch">查找账号</label><div><input id="adminSearch" type="search" maxlength="32" value="${esc(search)}" placeholder="输入用户名"><button class="btn btn-dark" type="submit">搜索 →</button></div></form><div><button class="btn" data-registration-settings>公开注册设置 ↗</button><button class="btn btn-lime" data-admin-create>发放新账号 ＋</button></div></div><div class="admin-table-scroll" tabindex="0" role="region" aria-label="用户列表，可横向滚动"><table class="admin-table"><thead><tr><th>账号 / 创建时间</th><th>状态</th><th>游戏账号 / 对局</th><th>最近登录</th><th>最近同步完成</th><th>管理</th></tr></thead><tbody>${users.items.map(u=>`<tr><td><strong>${esc(u.username)}</strong><small>${date(u.created_at)}</small></td><td><span class="admin-status ${u.setup_required?'pending':''}">${status(u)}</span></td><td><b class="num">${number(u.accounts)}</b> 个 / <b class="num">${number(u.matches)}</b> 场</td><td>${date(u.last_login_at)}</td><td>${date(u.last_sync_at)}</td><td>${u.is_admin?'<span class="admin-self">站长账号</span>':`<button class="btn small" data-admin-reset="${esc(u.id)}">重置密码 ↗</button>`}</td></tr>`).join('')||'<tr><td colspan="6" class="admin-table-empty">没有匹配的账号。</td></tr>'}</tbody></table></div><div class="admin-pagination"><span>共 ${number(users.total)} 个账号 · 第 ${number(page)} / ${number(pages)} 页</span><div><button class="btn small" data-admin-page="${page-1}" ${page<=1?'disabled':''}>← 上一页</button><button class="btn small" data-admin-page="${page+1}" ${page>=pages?'disabled':''}>下一页 →</button></div></div><p class="admin-caption">登录与同步时间从后台上线后开始记录。</p>`;}
  function database(){return `<div class="admin-database-intro"><h2>数据库概况</h2><span>PostgreSQL · ${bytes(overview.database_bytes)}</span></div><div class="admin-database-grid">${overview.tables.map(t=>`<article><span>${esc(tableNames[t.name]||t.name)}</span><strong class="num">${number(t.rows)}<small> 条</small></strong><p><code>${esc(t.name)}</code><b>${bytes(t.bytes)}</b></p></article>`).join('')}</div><p class="admin-caption">表体积包含索引；数据库总量还包含系统目录。共同对局全站只保存一份。</p>`;}
  function actions(){return `<div class="admin-database-intro"><h2>最近管理操作</h2><span>最近 30 次</span></div><ol class="admin-audit">${overview.actions.map(a=>`<li><span class="admin-audit-icon" aria-hidden="true">↻</span><div><b>${esc(a.actor)}</b> 重置了 <strong>${esc(a.target)}</strong> 的密码<small>${date(a.created_at)}</small></div><span class="admin-status">数据保留</span></li>`).join('')||'<li>暂时没有密码重置操作。</li>'}</ol>`;}
  function render(){if(!root?.isConnected||!overview||!users)return;root.innerHTML=`<div class="admin-banner"><div><span class="eyebrow">OWNER CONTROL / 站长专用</span><h2>你的战绩室，<em>你来掌管。</em></h2><p>管理朋友账号，掌握站点收录情况。</p></div><button class="btn btn-lime" data-admin-refresh>刷新概况 ↻</button></div><div class="admin-metrics">${[['网站账号',overview.users,'人'],['近 7 日登录',overview.active_seven_days,'人'],['已收录对局',overview.matches,'场'],['数据库体积',bytes(overview.database_bytes),'']].map(([a,b,c])=>`<article><span>${a}</span><strong class="num">${typeof b==='number'?number(b):b}<small>${c}</small></strong></article>`).join('')}</div>${notice?`<p class="admin-result" role="status">${esc(notice)}</p>`:''}<section class="panel admin-panel"><div class="admin-tabs" role="tablist" aria-label="后台模块">${[['users','用户管理'],['database','数据库'],['actions','操作记录'],['feedback','反馈与建议']].map(([key,label])=>`<button role="tab" aria-selected="${tab===key}" class="${tab===key?'active':''}" data-admin-tab="${key}">${label}</button>`).join('')}<span>${number(overview.pending)} 个账号待设置</span></div><div class="admin-tab-content" role="tabpanel">${tab==='users'?userTable():tab==='database'?database():tab==='feedback'?'<div id="adminFeedback"></div>':actions()}</div></section><p class="admin-updated">更新于 ${date(overview.as_of)}</p>`;if(tab==='feedback')feedback?.mountAdmin(root.querySelector('#adminFeedback'));}
  function mount(el){invalidate();root=el;page=1;search='';tab='users';load();}
  function refresh(){if(root?.isConnected)load();}
  document.addEventListener('submit',e=>{if(e.target.id==='adminSearchForm'){e.preventDefault();search=root.querySelector('#adminSearch').value.trim();page=1;load();}});
  document.addEventListener('click',e=>{
   if(e.target.closest('[data-admin-reset-close]')&&!busy){close();return;}
   if(!root?.contains(e.target)||!getUser()?.is_admin)return;
   const t=e.target.closest('[data-admin-tab]');if(t){tab=t.dataset.adminTab;render();}
   if(e.target.closest('[data-admin-refresh]'))load();if(e.target.closest('[data-admin-create]'))onProvision();
   const p=e.target.closest('[data-admin-page]');if(p&&!p.disabled){page=Number(p.dataset.adminPage);load();}
   const reset=e.target.closest('[data-admin-reset]');if(reset){const u=users?.items.find(x=>x.id===reset.dataset.adminReset);if(!u||u.is_admin)return;close();target=u;document.querySelector('#adminResetTarget').textContent=u.username;dialog.showModal();pass.focus();}
  });
  dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});dialog.addEventListener('close',()=>{form.reset();target=null;});
  form.addEventListener('submit',async e=>{
   e.preventDefault();if(busy||!target)return;error.textContent='';if(!pass.value){error.textContent='请输入你的站长密码。';return;}
   const selected=target,v=version,s=isCurrent(),body={username:selected.username,current_password:pass.value};lock(true);
   try{const d=await request('admin/users/'+encodeURIComponent(selected.id)+'/reset-password',{method:'POST',body});if(!current(v,s))return;if(d?.reset!==true||d?.username!==selected.username)throw new Error('无法确认重置结果，请刷新后核对。');notice=`已重置 ${selected.username}，初始密码与账号名相同；对方下次登录必须修改密码，原数据保留。`;close();await load();}
   catch(e){if(current(v,s))error.textContent=e.code==='current password is incorrect'?'你的站长密码不正确，请重新输入。':e.status===0||e.status>=500?'暂时无法确认重置结果，请关闭窗口后刷新操作记录再核对。':e.message;}
   finally{body.current_password='';pass.value='';if(v===version&&s===isCurrent())lock(false);}
  });
  return {shell,mount,invalidate,refresh};
 }};
})();

;
/* /ui/member-center.js */
/* Website identity is separate from the currently selected League account. */
(() => {
 'use strict';
 const esc=GameUI.esc;
 const name=u=>u?.nickname||('玩家·'+String(u?.id||'NEW').slice(-4));
 const avatar=u=>`<span class="member-avatar"><b aria-hidden="true">${esc([...name(u)][0])}</b>${/^[a-f0-9]{64}$/.test(u?.avatar_version||'')?`<img class="member-avatar-image" src="/api/v2/members/${encodeURIComponent(u.id)}/avatar?v=${u.avatar_version}" alt="${esc(name(u))}的头像">`:''}</span>`;
 document.addEventListener('error',e=>{if(e.target.classList?.contains('member-avatar-image'))e.target.remove()},true);
 window.MemberUI=Object.freeze({name,avatar});
 window.MemberCenter={create({api,getUser,legacySettings,sessionGeneration,onSaved,onLogoutAll,onLogin,toast}){
  let generation=0,tab='profile',target=null,avatarData=null,clearAvatar=false;
  const shell=()=>'<section id="memberCenter" class="member-center"></section>';
  function invalidate(){generation++;target=null;avatarData=null;clearAvatar=false;}
  function mount(el,selectedTab){if(['profile','games','security'].includes(selectedTab))tab=selectedTab;target=el;render();}
  function render(){
   const el=target,u=getUser();if(!el?.isConnected)return;
   const token=++generation,session=sessionGeneration(),current=()=>token===generation&&session===sessionGeneration()&&el.isConnected;
   avatarData=null;clearAvatar=false;
   if(!u){el.innerHTML='<div class="member-empty"><span class="num">PLAYER / ?</span><h2>登录，认领你的名片。</h2><button class="btn btn-lime" data-member-login>账号登录 ↗</button></div>';el.querySelector('button').onclick=onLogin;return;}
   el.innerHTML=`<div class="member-cover"><div class="member-cover-identity">${avatar(u)}<div><span class="eyebrow">YOUR PLAYER CARD / 本站身份</span><h2>${esc(name(u))}</h2><span class="member-sticker">${u.is_admin?'OWNER / 站长':'FRIENDS ONLY / 好友成员'}</span></div></div><span class="member-cover-mark num" aria-hidden="true">P1<span>↗</span></span></div><nav class="member-tabs" aria-label="个人中心分类">${[['profile','01','个人名片'],['games','02','游戏账号'],['security','03','账号安全']].map(([id,no,label])=>`<button data-member-tab="${id}" class="${id===tab?'active':''}" aria-pressed="${id===tab}"><span class="num">${no}</span>${label}</button>`).join('')}</nav><div id="memberCenterBody"></div><nav class="support-center-links"><a class="text-link" href="#/about" data-view="about">系统介绍 ↗</a><a class="text-link" href="#/feedback" data-view="feedback">提 BUG / 反馈建议 ↗</a></nav>`;
   const body=el.querySelector('#memberCenterBody');
   el.querySelectorAll('[data-member-tab]').forEach(b=>b.onclick=()=>{tab=b.dataset.memberTab;render()});
   if(tab==='games'){
    body.innerHTML=legacySettings();body.querySelector('.sec-security-panel')?.remove();body.querySelector('.sec-context')?.remove();return;
   }
   if(tab==='security'){
    body.innerHTML=`<div class="member-security"><section class="member-security-head"><span class="eyebrow">KEEP YOUR ACCOUNT YOURS</span><h3>你的账号，<br>你说了算。</h3><div class="member-shield" aria-hidden="true">◆</div></section><div class="member-security-list"><article><div><span class="member-mini">01 / 登录身份</span><h3>${esc(u.username||'本站账号')}</h3><p>登录账号用于登录，昵称可在个人名片中修改。</p></div><span class="member-sticker">${u.is_admin?'站长':'成员'}</span></article><article><div><span class="member-mini">02 / 登录密码</span><h3>修改密码</h3><p>设置新密码后，所有设备都需要重新登录。${u.email_verified?'忘记密码时可用此前验证的邮箱找回。':u.is_admin?'':'忘记密码时请联系站长重置。'}</p></div><button class="btn" data-account-tool="password">修改密码 ↗</button></article><article><div><span class="member-mini">03 / 恢复邮箱</span><h3>${u.email_verified?'邮箱已验证':'未绑定邮箱'}</h3><p>${u.email_verified?'可用邮箱验证码找回密码，也可更换绑定邮箱。':'老用户自愿绑定，不影响已有账号和战绩。'}</p></div><button class="btn" data-bind-email>${u.email_verified?'更换邮箱':'绑定邮箱'} ↗</button></article><article><div><span class="member-mini">04 / 登录设备</span><h3>退出所有设备</h3><p>包括当前设备。保存的战绩和个人资料会保留。</p></div><button class="btn member-danger" data-member-revoke>退出全部 →</button></article>${u.is_admin?'<article><div><span class="member-mini">OWNER / 管理入口</span><h3>站长后台</h3></div><button class="btn btn-lime" data-view="admin">管理用户 ↗</button></article>':''}<div class="member-result" role="status"></div><button class="text-link" data-action="logout">仅退出当前设备 →</button></div></div>`;
    const button=body.querySelector('[data-member-revoke]');
    button.onclick=async()=>{
     if(button.dataset.confirm!=='yes'){button.dataset.confirm='yes';button.textContent='确认退出所有设备';return;}
     button.disabled=true;const status=body.querySelector('.member-result');status.textContent='正在退出…';
     try{const r=await api('auth/logout-all',{method:'POST',body:{}});if(!current())return;if(!r.logged_out||!r.all_devices)throw Error('无法确认退出结果，请重新登录查看。');onLogoutAll();}
     catch(e){if(current()){button.disabled=false;status.textContent=e.message;}}
    };return;
   }
   body.innerHTML=`<form class="member-profile-form"><section class="member-avatar-editor"><span class="member-mini">AVATAR / 你的招牌</span><div class="member-avatar-preview">${avatar(u)}</div><label class="btn btn-dark member-upload">选择头像 ↗<input type="file" accept="image/png,image/jpeg,image/webp" aria-label="选择头像图片"></label><button class="text-link" type="button" data-clear-avatar>使用默认头像</button><p>选择一张图片，自动裁成方形。<br>支持 PNG、JPG、WebP，最大 5 MB。</p></section><section class="member-profile-fields"><span class="member-mini">01 / SHOW YOUR NAME</span><h3>让大家一眼<br>认出你<span>！</span></h3><label class="form-field">本站昵称<input name="nickname" value="${esc(name(u))}" minlength="2" maxlength="48" required autocomplete="nickname" placeholder="2–24 个字，取个响亮的名字"></label><p class="member-field-note">显示在个人名片和网站右上角。</p><div class="member-result" role="status"></div><div class="member-save-row"><button class="btn btn-lime" type="submit">保存我的名片 ↗</button><button class="text-link" type="button" data-view="rankings">查看排行榜 →</button></div></section></form>`;
   const form=body.querySelector('form'),file=form.querySelector('input[type=file]'),preview=form.querySelector('.member-avatar-preview'),status=form.querySelector('.member-result'),submit=form.querySelector('[type=submit]');
   let processing=false,imageGeneration=0;
   form.querySelector('[data-clear-avatar]').onclick=()=>{imageGeneration++;processing=false;submit.disabled=false;avatarData=null;clearAvatar=true;file.value='';preview.innerHTML=avatar({...u,avatar_version:''});status.textContent='保存后将使用默认头像。';};
   file.onchange=async()=>{
    const f=file.files[0];if(!f)return;const version=++imageGeneration;
    if(f.size>5*1024*1024||!['image/png','image/jpeg','image/webp'].includes(f.type)){processing=false;submit.disabled=false;status.textContent='请选择 5 MB 以内的 PNG、JPG 或 WebP 图片。';file.value='';return;}
    processing=true;submit.disabled=true;status.textContent='正在准备头像…';
    let bitmap;
    try{
     bitmap=await createImageBitmap(f);if(!current()||version!==imageGeneration)return;
     const canvas=document.createElement('canvas'),size=Math.min(bitmap.width,bitmap.height),ctx=canvas.getContext('2d');
     const draw=n=>{canvas.width=canvas.height=n;ctx.drawImage(bitmap,(bitmap.width-size)/2,(bitmap.height-size)/2,size,size,0,0,n,n);return canvas.toDataURL('image/png');};
     let data=draw(192);if(data.length>170000)data=draw(128);
     avatarData=data.split(',')[1];clearAvatar=false;
     preview.innerHTML=`<span class="member-avatar"><img src="${data}" alt="待保存的头像"></span>`;status.textContent='头像准备好了，保存后生效。';
    }catch{if(current())status.textContent='这张图片无法读取，请换一张。';}
    finally{bitmap?.close();if(current()&&version===imageGeneration){processing=false;submit.disabled=false;}}
   };
   form.onsubmit=async e=>{
    e.preventDefault();if(processing)return;
    const nickname=form.elements.nickname.value.trim();if([...nickname].length<2||[...nickname].length>24||/[\p{Cc}\p{Cf}]/u.test(nickname)){status.textContent='昵称需要 2–24 个字，不能包含控制字符。';return;}
    const payload={nickname};if(avatarData)payload.avatar_png=avatarData;else if(clearAvatar)payload.clear_avatar=true;
    submit.disabled=true;file.disabled=true;status.textContent='正在保存…';
    try{
     const r=await api('members/me',{method:'POST',body:payload});if(!current())return;
     if(!r.user?.id||r.user.id!==u.id)throw Error('无法确认保存结果，请刷新后查看。');
     onSaved(r.user);toast('个人名片已保存。');
    }catch(e){if(current()){status.textContent=e.message;submit.disabled=false;file.disabled=false;}}
    finally{payload.avatar_png='';}
   };
  }
  return {shell,mount,invalidate,render,selectTab(next){if(['profile','games','security'].includes(next)&&tab!==next){tab=next;render();}},refreshGames(){if(tab==='games')render();}};
 }};
})();

;
/* /ui/member-ranks.js */
(() => {
  'use strict';
  const esc = GameUI.esc;
  const fmt = (value, decimals = 0) => typeof value === 'number' ? GameUI.fmt(value, decimals) : '—';
  const averageFormat = new Intl.NumberFormat('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  const groups = {
    games: {label:'场数榜', symbol:'↗', metrics:['games']},
    damage: {label:'伤害榜', symbol:'ϟ', metrics:['damage_total','damage_avg']},
    taken: {label:'承伤榜', symbol:'◆', metrics:['taken_total','taken_avg']},
    highlights: {label:'趣味榜', symbol:'★', metrics:['assists_peak','longest_game','champion_pool']},
    skins: {label:'皮肤榜', symbol:'✦', metrics:['skin_count','skin_value']}
  };
  const metrics = {
    games:         {title:'出战场数', unit:'场'},
    damage_total:  {title:'累计伤害', unit:'伤害'},
    damage_avg:    {title:'场均伤害', unit:'伤害', average:true},
    taken_total:   {title:'累计承伤', unit:'承伤'},
    taken_avg:     {title:'场均承伤', unit:'承伤', average:true},
    assists_peak:  {title:'助攻之王', measure:'单局最高助攻', unit:'助攻'},
    longest_game:  {title:'最长鏖战', measure:'单局最长时长', unit:'分:秒'},
    champion_pool: {title:'英雄万花筒', measure:'使用过的不同英雄', unit:'位英雄'},
    skin_count:    {title:'皮肤数量榜', measure:'已拥有皮肤', unit:'款'},
    skin_value:    {title:'皮肤价值榜', measure:'本站藏品分', unit:'分'}
  };

  function gameName(account) {
    const tag = account.tag_line ? '#' + account.tag_line : '';
    return (account.game_name || '游戏名待同步') + tag;
  }

  function score(value, metric) {
    if (metric === 'longest_game' && Number.isFinite(value)) {
      return Math.floor(value / 60) + ':' + String(Math.floor(value % 60)).padStart(2, '0');
    }
    if (metrics[metric].average) {
      if (!Number.isFinite(value)) return '—';
      const [whole, fraction] = averageFormat.format(value).split('.');
      return `<span class="rank-amount">${whole}<span class="rank-fraction">.${fraction}</span></span>`;
    }
    return fmt(value);
  }

  function myStanding(accounts, minimum, collectionBoard) {
    if (!accounts.length) {
      return '<div class="rank-own-card"><span>我的游戏账号</span><strong>尚未绑定</strong></div>';
    }
    function standing(account) {
      if (account.rank > 0) return '第 ' + fmt(account.rank) + ' 名';
      if (collectionBoard) {
        if (!account.collection) return '尚未同步藏品';
        if (account.collection.skin_count === 0 && account.collection.unknown_count > 0) return '藏品待识别';
        return '暂未上榜';
      }
      const missing = Math.max(0, minimum - account.samples);
      return missing ? '还差 ' + fmt(missing) + ' 场有效记录' : '暂未上榜';
    }
    const list = accounts.map(account => {
      const at=collectionBoard && account.collection?.observed_at;
      const observed=Date.parse(at);
      const lastSync=at && Number.isFinite(observed) ? `<br><small>最近采集 <time datetime="${esc(at)}">${esc(snapshotTime.format(observed))}</time></small>` : '';
      return `<li><span>${esc(gameName(account))} <small>${esc(account.platform_id)}</small>${lastSync}</span><b>${standing(account)}</b></li>`;
    }).join('');
    if (accounts.length > 1) {
      return `<details class="rank-own-card"><summary>我的游戏账号 <strong>${fmt(accounts.length)}</strong><span aria-hidden="true"> ▾</span></summary><ul>${list}</ul></details>`;
    }
    return `<div class="rank-own-card"><span>我的游戏账号</span><ul>${list}</ul></div>`;
  }

  function scoreRules(board) {
    const tiers=board.score_tiers.map(t=>`<li><span>${esc(t.label)}</span><b>${fmt(t.points)} 分</b></li>`).join('');
    const bonus=board.score_limited_bonus>0?`<p>带指定国服限定徽章的皮肤，每款额外加 ${fmt(board.score_limited_bonus)} 分，计一次。</p>`:'';
    const source=board.price_basis ? `<p>商城参考价取自${esc(board.price_basis)}${board.price_as_of?'（'+esc(String(board.price_as_of).slice(0,10))+'）':''}。</p>` : '';
    return `<details class="rank-score-rules"><summary>藏品分怎么算？</summary><p>${esc(board.score_basis)}</p><ul>${tiers}</ul>${bonus}${source}</details>`;
  }

  const snapshotDate = new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'numeric',day:'numeric'});
  const snapshotTime = new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  function rankRow(row, metric, priceUnit) {
    let subtitle = fmt(row.wins)+' 胜 / '+fmt(row.games)+' 场';
    let detail = fmt(row.samples)+'<small> 场</small>';
    if (metric === 'skin_count' || metric === 'skin_value') {
      const collection = row.collection;
      const unknown = collection.unknown_count > 0 ? ' · '+fmt(collection.unknown_count)+' 项待识别' : '';
      subtitle = metric === 'skin_value' ? fmt(collection.skin_count)+' 款永久皮肤' : '永久皮肤';
      subtitle += unknown;
      if (metric === 'skin_value' && collection.skin_count > 0) {
        subtitle += collection.priced_count > 0 && Number.isFinite(collection.market_value)
          ? `<br>商城参考 ${fmt(collection.market_value,2)} ${esc(priceUnit)} · ${fmt(collection.priced_count)} / ${fmt(collection.skin_count)} 款有标价`
          : '<br>暂无商城参考价';
      }
      const observed = Date.parse(collection.observed_at);
      detail = Number.isFinite(observed) ? '<small>'+esc(snapshotDate.format(observed))+'</small>' : '—';
    }
    return `<article class="member-rank-row${row.is_self?' is-me':''}${row.rank===1?' is-first':''}">
      <div class="rank-number num" aria-label="第 ${row.rank} 名"><span aria-hidden="true">${row.rank===1?'★':''}</span>${String(row.rank).padStart(2,'0')}</div>
      <div class="rank-player"><div><strong title="${esc(gameName(row))}">${esc(gameName(row))}</strong><small><b class="rank-platform">${esc(row.platform_id||'区服待同步')}</b>${row.is_self?'<b class="rank-you">我的账号</b>':''}${subtitle}</small></div></div>
      <div class="rank-value num">${score(row.value,metric)}<small>${esc(metrics[metric].unit)}</small></div>
      <div class="rank-samples num">${detail}</div>
    </article>`;
  }

  window.MemberRanks = {create({api,getUser,sessionGeneration,onLogin}) {
    let generation = 0, group = 'games', metric = 'games', period = 'all', patch = '', page = 1;
    const shell = () => '<section id="memberRanks" class="member-ranks"></section>';
    function invalidate() { generation++; }

    async function mount(el) {
      const token = ++generation, session = sessionGeneration();
      const current = () => token===generation && session===sessionGeneration() && el.isConnected;
      if (!getUser()) {
        el.setAttribute('aria-busy','false');
        el.innerHTML='<div class="member-empty"><h2>登录查看排行榜</h2><p>和朋友的游戏账号比一比场数、伤害和单局纪录。</p><button class="btn btn-lime">账号登录 ↗</button></div>';
        el.querySelector('button').onclick=onLogin;
        return;
      }
      const g=groups[group], m=metrics[metric], collectionBoard=group==='skins';
      el.className='member-ranks';
      el.dataset.rankMetric=metric;
      el.setAttribute('aria-busy','true');
      el.innerHTML=`<nav class="member-rank-categories" aria-label="排行榜类型">${Object.entries(groups).map(([key,v])=>`<button data-rank-category="${key}" class="${key===group?'active':''}" aria-pressed="${key===group}"><span>${v.label}</span><strong aria-hidden="true">${v.symbol}</strong></button>`).join('')}</nav>
        <div class="member-rank-content"><div class="member-rank-summary"></div>
        <div class="member-rank-controls"><div class="rank-kinds"${g.metrics.length===1?' hidden':''} role="group" aria-label="排名指标">${g.metrics.map(key => `<button data-rank-kind="${key}" class="${metric===key?'active':''}" aria-pressed="${key===metric}">${metrics[key].title}</button>`).join('')}</div>
        ${collectionBoard?'':`<label>时间范围<select data-rank-period><option value="all"${period==='all'?' selected':''}>全部时间</option><option value="30d"${period==='30d'?' selected':''}>近 30 天</option></select></label>
        <label>游戏版本<select data-rank-patch><option value="">全部版本</option></select></label>`}<button class="text-link" data-rank-refresh>刷新 ↻</button></div>
        <div class="rank-results" role="status"><p class="rank-loading">正在读取排行榜…</p></div></div>`;
      el.querySelectorAll('[data-rank-category]').forEach(b=>b.onclick=()=>{
        if (group===b.dataset.rankCategory) return;
        group=b.dataset.rankCategory; metric=groups[group].metrics[0]; page=1; mount(el);
      });
      el.querySelectorAll('[data-rank-kind]').forEach(b=>b.onclick=()=>{metric=b.dataset.rankKind;page=1;mount(el)});
      if (!collectionBoard) {
        el.querySelector('[data-rank-period]').onchange=e=>{period=e.target.value;page=1;mount(el)};
        el.querySelector('[data-rank-patch]').onchange=e=>{patch=e.target.value;page=1;mount(el)};
      }
      el.querySelector('[data-rank-refresh]').onclick=()=>mount(el);
      const body=el.querySelector('.rank-results');
      try {
        const q=new URLSearchParams({metric,period:collectionBoard?'all':period,page:String(page)});
        if (patch && !collectionBoard) q.set('patch',patch);
        const r=await api('member-rankings?'+q);
        if (!current()) return;
        if (!Array.isArray(r.items)||!Array.isArray(r.patches)||!Array.isArray(r.my_accounts)||r.metric!==metric) {
          throw Error('排行榜数据尚未就绪，请刷新重试。');
        }
        const pages=Math.max(1,Math.ceil(r.total/r.page_size));
        if (page>pages) { page=pages; await mount(el); return; }
        if (!collectionBoard) {
          const choices=el.querySelector('[data-rank-patch]'), patches=[...new Set([...r.patches,...(patch?[patch]:[])])];
          choices.innerHTML='<option value="">全部版本</option>'+patches.map(p=>`<option value="${esc(p)}"${p===patch?' selected':''}>${esc(window.PatchLabels?.name(p)||p)}</option>`).join('');
        }
        const measure=m.measure||m.title;
        const scope=collectionBoard?'最近一次藏品同步':(period==='30d'?'近 30 天':'全部时间')+(patch?' · '+esc(window.PatchLabels?.name(patch)||patch):'')+(r.minimum_games>1?' · 至少 '+fmt(r.minimum_games)+' 场有效记录':'');
        if (metric==='skin_value' && (!r.score_basis || !Array.isArray(r.score_tiers) || !r.score_tiers.length)) throw Error('皮肤评分资料尚未就绪，请稍后刷新。');
        const basis=metric==='skin_value'?'<p>按永久皮肤的品质累计本站藏品分</p>':'';
        let emptyTitle=r.participants?'本榜暂无达标账号':'当前范围还没有海斗战绩';
        let emptyText=r.participants?'可以切换榜单或扩大时间范围。':'同步战绩，或切换版本和时间范围。';
        if (collectionBoard) {
          emptyTitle=r.participants?'暂无可排名的藏品':'还没有游戏账号同步藏品';
          emptyText=r.participants?'已同步的藏品类别尚待识别。':'在 LOL 客户端登录后同步藏品，即可按游戏账号上榜。';
        }
        const emptyAction=`<button class="btn btn-lime" data-action="sync">${collectionBoard?'同步藏品':'同步战绩'} ↗</button>`;
        el.querySelector('.member-rank-summary').innerHTML=`<span class="rank-splash" aria-hidden="true"></span><div class="rank-metric"><h2>${m.title}</h2><p><b>${fmt(r.total)} 个游戏账号上榜</b> · ${scope}</p>${basis}</div>${myStanding(r.my_accounts,r.minimum_games,collectionBoard)}`;
        body.innerHTML=`${metric==='skin_value'?scoreRules(r):''}${r.items.length?`<div class="member-rank-list"><header><span>名次</span><span>游戏账号 / 区服</span><span>${measure}${m.average?' <span title="由高到低" aria-label="由高到低">↓</span>':''}</span><span>${collectionBoard?'藏品更新':'有效场数'}</span></header>${r.items.map(row=>rankRow(row,metric,r.price_unit)).join('')}</div>`:
          `<div class="rank-empty-callout"><h3>${emptyTitle}</h3><p>${emptyText}</p>${emptyAction}</div>`}
          <div class="member-rank-bottom"><span>每个绑定游戏账号独立排名 · 同分并列</span><div><button class="btn" data-rank-prev${page<=1?' disabled':''} aria-label="上一页">←</button><span class="num">${page} / ${pages}</span><button class="btn" data-rank-next${page>=pages?' disabled':''} aria-label="下一页">→</button></div></div>`;
        body.querySelector('[data-rank-prev]').onclick=()=>{page--;mount(el)};
        body.querySelector('[data-rank-next]').onclick=()=>{page++;mount(el)};
      } catch(e) {
        if (!current()) return;
        body.innerHTML=`<div class="member-empty"><h3>排行榜暂时无法读取</h3><p>${esc(e.message)}</p><button class="btn btn-lime" data-rank-retry>重新读取 →</button></div>`;
        body.querySelector('[data-rank-retry]').onclick=()=>mount(el);
      } finally {
        if (current()) el.setAttribute('aria-busy','false');
      }
    }
    return {shell,mount,invalidate};
  }};
})();

;
/* /ui/site-support.js */
(() => {
 'use strict';
 const esc=GameUI.esc,repo='https://github.com/1258224776/lol-match-journal',issue=repo+'/issues/new?template=bug_report.yml';
 const categories={augment:'海克斯强化',item:'装备与合成',champion:'英雄与皮肤',map:'地图与城邦',patch:'版本公告',experience:'界面与使用体验',feature:'功能建议',other:'其他'};
 const mailStates={pending:'邮件排队中',sending:'邮件发送中',sent:'邮件已提交',failed:'邮件待重试'};
 const link=(url,text,cls='btn btn-dark')=>`<a class="${cls}" href="${url}" target="_blank" rel="noopener noreferrer">${text} ↗</a>`;
 const date=v=>new Date(v).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
 function about(){return `<section class="support-about"><div class="support-hero"><div><span class="eyebrow">MADE FOR FRIENDS / 海斗数据</span><h2>打得尽兴。<br>记得<span>漂亮。</span></h2><p>把一起打过的海斗，变成随时能翻的战绩册。</p><div class="support-actions">${link(repo,'去 GitHub 点个 Star ☆','btn btn-lime')}<a class="text-link" href="#/feedback">一起把它变好 →</a></div></div><div class="support-hero-art" aria-hidden="true"><b class="num">H×</b><span>PLAY. SYNC.<br>REPEAT.</span><i>FRIENDS<br>ONLY!</i></div></div><div class="support-features">${[['01','你的战绩，有迹可循。','完整结算、英雄场数、伙伴记录与个人能力图。'],['02','资料有版本，选择有依据。','海克斯胜率、装备合成、英雄图鉴与版本公告。'],['03','朋友的高光，一起上榜。','场数、伤害和承伤排行，以及自己的昵称与头像。']].map(([n,t,p])=>`<article><span class="num">${n}/</span><h3>${t}</h3><p>${p}</p></article>`).join('')}</div><section class="support-start"><div><span class="eyebrow">THREE STEPS / 开始使用</span><h2>打完了？<br>把战绩带回来。</h2></div><ol><li><b class="num">01</b><div><h3>登录 LOL 客户端</h3><p>在 Windows 登录目标游戏账号，停留在大厅。</p></div></li><li><b class="num">02</b><div><h3>安装同步器，点「同步战绩」</h3><p>允许浏览器打开同步器，首次使用确认游戏账号绑定。</p></div></li><li><b class="num">03</b><div><h3>补齐新对局，随时复盘</h3><p>同步完成后程序退出。下次打完，再点一次即可。</p></div></li></ol></section><div class="support-project"><div><span class="eyebrow">BUILT IN THE OPEN</span><h2>你的一个 Star，<br>也是继续迭代的动力。</h2><p>代码、更新和程序问题都在 GitHub。发现资料写错了，就在站内告诉我。</p></div><div class="support-actions">${link(repo,'项目主页 / Star ☆','btn btn-lime')}${link(issue,'提交程序 BUG')}<a class="btn" href="#/feedback">纠错与建议 →</a></div></div></section>`;}
 window.SiteSupport={repo,issue,create({api,getUser,sessionGeneration,onLogin}){
  let generation=0,root=null,kind='',context='',page=1,status='all',admin=false,busy=false,draft=null,retryKey='',retryBody='';
  let quickDialog=null,quickOpener=null,quickMode='bug',quickDraft=null,quickBusy=false,quickRetryKey='',quickRetryBody='',quickPage=1,quickGen=0;
  const quickModes={
   bug:{label:'程序 BUG',sub:'报错 / 卡顿 / 同步异常',titlePh:'例如：点某个英雄战绩没反应，或页面显示错位',bodyPh:'写下你在哪一步遇到异常、实际看到了什么，方便我快速定位修复。',submit:'提交 BUG 报告 ↗'},
   correction:{label:'数据纠错',sub:'装备 / 海克斯 / 统计有误',titlePh:'例如：某海克斯效果描述或装备归属有误',bodyPh:'现在显示什么、你核对后正确的应该是什么？',submit:'提交数据纠错 ↗'},
   suggestion:{label:'功能建议',sub:'想要的新功能 / 体验优化',titlePh:'例如：希望增加某个筛选或快捷入口',bodyPh:'现在哪里不顺手，或者希望加上什么功能？',submit:'发送优化建议 ↗'}
  };
  function parseRoute(hash){
   const [view,tab]=String(hash||'').replace(/^#\/?/,'').split('?')[0].split('/');
   if(!/^(dashboard|leaderboard|guides|library|skins|rankings|settings|champions|about|feedback)$/.test(view))return {loc:'#/dashboard',view:'dashboard',tab:''};
   let loc='#/'+view;
   if(/^[a-z0-9_-]{1,40}$/i.test(tab||''))loc+='?tab='+encodeURIComponent(tab);
   return {loc,view,tab:tab||''};
  }
  function inferCategory(view,tab,mode){
   if(mode==='bug')return 'experience';
   if(mode==='suggestion')return 'feature';
   if(view==='skins'||view==='champions')return 'champion';
   if(view==='leaderboard')return 'augment';
   if(view==='guides')return tab==='rules'?'map':'augment';
   if(view==='library')return tab==='items'?'item':tab==='notices'?'patch':'champion';
   return 'experience';
  }
  function envTag(){return (innerWidth<768?'手机端 ':'桌面端 ')+innerWidth+'×'+innerHeight;}
  function closeQuick(){
   if(quickDialog?.open)quickDialog.close();
   quickGen++;quickBusy=false;quickRetryKey='';quickRetryBody='';
  }
  function ensureQuickDialog(){
   if(quickDialog&&quickDialog.isConnected)return quickDialog;
   const d=document.createElement('dialog');
   d.id='quickFeedbackDialog';
   d.className='feedback-dialog quick-feedback-dialog';
   d.setAttribute('aria-labelledby','quickFeedbackTitle');
   document.body.appendChild(d);
   d.addEventListener('click',e=>{const r=d.getBoundingClientRect();if(e.target===d&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))d.close();});
   d.addEventListener('close',()=>{if(quickOpener?.isConnected)quickOpener.focus({preventScroll:true});});
   quickDialog=d;
   return d;
  }
  function renderQuick(routeInfo){
   const d=ensureQuickDialog(),gen=++quickGen,sess=sessionGeneration(),current=()=>quickGen===gen&&sess===sessionGeneration()&&d.isConnected;
   const modeCfg=quickModes[quickMode]||quickModes.bug;
   const v=quickDraft||{};
   const cat=v.category||inferCategory(routeInfo.view,routeInfo.tab,quickMode);
   const loc=v.location??routeInfo.loc;
   const user=getUser();
   const modeButtons=Object.entries(quickModes).map(([m,c])=>`<button type="button" class="qf-mode-btn${quickMode===m?' is-active':''}" data-qf-mode="${m}" aria-pressed="${quickMode===m}"><strong>${c.label}</strong><small>${c.sub}</small></button>`).join('');
   const writeBody=user?`<form id="quickFeedbackForm" class="feedback-form"><div class="qf-mode-row" role="group" aria-label="反馈类型">${modeButtons}</div><div class="qf-context-strip"><div><span>当前位置</span> <code>${esc(loc)}</code></div><span>自动附带：${esc(envTag())}</span></div><div class="feedback-field-grid"><label class="form-field feedback-wide">涉及模块<select name="category">${Object.entries(categories).map(([k,n])=>`<option value="${k}"${cat===k?' selected':''}>${n}</option>`).join('')}</select></label><label class="form-field feedback-wide">一句话概括<input name="title" minlength="4" maxlength="92" value="${esc(v.title||'')}" placeholder="${esc(modeCfg.titlePh)}" required></label><label class="form-field feedback-wide">具体说明<textarea name="body" minlength="10" maxlength="3900" rows="4" required placeholder="${esc(modeCfg.bodyPh)}">${esc(v.body||'')}</textarea></label><details class="qf-optional"${v.patch||v.entry?' open':''}><summary>补充信息（版本号 / 条目名，选填）</summary><div class="qf-optional-grid"><label class="form-field">游戏版本<input name="patch" maxlength="24" value="${esc(v.patch||'')}" placeholder="例如 26.23"></label><label class="form-field">涉及条目<input name="entry" maxlength="100" value="${esc(v.entry||'')}" placeholder="英雄 / 装备 / 海克斯名"></label></div></details></div><input type="hidden" name="location" value="${esc(loc)}"><div class="feedback-result" role="status" aria-live="polite"></div><div class="qf-footer"><button class="btn btn-lime" type="submit">${esc(modeCfg.submit)}</button><a class="qf-gh-link" href="${issue}" target="_blank" rel="noopener noreferrer">开发者？去 GitHub 提 Issue ↗</a></div></form>`:`<section class="feedback-login"><span class="num">PLAYER PASS / 快速反馈</span><h2>登录后，10 秒站内直提 BUG</h2><p>无需 GitHub 账号，提交后会生成编号并立即邮件通知站长，也能随时查看处理进度。</p><div class="feedback-login-actions"><button class="btn btn-lime" type="button" data-qf-login>登录并提交反馈 ↗</button><a class="qf-gh-link" href="${issue}" target="_blank" rel="noopener noreferrer">或直接去 GitHub 提 Issue ↗</a></div></section>`;
   d.innerHTML=`<header class="feedback-dialog-heading"><div><span class="eyebrow">BUG REPORT &amp; IDEAS / 快速反馈</span><h2 id="quickFeedbackTitle">遇到问题？直接告诉我</h2></div><button type="button" class="close-button" data-qf-close aria-label="关闭快速反馈">×</button></header><nav class="feedback-dialog-tabs" aria-label="反馈标签"><button type="button" class="active" data-qf-tab="write" aria-pressed="true" aria-controls="qfWrite">快速提交</button><button type="button" data-qf-tab="history" aria-pressed="false" aria-controls="qfHistory">我的反馈</button></nav><div id="qfWrite">${writeBody}</div><section id="qfHistory" class="feedback-history" hidden><header><span class="eyebrow">YOUR REPORTS</span><h2>我的反馈</h2><button type="button" class="text-link" data-qf-refresh>刷新 ↻</button></header><div class="feedback-records" aria-live="polite"></div></section>`;
   d.querySelector('[data-qf-close]')?.addEventListener('click',()=>d.close());
   d.querySelector('[data-qf-login]')?.addEventListener('click',()=>{d.close();onLogin();});
   d.querySelectorAll('[data-qf-tab]').forEach(btn=>btn.addEventListener('click',()=>{
    const writing=btn.dataset.qfTab==='write';
    d.querySelector('#qfWrite').hidden=!writing;d.querySelector('#qfHistory').hidden=writing;
    d.querySelectorAll('[data-qf-tab]').forEach(b=>{const act=b===btn;b.setAttribute('aria-pressed',String(act));b.classList.toggle('active',act);});
    if(!writing)loadQuickHistory();
   }));
   d.querySelectorAll('[data-qf-mode]').forEach(btn=>btn.addEventListener('click',()=>{
    const next=btn.dataset.qfMode;if(!quickModes[next]||next===quickMode)return;
    const f=d.querySelector('#quickFeedbackForm');
    if(f){quickDraft=Object.fromEntries(new FormData(f));delete quickDraft.category;}
    quickMode=next;renderQuick(routeInfo);
   }));
   const list=d.querySelector('#qfHistory .feedback-records');
   let qReadVer=0;
   async function loadQuickHistory(){
    const ver=++qReadVer,live=()=>current()&&ver===qReadVer;
    if(!getUser()){list.innerHTML='<p class="feedback-empty">登录后查看提交记录。</p>';return;}
    list.innerHTML='<p class="feedback-empty">正在读取反馈…</p>';
    try{
     const r=await api('feedback?'+new URLSearchParams({status:'all',page:quickPage}));
     if(!live())return;
     list.innerHTML=(r.items||[]).map(f=>`<article class="feedback-record"><div class="feedback-record-meta"><span class="report-state ${f.status==='resolved'?'resolved':''}">${f.status==='resolved'?'已处理':'待处理'}</span><time>${date(f.created_at)}</time></div><h3>${esc(f.title)}</h3><p>${f.title?.startsWith('[BUG]')?'程序 BUG':f.kind==='suggestion'?'优化建议':'内容纠错'} · ${esc(categories[f.category]||f.category)}${f.entry?' · '+esc(f.entry):''}${f.patch?' · '+esc(f.patch):''}</p><details><summary>查看内容与编号</summary><p class="feedback-body">${esc(f.body)}</p><p class="feedback-context">${esc(f.location||'未指定页面')}</p><code>#${esc(f.id)}</code></details><small>${esc(mailStates[f.notification]||'邮件状态待确认')}</small></article>`).join('')||'<p class="feedback-empty">还没有提交记录。发现异常或有想法，随时在这里告诉我。</p>';
     list.insertAdjacentHTML('beforeend',`<div class="feedback-pagination"><button type="button" class="btn small" data-qf-prev${quickPage<=1?' disabled':''}>←</button><span>${quickPage} / ${Math.max(1,Math.ceil(r.total/r.page_size))}</span><button type="button" class="btn small" data-qf-next${quickPage*r.page_size>=r.total?' disabled':''}>→</button></div>`);
     list.querySelector('[data-qf-prev]').onclick=()=>{quickPage--;loadQuickHistory();};
     list.querySelector('[data-qf-next]').onclick=()=>{quickPage++;loadQuickHistory();};
    }catch(e){if(live())list.innerHTML='<p class="feedback-empty">'+esc(e.message)+'</p>';}
   }
   d.querySelector('[data-qf-refresh]')?.addEventListener('click',loadQuickHistory);
   const form=d.querySelector('#quickFeedbackForm');
   if(!form)return;
   form.addEventListener('input',()=>{quickDraft=Object.fromEntries(new FormData(form));});
   form.onsubmit=async e=>{
    e.preventDefault();if(quickBusy)return;
    const raw=Object.fromEntries(new FormData(form));
    Object.keys(raw).forEach(k=>{raw[k]=String(raw[k]||'').trim();});
    const isBug=quickMode==='bug';
    let title=raw.title;
    if(isBug&&!/^\[BUG\]/i.test(title))title=('[BUG] '+title).slice(0,100);
    let body=raw.body;
    if(isBug&&!body.includes('[环境:'))body=(body+'\n\n[环境: '+envTag()+']').slice(0,4000);
    const payload={kind:quickMode==='suggestion'?'suggestion':'correction',category:raw.category||'experience',patch:raw.patch||'',entry:raw.entry||'',title,body,location:raw.location||routeInfo.loc};
    const keyText=JSON.stringify(payload);
    if(quickRetryBody!==keyText){quickRetryBody=keyText;quickRetryKey=crypto.randomUUID();}
    const result=form.querySelector('.feedback-result');
    quickBusy=true;form.querySelectorAll('input,select,textarea,button').forEach(el=>el.disabled=true);
    result.textContent='正在提交反馈…';
    try{
     const r=await api('feedback',{method:'POST',body:{...payload,request_id:quickRetryKey}});
     if(!current())return;
     if(!r.report?.id)throw Error('无法确认提交结果，请切到「我的反馈」查看。');
     result.textContent='已收到！编号 #'+r.report.id+'，站长将收到邮件提醒。';
     form.reset();quickDraft=null;quickRetryKey='';quickRetryBody='';quickPage=1;
    }catch(err){if(current())result.textContent=err.message;}
    finally{if(current()){quickBusy=false;form.querySelectorAll('input,select,textarea,button').forEach(el=>el.disabled=false);}}
   };
  }
  function openQuick(hash,opener){
   quickOpener=opener||document.activeElement;
   const info=parseRoute(hash||location.hash);
   if(!quickDraft)quickMode='bug';
   const d=ensureQuickDialog();
   renderQuick(info);
   if(!d.open)d.showModal();
  }
  const shell=()=>'<section id="siteSupport" class="site-support"></section>';
  function invalidate(){root?.querySelector('.feedback-dialog')?.close();generation++;root=null;busy=false;draft=null;retryKey='';retryBody='';}
  function capture(hash){const [view,tab]=String(hash||'').replace(/^#\/?/,'').split('?')[0].split('/');if(/^(dashboard|leaderboard|guides|library|skins|rankings|settings|champions)$/.test(view)){context='#/'+view;if(/^[a-z0-9_-]{1,40}$/i.test(tab||''))context+='?tab='+encodeURIComponent(tab);}}
  function mount(el,type){invalidate();root=el;kind=type;admin=false;page=1;status='all';render();}
  function mountAdmin(el){invalidate();root=el;kind='feedback';admin=true;page=1;status='open';render();}
  function formHTML(){const v=draft||{};return `<form id="contentFeedbackForm" class="feedback-form"><header><span class="eyebrow">CONTENT CHECK / 反馈与建议</span><h2>哪里能更好，<br>直接<span>告诉我。</span></h2><p>选「内容纠错」或「优化建议」，写下你的发现和想法。</p></header><div class="feedback-field-grid"><label class="form-field feedback-wide">反馈类型<select name="kind"><option value="correction"${v.kind!=='suggestion'?' selected':''}>内容纠错</option><option value="suggestion"${v.kind==='suggestion'?' selected':''}>优化建议</option></select></label><label class="form-field">涉及模块<select name="category">${Object.entries(categories).map(([k,n])=>`<option value="${k}"${v.category===k?' selected':''}>${n}</option>`).join('')}</select></label><label class="form-field">游戏版本<input name="patch" maxlength="24" value="${esc(v.patch||'')}" placeholder="例如 26.23，可不填"></label><label class="form-field feedback-wide">涉及条目<input name="entry" maxlength="100" value="${esc(v.entry||'')}" placeholder="例如装备或海克斯名称，可不填"></label><label class="form-field feedback-wide">一句话概括<input name="title" minlength="4" maxlength="100" value="${esc(v.title||'')}" placeholder="例如：升级装备归属有误，或希望增加收藏功能" required></label><label class="form-field feedback-wide">详细说明与建议<textarea name="body" minlength="10" maxlength="4000" rows="6" required placeholder="纠错：现在显示什么、正确的应该是什么。建议：哪里不方便、你希望怎样改进。">${esc(v.body||'')}</textarea></label><label class="form-field feedback-wide">发现问题的页面<input name="location" maxlength="500" value="${esc(v.location??context)}" placeholder="#/library?tab=items"></label></div><p class="feedback-form-note">提交后生成反馈编号，并邮件通知站长。</p><div class="feedback-result" role="status"></div><button class="btn btn-lime" type="submit">发送反馈与建议 ↗</button></form>`;}
  function landingHTML(){return `<div class="feedback-routing"><article><span class="feedback-route-no num">01 / BUG</span><h2>程序问题，一起解决。</h2><p>程序异常、内存占用、同步失败，到 GitHub 留下问题。</p>${link(issue,'去 GitHub 提 BUG','btn btn-dark')}</article><article class="is-content"><span class="feedback-route-no num">02 / IDEAS</span><h2>有错误？有想法？</h2><p>资料纠错、功能建议、布局优化，都可以直接告诉我。</p><button class="btn btn-dark" type="button" data-feedback-open aria-haspopup="dialog" aria-controls="feedbackDialog">填写反馈与建议 ↗</button></article></div><section class="feedback-story" aria-label="项目来历与联系"><article><span class="eyebrow">OUR STORY / 从这里开始</span><h2>从朋友的战绩册开始。</h2><p>海斗数据最初是给自己和朋友做的一本战绩册：留下打过的对局，记住一起开黑的人，也把英雄、装备和海克斯资料放到一起，方便随时翻看。</p><p>现在，项目已经开源。我会继续打磨它，也欢迎你在使用时留下发现，让这本战绩册越用越顺手。</p><a class="text-link" href="${repo}" target="_blank" rel="noopener noreferrer">看看项目，点个 Star ☆ ↗</a></article><article><span class="eyebrow">NEXT CHAPTER / 一起往前</span><h2>下一步，听听你的想法。</h2><p>哪里不方便，想加什么功能，或者觉得怎样会更好看，都欢迎提建议。小小的改进，也能让下一次使用更舒服。</p><p>如果你希望这个网站走得更远，想参与开发、交流合作，或有想和我聊的计划，可以直接发邮件给我。</p><a class="feedback-email" href="mailto:1258224776@qq.com">1258224776@qq.com <span aria-hidden="true">↗</span></a></article></section><dialog id="feedbackDialog" class="feedback-dialog" aria-labelledby="feedbackDialogTitle"><header class="feedback-dialog-heading"><div><span class="eyebrow">MAKE IT BETTER / 一起改进</span><h2 id="feedbackDialogTitle">反馈与建议</h2></div><button type="button" class="close-button" data-feedback-close aria-label="关闭反馈窗口">×</button></header><nav class="feedback-dialog-tabs" aria-label="反馈选项"><button type="button" class="active" data-feedback-panel="write" aria-pressed="true" aria-controls="feedbackWrite">填写反馈</button><button type="button" data-feedback-panel="history" aria-pressed="false" aria-controls="feedbackHistory">我的反馈</button></nav><div id="feedbackWrite">${getUser()?formHTML():`<section class="feedback-login"><span class="num">PLAYER / ?</span><h2>登录后，把发现<br>和想法告诉我。</h2><button class="btn btn-lime" data-feedback-login>登录并反馈 ↗</button></section>`}</div><section id="feedbackHistory" class="feedback-history" hidden><header><span class="eyebrow">YOUR REPORTS</span><h2>我的反馈</h2><button class="text-link" data-reports-refresh>刷新 ↻</button></header><div class="feedback-records" aria-live="polite"></div></section></dialog>`;}

  function render(){
   const el=root;if(!el?.isConnected)return;const gen=++generation,session=sessionGeneration(),current=()=>generation===gen&&session===sessionGeneration()&&el.isConnected;
   if(kind==='about'){el.innerHTML=about();return;}
   if(admin&&!getUser()?.is_admin){el.innerHTML='';return;}
   el.innerHTML=admin?'<div class="feedback-admin"><h2>反馈与建议收件箱</h2><p>这里保留站内反馈和邮件通知状态。</p><div class="feedback-status-tabs">'+[['open','待处理'],['resolved','已处理'],['all','全部']].map(([k,n])=>`<button class="btn ${status===k?'btn-dark':''}" data-report-status="${k}">${n}</button>`).join('')+'</div><div class="feedback-records" aria-live="polite"></div></div>':landingHTML();
   const dialog=el.querySelector('.feedback-dialog'),launch=el.querySelector('[data-feedback-open]');
   launch?.addEventListener('click',()=>dialog.showModal());
   el.querySelector('[data-feedback-close]')?.addEventListener('click',()=>dialog.close());
   dialog?.addEventListener('click',e=>{const r=dialog.getBoundingClientRect();if(e.target===dialog&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))dialog.close();});
   el.querySelectorAll('[data-feedback-panel]').forEach(button=>button.addEventListener('click',()=>{
    const writing=button.dataset.feedbackPanel==='write';el.querySelector('#feedbackWrite').hidden=!writing;el.querySelector('#feedbackHistory').hidden=writing;
    el.querySelectorAll('[data-feedback-panel]').forEach(b=>{const active=b===button;b.setAttribute('aria-pressed',String(active));b.classList.toggle('active',active);});
   }));
   el.querySelector('[data-feedback-login]')?.addEventListener('click',()=>{dialog?.close();onLogin();});
   el.querySelectorAll('[data-report-status]').forEach(b=>b.onclick=()=>{status=b.dataset.reportStatus;page=1;render()});
   const list=el.querySelector('.feedback-records');
   let readVersion=0;
   async function load(){
    const reading=++readVersion,live=()=>current()&&reading===readVersion;
    if(!getUser()){list.innerHTML='<p class="feedback-empty">登录后查看提交记录。</p>';return;}
    list.innerHTML='<p class="feedback-empty">正在读取反馈…</p>';
    try{const r=await api((admin?'admin/':'')+'feedback?'+new URLSearchParams({status,page}));if(!live())return;
     list.innerHTML=(r.items||[]).map(f=>`<article class="feedback-record"><div class="feedback-record-meta"><span class="report-state ${f.status==='resolved'?'resolved':''}">${f.status==='resolved'?'已处理':'待处理'}</span><time>${date(f.created_at)}</time></div><h3>${esc(f.title)}</h3><p>${f.kind==='suggestion'?'优化建议':'内容纠错'} · ${esc(categories[f.category]||f.category)}${f.entry?' · '+esc(f.entry):''}${f.patch?' · '+esc(f.patch):''}</p><details><summary>查看内容与编号</summary><p class="feedback-body">${esc(f.body)}</p><p class="feedback-context">${esc(f.location||'未指定页面')}</p><code>#${esc(f.id)}</code>${admin?'<p>提交者：'+esc(f.nickname)+'</p>':''}</details><small>${esc(mailStates[f.notification]||'邮件状态待确认')}</small>${admin?`<div class="feedback-record-actions"><button class="btn small" data-report-id="${esc(f.id)}" data-report-action="${f.status==='resolved'?'reopen':'resolve'}">${f.status==='resolved'?'重新打开':'标记已处理'} →</button>${f.notification==='failed'?`<button class="btn small" data-report-id="${esc(f.id)}" data-report-action="retry">重试邮件 ↻</button>`:''}</div>`:''}</article>`).join('')||'<p class="feedback-empty">'+(admin?'暂时没有这类反馈。':'还没有提交记录。有发现、有想法，随时来这里。')+'</p>';
     list.insertAdjacentHTML('beforeend',`<div class="feedback-pagination"><button class="btn small" data-report-prev${page<=1?' disabled':''}>←</button><span>${page} / ${Math.max(1,Math.ceil(r.total/r.page_size))}</span><button class="btn small" data-report-next${page*r.page_size>=r.total?' disabled':''}>→</button></div>`);
     list.querySelector('[data-report-prev]').onclick=()=>{page--;load()};list.querySelector('[data-report-next]').onclick=()=>{page++;load()};
     list.querySelectorAll('[data-report-action]').forEach(b=>b.onclick=async()=>{b.disabled=true;try{const r=await api('admin/feedback/'+encodeURIComponent(b.dataset.reportId),{method:'POST',body:{action:b.dataset.reportAction}});if(current()){if(!r.updated)throw Error('未确认操作结果，请刷新核对。');load()}}catch(e){if(current()){b.disabled=false;const p=document.createElement('p');p.className='feedback-result';p.textContent=e.message;b.after(p)}}});
    }catch(e){if(live())list.innerHTML='<p class="feedback-empty">'+esc(e.message)+'</p><button class="btn" data-report-retry>重新读取</button>';list.querySelector('[data-report-retry]')?.addEventListener('click',load);}
   }
   el.querySelector('[data-reports-refresh]')?.addEventListener('click',load);load();
   const form=el.querySelector('form');if(!form)return;
   form.addEventListener('input',()=>{draft=Object.fromEntries(new FormData(form))});
   form.onsubmit=async e=>{
    e.preventDefault();if(busy)return;const value=Object.fromEntries(new FormData(form));Object.keys(value).forEach(k=>value[k]=value[k].trim());const text=JSON.stringify(value);
    if(retryBody!==text){retryBody=text;retryKey=crypto.randomUUID()}
    const result=form.querySelector('.feedback-result'),button=form.querySelector('[type=submit]');busy=true;form.querySelectorAll('input,select,textarea,button').forEach(e=>e.disabled=true);result.textContent='正在保存反馈…';
    try{const r=await api('feedback',{method:'POST',body:{...value,request_id:retryKey}});if(!current())return;if(!r.report?.id)throw Error('无法确认提交结果，请查看「我的反馈」。');result.textContent='已保存，编号 #'+r.report.id+'。邮件通知已进入队列。';form.reset();draft=null;retryKey='';retryBody='';page=1;load();}
    catch(e){if(current())result.textContent=e.message;}
    finally{if(current()){busy=false;form.querySelectorAll('input,select,textarea,button').forEach(e=>e.disabled=false)}}
   };
  }
  return {shell,mount,mountAdmin,invalidate,capture,openQuick,closeQuick};
 }};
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
/* /ui/arcade-ui.js */
/* Presentation only. Authentication and synchronization stay in app.js. */
(() => {
 'use strict';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const reduced=matchMedia('(prefers-reduced-motion: reduce)'),closing=new WeakMap(),seen=new Set(),activeSyncs=new Set();
 let user=null,eligible=false,notice=null,noticeLoading=null,noticeSchedule=0,syncTimer=0,syncID='',toastCleanups=new Set();
 function close(dialog){if(!dialog?.open)return Promise.resolve();if(closing.has(dialog))return closing.get(dialog);const done=new Promise(resolve=>{dialog.classList.add('is-closing');setTimeout(()=>{dialog.close();dialog.classList.remove('is-closing');closing.delete(dialog);resolve();},reduced.matches?0:110);});closing.set(dialog,done);return done;}
 function toast(message,{kind='info',action,onAction}={}){
  const box=document.createElement('div');box.className='toast arcade-toast toast-'+(['success','error'].includes(kind)?kind:'info');box.setAttribute('role',kind==='error'?'alert':'status');
  const text=document.createElement('span');text.textContent=message;box.append(text);
  if(action&&onAction){const button=document.createElement('button');button.textContent=action;button.type='button';button.onclick=()=>{remove();onAction();};box.append(button);}
  const dismiss=document.createElement('button');dismiss.type='button';dismiss.className='toast-dismiss';dismiss.setAttribute('aria-label','关闭提示');dismiss.textContent='×';dismiss.onclick=()=>remove();box.append(dismiss);
  const progress=document.createElement('i');progress.className='toast-countdown';progress.setAttribute('aria-hidden','true');box.append(progress);
  let remaining=6500,last=0,timer=0,hover=false,focus=false;
  const pause=()=>hover||focus||document.hidden;
  function stop(){if(timer){remaining=Math.max(0,remaining-(performance.now()-last));clearTimeout(timer);timer=0;}progress.style.animationPlayState='paused';}
  function start(){stop();if(pause())return;progress.style.animationPlayState='running';last=performance.now();timer=setTimeout(remove,remaining);}
  function visibility(){if(document.hidden)stop();else start();}
  function remove(){clearTimeout(timer);document.removeEventListener('visibilitychange',visibility);toastCleanups.delete(remove);box.remove();}
  box.addEventListener('pointerenter',()=>{hover=true;stop();});box.addEventListener('pointerleave',()=>{hover=false;start();});box.addEventListener('focusin',()=>{focus=true;stop();});box.addEventListener('focusout',e=>{focus=box.contains(e.relatedTarget);start();});
  document.addEventListener('visibilitychange',visibility);toastCleanups.add(remove);while(toastCleanups.size>3)[...toastCleanups][0]();document.querySelector('#toasts').append(box);start();return remove;
 }
 function auth(mode,message=''){
  const dialog=document.querySelector('#authDialog'),button=document.querySelector('#authSubmit');dialog.classList.remove('is-denied','is-verifying','is-verified');button.removeAttribute('aria-busy');
  if(mode==='busy'){dialog.classList.add('is-verifying');button.setAttribute('aria-busy','true');button.textContent='VERIFYING… / 正在核验';}
  if(mode==='error'){document.querySelector('#authError').textContent=message;void dialog.offsetWidth;dialog.classList.add('is-denied');}
  if(mode==='success'){dialog.classList.add('is-verified');button.textContent='VERIFIED ✓ / 入场成功';return new Promise(resolve=>setTimeout(resolve,reduced.matches?0:360));}
  return Promise.resolve();
 }
 const read=(storage,key)=>{try{return storage.getItem(key);}catch{return null;}};
 const write=(storage,key,value)=>{try{storage.setItem(key,value);}catch{}};
 function noticeKey(version=notice?.version){return 'haidou.notice.'+version+'.'+(user?.id||'guest');}
 function validRelease(data){return data&&typeof data==='object'&&typeof data.version==='string'&&/^[\w.-]{1,30}$/.test(data.version)&&typeof data.date==='string'&&data.date.length<=40&&typeof data.title==='string'&&data.title.length<=200&&Array.isArray(data.items)&&data.items.length<=100&&data.items.every(item=>item&&typeof item.title==='string'&&item.title.length<=200&&typeof item.text==='string'&&item.text.length<=5000);}
 function saveNoticePreference(){const d=document.querySelector('#siteNoticeDialog'),input=d.querySelector('#noticeHide');if(!input||!d.dataset.noticeKey)return;try{if(input.checked)localStorage.setItem(d.dataset.noticeKey,'hidden');else localStorage.removeItem(d.dataset.noticeKey);}catch{}}
 function loadNotice(){if(!noticeLoading)noticeLoading=fetch('/ui/site-updates.json',{cache:'no-cache',signal:AbortSignal.timeout(5000)}).then(r=>{if(!r.ok)throw Error();return r.json();}).then(data=>{
   if(!validRelease(data)||data.releases!==undefined&&(!Array.isArray(data.releases)||data.releases.length>100||!data.releases.every(validRelease)))throw Error();const versions=new Set([data.version]);const releases=[data];for(const release of data.releases||[])if(!versions.has(release.version)){versions.add(release.version);releases.push(release);}notice={...data,releases};return notice;
  }).catch(()=>{noticeLoading=null;return null;});return noticeLoading;}
 function maybeNotice(){clearTimeout(noticeSchedule);if(!eligible||!user||!notice)return;const key=noticeKey();if(seen.has(key)||read(localStorage,key)==='hidden'||read(sessionStorage,key)==='seen')return;noticeSchedule=setTimeout(()=>{if(eligible&&user&&!document.hidden&&!document.querySelector('dialog[open]'))openNotice();},700);}
 async function openNotice(version){const archive=await loadNotice();let data=archive;if(archive&&typeof version==='string')data=(archive.releases||[]).find(r=>r.version===version)||archive;if(!data){toast('公告暂时无法读取，请稍后再试。',{kind:'error'});return;}
  const dialog=document.querySelector('#siteNoticeDialog');const wasOpen=dialog.open;const restoreSelect=wasOpen&&document.activeElement?.id==='noticeRelease';clearTimeout(noticeSchedule);seen.add(noticeKey());write(sessionStorage,noticeKey(),'seen');const key=noticeKey(data.version);seen.add(key);write(sessionStorage,key,'seen');dialog.dataset.noticeKey=key;
  dialog.innerHTML=`<header class="notice-heading"><span class="eyebrow">PATCH NOTICE / 本站更新</span><h2 id="siteNoticeTitle">系统公告</h2><span class="notice-version num">网站 V${esc(data.version)}</span><button class="close-button" data-notice-close aria-label="关闭系统公告">×</button></header><div class="notice-body"><label for="noticeRelease">更新记录 · 查看过往公告</label><select id="noticeRelease" style="width:100%;min-width:0;max-width:100%;box-sizing:border-box;padding:12px;margin:10px 0 20px;border:2px solid #111;background:#fff;font:inherit">${(archive.releases||[archive]).map(r=>`<option value="${esc(r.version)}" ${r.version===data.version?'selected':''}>${esc(r.date)} · V${esc(r.version)} · ${esc(r.title)}</option>`).join('')}</select><span class="notice-date">${esc(data.date)}</span><h3>${esc(data.title)}</h3><ul class="notice-lines">${data.items.map(item=>{const kind=['NEW','FIX','TIP','HOT'].includes(item.kind)?item.kind:'TIP';return `<li><b class="notice-kind kind-${kind}">${kind}</b><div><strong>${esc(item.title)}</strong><p>${esc(item.text)}</p></div></li>`;}).join('')}</ul></div><div class="notice-actions"><label><input type="checkbox" id="noticeHide">本次更新不再弹出</label><button class="btn btn-lime" data-notice-close>收到，继续开黑 →</button></div>`;if(!wasOpen)dialog.showModal();dialog.querySelector('#noticeHide').checked=read(localStorage,key)==='hidden';if(wasOpen){dialog.scrollTop=0;dialog.querySelector('.notice-body').scrollTop=0;if(restoreSelect)dialog.querySelector('#noticeRelease').focus();}
 }
 function session(next,ready){const id=next?.id||null;if(id!==(user?.id||null)){clearTimeout(syncTimer);syncID='';activeSyncs.clear();for(const cleanup of [...toastCleanups])cleanup();const d=document.querySelector('#siteNoticeDialog');if(d.open)d.close();}
  user=next;eligible=!!ready&&!!next&&!next.setup_required;if(eligible)loadNotice().then(maybeNotice);
 }
 async function confirm({title='HOLD ON!',message,accept='确认退出'}){const dialog=document.querySelector('#arcadeConfirm');if(dialog.open)return false;dialog.innerHTML=`<div class="confirm-heading"><span class="eyebrow">ONE LAST CHECK</span><h2 id="arcadeConfirmTitle">${esc(title)}</h2></div><p>${esc(message)}</p><div class="confirm-actions"><button class="btn" data-decision="cancel" autofocus>取消，继续留在这里</button><button class="btn btn-danger" data-decision="accept">${esc(accept)} →</button></div>`;
  return new Promise(resolve=>{let answer=false;const controller=new AbortController();dialog.addEventListener('click',e=>{const b=e.target.closest('[data-decision]');if(b){answer=b.dataset.decision==='accept';close(dialog);}},{signal:controller.signal});dialog.addEventListener('close',()=>{controller.abort();resolve(answer);},{once:true});dialog.showModal();});
 }
 function sync(job,{onClose,onReopen}={}){
  const dialog=document.querySelector('#syncDialog');dialog.dataset.syncId=job?.id||'';
  const complete=job?.state==='completed'&&['empty_page','caught_up'].includes(job.stop_reason);
  dialog.classList.toggle('sync-is-complete',complete);dialog.classList.toggle('sync-is-active',job?.state==='ready');dialog.dataset.phase=job?.phase||'';
  dialog.querySelector('.sync-flavor')?.remove();
  if(job?.state==='ready'&&['reading','uploading'].includes(job.phase)&&!dialog.querySelector('.sync-waiting')){
   const lines=['打完尽兴的一局，留下一页你的记录。','战绩在路上，保持客户端登录就好。','本次同步结束后，同步器会自动退出。'];const copy=document.createElement('p');copy.className='sync-flavor';copy.textContent=lines[Math.floor(Date.now()/8000)%lines.length];dialog.querySelector('.sync-phase-note')?.after(copy);
  }
  if(job&&['started','ready','needs_binding'].includes(job.state))activeSyncs.add(job.id);
  if(!complete){if(syncID!==job?.id||['failed','expired','unavailable'].includes(job?.state)){clearTimeout(syncTimer);syncID='';}return;}
  if(!activeSyncs.has(job.id))return;activeSyncs.delete(job.id);clearTimeout(syncTimer);syncID=job.id;
  const mark=document.createElement('div');mark.className='sync-complete-stamp num';mark.textContent='SYNC COMPLETE ✓';dialog.querySelector('.dialog-body')?.prepend(mark);
  if(reduced.matches)return;
  const keep=document.createElement('button');keep.type='button';keep.className='text-link sync-keep';keep.textContent='保持显示';keep.onclick=()=>{clearTimeout(syncTimer);keep.textContent='结果已保留';};dialog.querySelector('.dialog-actions')?.append(keep);
  syncTimer=setTimeout(()=>{if(dialog.open&&dialog.dataset.syncId===syncID&&!document.hidden){onClose?.();toast('战绩已更新。',{kind:'success',action:'查看同步结果',onAction:onReopen});}},3500);
 }
 document.body.insertAdjacentHTML('beforeend','<dialog id="siteNoticeDialog" aria-labelledby="siteNoticeTitle"></dialog><dialog id="arcadeConfirm" aria-labelledby="arcadeConfirmTitle"></dialog>');
 document.addEventListener('click',e=>{if(e.target.closest('[data-site-notice]'))openNotice();if(e.target.closest('[data-notice-close]'))close(document.querySelector('#siteNoticeDialog'));});
 document.querySelector('#siteNoticeDialog').addEventListener('change',e=>{if(e.target.id==='noticeHide')saveNoticePreference();if(e.target.id==='noticeRelease'){saveNoticePreference();openNotice(e.target.value);}});
 document.querySelector('#siteNoticeDialog').addEventListener('close',saveNoticePreference);
 document.addEventListener('cancel',e=>{if(e.target.matches('#authDialog,#siteNoticeDialog,#arcadeConfirm')){e.preventDefault();close(e.target);}},{capture:true});
 document.addEventListener('close',e=>{if(e.target.id==='syncDialog')clearTimeout(syncTimer);if(e.target.id==='authDialog')auth('reset');maybeNotice();},true);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)clearTimeout(syncTimer);else maybeNotice();});
 document.querySelector('#syncDialog').addEventListener('pointerenter',()=>clearTimeout(syncTimer));document.querySelector('#syncDialog').addEventListener('focusin',()=>clearTimeout(syncTimer));
 new MutationObserver(()=>{document.dispatchEvent(new Event('arcade:modal'));}).observe(document.body,{attributes:true,subtree:true,attributeFilter:['open']});
 window.ArcadeUI={close,toast,auth,session,confirm,sync,openNotice};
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
/* /ui/public-registration.js */
/* Verified signup and voluntary email binding. Secrets stay in the current form only. */
(() => {
 'use strict';
 window.PublicRegistration={create({api,getUser,sessionGeneration,onBound,onLogin,toast}){
  document.body.insertAdjacentHTML('beforeend',`<dialog id="registrationDialog" class="account-tool-dialog registration-dialog" aria-labelledby="registrationTitle"><div class="dialog-head"><div><span class="eyebrow">PLAYER PASS / 邮箱验证</span><h2 id="registrationTitle">注册海斗数据</h2></div><button type="button" class="close-button" data-registration-close aria-label="关闭">×</button></div><div class="dialog-body"><p id="registrationIntro"></p><form id="registrationForm"><label class="form-field" data-signup-field>网站用户名<input name="username" autocomplete="username" pattern="[A-Za-z0-9_]{3,32}" minlength="3" maxlength="32" placeholder="3–32 位字母、数字或下划线"></label><label class="form-field" data-signup-field>网站密码<input name="password" type="password" autocomplete="new-password" maxlength="128" placeholder="至少 6 个字符，不要求大小写或符号"></label><label class="form-field" data-signup-field>再次输入密码<input name="confirm" type="password" autocomplete="new-password" maxlength="128"></label><label class="form-field" data-bind-field>当前网站密码<input name="current_password" type="password" autocomplete="current-password" maxlength="128"></label><label class="form-field">邮箱地址<input name="email" type="email" autocomplete="email" maxlength="254" required placeholder="用于验证和找回密码"></label><label class="form-field">邮箱验证码<span class="email-code-row"><input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required placeholder="6 位数字"><button class="btn" type="button" id="registrationSend">发送验证码</button></span></label><p id="registrationFeedback" role="status"></p><p id="registrationError" class="form-error" role="alert"></p><button class="btn btn-lime" type="submit" id="registrationSubmit">验证并注册 →</button></form></div></dialog>`);
  const dialog=document.querySelector('#registrationDialog'),form=dialog.querySelector('form'),field=n=>form.elements[n],send=dialog.querySelector('#registrationSend'),submit=dialog.querySelector('#registrationSubmit'),error=dialog.querySelector('#registrationError'),feedback=dialog.querySelector('#registrationFeedback');
  let mode='register',run=0,busy=false,challenge='',target='',until=0,timer;
  const messages={'registration closed':'注册暂未开放，请稍后再试。','email not configured':'邮箱服务暂不可用，请稍后重试。','current password is incorrect':'当前网站密码不正确。','email code invalid or expired':'验证码不正确、已过期或已使用，请重新获取。','conflict':'用户名或邮箱已被使用，请更换后重试。','request rate exceeded':'操作频繁，请稍后再试。'};
  function tick(){const left=Math.max(0,Math.ceil((until-Date.now())/1000));send.disabled=busy||left>0;send.textContent=left?`${left}s 后重发`:'发送验证码';if(!left)clearInterval(timer);}
  function lock(v){busy=v;form.querySelectorAll('input,button').forEach(x=>x.disabled=v);tick();}
  function clear(){run++;clearInterval(timer);form.reset();challenge='';target='';feedback.textContent='';error.textContent='';lock(false);}
  dialog.addEventListener('close',clear);
  dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
  function open(next){clear();mode=next;if(next==='bind'&&!getUser()){onLogin();return;}document.querySelector('#authDialog')?.close();dialog.querySelector('#registrationTitle').textContent=mode==='register'?'注册海斗数据':'绑定 / 更换邮箱';dialog.querySelector('#registrationIntro').textContent=mode==='register'?'验证邮箱后即可创建账号，开始记录你的海斗。':'老用户自愿绑定。验证新邮箱后，可用于找回网站密码。';submit.textContent=mode==='register'?'验证并注册 →':'确认绑定邮箱 →';for(const el of form.querySelectorAll('[data-signup-field]')){el.hidden=mode!=='register';el.querySelector('input').required=mode==='register';}const bind=form.querySelector('[data-bind-field]');bind.hidden=mode!=='bind';bind.querySelector('input').required=mode==='bind';dialog.showModal();tick();if(until>Date.now())timer=setInterval(tick,1000);}
  function current(v,s){return v===run&&s===sessionGeneration()&&dialog.open;}
  field('email').addEventListener('input',()=>{challenge='';feedback.textContent='';});
  send.onclick=async()=>{
   if(busy||Date.now()<until)return;error.textContent='';if(!field('email').value||!field('email').checkValidity()){error.textContent='请填写有效的邮箱地址。';return;}if(mode==='bind'&&!field('current_password').value){error.textContent='请先输入当前网站密码。';return;}
   const v=++run,s=sessionGeneration(),email=field('email').value.trim().toLowerCase(),body={email,...(mode==='bind'?{current_password:field('current_password').value}:{})};lock(true);
   try{const result=await api(mode==='register'?'auth/register/request':'auth/email/request',{method:'POST',body,auth:mode!=='register'});if(!current(v,s))return;if(!/^[a-f0-9]{32}$/.test(result.challenge_id||''))throw Error('验证码请求未完成，请重试。');challenge=result.challenge_id;target=email;until=Date.now()+60000;timer=setInterval(tick,1000);feedback.textContent='若邮箱可用，验证码将发送到该邮箱；请同时检查垃圾邮件。';}
   catch(e){if(current(v,s))error.textContent=messages[e.code]||e.message;}
   finally{body.current_password='';if(current(v,s))lock(false);}
  };
  form.onsubmit=async e=>{
   e.preventDefault();if(busy)return;error.textContent='';const email=field('email').value.trim().toLowerCase();if(!challenge||email!==target){error.textContent='请先获取当前邮箱的验证码。';return;}
   if(mode==='register'){const message=AccountTools.newPasswordError(field('password').value);if(message){error.textContent=message;return;}if(field('password').value!==field('confirm').value){error.textContent='两次输入的密码不一致。';return;}}
   const v=++run,s=sessionGeneration(),body={email,challenge_id:challenge,code:field('code').value.trim(),...(mode==='register'?{username:field('username').value.trim(),password:field('password').value}:{current_password:field('current_password').value})};lock(true);
   try{const result=await api(mode==='register'?'auth/register':'auth/email/confirm',{method:'POST',body,auth:mode!=='register'});if(!current(v,s))return;if(!result.verified)throw Error('无法确认验证结果，请重试。');const signup=mode==='register';dialog.close();if(signup){document.querySelector('#username').value=result.username;onLogin();toast('账号已创建，请使用刚设置的密码登录。');}else{toast('邮箱绑定成功。');await onBound();}}
   catch(e){if(current(v,s))error.textContent=e.status===409?'用户名或邮箱已被使用，请更换后重试。':messages[e.code]||e.message;}
   finally{body.password='';body.current_password='';body.code='';if(current(v,s))lock(false);}
  };
  document.addEventListener('click',async e=>{
   if(e.target.closest('[data-registration-close]')&&!busy)dialog.close();
   if(e.target.closest('[data-bind-email]'))open('bind');
   const toggle=e.target.closest('[data-registration-settings]');if(toggle&&getUser()?.is_admin){
    document.querySelector('#registrationAdminDialog')?.remove();
    document.body.insertAdjacentHTML('beforeend',`<dialog id="registrationAdminDialog" class="account-tool-dialog registration-dialog"><div class="dialog-head"><h2>公开注册开关</h2><button class="close-button" type="button" data-admin-signup-close aria-label="关闭">×</button></div><form class="dialog-body"><p>关闭后停止新用户注册，已有账号仍可正常使用。</p><label class="form-field">注册状态<select name="enabled"><option value="false">关闭注册</option><option value="true">开放邮箱验证注册</option></select></label><label class="form-field">当前站长密码<input name="password" type="password" autocomplete="current-password" maxlength="128" required></label><p role="alert" class="form-error"></p><button class="btn btn-lime" type="submit">保存设置 →</button></form></dialog>`);
    const d=document.querySelector('#registrationAdminDialog'),f=d.querySelector('form'),message=d.querySelector('[role=alert]'),scope=sessionGeneration();d.querySelector('[data-admin-signup-close]').onclick=()=>d.close();d.onclose=()=>{f.reset();d.remove();};d.showModal();f.querySelector('[type=submit]').disabled=true;
    try{const status=await api('auth/registration');if(!d.open||scope!==sessionGeneration())return;f.elements.enabled.value=String(status.registration_enabled);f.querySelector('[type=submit]').disabled=false;}catch(err){message.textContent=err.message;}
    f.onsubmit=async event=>{event.preventDefault();const b=f.querySelector('[type=submit]');b.disabled=true;try{const result=await api('admin/registration',{method:'POST',body:{enabled:f.elements.enabled.value==='true',current_password:f.elements.password.value}});if(!d.open||scope!==sessionGeneration())return;d.close();toast(result.enabled?'已开放邮箱验证注册。':'已关闭公开注册。');}catch(err){if(d.open)message.textContent=messages[err.code]||err.message;}finally{if(d.isConnected){f.elements.password.value='';b.disabled=false;}}};
   }
   const signup=e.target.closest('[data-register]');if(signup){signup.disabled=true;const s=sessionGeneration();try{const status=await api('auth/registration',{auth:false});if(s!==sessionGeneration())return;if(!status.enabled){toast('注册暂未开放，请稍后再试。');return;}open('register');}catch(err){toast(err.message);}finally{signup.disabled=false;}}
  });
  function reset(){if(dialog.open)dialog.close();else clear();document.querySelector('#registrationAdminDialog')?.close();}
  return {open,reset};
 }};
})();

;
