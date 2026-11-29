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
