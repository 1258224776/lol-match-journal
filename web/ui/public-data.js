/* Read-only public snapshots. No player credentials or third-party requests. */
(() => {
  'use strict';
  let index = null, indexRequest = null, historyRequest = null, current = null;
  const bundles = new Map(), requests = new Map();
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
  async function communitySnapshot(patch) {
    const manifest=await historyCatalog();
    const entry=manifest.snapshots.find(e=>e.game_patch===patch);
    if(!entry)return null;
    const value=await read(entry,'history/');
    if(value.community?.game_patch!==patch||value.community?.ruleset!==entry.ruleset) throw Error('历史统计范围不一致。');
    return value;
  }
  async function read(entry,prefix='') {
    if(bundles.has(entry.sha256)) return bundles.get(entry.sha256);
    if(requests.has(entry.sha256)) return requests.get(entry.sha256);
    const request = json(prefix+entry.file,40*1024*1024,entry.sha256).then(value=>{
      if(value.schema !== 'haidou-data/v1' || !value.catalogue || !value.official || !Array.isArray(value.patches)) throw Error('资料快照格式不支持。');
      if(entry.game_patch && value.game_patch !== entry.game_patch) throw Error('资料目录与快照版本不一致。');
      bundles.set(entry.sha256,value);return value;
    }).finally(()=>requests.delete(entry.sha256));
    requests.set(entry.sha256,request);return request;
  }
  async function ready() {
    const manifest=await catalog();
    current=await read(manifest.current);
    return current;
  }
  async function snapshot(patch) {
    const manifest=await catalog();
    if(!patch || patch==='latest') return ready();
    const entry=[manifest.current,...manifest.history].find(e=>e.game_patch===patch);
    return entry?read(entry):null;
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
