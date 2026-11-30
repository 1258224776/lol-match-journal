/* Synthetic fixtures; never uses a real user's credentials or game records. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||path.join(root,'tmp/browser/node_modules/playwright'));
const base='http://champion-fixture.test';
const accounts=[{id:'owner-a',puuid:'player-a',platform_id:'HN1',game_name:'玩家甲',tag_line:'TEST'},{id:'owner-b',puuid:'player-b',platform_id:'HN1',game_name:'玩家乙',tag_line:'TEST'}];
const matches=Array.from({length:82},(_,i)=>({game_id:'FIXTURE:'+i,champion_id:i<60?14:i-59,patch:i<55?'16.23':'15.24',game_created_at:new Date(Date.UTC(2026,10,27,0,-i)).toISOString(),duration_seconds:1200,queue_id:2400,is_win:i%2===0,kills:12,deaths:4,assists:25,items:[3006,3031,0,0,0,0,0],payload:{augments:[{augment_id:1001},{augment_id:1002}]},damage_to_champions:12345,data_complete:true}));
// Six wins must beat the initial eight most-played heroes. One pending game
// cannot take a 5/5 hero over the six-decided-game threshold.
for(const [id,decided,wins,pending] of [[51,6,6,0],[55,5,5,1],[56,6,0,0],[57,8,4,0],[58,6,3,0],[59,6,3,1],...[60,61,62,63,64,65,66,67].map(id=>[id,9,1,0])]){
 for(let i=0;i<decided+pending;i++)matches.push({...matches[0],game_id:'FIXTURE:'+matches.length,champion_id:id,is_win:i>=decided?null:i<wins});
}
const scope=u=>{const b=u.searchParams.get('account_id')===accounts[1].id,patch=u.searchParams.get('patch');return (b?[{...matches[0],champion_id:136}]:matches).filter(m=>!patch||m.patch===patch||patch.endsWith('.*')&&m.patch.startsWith(patch.slice(0,-1)));};
const profile=list=>{const groups=new Map();for(const m of list){if(!groups.has(m.champion_id))groups.set(m.champion_id,{champion_id:m.champion_id,games:0,wins:0,decided_games:0});const c=groups.get(m.champion_id);c.games++;if(m.is_win!=null)c.decided_games++;c.wins+=Number(m.is_win);}const champions=[...groups.values()].sort((a,b)=>b.games-a.games||a.champion_id-b.champion_id);return {games:list.length,wins:list.filter(m=>m.is_win).length,complete_games:list.length,champions,favorite_champion:champions[0]};};
(async()=>{
 const chrome='C:/Users/admin/AppData/Local/ms-playwright/chromium-1217/chrome-win64/chrome.exe';
 const browser=await chromium.launch({headless:true,...(fs.existsSync(chrome)?{executablePath:chrome}:{})});
 const context=await browser.newContext({viewport:{width:1440,height:1000}}),errors=[],queries=[];
 let delayed=null,signedIn=true,assetDelay=0,profileReads=0;
 const noticeVersion=JSON.parse(fs.readFileSync(path.join(root,'web/ui/site-updates.json'),'utf8')).version;
 await context.addInitScript(v=>localStorage.setItem('haidou.notice.'+v+'.fixture-user','hidden'), noticeVersion);
 await context.route(base+'/**',async route=>{
  const u=new URL(route.request().url()),p=u.pathname;
  if(p.startsWith('/api/v2/')){
   if(!signedIn)return route.fulfill({status:401,json:{error:'fixture'}});
   let data;
   if(p.endsWith('/auth/me'))data={user_id:'fixture-user',csrf:'fixture'};
   else if(p.endsWith('/accounts'))data={items:accounts};
   else if(p.endsWith('/patches'))data={items:['16.23','15.24']};
   else if(p.endsWith('/profile')){profileReads++;data=profile(scope(u));}
   else if(p.endsWith('/insights'))data={games:82,companions:[],highlights:{},records:{longest:[],damage:[],taken:[]},heroes:[]};
   else if(p.endsWith('/matches')){
    queries.push(Object.fromEntries(u.searchParams));
    if(delayed&&u.searchParams.has('champion_id')){const d=delayed;delayed=null;return route.fulfill(await d.promise);}
    let list=scope(u);if(u.searchParams.has('champion_id'))list=list.filter(m=>m.champion_id===Number(u.searchParams.get('champion_id')));
    const start=Number(u.searchParams.get('cursor')||0),limit=Number(u.searchParams.get('limit')||20);
    data={items:list.slice(start,start+limit),next_cursor:start+limit<list.length?String(start+limit):''};
   }else if(p.includes('/matches/')){const m=matches[Number(decodeURIComponent(p.split('/').at(-1)).split(':')[1])];data={...m,participants:[]};}
   else return route.fulfill({status:404,json:{error:'fixture route'}});
   return route.fulfill({json:data});
  }
  const file=path.resolve(root,'web',p==='/'?'index.html':decodeURIComponent(p).slice(1));
  if(p==='/game-assets/manifest.json'&&assetDelay)await new Promise(r=>setTimeout(r,assetDelay));
  assert(file.startsWith(path.join(root,'web')+path.sep));
  if(p==='/'&&process.env.CHAMPION_TEST_SOURCE){
   const manifest=JSON.parse(fs.readFileSync(path.join(root,'web/ui/bundle-sources.json'),'utf8'));
   const tags=[...manifest.css.map(src=>'<link rel="stylesheet" href="'+src+'">'),...manifest.js.concat('/app.js').map(src=>'<script defer src="'+src+'"></script>')];
   return route.fulfill({contentType:'text/html',body:fs.readFileSync(file,'utf8').replace(/<!-- site-bundle:start -->[\s\S]*?<!-- site-bundle:end -->/,tags.join('\n'))});
  }
  if(!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:''});
  const types={'.js':'application/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.ttf':'font/ttf'};
  return route.fulfill({body:fs.readFileSync(file),contentType:types[path.extname(file)]||'text/html'});
 });
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 const out=path.join(root,'output/playwright');fs.mkdirSync(out,{recursive:true});
 const ready=()=>page.waitForFunction(()=>document.querySelectorAll('#matchList .match-open').length>=20);
 try{
  await page.goto(base,{waitUntil:'networkidle'});await ready();
  assert.equal(await page.locator('.real-sync-note').count(),0);
  assert.equal(await page.locator('.champion-sidebar .champion-rank-entry').count(),8);
  assert((await page.locator('.champion-rank-entry').first().innerText()).includes('61'),'counts include every page');
  const readsBefore=profileReads, matchesBefore=queries.length;
  assert.equal(await page.locator('.champion-sidebar [data-champion-history="51"]').count(),0);
  await page.getByRole('button',{name:'胜率榜',exact:true}).click();
  assert.equal(await page.locator('.champion-sidebar .champion-rank-entry').first().getAttribute('data-champion-history'),'51');
  assert.match(await page.locator('.champion-sidebar .champion-rank-entry').first().innerText(),/100%/);
  await page.locator('.champion-sidebar').screenshot({path:path.join(out,'champion-winrate-sidebar.png')});
  await page.locator('.champion-rank-all').click();
  await page.locator('.champion-all [data-champion-order=winrate][aria-pressed=true]').waitFor();
  const winOrder=await page.locator('.champion-all-grid [data-champion-history]').evaluateAll(rows=>rows.map(r=>Number(r.dataset.championHistory)));
  assert.deepEqual(winOrder.slice(0,4),[51,57,58,59]);
  assert(!winOrder.includes(55));assert.equal(winOrder.at(-1),56);
  assert.match(await page.locator('.champion-all-grid [data-champion-history="56"]').innerText(),/0%/);
  assert.equal(profileReads,readsBefore);assert.equal(queries.length,matchesBefore);
  await page.selectOption('#majorVersionSelect','15');
  await page.waitForFunction(()=>document.querySelectorAll('.champion-all-grid .champion-rank-entry').length===1);
  assert.equal(await page.locator('.champion-all-grid .champion-rank-entry').getAttribute('data-champion-history'),'14');
  await page.selectOption('#accountSelect',accounts[1].id);
  await page.locator('.champion-all .champion-rank-empty').waitFor();
  assert.match(await page.locator('.champion-all .champion-rank-empty').innerText(),/6 场有胜负/);
  await page.setViewportSize({width:390,height:844});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.selectOption('#accountSelect',accounts[0].id);
  await page.locator('.champion-all-grid [data-champion-history="51"]').waitFor();
  await page.locator('.champion-all>header').screenshot({path:path.join(out,'champion-winrate-mobile.png')});
  await page.setViewportSize({width:1440,height:1000});
  await page.getByRole('button',{name:'场数榜',exact:true}).click();
  await page.locator('[data-champion-back]').click();await ready();
  assert.equal(await page.locator('.champion-sidebar [data-champion-order=games]').getAttribute('aria-pressed'),'true');
  const left=await page.locator('.history-panel').boundingBox(),right=await page.locator('.champion-sidebar').boundingBox();
  assert(left.width>right.width*3&&right.width<=260,'history must be wider, sidebar narrow');
  await page.locator('[data-action="more"]').click();await page.waitForFunction(()=>document.querySelectorAll('#matchList .match-open').length===70);
  await page.locator('#matchList').evaluate(el=>{el.scrollTop=190;});
  await page.evaluate(()=>scrollTo(0,document.querySelector('.dashboard-history-layout').getBoundingClientRect().top+scrollY-90));
  await page.screenshot({path:path.join(out,'champion-dashboard-desktop.png')});
  const scroll=await page.evaluate(()=>({page:scrollY,list:document.querySelector('#matchList').scrollTop}));
  await page.locator('.champion-sidebar [data-champion-history="14"]').click();
  await page.waitForFunction(()=>document.querySelectorAll('.champion-game-row').length===50);
  assert(page.url().endsWith('#/champions/14'));assert.equal(context.pages().length,1);
  assert((await page.locator('.champion-history-stats').innerText()).includes('61'));
  assert.equal(queries.at(-1).champion_id,'14');
  await page.locator('[data-champion-load]').click();await page.waitForFunction(()=>document.querySelectorAll('.champion-game-row').length===61);
  assert.equal(queries.at(-1).champion_id,'14');assert.equal(queries.at(-1).cursor,'50');
  assert.equal(await page.locator('[data-champion-load]').count(),0);
  await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:path.join(out,'champion-history-desktop.png')});
  await page.locator('[data-champion-back]').click();await ready();await page.waitForTimeout(80);
  assert.equal(await page.locator('#matchList .match-open').count(),70);
  const restored=await page.evaluate(()=>({page:scrollY,list:document.querySelector('#matchList').scrollTop}));
  assert(Math.abs(restored.page-scroll.page)<3);assert.equal(restored.list,scroll.list);
  await page.locator('.champion-rank-all').click();await page.locator('.champion-all').waitFor();
  assert.equal(await page.locator('.champion-all .champion-rank-entry').count(),new Set(matches.map(m=>m.champion_id)).size,'all champions includes beyond top20');
  await page.locator('.champion-all [data-champion-history="14"]').click();await page.locator('.champion-game-row').first().waitFor();
  await page.selectOption('#majorVersionSelect','15');
  await page.waitForFunction(()=>document.querySelectorAll('.champion-game-row').length===6);
  assert.equal(queries.at(-1).patch,'15.*');assert.equal(queries.at(-1).champion_id,'14');
  // Account changes cancel pending champion results and suppress stale 401s.
  let resolve;const promise=new Promise(r=>{resolve=r;});delayed={promise};
  await page.selectOption('#majorVersionSelect','all');await page.waitForFunction(()=>document.querySelector('[data-champion-games]')&&!document.querySelector('.champion-game-row'));
  await page.selectOption('#accountSelect',accounts[1].id);await page.waitForFunction(()=>document.querySelector('.champion-history-stats')?.textContent.includes('0'));
  resolve({status:401,json:{error:'old request'}});await page.waitForTimeout(80);
  assert(await page.locator('#sessionButton.member-session').isVisible(),'stale 401 must preserve the signed-in account entry');
  assert.equal(await page.locator('.champion-game-row').count(),0);
  await page.selectOption('[data-champion-select]','136');await page.locator('.champion-game-row').waitFor();
  assert.equal(queries.at(-1).account_id,accounts[1].id);assert.equal(queries.at(-1).champion_id,'136');
  await page.locator('.champion-game-open').click();await page.waitForLoadState('domcontentloaded');
  await page.locator('#backToHistory').click();await page.locator('.champion-game-row').waitFor();
  assert.equal(await page.locator('#accountSelect').inputValue(),accounts[1].id,'report return preserves the champion page account');
  assert(page.url().endsWith('#/champions/136'));
  await page.selectOption('#accountSelect',accounts[0].id);await page.waitForFunction(()=>document.querySelector('.champion-history-stats')?.textContent.includes('0'));
  await page.selectOption('[data-champion-select]','14');await page.locator('.champion-game-row').first().waitFor();
  await page.locator('.champion-game-open').first().click();await page.waitForLoadState('domcontentloaded');await page.locator('#backToHistory').waitFor();
  await page.locator('#backToHistory').click();await page.locator('.champion-game-row').first().waitFor();
  assert(page.url().endsWith('#/champions/14'),'full report returns to selected champion');
  await page.setViewportSize({width:390,height:844});await page.evaluate(()=>scrollTo(0,260));
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.screenshot({path:path.join(out,'champion-history-mobile.png')});
  await page.locator('[data-champion-back]').click();await ready();
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.locator('.champion-sidebar').scrollIntoViewIfNeeded();await page.screenshot({path:path.join(out,'champion-ranking-mobile.png')});
  // Direct links also enforce login and make current-session expiry visible.
  assetDelay=350;
  await page.goto(base+'/#/champions/14');await page.locator('.champion-game-row').first().waitFor();
  assert.equal(await page.locator('.champion-history-title h2').innerText(),'赛恩','direct links wait for champion artwork and names');
  signedIn=false;await page.locator('[data-champion-load]').click();await page.waitForFunction(()=>document.querySelector('#sessionButton').textContent==='账号登录');
  assert.equal(await page.locator('.champion-game-row').count(),0);
  assert.deepEqual(errors,[]);
  const result={fixture_only:true,full_ranking:true,win_rate_top_eight_from_all_champions:true,win_rate_six_decided_minimum:true,win_rate_scope_and_sort:true,win_rate_switch_without_request:true,champion_pagination:true,same_window:true,return_restores_dashboard:true,account_patch_isolation:true,stale_401_ignored:true,current_401_clears_history:true,mobile_no_overflow:true,script_errors:errors};
  fs.writeFileSync(path.join(out,'champion-history-check.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));
 }catch(e){console.error('FIXTURE DEBUG',page.url(),errors,queries.slice(-3));throw e;}finally{await browser.close();}
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
