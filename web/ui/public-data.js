/* Read-only public snapshots. No player credentials or third-party requests. */
(() => {
  'use strict';
  let index = null, indexRequest = null, historyRequest = null, current = null;
  const bundles = new Map(), requests = new Map(), viewRequests = new Map();
  const pathPattern = /^snapshots\/[a-f0-9]{64}\.json$/;
  async function json(path, limit, hash) {
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch('/data-catalog/' + path, {credentials:'same-origin', cache:hash?'default':'no-store', signal:controller.signal});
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
