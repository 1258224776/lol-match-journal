(() => {
  'use strict';

  const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const normalize = value => String(value ?? '').normalize('NFKC').toLocaleLowerCase('zh-CN').trim();
  const relativeImage = /^[0-9a-f]{2}\/[0-9a-f]{64}\.webp$/;
  const kinds = {skin:'皮肤', chroma:'炫彩', unknown:'未识别'};
  const editions = {standard:'常规模式',classic:'经典模式'};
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
  let catalogRequest;

  function catalog() {
    if (!catalogRequest) {
      catalogRequest = fetch('/ui/skin-data/index.json', {credentials:'omit',cache:'no-cache'}).then(async response => {
        if (!response.ok) throw Error('catalog');
        const data = await response.json();
        if (data.schema !== 'haidou-wardrobe/v1' || !Array.isArray(data.skins) || !data.heroes || !data.lines) throw Error('catalog');
        const byID=new Map(data.skins.map(skin => [skin.id,skin]));
        for(const [key,link] of Object.entries(data.aliases || {})){
          const id=Number(key), original=byID.get(link.target);
          if(!Number.isSafeInteger(id)||id<=0||byID.has(id)||!original||link.edition!=='classic')throw Error('inventory links');
          byID.set(id,{...original,id,canonicalID:link.target,edition:'classic',name:link.name||original.name});
        }
        return {...data, byID};
      }).catch(error => { catalogRequest = null; throw error; });
    }
    return catalogRequest;
  }

  function ownedItems(ids, data) {
    const rows=Array.from(new Set(ids), id => {
      const skin = data.byID.get(id);
      if (!skin) return {id, name:'未识别藏品 #' + id, kind:'unknown', hero:0, lines:[], heroName:'', terms:String(id),edition:'standard'};
      const origin = skin.kind === 'chroma' ? data.byID.get(skin.parent) : skin;
      const hero = data.heroes[skin.hero] || [];
      const lines = (origin?.lines || []).map(key => data.lines[key] || '系列 #' + key);
      const quality = origin?.rarity ? (rarities[origin.rarity] || origin.rarity) : '品质待核实';
      const mark = emblemName(origin?.emblem);
      const label = skin.name;
      return {...skin, edition:skin.edition||'standard', name:label, lines, quality, mark, heroName:hero[0] || '', origin,
        terms:normalize([id, label, ...hero, ...lines, quality, mark, origin?.name].join(' '))};
    }).filter(row=>row.kind!=='base');
    // Merge only explicit inventory aliases with the same art. Keep owned IDs
    // and modes on this account; an alias never grants its target's ownership.
    const groups=new Map();
    for(const row of rows.sort((a,b)=>a.id-b.id)){
      const key=[row.kind,row.hero,row.canonicalID||row.id,row.image].join('|');
      const existing=groups.get(key);
      if(existing){existing.ownedIDs.push(row.id);existing.editions=[...new Set([...existing.editions,row.edition])];existing.terms+=' '+row.terms;}
      else groups.set(key,{...row,ownedIDs:[row.id],editions:[row.edition]});
    }
    return [...groups.values()];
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
    const filters = {kind:'', query:'', hero:'', line:'', quality:'', mark:'', edition:'', page:0};
    const choice = (value,label) => '<option value="' + escape(value) + '">' + escape(label) + '</option>';
    const select = (key,label,options) => '<label><span>' + label + '</span><select data-wd-filter="' + key + '">' +
      choice('', '全部' + label) + options.map(([key,name]) => choice(key,name)).join('') + '</select></label>';
    const values = list => list.map(v => [v,v]);
    const counting = (label, value) => '<div><dt>' + label + '</dt><dd>' + value.toLocaleString('zh-CN') + '</dd></div>';
    const tab = (key, label, count) => '<button type="button" data-wd-kind="' + key + '" aria-pressed="' +
      (key === '') + '">' + label + '<span>' + count + '</span></button>';
    const sorted = [...items].sort((a,b) => Object.keys(kinds).indexOf(a.kind) - Object.keys(kinds).indexOf(b.kind) || a.id - b.id);
    const byID = new Map(items.map(row => [row.id,row]));
    const spotlight = sorted.find(s => s.kind === 'skin' && ['kExalted','kUltimate','kLegendary','kMythic','kTranscendent'].includes(s.rarity)) ||
      sorted.find(s => s.kind === 'skin');
    const cover = spotlight ? '<button type="button" class="wd-cover" data-wd-open="' + spotlight.id +
      '" aria-label="' + escape('放大原画：' + spotlight.name) + '">' + artwork(spotlight,true) +
      '<span><small>馆藏原画</small><b>' + escape(spotlight.name) + ' ↗</b></span></button>' : '';
    root.innerHTML = '<section class="wd-summary' + (cover ? ' wd-has-cover' : '') + '" aria-label="当前账号收藏概览"><div class="wd-identity"><span class="wd-account">' +
      escape(accountLabel) + '</span><h2>皮肤收藏</h2>' + (syncTime ? '<small>' + escape(syncTime) + '</small>' : '') +
      '</div><dl>' + counting('皮肤',counts.skin) + counting('炫彩',counts.chroma) +
      '</dl>' + cover + '</section><section class="wd-collection" aria-label="已拥有藏品"><div class="wd-tabs" aria-label="藏品类型">' +
      tab('','全部',items.length) + Object.entries(kinds).filter(([k]) => k !== 'unknown' || counts.unknown)
      .map(([key,label]) => tab(key,label,counts[key])).join('') +
      '</div><div class="wd-filters"><label class="wd-search"><span>搜索藏品</span><input type="search" data-wd-filter="query" placeholder="皮肤名、英雄或编号"></label>' +
      select('hero','英雄',Array.from(heroNames).sort((a,b) => byName(a[1],b[1]))) +
      select('line','系列',values(distinct(items.flatMap(s => !s.lines.length ? ['系列待核实'] : s.lines)))) +
      select('quality','品质',values(distinct(items.filter(s => s.kind !== 'unknown').map(s => s.quality)))) +
      select('mark','国服标签',values(distinct(items.map(s => s.mark)))) +
      (items.some(s=>s.editions.includes('classic'))?select('edition','模式',Object.entries(editions)):'')+
      '</div><div class="wd-results" aria-live="polite" aria-atomic="true"></div><div class="wd-gallery"></div>' +
      '<div class="wd-pager"></div></section><dialog class="wd-dialog" aria-labelledby="wd-detail-title"></dialog>';

    const results = root.querySelector('.wd-results'), gallery = root.querySelector('.wd-gallery');
    const pager = root.querySelector('.wd-pager'), dialog = root.querySelector('dialog');
    let filtered = [], selection = null;

    function galleryCard(row, index) {
      const display = row.kind === 'chroma' ? 'wd-model' : 'wd-splash';
      const tags = [kinds[row.kind],...row.editions.map(e=>editions[e])];
      if (row.kind === 'skin' && row.quality && row.quality !== '无品质标记') tags.push(row.quality);
      const subtitle = row.lines.join(' / ') || (row.kind === 'unknown' ? '图鉴暂缺资料' : '系列待核实');
      return '<div class="wd-card-frame"><button type="button" class="wd-card ' + display + '" data-wd-open="' + row.id + '"' +
        ' aria-label="' + escape('查看' + row.name) + '"><span class="wd-picture">' + artwork(row,index < 3) +
        '</span><span class="wd-card-copy"><span class="wd-card-top"><small>' + escape(row.heroName || '#' + row.id) +
        '</small><span class="wd-card-tags">' + tags.map(badge).join('') + '</span></span><strong>' + escape(row.name) +
        '</strong><span class="wd-series">' + escape(subtitle) + '</span></span></button></div>';
    }

    function draw() {
      const q = normalize(filters.query);
      filtered = sorted.filter(s => (!filters.edition || s.editions.includes(filters.edition)) && (!filters.kind || s.kind === filters.kind) && (!q || s.terms.includes(q)) &&
        (!filters.hero || String(s.hero) === filters.hero) &&
        (!filters.line || s.lines.includes(filters.line) || filters.line === '系列待核实' && !s.lines.length) &&
        (!filters.quality || s.quality === filters.quality) && (!filters.mark || s.mark === filters.mark));
      const pages = Math.ceil(filtered.length / pageSize);
      filters.page = Math.min(filters.page, Math.max(0, pages-1));
      const start = filters.page * pageSize;
      gallery.innerHTML = filtered.slice(start, start+pageSize).map(galleryCard).join('');
      results.textContent = filtered.length ? '已拥有 · ' + filtered.length.toLocaleString('zh-CN') + ' 件' : '没有符合条件的藏品';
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
      const meta = [[ '英雄', row.heroName ],[ '系列', row.lines.join(' / ') || ('系列待核实') ],
        [model ? '所属皮肤品质' : '品质',row.quality],
        [model ? '所属皮肤国服标签' : '国服标签',row.mark],[ '皮肤形态',row.stage ? '第 ' + row.stage + ' 阶' : '' ],
        [model ? '所属皮肤' : '',model ? row.origin?.name : ''],['模式',row.editions.map(e=>editions[e]).join(' / ')],['藏品编号',row.ownedIDs.join('、')]];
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
      const snapshot = await ctx.api('collection?account_id=' + encodeURIComponent(account));
      if (!active()) return;
      if (snapshot?.available === false) {
        message(root,'藏品尚未同步','登录该账号的游戏客户端，使用同步器读取永久拥有的皮肤和炫彩。',action('sync','同步藏品'));
        return;
      }
      if (snapshot?.available !== true || !Array.isArray(snapshot.skin_ids) ||
          !snapshot.skin_ids.every(id => Number.isSafeInteger(id) && id > 0)) throw Error('collection');
      if (!snapshot.skin_ids.length) {
        message(root,'尚无已记录的皮肤','当前账号的最近一次同步返回了空的永久皮肤清单。',action('sync','重新同步'));
        return;
      }
      const data = await catalog();
      if (active()) render(root,ownedItems(snapshot.skin_ids,data),snapshot,ctx);
    } catch {
      if (!active()) return;
      message(root,'收藏读取失败','暂时无法读取当前游戏账号的收藏。','<button type="button" class="wd-action">重新读取</button>');
      root.querySelector('button').onclick = () => { if (active()) mount(host,ctx); };
    }
  }
  window.Wardrobe = Object.freeze({mount});
})();
