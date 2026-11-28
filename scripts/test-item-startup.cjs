/* Cold navigation: a slow library script must not race the application entrypoint. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),web=path.join(root,'web'),origin='http://startup.test';
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||path.join(root,'tmp/browser/node_modules/playwright'));
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM||path.join(process.env.LOCALAPPDATA,'ms-playwright/chromium-1217/chrome-win64/chrome.exe')});try{
const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.route('**/*',async route=>{
 const u=new URL(route.request().url());
 if(u.origin!==origin)return route.fulfill({body:fs.readFileSync(path.join(web,'game-assets/unknown.svg')),contentType:'image/svg+xml'});
 if(u.pathname.startsWith('/api/'))return route.fulfill({status:401,json:{error:'guest'}});
 if(u.pathname==='/ui/items-book.js')await new Promise(resolve=>setTimeout(resolve,700));
 const f=path.resolve(web,u.pathname==='/'?'index.html':u.pathname.slice(1));
 if(!f.startsWith(web+path.sep)||!fs.existsSync(f))return route.fulfill({status:404,body:''});
 const mime={'.html':'text/html','.css':'text/css','.js':'application/javascript','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.ttf':'font/ttf'};
 return route.fulfill({body:fs.readFileSync(f),contentType:mime[path.extname(f)]||'application/octet-stream'});
});
await page.goto(origin+'/#/library/items');
await page.waitForFunction(()=>document.querySelector('.ib-card')||document.querySelector('.public-empty'));
assert((await page.locator('.ib-card').count())>180,'direct URL must wait for its equipment module');
assert.equal(await page.locator('.ib-card[data-ib-item="1502"]').count(),0,'internal loaded records stay out of the equipment list');
assert(await page.locator('.ib-workbench').isVisible());assert.deepEqual(errors,[]);
console.log('PASS cold direct route with delayed library script and immediate guest response');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
