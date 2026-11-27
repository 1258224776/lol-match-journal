/* Historical item descriptions, shop tiers and recipe navigation. */
(() => {
  'use strict';
  const root = '/ui/item-history/';
  const riot = 'https://ddragon.leagueoflegends.com/cdn/';
  const fallback = '/game-assets/unknown.svg';
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const tags = {damage:'攻击力',spelldamage:'法术强度',criticalstrike:'暴击',attackspeed:'攻速',onhit:'攻击特效',abilityhaste:'技能急速',cooldownreduction:'冷却缩减',armor:'护甲',spellblock:'魔法抗性',magicresist:'魔法抗性',health:'生命值',healthregen:'生命回复',mana:'法力',manaregen:'法力回复',armorpenetration:'护甲穿透',magicpenetration:'法术穿透',lifesteal:'生命偷取',spellvamp:'法术吸血',vision:'视野',jungle:'野区',lane:'对线',boots:'鞋子',goldper:'金币收入',consumable:'消耗品',trinket:'饰品',active:'主动效果',stealth:'潜行',aura:'光环',tenacity:'韧性',slow:'减速',movement:'移速',nonbootsmovement:'额外移速',bilgewater:'比尔吉沃特'};
  const modes = {all:'全部资料',sr:'峡谷',arena:'斗魂',mayhem:'海斗',classic:'经典海斗'};
  const modeNames = {...modes,aram:'普通大乱斗'};
  const stages = {all:'全部',basic:'小件',middle:'中件',final:'成装',special:'起始与特殊'};
  const rarities = {epic:'史诗',legendary:'传说',mythic:'神话'};
  const lanes = {all:'全部',top:'上路',jungle:'打野',mid:'中路',bot:'下路',support:'辅助'};
  const laneTags = {top:['health','armor','spellblock','magicresist'],jungle:['jungle'],mid:['spelldamage','magicpenetration','armorpenetration'],bot:['attackspeed','criticalstrike','onhit'],support:['vision','goldper','manaregen']};
  const pageSize = 24, requests = new Map();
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
    return display && !display.startsWith('客户端') && display!==p ? display+' · '+v : v;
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
  function position(i,key) {
    const lane = Object.keys(laneTags).find(k => i.name?.includes(lanes[k]+'任务') || i.name?.includes('任务：'+lanes[k]));
    if (lane) return key===lane ? '分路任务' : '';
    if (!i.modes.includes('sr')) return '';
    const heroes=i.laneHeroes?.[key];
    if (heroes?.length) return '国服适用英雄 · '+heroes.join('、');
    if (i.laneHeroes && Object.keys(i.laneHeroes).length) return '';
    return (laneTags[key] || []).filter(t=>i.tags.includes(t)).map(t=>tags[t]).join('、');
  }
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
    const [steps,extra,suited,positions,atlas,modeData] = await Promise.all([
      fetchJSON(root+entry.file),hasAtlas ? fetchJSON('/ui/atlas-data/'+entry.v+'/items.json') : null,
      hasAtlas ? fetchJSON(root+'suited-heroes-'+entry.v+'.json') : null,
      hasAtlas ? fetchJSON('/ui/atlas-data/'+entry.v+'/positions.json') : null,
      hasAtlas ? fetchJSON('/ui/atlas-data/index.json') : null,
      modeEntry ? fetchJSON(root+'modes/'+modeEntry.file) : null,
    ]);
    const items = unpack(steps,entry.v);
    if (items.size!==entry.count) throw Error('装备记录不完整');
    if (extra) for (const row of extra) {
      const source = items.get(row.id) || {};
      items.set(row.id,{...source,...row,tags:(row.tags || source.tags || []).map(t=>t.toLowerCase())});
    }
    if (hasAtlas && items.size!==index.atlas.count) throw Error('国服装备记录不完整');
    if (hasAtlas && suited.patch===patch(entry.v) && positions.patch===suited.patch && atlas.version===entry.v) {
      const names=new Map(atlas.champions.map(h=>[h.id,h.name]));
      for (const [id,heroes] of Object.entries(suited.items)) {
        const item=items.get(Number(id));if (!item) continue;
        item.laneHeroes={};
        for (const hero of heroes) for (const pos of positions.champions[hero] || []) {
          const lane=pos==='bottom' ? 'bot' : pos;
          (item.laneHeroes[lane] ||= []).push(names.get(hero)||'#'+hero);
        }
      }
    }
    if (modeData && modeData.patch!==patch(entry.v)) throw Error('模式补丁不匹配');
    applyModes(items,modeData);
    return prepare(items,entry.v);
  }
  function applyModes(items,data) {
    items.modeSources=data?.sources || [];
    const sets=Object.entries(data?.modes || {}).map(([mode,ids])=>[mode,new Set(ids)]);
    for (const i of items.values()) {
      i.modes=sets.filter(([,ids])=>ids.has(i.id)).map(([mode])=>mode);
      i.exclusivityKnown=!!data?.modes.aram;
      // These five national-server task records have explicit SR patch notes.
      if (i.reference?.url==='https://lol.qq.com/gicp/news/410/37074870.html' && i.id>=1090 && i.id<=1094) i.modes=['sr'];
    }
    for (const [id,reward] of Object.entries(data?.rewards || {})) {
      const i=items.get(Number(id));if(!i?.modes.includes('mayhem')) continue;
      i.acquisition=reward.text;i.questFrom=reward.requires || [];i.reward=true;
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
    for (const upgrade of data?.upgrades || []) for (const baseID of upgrade.bases) {
      const base=items.get(baseID);if(!base?.modes.includes('mayhem')) continue;
      if (upgrade.augment===1996 && !/咒刃/.test((base.text || '')+' '+(base.summary || ''))) continue;
      // Runtime augment effects keep the base item ID in game. A stable string
      // key models this view without inventing an official numeric item ID.
      const id='mayhem-'+upgrade.augment+'-'+baseID;
      items.set(id,{...base,id,variantOf:baseID,name:displayName(base)+'（升级）',
        iconFile:base.iconFile ?? baseID+'.png',
        modes:['mayhem'],upgradeName:upgrade.name,upgradeText:upgrade.text,
        from:[],into:[],special:baseID,questFrom:[],reward:false,acquisition:'',
        buyable:false,price:null,sell:null,base:null,hidden:false,
        keywords:(base.keywords || '')+' '+upgrade.name});
    }
  }
  const exclusive = (i,mode) => i.exclusivityKnown && i.modes.length===1 && i.modes[0]===mode;
  function modeBadge(i) {
    if (!i.modes.length) return '';
    const only=i.modes.length===1, unique=only && i.exclusivityKnown;
    return '<span class="ib-mode'+(unique?' ib-exclusive':'')+'">'+esc(i.modes.map(m=>modeNames[m]).join(' / '))+(unique?'专属':only?'可用':'共用')+'</span>';
  }
  function prepare(items,v) {
    for (const i of items.values()) {
      i.tags ||= [];
      i.upgrades=new Set(i.into || []);
      i.extraParts=new Set();
    }
    for (const i of items.values()) {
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
      else if (i.tags.includes('consumable') || i.tags.includes('trinket') || i.rank===1 || i.rank===7) i.stage='special';
      else if (hasParts && shopUpgrades) i.stage='middle';
      else if (hasParts || i.special) i.stage='final';
      else if (shopUpgrades) i.stage='basic';
      else i.stage='special';
      i.search=normalize([i.id,i.name,i.summary,i.text,i.brawl_text,i.keywords,i.upgradeName,i.upgradeText,...i.tags.map(t=>tags[t] || t)].join(' '));
    }
    return items;
  }
  function badges(i) {
    return '<span class="ib-tier ib-'+i.stage+'">'+esc(stages[i.stage])+'</span>'+
      (i.rarity ? '<span class="ib-rank ib-'+i.rarity+'">'+rarities[i.rarity]+'</span>' : '')+
      (i.variantOf || i.reward ? '<span class="ib-rank ib-upgraded">'+(i.variantOf?'海克斯升级':'任务奖励')+'</span>':'');
  }
  function recipeList(numbers,items,v) {
    const counts=new Map();
    for (const id of numbers) counts.set(id,(counts.get(id)||0)+1);
    return [...counts].map(([id,qty])=>{
      const item=items.get(id), amount=qty>1 ? '<b>×'+qty+'</b>' : '';
      return item ? '<button type="button" class="ib-node" data-ib-open="'+esc(id)+'">'+image(item,v)+'<span>'+esc(displayName(item))+'</span>'+amount+'</button>' :
        '<span class="ib-node ib-missing">#'+esc(id)+'（目录缺失）'+amount+'</span>';
    }).join('');
  }
  function recipe(i,items,v) {
    const section = (title,values,empty) => '<section><h5>'+title+'</h5><div class="ib-nodes">'+
      (values.length ? recipeList(values,items,v) : '<small>'+empty+'</small>')+'</div></section>';
    return '<div class="ib-recipe">'+section('直接配方'+(i.from?.length && Number.isFinite(i.base) ? ' · 合成费 '+i.base+' 金币' : ''),i.from || [],'该版本未列出购买配方。')+
      (i.special ? section('特殊转化前置',[i.special]) : '')+
      (i.questFrom?.length ? section('任务所需装备',i.questFrom) : '')+
      (i.extraParts.size ? section('来源条目另列的前置',[...i.extraParts]) : '')+
      section('可升级为',[...i.upgrades].sort((a,b)=>a-b),'该版本未列出后续升级。')+'</div>';
  }
  function ingredientBranch(id,qty,items,v,path) {
    const part=items.get(id);
    const face=recipeList(Array(qty).fill(id),items,v);
    if (!part || path.has(id)) return '<li>'+face+'</li>';
    const sub=part.from || [];
    const counts=new Map();
    for (const key of sub) counts.set(key,(counts.get(key)||0)+1);
    const history=new Set(path);history.add(id);
    return '<li><div class="ib-branch-item">'+face+'</div>'+
      (counts.size ? '<ul aria-label="'+esc(displayName(part))+'的材料">'+[...counts].map(([key,n])=>ingredientBranch(key,n,items,v,history)).join('')+'</ul>' : '')+'</li>';
  }
  function recipeTree(i,items,v) {
    const counts=new Map();
    for (const id of i.from || []) counts.set(id,(counts.get(id)||0)+1);
    const branches=[...counts].map(([id,n])=>ingredientBranch(id,n,items,v,new Set([i.id]))).join('');
    const other=(label,ids)=>ids.length ? '<div class="ib-evolution"><h6>'+label+'</h6><div class="ib-nodes">'+recipeList(ids,items,v)+'</div></div>' : '';
    return '<section class="ib-tree" aria-label="合成路线"><header><h5>合成路线</h5>'+
      (i.from?.length && Number.isFinite(i.base)?'<span>合成费 <strong>'+esc(i.base)+'</strong> 金币</span>':'')+'</header>'+
      '<div class="ib-flow"><section class="ib-ingredients"><h6>合成材料</h6>'+
      (branches?'<ul class="ib-branches">'+branches+'</ul>':'<p>未列出购买材料</p>')+
      (i.special?other('特殊转化前置',[i.special]):'')+other('任务所需装备',i.questFrom || [])+other('来源另列的前置',[...i.extraParts])+'</section>'+
      '<div class="ib-arrow" aria-hidden="true"></div><section class="ib-product"><h6>所选装备</h6>'+image(i,v)+'<strong>'+esc(displayName(i))+'</strong>'+
      (Number.isFinite(i.price)?'<span>'+(i.reward?'装备价值 ':'')+esc(i.price)+' 金币</span>':'')+'</section><div class="ib-arrow" aria-hidden="true"></div>'+
      '<section class="ib-outcomes"><h6>后续升级 <span>'+i.upgrades.size+'</span></h6>'+
      (i.upgrades.size?'<div class="ib-nodes">'+recipeList([...i.upgrades].sort((a,b)=>a-b),items,v)+'</div>':'<p>该版本未列出后续升级</p>')+'</section></div></section>';
  }
  function effect(i,full) {
    const text=i.text || i.summary || '该版本目录未提供效果说明。';
    return '<p class="ib-description'+(full?'':' ib-excerpt')+'">'+esc(text)+'</p>';
  }
  function card(i,items,v,detail=false,lane='all') {
    const status = i.source || (i.hidden ? '商店隐藏' : i.buyable===false ? '不可直接购买' : '');
    const meta = [i.variantOf?'获得对应海克斯后生效':status, i.champion && '限定英雄 '+i.champion, i.ally && '限定队友 '+i.ally].filter(Boolean);
    const link = i.reference ? sourceLink(i.reference.url,i.reference.label) : '';
    const title=esc(displayName(i));
    return '<article class="atlas-item ib-card'+(detail?' ib-detail':'')+'" data-ib-item="'+esc(i.id)+'"><header>'+image(i,v)+'<div><small>'+(i.variantOf?'强化形态 · 基础 #'+i.variantOf:'#'+esc(i.id))+'</small><h4>'+
      (detail ? title : '<button type="button" data-ib-open="'+esc(i.id)+'">'+title+'</button>')+'</h4></div></header>'+
      '<div class="ib-body"><div class="ib-meta">'+badges(i)+(Number.isFinite(i.price)?'<strong>'+i.price+' <small>'+(i.reward?'装备价值':'金币')+'</small></strong>':'')+'</div>'+modeBadge(i)+
      (i.upgradeText?'<div class="ib-upgrade-effect"><b>'+esc(i.upgradeName)+'</b>'+effect({text:i.upgradeText},true)+'</div>':'')+
      (i.acquisition?'<div class="ib-upgrade-effect"><b>获取方式</b>'+effect({text:i.acquisition},true)+'</div>':'')+
      (i.variantOf&&!detail?'':effect(i,detail))+(meta.length?'<small>'+esc(meta.join(' · '))+'</small>':'')+(link?'<div>'+link+'</div>':'')+
      (i.image_version ? '<small>图标取自 '+esc(i.image_version)+'</small>':'')+
      (lane!=='all' && position(i,lane)?'<small>分路筛选依据 · '+esc(position(i,lane))+'</small>':'')+
      (detail && i.tags.length ? '<p class="ib-tags">'+i.tags.map(t=>esc(tags[t] || t)).join(' / ')+'</p>':'')+
      (detail && Number.isFinite(i.sell)?'<small>出售价格 '+i.sell+' 金币</small>':'')+
      (detail && i.brawl_text?'<details><summary>大乱斗效果</summary>'+effect({text:i.brawl_text},true)+'</details>':'')+
      (detail || !i.brawl_text ? '' : '<small>另有大乱斗效果</small>')+'</div>'+
      (detail ? recipeTree(i,items,v) : '<details class="ib-fold"><summary>合成配方与升级</summary>'+recipe(i,items,v)+'</details>')+'</article>';
  }
  const option=(val,name,sel)=>'<option value="'+esc(val)+'"'+(val===sel?' selected':'')+'>'+esc(name)+'</option>';
  const control=(title,inner)=>'<label>'+title+inner+'</label>';
  function filterRow(label,kind,values,sel,available) {
    return '<div class="ib-filter" role="group" aria-label="'+label+'"><b>'+label+'</b><div>'+Object.entries(values).map(([id,name])=>
      '<button type="button" data-ib-'+kind+'="'+id+'" aria-pressed="'+(id===sel)+'"'+(available && id!=='all' && !available.includes(id)?' disabled':'')+'>'+name+'</button>').join('')+'</div></div>';
  }
  const empty = text => '<p class="ib-empty" role="status">'+esc(text)+'</p>';

  async function mount(host) {
    const book=document.createElement('section');
    book.className='items-book';host.replaceChildren(book);
    const alive=()=>book.parentElement===host && host.isConnected;
    const filters={query:'',stage:'all',lane:'all',rarity:'',tag:'',mode:'all',page:0};
    let index,version,items,byVersion,navigation=0,detailHistory=[];
    const renderFailure=retry=>{
      book.innerHTML=empty('装备资料读取失败，请重新载入该版本。')+'<button type="button" class="ib-action">重新载入</button>';
      book.querySelector('button').onclick=retry;
    };
    function versionSelect() {
      const groups=new Map();
      for (const b of index.builds) {
        const major=b.v.split('.')[0], group=major==='0'?'早期资源':major+'.x';
        if (!groups.has(group)) groups.set(group,[]);
        groups.get(group).push(option(b.v,patchLabel(b.v),version));
      }
      return [...groups].map(([g,opts])=>'<optgroup label="'+g+'">'+opts.join('')+'</optgroup>').join('');
    }
    function controls() {
      const all=[...items.values()], ts=[...new Set(all.flatMap(i=>i.tags))].sort((a,b)=>(tags[a]||a).localeCompare(tags[b]||b,'zh-CN'));
      const available=index.modeIndex.patches[patch(version)]?.modes || [];
      const offered=Object.fromEntries(Object.entries(modes).filter(([id])=>id!=='classic' || available.includes(id)));
      const keys=[['当前版本',index.builds[0]],['神话终章',index.builds.find(b=>patch(b.v)==='13.24')],['神话之前',index.builds.find(b=>patch(b.v)==='10.22')],['最早档案',byVersion.get(index.earliest)]];
      const selected=byVersion.get(version), client=index.clients[patch(version)];
      const field= (title,key,arr)=>control(title,'<select data-ib-filter="'+key+'">'+option('','全部',filters[key])+arr.map(([k,v])=>option(k,v,filters[key])).join('')+'</select>');
      return '<div class="ib-head"><div><h3>装备图鉴</h3><p>'+esc(era(version))+' · '+esc(patchLabel(version))+'</p></div><strong>'+items.size+' <small>件装备与道具</small></strong></div>'+
        '<div class="ib-controls"><div class="ib-fields">'+control('资料版本','<select data-ib-version>'+versionSelect()+'</select>')+control('搜索装备','<input type="search" data-ib-search placeholder="装备名、编号、属性或效果" value="'+esc(filters.query)+'">')+
        field('装备品级','rarity',Object.entries(rarities))+field('装备属性','tag',ts.map(t=>[t,tags[t]||t]))+'</div>'+
        filterRow('游戏模式','mode',offered,filters.mode,available)+
        '<div class="ib-jumps">'+keys.filter(([,b])=>b).map(([name,b])=>'<button type="button" data-ib-jump="'+b.v+'">'+name+' <span>'+esc(patchLabel(b.v))+'</span></button>').join('')+'</div>'+
        filterRow('合成阶段','stage',stages,filters.stage)+filterRow('分路索引','lane',lanes,filters.lane)+
        '<p class="ib-hint" data-ib-hint></p><details class="ib-sources"><summary>版本覆盖与分类依据</summary>'+
        '<p>共收录 Riot 版本目录中的 '+index.builds.length+' 个数字构建，覆盖 '+index.patchCount+' 个版本号。最早入口 '+esc(index.builds.at(-1).v)+' 返回 '+esc(index.earliest)+' 的相同装备文件。'+
        (selected.payload && selected.v!==selected.payload ? '所选入口文件内版本为 '+esc(selected.payload)+'。' : '')+
        '小件、中件和成装按该版商店品级及配方归类；史诗、传说和神话取自同补丁客户端品级或明确的神话被动。起始装备、消耗品和独立条目也保留在目录中。</p>'+
        '<p>分路索引先匹配具名任务。当前版本有适用英雄的装备按国服英雄分路归类；其余峡谷装备按所列属性检索。每件装备可匹配多个位置。</p>'+
        '<p>游戏模式按同补丁客户端的模式装备清单核对，普通大乱斗、海斗及经典海斗分别判定。专属装备优先展示，共用装备随后；海克斯升级形态与任务奖励保留获取条件。未取得模式档案的早期版本仍可通过全部资料浏览。</p>'+
        '<div>'+sourceLink(index.versionsURL,'Riot 版本目录')+sourceLink(riot+version+'/data/zh_CN/item.json','本版中文装备')+
        [...new Set(items.modeSources.map(s=>s.url))].map((url,n)=>sourceLink(url,'模式装备清单 '+(n+1))).join('')+
        (client?sourceLink(client.url,'同补丁客户端品级 · CommunityDragon 镜像'):'')+(index.atlas?.version===version?sourceLink('https://game.gtimg.cn/images/lol/act/img/js/items/items.js','国服补充资料'):'')+'</div></details></div>'+
        '<div data-ib-results></div>';
    }
    function hint() {
      const hint=book.querySelector('[data-ib-hint]');
      if (!hint) return;
      const current=index.atlas?.version===version;
      const verified=index.modeIndex.patches[patch(version)];
      const modeHint=verified ? (filters.mode==='all'?'选择游戏模式查看专属与共用装备。':modes[filters.mode]+(verified.modes.includes('aram')?' · 专属装备优先，共用装备随后。':' · 按该版本模式清单展示。')):'该早期版本暂无可核验的模式清单，全部历史装备仍可浏览。';
      const laneFilter=book.querySelector('.ib-filter[aria-label="分路索引"]');
      if (laneFilter) laneFilter.hidden=!['all','sr'].includes(filters.mode);
      if (!['all','sr'].includes(filters.mode)) {hint.textContent=modeHint;return;}
      hint.textContent=modeHint+' '+(filters.lane==='all' ? (current?'分路索引按任务、适用英雄分路和装备属性匹配。':'分路索引按任务和装备属性匹配。') :
        lanes[filters.lane]+'筛选 · 匹配分路任务'+(current?'、国服适用英雄分路':'')+'或峡谷装备标签（'+laneTags[filters.lane].map(t=>tags[t]).filter((s,j,a)=>a.indexOf(s)===j).join('、')+'）。');
    }
    function sortKey(i) {return i.name && i.buyable && i.price>0 && i.modes.includes('sr') ? 0 : i.name && i.text ? 1 : 2;}
    function groupKey(i) {return filters.mode==='all'?0:exclusive(i,filters.mode)?0:1;}
    function results() {
      const out=book.querySelector('[data-ib-results]');if(!out) return;
      const q=normalize(filters.query), filtered=[...items.values()].filter(i=>
        (!q || i.search.includes(q)) && (filters.stage==='all' || i.stage===filters.stage) &&
        (!filters.rarity || i.rarity===filters.rarity) && (filters.lane==='all' || position(i,filters.lane)) &&
        (!filters.tag || i.tags.includes(filters.tag)) && (filters.mode==='all' || i.modes.includes(filters.mode))
      ).sort((a,b)=>groupKey(a)-groupKey(b) || (filters.mode==='all'?0:Number(!!b.reward)-Number(!!a.reward) || Number(!!b.variantOf)-Number(!!a.variantOf)) || sortKey(a)-sortKey(b) || (typeof a.id==='number' && typeof b.id==='number' ? a.id-b.id : String(a.id).localeCompare(String(b.id))));
      const pages=Math.max(1,Math.ceil(filtered.length/pageSize));filters.page=Math.min(Math.max(0,filters.page),pages-1);
      const pag='<div class="ib-pages"><button type="button" data-ib-page="-1" aria-label="上一页"'+(filters.page===0?' disabled':'')+'>←</button>'+
        '<span>'+(filters.page+1)+' / '+pages+'</span><button type="button" data-ib-page="1" aria-label="下一页"'+(filters.page+1===pages?' disabled':'')+'>→</button></div>';
      const shown=filtered.slice(filters.page*pageSize,(filters.page+1)*pageSize);
      out.innerHTML='<div class="ib-count"><span role="status">'+filtered.length+' 件匹配</span>'+(pages>1?pag:'')+'</div>'+
        (filtered.length?'<div class="atlas-items ib-grid">'+shown.map((i,n)=>
          (filters.mode!=='all' && (!n || groupKey(shown[n-1])!==groupKey(i))?'<h4 class="ib-section-title">'+(exclusive(i,filters.mode)?modes[filters.mode]+'专属装备':i.exclusivityKnown?'共用装备':modes[filters.mode]+'可用装备')+'</h4>':'')+card(i,items,version,false,filters.lane)).join('')+'</div>':empty('没有符合这些条件的装备。'));
      hint();
    }
    function list(restore) {
      detailHistory=[];book.innerHTML=controls();results();
      if (restore) book.querySelector('[data-ib-open="'+CSS.escape(String(restore))+'"]')?.focus({preventScroll:true});
    }
    function detail(id) {
      const i=items.get(id);if (!i) return;
      detailHistory.push(id);
      book.innerHTML='<div class="ib-detail-nav"><button type="button" class="ib-action" data-ib-back>← '+(detailHistory.length>1?'上件装备':'返回列表')+'</button>'+
        (detailHistory.length>1?'<button type="button" class="ib-action" data-ib-list>返回列表</button>':'')+'<small>'+esc(patchLabel(version))+'</small></div>'+card(i,items,version,true,filters.lane);
      const title=book.querySelector('h4');title.tabIndex=-1;title.focus({preventScroll:true});book.scrollIntoView({block:'start'});
    }
    async function load(v) {
      const seq=++navigation;book.innerHTML=empty('正在读取 '+v+' 装备…');
      try {
        const result=await recordsFor(index,byVersion.get(v));
        if (!alive() || seq!==navigation) return;
        items=result;version=v;savedVersion=v;filters.page=0;
        if (![...items.values()].some(i=>i.tags.includes(filters.tag))) filters.tag='';
        if (!index.modeIndex.patches[patch(v)]?.modes.includes(filters.mode)) filters.mode='all';
        list();
      } catch {if (alive() && seq===navigation) renderFailure(()=>load(v));}
    }
    book.addEventListener('error',e=>{
      const img=e.target;
      if (img.matches?.('img[data-item-icon]') && !img.hasAttribute('data-failed')) {img.setAttribute('data-failed','');img.src=fallback;}
    },true);
    book.oninput=e=>{if(e.target.matches('[data-ib-search]')){filters.query=e.target.value;filters.page=0;results();}};
    book.onchange=e=>{
      if (e.target.matches('[data-ib-version]')) {load(e.target.value);return;}
      const key=e.target.dataset.ibFilter;
      if (['rarity','tag'].includes(key)) {filters[key]=e.target.value;filters.page=0;results();}
    };
    book.onclick=e=>{
      const b=e.target.closest('button');if (!b) return;
      if (b.hasAttribute('data-ib-jump')) {load(b.dataset.ibJump);return;}
      if (b.hasAttribute('data-ib-open')) {detail(itemKey(b.dataset.ibOpen));return;}
      if (b.hasAttribute('data-ib-list')) {list(detailHistory[0]);return;}
      if (b.hasAttribute('data-ib-back')) {
        const last=detailHistory.pop();
        if (detailHistory.length) detail(detailHistory.pop()); else list(last);
        return;
      }
      if (b.hasAttribute('data-ib-page')) {filters.page+=Number(b.dataset.ibPage);results();book.querySelector('.ib-count')?.scrollIntoView({block:'nearest'});return;}
      for (const key of ['stage','lane','mode']) {
        const attr='data-ib-'+key;
        if (!b.hasAttribute(attr)) continue;
        filters[key]=b.getAttribute(attr);filters.page=0;
        if (key==='mode' && !['sr','all'].includes(filters.mode)) {
          filters.lane='all';
          for (const chip of book.querySelectorAll('[data-ib-lane]')) chip.setAttribute('aria-pressed',String(chip.dataset.ibLane==='all'));
        }
        for (const chip of book.querySelectorAll('['+attr+']')) chip.setAttribute('aria-pressed',String(chip===b));
        results();
      }
    };
    book.innerHTML=empty('正在读取装备版本目录…');
    try {
      index=await indexData();if(!alive()) return;
      byVersion=new Map(index.builds.map(b=>[b.v,b]));
      await load(byVersion.has(savedVersion)?savedVersion:index.builds[0].v);
    } catch {if(alive()) renderFailure(()=>mount(host));}
  }
  window.ItemsBook=Object.freeze({mount});
})();
