/* Browser regression coverage for public game information using synthetic data. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),{chromium}=require(process.env.PLAYWRIGHT_MODULE||path.join(root,'tmp/browser/node_modules/playwright'));
const base='http://127.0.0.1:18080',prov={source_id:'tencent',game_patch:'16.23',stat_date:'2026-11-26',mode:'海克斯大乱斗',patch_inferred:true};
const augments=Object.fromEntries(Array.from({length:18},(_,i)=>[1001+i,{id:1001+i,name:i===1?'<img src=x onerror=alert(1)>':'测试强化 '+(i+1),description:'获得 @Health@ 点生命值。%i:cooldown%\n测试文字 <strong>仍应是文字</strong>',unresolved_values:true,tier:['kPrismatic','kGold','kSilver'][i%3],provenance:prov}]));
for(const a of Object.values(augments))a.provenance={...prov,game_patch:''};
augments[1005].tier='silver"><img src=x onerror="window.__tierXss=1"><span class="';
const bundle={schema:'haidou-data/v1',generated_at:'2026-11-27T02:00:00Z',game_patch:'16.23',display_patch:'26.23',catalogue:{augments,champions:{14:{id:14,name:'赛恩'},136:{id:136,name:'奥瑞利安·索尔'}},items:{3084:{id:3084,name:'心之钢'},2502:{id:2502,name:'无终恨意'},3083:{id:3083,name:'狂徒铠甲'}}},official:{source:'tencent',stat_date:'2026-11-26',game_patch:'16.23',patch_inferred:true,augments:Object.values(augments).map((a,i)=>({id:a.id,pick_rate:20-i,win_rate:56-i*.3,games:null,provenance:prov,recommended_heroes:[14,136]})),heroes:[],champion_details:{14:{id:14,provenance:prov,builds:[{kind:'core',items:[3084,2502,3083],pick_rate:13.58,win_rate:53.99,games:null,provenance:prov},{kind:'completed',items:[3084,2502,3083],pick_rate:5,win_rate:60,games:null,provenance:prov}],augments:[{id:1001,pick_rate:11.52,rating:'S',rank:1,provenance:prov}]}}},community:{source:'aramhex',license:'CC BY-NC 4.0',game_patch:'16.23',ruleset:'常规规则',champion_augments:{14:[{id:1001,pick_rate:12,win_rate:55,games:1000,wins:550,provenance:prov},{id:1003,pick_rate:1,win_rate:100,games:1,wins:1,provenance:prov}]},builds:{}},patches:[{patch:'16.23',display_name:'26.23',released_at:'2026-11-19',returned_mode:'海克斯大乱斗',source_url:'https://101.qq.com/',sections:[{key:'rune',title:'海克斯调整',entries:[{id:'a',title:'测试强化调整',text:'伤害：10 → 12\n<script>alert(1)</script>'}]}]},{patch:'15.21',display_name:'25.21',released_at:'2025-10-23',returned_mode:'all',source_url:'javascript:alert(1)',sections:[{key:'hero',title:'英雄调整',entries:[{id:'x',title:'旧版本全模式改动',text:'保留历史资料，不伪装成海斗专属。'}]}]}],sources:{}};
bundle.community.window_start='2026-11-24T17:00:00+08:00';
bundle.community.window_end='2026-11-26T09:00:00+08:00';
bundle.official.champion_details[14].builds[1].provenance={...prov,game_patch:'16.22'};
augments[1003].description='';
const noInlineNotice=/(?:腾讯|AramHex|creativecommons|CC BY-NC|来源|源端|素材版本|当前展示资料|当前公开说明|仅供[\u4e00-\u9fa5]*参考|动态数值以游戏内为准|替代版本)/i;
const bytes=Buffer.from(JSON.stringify(bundle)),hash=crypto.createHash('sha256').update(bytes).digest('hex');
const index={schema:'haidou-data-index/v1',current:{file:'snapshots/'+hash+'.json',sha256:hash,game_patch:'16.23'},history:[]};
const account={id:'public-fixture-account',puuid:'public-fixture-player',platform_id:'HN1',game_name:'资料验证',tag_line:'TEST'};
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM||'C:/Users/admin/AppData/Local/ms-playwright/chromium-1217/chrome-win64/chrome.exe'});
 const context=await browser.newContext({viewport:{width:1440,height:1040}}),errors=[];let fail=false,tamper=false,currentIndex=index,currentBytes=bytes;
 await context.route(base+'/**',async route=>{
  const u=new URL(route.request().url()),p=u.pathname;
  if(p==='/data-catalog/announcements/patches.json')return route.fulfill({json:{'16.23':'26.23','16.22':'26.22','15.21':'25.21'}});
  if(p==='/public-stats/snapshot.json')return route.fulfill({json:{source:'AramHex 测试来源',patch:'16.23',mode_label:'常规',snapshot_at:'2026-11-26T09:00:00+08:00',matches:500,rows:[[14,1001,45,25],[136,1001,5,5]]}});
  if(p==='/data-catalog/index.json')return route.fulfill(fail?{status:503,body:''}:{json:currentIndex});
  if(p.startsWith('/data-catalog/snapshots/'))return route.fulfill({body:tamper?Buffer.from(currentBytes.toString().replace('53.99','99.99')):currentBytes,contentType:'application/json'});
  if(p.startsWith('/api/v2/')){
   let d;if(p.endsWith('/auth/me'))d={user_id:'fixture',csrf:'fixture'};else if(p.endsWith('/accounts'))d={items:[account]};else if(p.endsWith('/patches'))d={items:['16.23']};else if(p.endsWith('/matches'))d={items:[],next_cursor:''};else if(p.endsWith('/profile'))d={games:0,wins:0};else if(p.endsWith('/insights'))d={games:0,companions:[],highlights:{},records:{longest:[],damage:[],taken:[]},heroes:[],unknown_team_games:0};else if(p.endsWith('/augments'))d={items:[{augment_id:1001,games:40,wins:20,win_rate:50,wilson_low:35.2,wilson_high:64.8}],source:'仅供统计参考'};else return route.fulfill({status:404,json:{error:'fixture'}});return route.fulfill({json:d});
  }
  const f=path.resolve(root,'web',p==='/'?'index.html':decodeURIComponent(p).slice(1));assert(f.startsWith(path.join(root,'web')+path.sep));
  if(!fs.existsSync(f)||!fs.statSync(f).isFile())return route.fulfill({status:404,body:''});
  const mime={'.js':'application/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.ttf':'font/ttf'};
  return route.fulfill({body:fs.readFileSync(f),contentType:mime[path.extname(f)]||'text/html'});
 });
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 const tab=async name=>{await page.locator('[data-public-tab="'+name+'"]').first().click();await page.waitForFunction(()=>document.querySelector('#publicLab')?.getAttribute('aria-busy')==='false');};
 try{
  await page.goto(base,{waitUntil:'networkidle'});await page.locator('.desktop-nav [data-view="leaderboard"]').click();await page.locator('.public-table tbody tr').first().waitFor();
  assert.equal(await page.locator('.public-table tbody tr').count(),18);assert.match(await page.locator('.public-period').innerText(),/2026-11-26.*26\.23/);assert.doesNotMatch(await page.locator('#publicLab').textContent(),noInlineNotice);
  assert.equal(await page.locator('#publicLab img[onerror]').count(),0);assert(!(await page.locator('#publicLab').innerHTML()).includes('<script>alert'));
  assert.deepEqual(await page.evaluate(()=>{const a=PublicData.augment(1001,'16.23');return {sourcePatch:a.sourcePatch,fallback:a.fallback};}),{sourcePatch:'',fallback:true});
  await page.locator('[data-public="search"]').fill('1001');assert.equal(await page.locator('.public-table tbody tr').count(),1);
  await page.locator('.public-augment summary').click();assert.equal(await page.locator('.public-augment p').innerText(),'获得 （动态数值） 点生命值。\n测试文字 <strong>仍应是文字</strong>');
  await page.locator('.public-augment [data-asset-kind="augment"]').focus();
  const tip=page.getByRole('tooltip');await tip.waitFor();const versionedEffect=await page.evaluate(()=>GameUI.description(MayhemEras.augment(1001,'16.23')));assert((await tip.innerText()).includes(versionedEffect));assert.doesNotMatch(await tip.innerText(),noInlineNotice);assert.equal(await tip.locator('p strong').count(),0);
  const historical=await page.evaluate(()=>({desc:GameUI.description(HextechAssets.augment(1001,'15.1')),hero:HextechAssets.champion(14,'14.1'),missing:GameUI.description(HextechAssets.augment(9999999,'15.1'))}));
  assert.match(historical.desc,/获得 （动态数值） 点生命值/);assert.doesNotMatch(historical.desc,noInlineNotice);assert.match(historical.hero.description,/./);assert.doesNotMatch(historical.hero.description,noInlineNotice);assert.equal(historical.missing,'暂无说明。');
  await page.locator('[data-public="search"]').fill('');
  fs.mkdirSync(path.join(root,'output/playwright'),{recursive:true});await page.screenshot({path:path.join(root,'output/playwright/public-overall-desktop.png'),fullPage:true});
  await tab('hero');await page.locator('.public-table tbody tr').first().waitFor();assert.equal(await page.locator('.public-table tbody tr').count(),1);assert((await page.locator('.public-table').innerText()).includes('550 / 1,000'));assert.match(await page.locator('.public-period').innerText(),/常规规则.*北京时间.*26\.23/);assert.doesNotMatch(await page.locator('#publicLab').textContent(),noInlineNotice);
  await page.selectOption('[data-public="min"]','1');await page.waitForFunction(()=>document.querySelector('#publicLab')?.getAttribute('aria-busy')==='false');assert.equal(await page.locator('.public-table tbody tr').count(),2);
  await tab('personal');await page.locator('#labRows').waitFor();assert(await page.locator('#filterBar').isVisible());assert.match(await page.locator('#labRows').innerText(),/20 \/ 40/);assert.doesNotMatch(await page.locator('#augmentLab').textContent(),noInlineNotice);
  await page.selectOption('#labSource','observed');await page.locator('#labRows').waitFor();assert.match(await page.locator('#labRows').innerText(),/20 \/ 40/);
  await page.selectOption('#labSource','external');await page.waitForFunction(()=>document.querySelector('#labRows')?.textContent.includes('30 / 50'));
  assert.match(await page.locator('.lab-banner').innerText(),/国服常规规则.*500 局/);assert.doesNotMatch(await page.locator('#augmentLab').textContent(),noInlineNotice);
  await tab('overall');
  const updated=structuredClone(bundle);updated.generated_at='2026-11-27T02:01:00Z';updated.catalogue.augments[1001].description='刷新后的新说明';currentBytes=Buffer.from(JSON.stringify(updated));const nextHash=crypto.createHash('sha256').update(currentBytes).digest('hex');currentIndex={...index,current:{...index.current,file:'snapshots/'+nextHash+'.json',sha256:nextHash}};
  await page.locator('[data-public-refresh]').click();await page.waitForFunction(()=>PublicData.augment(1001,'16.23')?.description==='刷新后的新说明');
  await page.evaluate(()=>{window.__originalPublic=PublicData;window.PublicData={...PublicData,refresh:()=>new Promise(resolve=>{window.__refreshResolve=resolve;})};});
  await page.locator('[data-public-refresh]').click();
  await page.locator('.desktop-nav [data-view="guides"]').click();await page.locator('.public-build-card').first().waitFor();assert((await page.locator('.public-build-grid').innerText()).includes('53.99%'));assert((await page.locator('.public-recommendations').innerText()).includes('11.52%'));assert.match(await page.locator('.public-recommend-meta').innerText(),/选取率/);assert.match(await page.locator('.public-build-grid').innerText(),/版本 26\.22/);assert.doesNotMatch(await page.locator('#publicLab').textContent(),noInlineNotice);assert(!(await page.locator('.public-recommendations').innerText()).includes('53.99%'));
  await page.evaluate(()=>{window.PublicData=window.__originalPublic;window.__refreshResolve();});assert((await page.locator('.public-banner').innerText()).includes('翻开你的海斗手册'));
  await page.screenshot({path:path.join(root,'output/playwright/public-builds-desktop.png'),fullPage:true});
  await tab('notes');await page.locator('.public-note-entry').first().waitFor();assert((await page.locator('.public-note-entry').innerText()).includes('<script>alert(1)</script>'));
  assert.equal(await page.getByRole('link',{name:'阅读完整公告'}).getAttribute('href'),'https://101.qq.com/');await page.selectOption('[data-public="noteMajor"]','15');await page.locator('.public-chip.is-old').waitFor();assert.match(await page.locator('.public-chip.is-old').innerText(),/全模式公告/);assert.equal(await page.locator('a[href^="javascript:"]').count(),0);
  await page.selectOption('[data-public="noteMajor"]','16');await page.screenshot({path:path.join(root,'output/playwright/public-notes-desktop.png'),fullPage:true});
  assert.equal(await page.evaluate(()=>PublicData.snapshot('15.20')),null);
  await page.setViewportSize({width:390,height:844});await tab('catalog');await page.locator('.era-card').first().waitFor();assert(await page.locator('[data-era-pick]').count()>=4);assert.match(await page.locator('.era-cards').innerText(),/本版强化图鉴/);assert.equal(await page.locator('#publicLab img[onerror]').count(),0);assert.equal(await page.evaluate(()=>window.__tierXss),undefined);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:path.join(root,'output/playwright/public-catalog-mobile.png'),fullPage:true});
  await page.locator('.mobile-nav [data-view="leaderboard"]').click();await page.locator('.public-table').waitFor();assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert(await page.locator('.public-table-scroll').evaluate(el=>el.scrollWidth>el.clientWidth));await page.screenshot({path:path.join(root,'output/playwright/public-overall-mobile.png'),fullPage:true});
  fail=true;await page.reload({waitUntil:'networkidle'});await page.locator('.mobile-nav [data-view="leaderboard"]').click();await page.locator('#publicRetry').waitFor();assert(await page.locator('#sessionButton').isVisible());
  fail=false;await page.locator('#publicRetry').click();await page.locator('.public-table').waitFor();
  tamper=true;await page.reload({waitUntil:'networkidle'});await page.locator('.mobile-nav [data-view="leaderboard"]').click();await page.locator('#publicRetry').waitFor();assert.equal(await page.locator('.public-table').count(),0,'tampered snapshot must not render');
  assert.deepEqual(errors,[]);console.log('PASS: readable effects and tooltips, statistical scope, hero rates, build versions, patch links, escaping, retry, integrity, desktop/mobile layout');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
