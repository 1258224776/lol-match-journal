// Synthetic match only; real HTTP/gzip/browser cache, no production account access.
const fs=require('fs'),path=require('path'),http=require('http'),zlib=require('zlib'),assert=require('assert/strict');
const root=path.resolve(__dirname,'../web');
const {chromium}=require(path.resolve(__dirname,'../tmp/browser/node_modules/playwright'));
const match={game_id:'TEST:42',platform_id:'TEST',patch:'16.23',game_version_raw:'16.23.1',queue_id:2400,duration_seconds:1320,data_complete:true,detail_version:1,game_created_at:'2026-11-28T12:00:00Z',participants:Array.from({length:10},(_,i)=>({puuid:'fixture-'+i,champion_id:i%2?136:14,is_win:i<5,kills:6,deaths:3,assists:12,damage_to_champions:34000,gold_earned:17000,damage_taken:21000,items:[6657,3020,0,3089,3135,4645,2052],augments:[],detail_version:1,details:{teamId:i<5?100:200,riotIdGameName:'测试玩家'+i,riotIdTagline:'TEST',spell1Id:32,spell2Id:4,summoner1Casts:16,summoner2Casts:4,champLevel:18,perk0:8005,perkPrimaryStyle:8000}}))};
const types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.webp':'image/webp','.jpg':'image/jpeg','.png':'image/png','.ttf':'font/ttf'};
const cache=new Map();let stallLabels=false,unauthorized=false,setup=false,requests=[];
const server=http.createServer((req,res)=>{
 const u=new URL(req.url,'http://fixture');requests.push({path:u.pathname,time:Date.now()});
 if(u.pathname.startsWith('/api/')){
  res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json');
  if(unauthorized){res.statusCode=401;return res.end('{}');}
  if(setup&&!u.pathname.endsWith('/auth/me')){res.statusCode=403;return res.end('{}');}
  const body=u.pathname.endsWith('/auth/me')?{user:{id:'fixture-user',username:'Fixture',setup_required:setup}}:u.pathname.endsWith('/accounts')?{items:[{id:'fixture-account',platform_id:'TEST',puuid:'fixture-0'}]}:u.pathname.includes('/matches/')?match:{};
  return res.end(JSON.stringify(body));
 }
 if(stallLabels&&u.pathname.endsWith('/announcements/patches.json')){setTimeout(()=>{res.writeHead(503);res.end();},6000).unref();return;}
 const p=path.resolve(root,u.pathname==='/'?'index.html':'.'+u.pathname);
 if(!p.startsWith(root+path.sep)||!fs.existsSync(p)||!fs.statSync(p).isFile()){res.writeHead(404);return res.end();}
 if(!cache.has(p)){const b=fs.readFileSync(p);cache.set(p,{raw:b,gzip:zlib.gzipSync(b)});}
 const type=types[path.extname(p)]||'application/octet-stream',gzip=/text|javascript|json|svg/.test(type)&&req.headers['accept-encoding']?.includes('gzip');
 const b=cache.get(p)[gzip?'gzip':'raw'];res.writeHead(200,{'Content-Type':type,'Content-Length':b.length,'Cache-Control':/\/bundles\/|\/images\/|\/snapshots\//.test(u.pathname)?'public,max-age=31536000,immutable':'no-cache',...(gzip?{'Content-Encoding':'gzip'}:{})});res.end(b);
});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true,executablePath:process.env.LOCALAPPDATA+'/ms-playwright/chromium-1217/chrome-win64/chrome.exe'});try{
 const timings=[],origin='http://127.0.0.1:'+server.address().port;
 for(let run=0;run<3;run++){
  const context=await browser.newContext({viewport:{width:1440,height:1000}}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  const cdp=await context.newCDPSession(page);await cdp.send('Network.enable');await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:150,downloadThroughput:10*1024*1024/8,uploadThroughput:2*1024*1024/8});
  const start=Date.now();await page.goto(origin+'/match.html?id=TEST%3A42&account_id=fixture-account',{waitUntil:'domcontentloaded'});await page.locator('.score-row').first().waitFor();const cold=Date.now()-start;
  const resources=await page.evaluate(()=>performance.getEntriesByType('resource').filter(x=>/\.(css|js)(\?|$)/.test(x.name)).map(x=>({name:new URL(x.name).pathname,bytes:x.transferSize})));
  const t=Date.now();await page.reload({waitUntil:'domcontentloaded'});await page.locator('.score-row').first().waitFor();const warm=Date.now()-t;
  timings.push({run,cold,warm,criticalRequests:resources.length,criticalBytes:resources.reduce((n,x)=>n+x.bytes,0)});
  if(!process.env.BASELINE&&run===0){
   assert(!resources.some(x=>x.name.includes('echarts')),'Charts must not delay overview');
   assert.equal(await page.locator('.report-topbar').evaluate(el=>getComputedStyle(el).display),'flex','Keep header and back button aligned');
   await page.locator('#navRail').waitFor({state:'visible'});await page.locator('#navRail [data-open-navigation]').click();await page.locator('#navDrawer[open]').waitFor();await page.locator('#navDrawer [data-close-drawer]').click();
   await page.locator('[data-tab=builds]').first().click();assert.equal(await page.locator('.build-item-card').count(),7);assert.equal(await page.locator('.build-item-card').nth(2).locator('h3').innerText(),'空装备槽');assert.match(await page.locator('.spell-card').first().innerText(),/雪球/);assert.equal(await page.locator('.build-runes').count(),1);
   for(const width of [1440,768,375,320]){
    await page.setViewportSize({width,height:1000});
    const geometry=await page.locator('.build-item-card,.spell-card').evaluateAll(rows=>rows.map(row=>{const a=row.firstElementChild.getBoundingClientRect(),b=row.querySelector(':scope > div').getBoundingClientRect();return {gap:b.left-a.right,top:Math.abs(a.top-b.top)};}));
    assert(geometry.every(x=>x.gap>=10&&x.top<2),JSON.stringify({width,geometry}));
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`Overflow at ${width}`);
    if(width===1440||width===375)await page.screenshot({path:path.resolve(__dirname,`../tmp/match-report-${width}.png`),fullPage:true});
   }
   await page.setViewportSize({width:1440,height:1000});await page.locator('[data-tab=charts]').first().click();await page.locator('#comparisonChart canvas').waitFor();
   await page.locator('[data-tab=stats]').first().click();await page.locator('.full-stats').first().waitFor();
   stallLabels=true;const ts=Date.now();await page.reload();await page.locator('.score-row').first().waitFor();assert(Date.now()-ts<2500,'Announcement metadata must not block report');stallLabels=false;
   unauthorized=true;await page.reload();await page.locator('.report-empty').waitFor();assert.equal(await page.locator('.score-row').count(),0);assert.match(await page.locator('.report-empty').innerText(),/登录/);unauthorized=false;
   setup=true;await page.reload();await page.waitForURL(origin+'/');assert.equal(await page.locator('.score-row').count(),0);setup=false;
  }
  assert.deepEqual(errors,[]);await context.close();
 }
 console.log(JSON.stringify(timings,null,2));if(process.argv[2])fs.writeFileSync(process.argv[2],JSON.stringify(timings,null,2));
}finally{await browser.close();server.close();}})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
