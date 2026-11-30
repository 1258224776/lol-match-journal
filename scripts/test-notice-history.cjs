const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const {chromium}=require(path.join(root,'tmp/browser/node_modules/playwright'));
const source=fs.readFileSync(path.join(root,'web/ui/arcade-ui.js'),'utf8');
const archive=JSON.parse(fs.readFileSync(path.join(root,'web/ui/site-updates.json'),'utf8'));
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.LOCALAPPDATA+'/ms-playwright/chromium-1217/chrome-win64/chrome.exe'});try{
 const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 let payload=archive;
 await page.route('http://notice.test/**',r=>r.request().url().endsWith('/ui/site-updates.json')?r.fulfill({json:payload}):r.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width"><style>dialog{box-sizing:border-box;max-width:calc(100vw - 24px);width:620px} .notice-body{max-height:50vh;overflow:auto}</style><div id="toasts"></div><dialog id="authDialog"><button id="authSubmit"></button></dialog><dialog id="syncDialog"></dialog><button data-site-notice>公告</button>'}));
 const boot=async()=>{await page.goto('http://notice.test/');await page.addStyleTag({content:fs.readFileSync(path.join(root,'web/ui/arcade-ui.css'),'utf8')});await page.addScriptTag({content:source});await page.evaluate(()=>ArcadeUI.session({id:'fixture'},false));};
 const key=v=>'haidou.notice.'+v+'.fixture';
 await boot();await page.evaluate(()=>ArcadeUI.openNotice());
 assert.equal(await page.locator('#noticeRelease option').count(),archive.releases.length);
 assert.equal(await page.locator('.notice-lines li').count(),archive.items.length);
 await page.locator('#noticeHide').check();assert.equal(await page.evaluate(k=>localStorage.getItem(k),key(archive.version)),'hidden');
 await page.locator('#noticeRelease').focus();await page.locator('#noticeRelease').selectOption('0.30');
 await page.waitForFunction(()=>document.querySelector('#noticeRelease').value==='0.30'&&document.querySelector('.notice-version').textContent.includes('0.30'));
 assert.equal(await page.locator('.notice-lines li').count(),3);assert.equal(await page.locator('#noticeHide').isChecked(),false);
 assert.equal(await page.evaluate(()=>document.activeElement.id),'noticeRelease');
 await page.locator('#noticeHide').check();await page.locator('#noticeRelease').selectOption(archive.version);
 await page.waitForFunction(v=>document.querySelector('.notice-version').textContent.includes(v),archive.version);
 assert(await page.locator('#noticeHide').isChecked());await page.locator('#noticeHide').uncheck();assert.equal(await page.evaluate(k=>localStorage.getItem(k),key(archive.version)),null);
 assert.equal(await page.evaluate(k=>localStorage.getItem(k),key('0.30')),'hidden');
 await page.keyboard.press('Escape');await page.locator('#siteNoticeDialog').waitFor({state:'hidden'});
 // Opening history directly must also acknowledge the latest notice for this session.
 await page.evaluate(()=>sessionStorage.clear());await boot();await page.evaluate(()=>ArcadeUI.openNotice('0.30'));await page.keyboard.press('Escape');await page.locator('#siteNoticeDialog').waitFor({state:'hidden'});await page.evaluate(()=>ArcadeUI.session({id:'fixture'},true));await page.waitForTimeout(900);assert.equal(await page.locator('#siteNoticeDialog[open]').count(),0);
 for(const width of [375,320]){await page.setViewportSize({width,height:700});await page.evaluate(()=>ArcadeUI.openNotice());assert(await page.locator('#siteNoticeDialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1));await page.keyboard.press('Escape');await page.locator('#siteNoticeDialog').waitFor({state:'hidden'});}
 // Duplicate latest releases never duplicate menu entries; malformed historical entries fail safely.
 payload={...archive,releases:[...archive.releases,archive.releases[0]]};await boot();await page.evaluate(()=>ArcadeUI.openNotice());assert.equal(await page.locator('#noticeRelease option').count(),archive.releases.length);
 for(const bad of [{...archive.releases[1],items:[null]},{...archive.releases[1],items:Array(101).fill(archive.items[0])}]){payload={...archive,releases:[bad]};await boot();await page.evaluate(()=>ArcadeUI.openNotice());assert.equal(await page.locator('#siteNoticeDialog[open]').count(),0);assert.equal(await page.locator('.toast-error').count(),1);}
 assert.deepEqual(errors,[]);console.log('PASS: real Chromium notice archive, per-edition preference check/uncheck, keyboard focus/Escape, no latest reopening, mobile widths, duplicate normalization and malformed historical bounds.');
 }finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
