/* Synthetic history contract: populations, version switches, integrity and layout. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),{chromium}=require(path.join(root,'tmp/browser/node_modules/playwright'));
const base='http://127.0.0.1:18080',files=new Map();
function bundle(patch,win){
 const provenance={game_patch:patch,mode:'normal'},row={id:1001,win_rate:win,wins:win,games:100,pick_rate:null,provenance};
 return {schema:'haidou-data/v1',game_patch:patch,generated_at:'2026-11-28T07:00:00Z',catalogue:{augments:{1001:{id:1001,name:'版本强化 '+patch,tier:'gold'}},champions:{14:{id:14,name:'赛恩'}},items:{}},official:{},patches:[],community:{source:'aramhex',game_patch:patch,ruleset:'normal',snapshot_at:'2026-11-26T09:00:00+08:00',window_start:'2026-11-24T17:00:00+08:00',window_end:'2026-11-26T09:00:00+08:00',matches:100,augments:[row],champion_augments:{14:[{...row,win_rate:90,wins:9,games:10}]}}};
}
function save(b,prefix=''){
 const bytes=Buffer.from(JSON.stringify(b)),sha=crypto.createHash('sha256').update(bytes).digest('hex'),file='snapshots/'+sha+'.json';
 files.set('/data-catalog/'+prefix+file,bytes);
 return {file,sha256:sha,game_patch:b.game_patch,ruleset:'normal'};
}
const latest=bundle('16.23',20);latest.official={game_patch:'16.23',stat_date:'2026-11-26',augments:[{id:1001,win_rate:55,pick_rate:12}]};
const index={schema:'haidou-data-index/v1',current:save(latest),history:[]};
const history={schema:'haidou-data-history/v1',snapshots:['16.23','16.22','16.21','16.20','16.19'].map((p,i)=>save(bundle(p,20-i),'history/'))};
// Mix compact projections with legacy exports in the same version selector.
for(const entry of history.snapshots.filter(e=>['16.22','16.19'].includes(e.game_patch))){
 const full=JSON.parse(files.get('/data-catalog/history/'+entry.file));
 const summary={...full,community:{...full.community,champion_augments:{}}};
 files.set('/data-catalog/history/browser-v1/'+entry.sha256+'.json',Buffer.from(JSON.stringify({schema:'haidou-browser-views/v1',source_sha256:entry.sha256,summary:save(summary,'history/'),notes:save(full.patches,'history/'),heroes:{14:save(full.community.champion_augments[14],'history/')}})));
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:'C:/Users/admin/AppData/Local/ms-playwright/chromium-1217/chrome-win64/chrome.exe'});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];let corrupt=false,offline=false;
  page.on('pageerror',e=>errors.push(e.message));
  await page.route(base+'/**',route=>{
   const p=new URL(route.request().url()).pathname;
   if(p==='/')return route.fulfill({contentType:'text/html',body:`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>*{box-sizing:border-box}body{margin:12px}</style><link rel="stylesheet" href="/ui/public-views.css"><div id="publicLab"></div><script>
    window.GameUI={esc:v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),fmt:(n,d=0)=>Number(n).toLocaleString('en-US',{maximumFractionDigits:d,minimumFractionDigits:d}),asset:()=>({name:'unknown',rarity:'gold'}),description:()=>'',tile:()=>'<span class="asset-wrap">⬡</span>'};
    window.PatchLabels={ready:Promise.resolve(),name:p=>p.replace(/^16\\./,'26.')};window.InsightsUI={invalidate(){}};
    </script><script src="/ui/public-data.js"></script><script src="/ui/public-views.js"></script><script>window.ctx={section:'leaderboard',tab:'overall',navigate(s,t){ctx.section=s;ctx.tab=t;PublicDataViews.mount(ctx)}};PublicDataViews.mount(ctx);</script>`});
   if(p==='/data-catalog/index.json')return route.fulfill({json:index});
   if(p==='/data-catalog/history/index.json')return route.fulfill(offline?{status:503,body:''}:{json:history});
   if(files.has(p))return route.fulfill({contentType:'application/json',body:corrupt&&p.startsWith('/data-catalog/history/snapshots/')?Buffer.from('{}'):files.get(p)});
   if(['/ui/public-data.js','/ui/public-views.js','/ui/public-views.css'].includes(p))return route.fulfill({contentType:p.endsWith('.js')?'text/javascript':'text/css',body:fs.readFileSync(path.join(root,'web',p))});
   return route.fulfill({status:404,body:''});
  });
  const settled=()=>page.waitForFunction(()=>document.querySelector('#publicLab')?.getAttribute('aria-busy')==='false');
  const choose=async(k,v)=>{await page.selectOption('[data-public="'+k+'"]',v);await settled();};
  await page.goto(base);await settled();
  assert.match(await page.locator('.public-rate').innerText(),/55.00%/);
  assert.deepEqual(await page.locator('[data-public=patch] option').evaluateAll(els=>els.slice(1).map(e=>e.textContent)),['26.23 版本','26.22 版本','26.21 版本','26.20 版本','26.19 版本']);
  for(const [i,p] of ['16.23','16.22','16.21','16.20','16.19'].entries()){
   await choose('patch',p);
   assert.match(await page.locator('.public-rate').innerText(),new RegExp((i===0?55:20-i)+'.00%'));
   assert.match(await page.locator('.public-augment strong').innerText(),new RegExp(p.replace('.','\\.')));
  }
  assert.match(await page.locator('.public-period').innerText(),/社区样本.*常规规则.*100 场.*26\.19/);
  assert.equal(await page.locator('[data-public=sort] option[value=pick_rate]').count(),0);
  assert.match(await page.locator('.public-table').innerText(),/16 \/ 100/);
  await choose('source','official');assert.equal(await page.locator('.public-table').count(),0);assert.match(await page.locator('#publicBody').innerText(),/此版本暂无统计/);
  await choose('source','community');await choose('patch','16.23');assert.match(await page.locator('.public-rate').innerText(),/20.00%/);
  await page.locator('[data-public-tab=hero]').click();await settled();await choose('min','1');
  assert.match(await page.locator('.public-table').innerText(),/90.00%.*9 \/ 10/s);
  await choose('patch','16.19');assert.match(await page.locator('.public-augment strong').innerText(),/16\.19/);
  await page.setViewportSize({width:390,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.equal(await page.evaluate(()=>PublicData.communitySnapshot('15.21')),null);
  corrupt=true;await page.reload();await settled();await choose('patch','16.19');assert.equal(await page.locator('.public-table').count(),0);assert.equal(await page.locator('#publicRetry').count(),1);
  corrupt=false;offline=true;await page.reload();await settled();assert.match(await page.locator('.public-rate').innerText(),/55.00%/);
  assert.deepEqual(errors,[]);
  console.log('PASS: five version choices, source isolation, exact historical hero rows, holder counts, missing versions, checksum failure, optional archive outage and mobile width');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
