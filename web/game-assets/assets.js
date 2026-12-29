(() => {
  'use strict';
  const unknownIcon = '/game-assets/unknown.svg';
  const names = {champion:'英雄',item:'装备',augment:'强化',spell:'召唤师技能',rune:'符文'};
  let data = null;
  let load = null;
  let fullLoad = null;
  let fullReady = false;
  function ensureFull() {
    if (fullReady || fullLoad) return fullLoad || Promise.resolve(true);
    const fullUrl = window.SiteResources?.['/game-assets/manifest.json'] || '/game-assets/manifest.json';
    fullLoad = fetch(fullUrl, {credentials:'same-origin',signal:AbortSignal.timeout(20000)})
      .then(r => { if (!r.ok) throw new Error('full manifest unavailable'); return r.json(); })
      .then(v => {
        if (v.schemaVersion === 1 && v.current) {
          data = v;
          fullReady = true;
          try { window.dispatchEvent(new CustomEvent('haidou:assets-full')); } catch {}
          return true;
        }
        return false;
      })
      .catch(() => { fullLoad = null; return false; });
    return fullLoad;
  }
  const ready = () => load || (load = Promise.all([
    window.MayhemEras?.ready(),
    fetch(window.SiteResources?.['/game-assets/manifest-current.json'] || window.SiteResources?.['/game-assets/manifest.json'] || '/game-assets/manifest.json', {credentials:'same-origin',signal:AbortSignal.timeout(15000)})
      .then(response => { if (!response.ok) throw new Error('游戏素材暂不可用'); return response.json(); })
      .then(value => {
        if (value.schemaVersion !== 1 || !value.current) throw new Error('游戏素材格式不支持');
        data = value;
        if (value.versions && Object.keys(value.versions).length) fullReady = true;
        return true;
      })
      .catch(() => false)
  ]).then(([,ok])=>{if(!ok)load=null;return ok;}));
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
    if (normalizedPatch && data && normalizedPatch !== data.currentPatch && !fullReady) ensureFull();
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
