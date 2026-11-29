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
    const request = fetch(url, {signal:AbortSignal.timeout(25000),...(url.endsWith('/index.json')?{cache:'no-cache'}:{})}).then(r => {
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
