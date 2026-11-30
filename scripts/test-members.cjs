const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),{chromium}=require('../tmp/browser/node_modules/playwright'),base='http://members.test';
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:'C:/Users/admin/AppData/Local/ms-playwright/chromium-1217/chrome-win64/chrome.exe'});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:1024},reducedMotion:'reduce'}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  const noticeVersion=JSON.parse(fs.readFileSync(path.join(root,'web/ui/site-updates.json'),'utf8')).version;
  await page.addInitScript(version=>localStorage.setItem('haidou.notice.'+version+'.1234567890abcdef1234567890abcdef','hidden'),noticeVersion);
  let user={id:'1234567890abcdef1234567890abcdef',username:'fixture_login',nickname:'开黑测试员',avatar_version:'',is_admin:true,email_verified:false},authenticated=true,scenario='one',avatar=null,saveFail=false;
  const calls=[],rankCalls=[];
  const sourceManifest=JSON.parse(fs.readFileSync(path.join(root,'web/ui/bundle-sources.json'),'utf8'));
  await page.route(base+'/**',async route=>{
   const u=new URL(route.request().url()),p=u.pathname;
   if(p.startsWith('/api/v2/')){
    if(!authenticated)return route.fulfill({status:401,json:{error:'login required'}});
    if(p.endsWith('/auth/me'))return route.fulfill({json:{user,csrf:'fixture-csrf'}});
    if(p.endsWith('/accounts'))return route.fulfill({json:{items:[]}});
    if(p.endsWith('/members/me')){
     const b=route.request().postDataJSON();assert.equal(route.request().headers()['x-csrf-token'],'fixture-csrf');calls.push(b);
     if(saveFail)return route.fulfill({status:400,json:{error:'invalid nickname'}});
     user={...user,nickname:b.nickname};if(b.avatar_png){avatar=Buffer.from(b.avatar_png,'base64');assert(avatar.length<131072);assert.equal(avatar.subarray(1,4).toString(),'PNG');user.avatar_version=crypto.createHash('sha256').update(avatar).digest('hex')};if(b.clear_avatar){avatar=null;user.avatar_version=''}
     return route.fulfill({json:{user}});
    }
    if(p.endsWith('/avatar'))return route.fulfill(avatar?{contentType:'image/png',body:avatar}:{status:404,body:''});
    if(p.endsWith('/member-rankings')){
     const metric=u.searchParams.get('metric'),n=({zero:0,one:1,two:2,many:8,highlights:5})[scenario],avg=metric.endsWith('avg');
     rankCalls.push(u.searchParams);
     const pageSize=5,pageNumber=Number(u.searchParams.get('page'));
     if (['skin_count','skin_value'].includes(metric)) {
      assert.equal(u.searchParams.get('period'),'all');
      assert.equal(u.searchParams.has('patch'),false);
      const valued=metric==='skin_value', identities=[
       ['冻雨','A3',16,13,525.75,1,320],['风廊','C2',8,0,null,0,480],['海风','B1',0,0,0,0,0],['苍蓝','UU',0,0,null,2,null],['空格','TT',null,0,null,0,null]
      ];
      const all=identities.map(([game_name,tag_line,skin_count,priced_count,market_value,unknown_count,points])=>({
       game_name,tag_line,platform_id:'HN1',is_self:true,
       collection:skin_count===null?null:{skin_count,priced_count,market_value,unknown_count,observed_at:'2026-11-29T10:00:00Z'},
       value:valued?points:skin_count===0&&unknown_count?null:skin_count,rank:null
      }));
      const exposed=scenario==='no-inventory'?all.slice(-1):scenario==='no-prices'?[all[1]]:all;
      const items=exposed.filter(row=>row.value!==null).sort((a,b)=>b.value-a.value);
      items.forEach((row,i)=>{row.rank=i+1});
      return route.fulfill({json:{metric,period:'all',patch:'',page:1,page_size:50,total:items.length,participants:exposed.filter(row=>row.collection).length,minimum_games:0,patches:[],items,my_accounts:exposed,price_unit:'Q币',price_basis:'腾讯道聚城永久皮肤公开标价',price_as_of:'2026-11-30',score_basis:'每款永久皮肤按品质计分，待补品质采用基础分。',score_limited_bonus:10,score_tiers:[{label:'基础',points:10},{label:'稀有',points:15},{label:'史诗',points:25},{label:'传说',points:40},{label:'神话',points:60},{label:'终极',points:80},{label:'圣堂',points:120},{label:'殿堂典藏',points:160}]}});
     }
     const rows=Array.from({length:n},(_,i)=>({
      game_name:i<2?'同名<队友>':'长名字测试游戏账号'+i,tag_line:i<2?'A1':'XYZ'+i,platform_id:i===1?'HN2':'HN1',
      rank:i<2?1:i+1,value:metric==='longest_game'?3751:metric==='champion_pool'?25:metric==='assists_peak'?67:100-(i<2?0:i),
      games:100-i,wins:50-i,samples:100-i,is_self:i<2
     }));
     const unranked={game_name:'待上榜的号',tag_line:'T',platform_id:'HN1',rank:null,samples:0,games:0,wins:0,is_self:true};
     if (scenario==='highlights') {
      const names=['深巷猫','午后晴空','银河漫游','纸飞机','野莓汽水'];
      rows.forEach((row,i)=>Object.assign(row,{game_name:names[i],tag_line:['0712','CC28','X095','LUNE','8110'][i],rank:i+1,value:[76,72,68,64,58][i],is_self:i===1}));
     }
     return route.fulfill({json:{metric,period:u.searchParams.get('period'),patch:u.searchParams.get('patch')||'',page:pageNumber,page_size:pageSize,total:n,participants:n,minimum_games:avg?5:1,patches:['16.23','16.22','15.24'],items:rows.slice((pageNumber-1)*pageSize,pageNumber*pageSize),my_accounts:rows.length?rows.filter(r=>r.is_self):[unranked]}});
    }
    if(p.endsWith('/auth/email'))return route.fulfill({json:{configured:true,bound:false,can_send:true}});
    if(p.endsWith('/auth/logout-all')){assert.equal(route.request().headers()['x-csrf-token'],'fixture-csrf');authenticated=false;return route.fulfill({json:{logged_out:true,all_devices:true}})}
    if(p.endsWith('/admin/overview'))return route.fulfill({json:{users:2,tables:[],actions:[]}});
    return route.fulfill({status:404,json:{error:'fixture'}});
   }
   if(p==='/data-catalog/announcements/patches.json')return route.fulfill({json:{'16.23':'26.23','16.22':'26.22','15.24':'15.24'}});
   const f=path.resolve(root,'web',p==='/'?'index.html':decodeURIComponent(p).slice(1));assert(f.startsWith(path.join(root,'web')+path.sep));
   if(!fs.existsSync(f)||!fs.statSync(f).isFile())return route.fulfill({status:404,body:''});
   if (p==='/' && !process.env.MEMBER_TEST_BUNDLED) {
    const tags=[...sourceManifest.css.map(h=>'<link rel="stylesheet" href="'+h+'">'),...sourceManifest.js.concat('/app.js').map(h=>'<script defer src="'+h+'"></script>')];
    const html=fs.readFileSync(f,'utf8').replace(/<!-- site-bundle:start -->[\s\S]*?<!-- site-bundle:end -->/,tags.join('\n'));
    return route.fulfill({contentType:'text/html',body:html});
   }
   const mime={'.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.svg':'image/svg+xml','.ttf':'font/ttf'};
   return route.fulfill({contentType:mime[path.extname(f)]||'text/html',body:fs.readFileSync(f)});
  });
  await page.goto(base+'/#/settings');await page.locator('.member-profile-form').waitFor();
  assert.match(await page.locator('#sessionButton').innerText(),/开黑测试员/);assert.equal(await page.locator('#filterBar').isVisible(),false);
  await page.locator('input[name=nickname]').fill('<玩家> & 队友');await page.locator('.member-profile-form [type=submit]').click();await page.waitForFunction(()=>document.querySelector('#sessionButton').textContent.includes('<玩家> & 队友'));assert.equal(await page.locator('#sessionButton 玩家').count(),0);
  const data=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=80;const x=c.getContext('2d');x.fillStyle='#00c2ff';x.fillRect(0,0,80,80);return c.toDataURL('image/png').split(',')[1]});
  await page.locator('input[type=file]').setInputFiles({name:'avatar.png',mimeType:'image/png',buffer:Buffer.from(data,'base64')});await page.waitForFunction(()=>document.querySelector('.member-result')?.textContent.includes('头像准备好了'));
  await page.locator('.member-profile-form [type=submit]').click();await page.locator('#sessionButton img').waitFor();assert(avatar);
  await page.reload();await page.locator('.member-profile-form').waitFor();assert.equal(await page.locator('input[name=nickname]').inputValue(),'<玩家> & 队友');assert.equal(await page.locator('.member-avatar-preview img').count(),1);
  fs.mkdirSync(path.join(root,'output/playwright'),{recursive:true});await page.screenshot({path:path.join(root,'output/playwright/member-center-desktop.png'),fullPage:true});
  saveFail=true;await page.locator('input[name=nickname]').fill('失败测试');await page.locator('.member-profile-form [type=submit]').click();await page.waitForFunction(()=>document.querySelector('.member-result')?.textContent.includes('请求信息'));assert.equal(await page.locator('input[name=nickname]').inputValue(),'失败测试');saveFail=false;
  await page.locator('[data-member-tab=games]').click();await page.locator('.sec-bound-panel').waitFor();assert.equal(await page.locator('#memberCenter .sec-security-panel').count(),0);
  await page.locator('[data-member-tab=security]').click();assert(await page.locator('#memberCenter [data-account-tool=password]').isVisible());assert.match(await page.locator('.member-security-list').innerText(),/站长可选择绑定邮箱/);
  await page.locator('#navRail [data-nav-rail][data-view=rankings]').click();await page.locator('.member-rank-row').waitFor();assert.equal(await page.locator('.member-rank-row').count(),1);assert.match(await page.locator('.member-rank-summary').innerText(),/1 个游戏账号上榜/);
  assert.equal(await page.locator('.rank-player strong').innerText(),'同名<队友>#A1');
  assert.equal(await page.locator('h1').innerText(),'排行榜↗');
  assert.equal(await page.locator('.rank-player img,.rank-player 队友').count(),0);
  assert(!((await page.locator('#memberRanks').innerText()).includes(user.nickname)));assert.equal(await page.locator('.member-rank-row.is-me').count(),1);
  await page.screenshot({path:path.join(root,'output/playwright/member-ranks-one.png'),fullPage:true});
  scenario='two';await page.locator('[data-rank-refresh]').click();await page.waitForFunction(()=>document.querySelectorAll('.member-rank-row').length===2);assert.deepEqual(await page.locator('.rank-number').allTextContents(),['★01','★01']);
  assert.deepEqual(await page.locator('.rank-platform').allTextContents(),['HN1','HN2']);assert.equal(await page.locator('.member-rank-row.is-me').count(),2);
  await page.locator('.rank-own-card summary').click();assert.equal(await page.locator('.rank-own-card li:visible').count(),2);
  await page.locator('[data-rank-category=highlights]').click();await page.waitForFunction(()=>document.querySelector('.rank-value')?.textContent==='67助攻');
  scenario='highlights';await page.locator('[data-rank-refresh]').click();await page.waitForFunction(()=>document.querySelectorAll('.member-rank-row').length===5);
  assert.equal(await page.locator('.member-rank-row.is-first').count(),1);
  const ranks=page.locator('#memberRanks');
  assert.equal(await ranks.locator('.rank-metric h2').innerText(),'助攻之王');
  assert.equal(await ranks.locator('.member-rank-list>header').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(17, 17, 17)');
  await ranks.screenshot({path:path.join(root,'output/playwright/rankings-highlights-desktop.png')});
  await page.setViewportSize({width:390,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  // Fixed page navigation belongs outside a screenshot clipped to this component.
  await ranks.screenshot({path:path.join(root,'output/playwright/rankings-highlights-mobile.png'),style:'.topbar,.mobile-nav,#navToggle {visibility:hidden!important}'});
  await page.setViewportSize({width:1440,height:1024});scenario='two';
  await page.locator('[data-rank-kind=longest_game]').click();await page.waitForFunction(()=>document.querySelector('.rank-value')?.textContent==='62:31分:秒');
  await page.locator('[data-rank-kind=champion_pool]').click();await page.waitForFunction(()=>document.querySelector('.rank-value')?.textContent==='25位英雄');
  await page.locator('[data-rank-category=damage]').click();await page.waitForFunction(()=>document.querySelector('#memberRanks').getAttribute('aria-busy')==='false');await page.locator('[data-rank-kind=damage_avg]').click();await page.waitForFunction(()=>document.querySelector('.member-rank-summary')?.textContent.includes('5 场'));await page.selectOption('[data-rank-period]','30d');await page.waitForFunction(()=>document.querySelector('#memberRanks').getAttribute('aria-busy')==='false');await page.selectOption('[data-rank-patch]','15.24');await page.waitForFunction(()=>document.querySelector('.member-rank-summary')?.textContent.includes('15.24'));
  const switchRank = async selector => {
   await ranks.locator(selector).click();
   await page.waitForFunction(()=>document.querySelector('#memberRanks').getAttribute('aria-busy')==='false');
  };
  const artURLs=new Set();
  for(const [category,kinds] of Object.entries({games:['games'],damage:['damage_total','damage_avg'],taken:['taken_total','taken_avg'],highlights:['assists_peak','longest_game','champion_pool'],skins:['skin_count','skin_value']})) {
   await switchRank('[data-rank-category="'+category+'"]');
   for(const [index,kind] of kinds.entries()) {
    if(index) await switchRank('[data-rank-kind="'+kind+'"]');
    assert.equal(await ranks.getAttribute('data-rank-metric'),kind);
    const imageURL=await ranks.locator('.rank-splash').evaluate(async el=>{
     const css=getComputedStyle(el,'::before').backgroundImage;
     const href=/url\(["']?([^"')]+)["']?\)/.exec(css)?.[1];
     if (!href) throw new Error('Missing leaderboard artwork: '+css);
     const image=new Image(); image.src=href; await image.decode(); return href;
    });
    assert(!artURLs.has(imageURL),'Repeated representative splash: '+kind);artURLs.add(imageURL);
   }
  }
  assert.equal(artURLs.size,10);
  assert.equal(await ranks.locator('[data-rank-period],[data-rank-patch]').count(),0);
  assert.equal(await ranks.locator('.member-rank-row').count(),3);
  assert.deepEqual(await ranks.locator('.rank-value').allTextContents(),['480分','320分','0分']);
  assert.match(await ranks.locator('.rank-player').first().innerText(),/暂无商城参考价/);
  assert.match(await ranks.locator('.rank-player').nth(1).innerText(),/525.75 Q币 · 13 \/ 16 款有标价/);
  await ranks.locator('.rank-score-rules summary').click();
  assert.match(await ranks.locator('.rank-score-rules').innerText(),/腾讯道聚城永久皮肤公开标价/);
  assert.equal(await ranks.locator('.rank-score-rules li').count(),8);assert.match(await ranks.locator('.rank-score-rules').innerText(),/额外加 10 分/);
  await ranks.locator('.rank-score-rules summary').click();
  await ranks.locator('.rank-own-card summary').click();
  const ownSummary=await ranks.locator('.rank-own-card').innerText();
  assert.match(ownSummary,/尚未同步藏品/);assert.match(ownSummary,/藏品待识别/);
  assert.equal(await ranks.locator('.rank-own-card time[datetime="2026-11-29T10:00:00Z"]').count(),4);
  assert.match(ownSummary,/最近采集\s+2026\/11\/29 \d{2}:\d{2}/);
  await ranks.locator('.rank-own-card summary').click();
  await ranks.screenshot({path:path.join(root,'output/playwright/rankings-skin-value-desktop.png')});
  await page.setViewportSize({width:390,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.match(await ranks.locator('.rank-player').first().innerText(),/暂无商城参考价/);
  await ranks.screenshot({path:path.join(root,'output/playwright/rankings-skin-value-mobile.png'),style:'.topbar,.mobile-nav,#navToggle {visibility:hidden!important}'});
  await switchRank('[data-rank-kind="skin_count"]');
  assert.deepEqual(await ranks.locator('.rank-value').allTextContents(),['16款','8款','0款']);
  scenario='no-inventory';await switchRank('[data-rank-refresh]');assert.match(await ranks.locator('.rank-empty-callout').innerText(),/还没有游戏账号同步藏品/);
  scenario='no-prices';await switchRank('[data-rank-kind="skin_value"]');assert.equal(await ranks.locator('.rank-value').first().textContent(),'480分');
  scenario='many';await page.setViewportSize({width:1440,height:1024});await switchRank('[data-rank-category="damage"]');await switchRank('[data-rank-kind="damage_avg"]');
  assert.equal(await ranks.locator('[data-rank-period]').inputValue(),'30d');assert.equal(await ranks.locator('[data-rank-patch]').inputValue(),'15.24');
  scenario='many';await page.locator('[data-rank-refresh]').click();await page.waitForFunction(()=>document.querySelectorAll('.member-rank-row').length===5);await page.locator('[data-rank-next]').click();await page.waitForFunction(()=>document.querySelectorAll('.member-rank-row').length===3);assert.equal(await page.locator('.member-rank-row.is-me').count(),0);await page.locator('.rank-own-card summary').click();assert.equal(await page.locator('.rank-own-card li:visible').count(),2);await page.screenshot({path:path.join(root,'output/playwright/member-ranks-desktop.png'),fullPage:true});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.setViewportSize({width:390,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:path.join(root,'output/playwright/member-ranks-mobile.png'),fullPage:true});
  scenario='zero';await page.locator('[data-rank-refresh]').click();await page.locator('.rank-empty-callout').waitFor();assert.equal(await page.locator('.member-rank-row').count(),0);assert.match(await page.locator('.rank-own-card').innerText(),/还差 5 场有效记录/);
  await page.locator('#sessionButton').click();await page.locator('#accountMenu [data-account-menu-action=profile]').click();await page.locator('.member-profile-form').waitFor();assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:path.join(root,'output/playwright/member-center-mobile.png'),fullPage:true});
  await page.locator('[data-clear-avatar]').click();await page.locator('.member-profile-form [type=submit]').click();await page.waitForFunction(()=>!document.querySelector('#sessionButton img'));assert.equal(avatar,null);
  await page.locator('[data-member-tab=security]').click();await page.locator('[data-member-revoke]').click();await page.locator('[data-member-revoke]').click();await page.locator('#authDialog[open]').waitFor();assert.equal(await page.locator('#sessionButton').innerText(),'账号登录');assert.equal(await page.locator('.member-security').count(),0);assert.deepEqual(errors,[]);
  assert(rankCalls.some(q=>q.get('metric')==='damage_avg'&&q.get('period')==='30d'&&q.get('patch')==='15.24'&&q.get('page')==='2'));
  console.log('PASS: member profiles, tied game accounts, scoped metrics, ten distinct decoded splashes, permanent skin counts, partial pricing, unpriced vs zero vs unsynced collections, mobile width and logout; '+calls.length+' profile writes');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
