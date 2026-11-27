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
    heroes: {query:'', role:'', page:0}, items: {query:'', tag:'', map:'', page:0},
    notices: {query:'', kind:'', year:'', page:0}, detailID:0, account:'', mine:false, mineSkins:false
  };
  const categories = {Damage:'攻击力',SpellDamage:'法术强度',CriticalStrike:'暴击',AttackSpeed:'攻击速度',AbilityHaste:'技能急速',Armor:'护甲',SpellBlock:'魔法抗性',Health:'生命值',Mana:'法力',Boots:'鞋子',Vision:'视野',Consumable:'消耗品',LifeSteal:'生命偷取',ArmorPenetration:'护甲穿透',MagicPenetration:'法术穿透'};
  const maps = {'11':'召唤师峡谷', '12':'嚎哭深渊', '30':'斗魂竞技场'};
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
      if (key==='mine') {state.mine=e.target.value==='mine';filters.page=0;render();}
      else if(key&&key!=='query'&&Object.hasOwn(filters,key)){filters[key]=e.target.value;filters.page=0;render();}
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
  function resourceHeader(title, count, patch) {
    return `<header class="atlas-heading"><div><h3>${esc(title)}</h3><span>图鉴版本 ${esc(patchLabel(patch))}</span></div><strong class="num">${esc(count)}</strong></header>`;
  }
  function localPath(index, file) {
    if (!/^\d+\.\d+\.\d+$/.test(index.version)) throw Error('图鉴版本格式错误');
    return root+index.version+'/'+file+'.json';
  }
  function availableCollection(c) {
    return c?.available===true && Array.isArray(c.champion_ids) && Array.isArray(c.skin_ids);
  }
  function renderHeroes(host, index, collection, openHero) {
    const filters=state.heroes, permitted=availableCollection(collection);
    const owned=new Set(permitted?collection.champion_ids.map(Number):[]);
    const sorted=index.champions.slice().sort((a,b)=>a.name.localeCompare(b.name,'zh-CN'));
    const roles=[...new Set(sorted.flatMap(c=>c.roles))];
    const controls=label('搜索英雄',search(filters.query,'英雄名、称号、英文名或编号'))+
      label('职业',select('role',[['','全部职业'],...roles.map(r=>[r,r])],filters.role))+
      (permitted?label('英雄范围',select('mine',[['all','全部公开英雄'],['mine','我的英雄']],state.mine?'mine':'all')):'');
    browser(host,filters,controls,()=>{
      const filtered=sorted.filter(h=>(!permitted||!state.mine||owned.has(h.id))&&(!filters.role||h.roles.includes(filters.role))&&norm([h.name,h.title,h.alias,h.id].join(' ')).includes(norm(filters.query)));
      const {page,bar}=pager(filtered,filters,'位英雄');
      return resourceHeader('英雄图鉴',index.champions.length,index.patch)+bar+
        (page.length?`<div class="atlas-heroes">${page.map(h=>`<button type="button" class="atlas-hero-card" data-atlas-hero="${esc(h.id)}">${img(h.image)}<span><small>${esc(h.title)}</small><strong>${esc(h.name)}</strong><em>${esc(h.roles.join(' / '))}</em></span><b aria-hidden="true">↗</b></button>`).join('')}</div>`:empty('没有符合条件的英雄。'));
    },e=>{const h=e.target.closest('[data-atlas-hero]');if(h)openHero(Number(h.dataset.atlasHero));});
  }
  function renderItems(host, index, records) {
    const filters=state.items, lookup=new Map(records.map(i=>[i.id,i]));
    const priority=i=>i.name&&i.buyable&&i.price>0&&i.maps?.includes(11)?0:i.name&&i.text?1:2;
    const sorted=records.slice().sort((a,b)=>priority(a)-priority(b)||a.id-b.id);
    const mapNames=[...new Set([...Object.values(maps),...records.flatMap(i=>i.map_names||[])])].filter(m=>m!=='未知');
    const controls=label('搜索装备',search(filters.query,'装备名、属性、效果或编号'))+
      label('属性',select('tag',[['','全部属性'],...Object.entries(categories)],filters.tag))+
      label('地图',select('map',[['','全部地图'],...mapNames.map(m=>[m,m])],filters.map));
    browser(host,filters,controls,()=>{
      const q=norm(filters.query);
      const filtered=sorted.filter(i=>(!filters.tag||i.tags?.includes(filters.tag))&&(!filters.map||i.map_names?.includes(filters.map)||i.maps?.some(m=>maps[m]===filters.map))&&(!q||norm([i.name,i.id,i.text,i.summary,i.brawl_text,i.keywords,...(i.tags||[]).map(t=>categories[t]||t)].join(' ')).includes(q)));
      const {page,bar}=pager(filtered,filters,'件道具');
      return resourceHeader('装备图鉴',records.length,index.patch)+bar+(page.length?`<div class="atlas-items">${page.map(i=>{
        const parts=(i.from||[]).map(id=>lookup.get(id)?.name||'#'+id);
        const mapNames=i.map_names?.filter(m=>m!=='未知')||i.maps?.map(m=>maps[m]).filter(Boolean)||[];
        const missingText=(mapNames.length?'地图：'+mapNames.join('、')+'。':'')+'官方目录尚未提供效果说明。';
        return `<article class="atlas-item"><header>${img(i.image)}<div><small>#${esc(i.id)}</small><h4>${esc(i.name||'未命名道具')}</h4></div></header><div class="atlas-item-body"><p>${esc(i.text||i.summary||missingText)}</p>${i.brawl_text?`<details><summary>大乱斗效果</summary><p>${esc(i.brawl_text)}</p></details>`:''}</div><footer>${i.reference?link(i.reference.url,i.reference.label):''}${Number.isFinite(i.price)?`<b>${i.price} 金币</b>`:''}${parts.length?`<details><summary>合成配方</summary><p>${esc(parts.join(' ＋ '))}</p></details>`:''}${i.source?`<small>${esc(i.source)}</small>`:''}</footer></article>`;
      }).join('')}</div>`:empty('没有符合条件的装备。'));
    });
  }
  function heroChanges(index, id, patches, hero) {
    const byID=new Map(index?.notices?.map(n=>[n.id,n]));
    const rows=(index?.champions?.[id]||[]).flatMap(change=>{
      const n=byID.get(change.notice_id);
      return n?[{mode:change.mode,date:n.published_at,label:n.display_patch||patchLabel(n.client_patch)||n.title,title:change.title,text:change.text,url:n.source_url}]:[];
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
  function heroDetail(host, index, hero, detail, collection, news, patches, back) {
    const owned=availableCollection(collection)?new Set(collection.skin_ids.map(Number)):null;
    const parents=new Map(detail.skins.filter(s=>s.parent===undefined).map(s=>[s.num,s]));
    host.innerHTML=`<div class="atlas-detail"><button type="button" class="atlas-back" data-atlas-back>← 英雄列表</button><header class="atlas-hero-heading">${img(hero.image)}<div><small>${esc(hero.title)} · ${esc(hero.roles.join(' / '))}</small><h3 tabindex="-1">${esc(hero.name)}</h3><span class="num">${esc(hero.alias)}</span></div></header><div class="atlas-gallery" data-gallery></div><div class="atlas-detail-grid"><div class="atlas-story"><section><h4>英雄故事</h4><p>${esc(detail.bio)}</p></section><section><h4>英雄技能</h4>${detail.abilities.map(a=>`<article class="atlas-ability">${img(a.image)}<div><h5><kbd>${esc(a.key)}</kbd> ${esc(a.name)}</h5><p>${esc(a.text)}</p></div></article>`).join('')}</section></div>${heroChanges(news,hero.id,patches,hero)}</div></div>`;
    const gallery=host.querySelector('[data-gallery]');
    const choices=()=>detail.skins.filter(s=>!owned||!state.mineSkins||owned.has(s.id));
    function renderGallery(selected=0) {
      const visible=choices(),skin=visible.find(s=>s.num===selected)||visible[0];
      const parent=skin?.parent===undefined?skin:parents.get(skin.parent);
      const riotArt=parent?sourceURL(hero.alias,parent.num):'';
      const art=parent?.art||riotArt;
      const options=visible.map(s=>option(s.num,(s.parent!==undefined?'炫彩 · ':'')+s.name,skin?.num)).join('');
      gallery.innerHTML=`<div class="atlas-gallery-bar"><div><h4>皮肤原画</h4><small>${parents.size} 款造型 · ${detail.skins.length-parents.size} 款炫彩</small></div>${owned?`<label>皮肤范围<select data-skin-owned>${option('all','全部公开皮肤',state.mineSkins?'mine':'all')}${option('mine','已拥有皮肤',state.mineSkins?'mine':'all')}</select></label>`:''}${visible.length?`<label>选择造型<select data-skin>${options}</select></label>`:''}</div>${skin?`<figure>${img(art,hero.name+' · '+(parent?.name||skin.name),false)}<figcaption><strong>${esc(skin.name)}</strong>${skin.parent!==undefined?`<small>所属皮肤原画 · ${esc(parent?.name||'')}</small>`:''}${link(art,'查看高清原画',imageHosts)}</figcaption></figure>`:empty('当前收藏未收录这位英雄的皮肤。')}`;
      const artwork=gallery.querySelector('figure img');
      if(artwork && art!==riotArt)artwork.dataset.alternates=[parent?.alternate_art,riotArt].filter(Boolean).join(' ');
      if(skin?.text)gallery.insertAdjacentHTML('beforeend',`<p class="atlas-skin-description">${esc(skin.text)}</p>`);
    }
    renderGallery();
    host.querySelector('.atlas-hero-heading h3').focus({preventScroll:true});
    host.onclick=e=>{if(e.target.closest('[data-atlas-back]'))back();};
    host.oninput=null;
    host.onchange=e=>{
      if(e.target.matches('[data-skin-owned]')) {state.mineSkins=e.target.value==='mine';renderGallery();gallery.querySelector('[data-skin-owned]')?.focus({preventScroll:true});}
      if(e.target.matches('[data-skin]')){renderGallery(Number(e.target.value));gallery.querySelector('[data-skin]')?.focus({preventScroll:true});}
    };
  }
  function renderNotices(host, index, refresh) {
    const filters=state.notices, notes=index.notices, byID=new Map(notes.map(n=>[String(n.id),n]));
    const years=[...new Set(notes.map(n=>String(n.published_at||'').slice(0,4)).filter(y=>/^\d{4}$/.test(y)))].sort().reverse();
    const controls=label('检索公告',search(filters.query,'标题、版本或日期'))+
      label('公告分类',select('kind',[['','全部公告'],...Object.entries(kinds)],filters.kind))+
      label('发布年份',select('year',[['','全部年份'],...years.map(y=>[y,y+' 年'])],filters.year));
    browser(host,filters,controls,()=>{
      const q=norm(filters.query);
      const filtered=notes.filter(n=>(!filters.kind||n.kind===filters.kind)&&(!filters.year||String(n.published_at).startsWith(filters.year))&&norm([n.title,n.display_patch,n.client_patch,n.published_at].join(' ')).includes(q));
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
    if(state.account!==String(ctx.account||'')){state.account=String(ctx.account||'');state.mine=false;state.mineSkins=false;}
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
      if (tab==='items') {
        const data=await json(localPath(index,'items'));
        if(live())renderItems(host,index,data);return;
      }
      const c=ctx.account&&ctx.account!=='all'&&ctx.api?await ctx.api('collection?account_id='+encodeURIComponent(ctx.account)).catch(()=>null):null;
      if(!live())return;
      let navigation=0;
      const list=(restoreID=0)=>{
        navigation++;state.detailID=0;
        renderHeroes(host,index,c,openHero);
        if(restoreID)host.querySelector(`[data-atlas-hero="${Number(restoreID)}"]`)?.focus({preventScroll:true});
      };
      async function openHero(id) {
        const hero=index.champions.find(h=>h.id===id);if(!hero)return;
        const step=++navigation;state.detailID=id;host.innerHTML=busy();
        try {
          const [detail,news]=await Promise.all([json(localPath(index,'champions/'+id)),archive().catch(()=>null)]);
          if(live()&&step===navigation)heroDetail(host,index,hero,detail,c,news,bundle?.patches||[],()=>list(id));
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
  window.GameAtlas=Object.freeze({mount});
})();
