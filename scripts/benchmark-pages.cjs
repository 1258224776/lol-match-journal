// Real local HTTP + gzip, three cold browser contexts, 150 ms RTT / 10 Mbps. Synthetic guest API only.
const fs=require('fs'),path=require('path'),http=require('http'),zlib=require('zlib');
const {chromium}=require(path.resolve(__dirname,'../tmp/browser/node_modules/playwright'));
const root=path.resolve(__dirname,'../web'),cache=new Map(),types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.webp':'image/webp','.jpg':'image/jpeg','.png':'image/png','.ttf':'font/ttf'};
const server=http.createServer((req,res)=>{
 const u=new URL(req.url,'http://test');
 if(u.pathname.startsWith('/api/')){res.writeHead(401,{'Content-Type':'application/json','Cache-Control':'no-store'});return res.end('{"error":"unauthorized"}');}
 const file=path.resolve(root,u.pathname==='/'?'index.html':'.'+u.pathname);if(!file.startsWith(root+path.sep)||!fs.existsSync(file)){res.writeHead(404);return res.end();}
 const type=types[path.extname(file)]||'application/octet-stream';
 if(!cache.has(file)){const raw=fs.readFileSync(file);cache.set(file,{raw,gzip:zlib.gzipSync(raw)});}
 const zipped=/text|javascript|json|svg/.test(type)&&req.headers['accept-encoding']?.includes('gzip');
 const data=cache.get(file)[zipped?'gzip':'raw'];const headers={'Content-Type':type,'Content-Length':data.length};
 if(zipped)headers['Content-Encoding']='gzip';
 if(process.env.OPTIMIZED)headers['Cache-Control']=/\/bundles\/|\/images\//.test(u.pathname)?'public, max-age=31536000, immutable':/\.(json|css|js|ttf|webp|jpg|png)$/.test(u.pathname)?'public, max-age=60':'no-cache';
 res.writeHead(200,headers);res.end(data);
});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true,executablePath:process.env.LOCALAPPDATA+'/ms-playwright/chromium-1217/chrome-win64/chrome.exe'});try{
 const origin='http://127.0.0.1:'+server.address().port,results=[];
 for(let run=0;run<3;run++){
 const context=await browser.newContext({viewport:{width:1440,height:1000}}),page=await context.newPage(),cdp=await context.newCDPSession(page),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await cdp.send('Network.enable');await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:150,downloadThroughput:10*1024*1024/8,uploadThroughput:2*1024*1024/8});
 const start=Date.now();await page.goto(origin,{waitUntil:'domcontentloaded'});await page.locator('.entry-action').waitFor();const entry=Date.now()-start;
 await page.waitForTimeout(1800);const critical=await page.evaluate(()=>performance.getEntriesByType('resource').filter(e=>/\.(css|js)(\?|$)/.test(e.name)).map(e=>({name:new URL(e.name).pathname,bytes:e.transferSize})));const guestRequests=await page.evaluate(()=>performance.getEntriesByType('resource').map(e=>new URL(e.name).pathname));
 const modules=[];
 for(const [route,selector] of [['library/heroes','.bp-hero'],['library/items','.ib-card'],['guides/catalog','.ab-card'],['library/notices','.atlas-notices article'],['leaderboard/overall','.public-table tbody tr'],['leaderboard/hero','.public-table tbody tr']]){
 const t=Date.now();await page.evaluate(route=>location.hash='#/'+route,route);try{await page.locator(selector).first().waitFor({timeout:15000});modules.push({route,ms:Date.now()-t});}catch{modules.push({route,error:await page.locator('#viewContent').innerText().then(t=>t.slice(0,200))});}}
 const t=Date.now();await page.evaluate(()=>location.hash='#/library/items');await page.locator('.ib-card').first().waitFor();const repeatItems=Date.now()-t;
 results.push({run,entry,criticalRequests:critical.length,criticalBytes:critical.reduce((a,x)=>a+x.bytes,0),guestManifest:guestRequests.includes('/game-assets/manifest.json'),guestChart:guestRequests.some(p=>p.includes('/echarts/')),modules,repeatItems,errors});await context.close();
 }
 console.log(JSON.stringify(results,null,2));if(process.argv[2])fs.writeFileSync(process.argv[2],JSON.stringify(results,null,2));
 }finally{await browser.close();server.close();}})().catch(e=>{console.error(e);server.close();process.exitCode=1;});



