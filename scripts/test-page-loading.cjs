// Synthetic account only. Exercise loading dependencies, not production credentials.
const fs=require('fs'),path=require('path'),assert=require('assert/strict');
const root=path.resolve(__dirname,'..'),web=path.join(root,'web');
const {chromium}=require(path.join(root,'tmp/browser/node_modules/playwright'));
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.LOCALAPPDATA+'/ms-playwright/chromium-1217/chrome-win64/chrome.exe'});try{
 const page=await browser.newPage(),origin='http://loading.test',errors=[],seen=[];let signedIn=false,releaseInsights;
 const slowInsights=new Promise(resolve=>releaseInsights=resolve);let releasePatches;const slowPatches=new Promise(resolve=>releasePatches=resolve);page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url());if(u.origin!==origin)return route.abort();seen.push(u.pathname);
  if(u.pathname==='/data-catalog/announcements/patches.json')return route.abort();
  if(u.pathname.startsWith('/api/')){
   if(u.pathname.endsWith('/auth/me'))return route.fulfill(signedIn?{json:{user:{id:'fixture',username:'Fixture',setup_required:false},csrf:'fixture'}}:{status:401,json:{error:'unauthorized'}});
   if(u.pathname.endsWith('/accounts'))return route.fulfill({json:{items:[{id:'fixture-account',platform_id:'TEST',puuid:'fixture',game_name:'测试',tag_line:'TEST'}]}});
   if(u.pathname.endsWith('/patches')){await slowPatches;return route.fulfill({json:{items:['16.23']}});}
   if(u.pathname.endsWith('/matches'))return route.fulfill({json:{items:[]}});
   if(u.pathname.endsWith('/profile'))return route.fulfill({json:{games:23,wins:12,complete_games:23,radar:{dimensions:['damage','taken','participation','gold','healing_shielding','control'].map(key=>({key,label:key,score:50,samples:23}))}}});
   if(u.pathname.endsWith('/insights')){await slowInsights;return route.fulfill({json:{games:23,companions:[],heroes:[],records:{longest:[],damage:[],taken:[]},highlights:{},unknown_team_games:0}});}
   return route.fulfill({status:404,json:{error:'fixture'}});
  }
  const file=path.resolve(web,u.pathname==='/'?'index.html':'.'+u.pathname);
  if(!file.startsWith(web+path.sep)||!fs.existsSync(file))return route.fulfill({status:404,body:''});
  return route.fulfill({body:fs.readFileSync(file),contentType:({'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.jpg':'image/jpeg','.png':'image/png','.webp':'image/webp','.ttf':'font/ttf'})[path.extname(file)]||'application/octet-stream'});
 });
 await page.goto(origin);await page.locator('.entry-action').waitFor();
 assert(!seen.includes('/vendor/echarts/echarts.min.js'));assert(!seen.includes('/game-assets/manifest.json'));
 await page.evaluate(()=>{PatchLabels.ready=new Promise(()=>{});location.hash='#/library/heroes';});
 await page.locator('.bp-hero').first().waitFor({timeout:2000});
 signedIn=true;await page.goto(origin);await page.locator('#profileRadar canvas').waitFor({timeout:6000});
 assert.match(await page.locator('.kpi-number').first().innerText(),/23/);
 assert.equal(await page.locator('#versionSelect').isDisabled(),false,'slow honours must not block profile or filters');
 assert.equal(seen.filter(p=>p==='/vendor/echarts/echarts.min.js').length,1);
 releasePatches();releaseInsights();await page.waitForTimeout(200);assert.deepEqual(errors,[]);
 console.log('PASS: lightweight guest, unrelated version request cannot block atlas, slow honours do not block profile, lazy radar rendered once.');
 }finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
