const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('../tmp/browser/node_modules/playwright'),root=path.resolve(__dirname,'..'),base='http://localhost:5182';
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:'C:/Users/admin/AppData/Local/ms-playwright/chromium-1217/chrome-win64/chrome.exe'});
 try{
 const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];let admin=false;
 page.on('pageerror',e=>errors.push(e.message));
 await page.route(base+'/**',async r=>{
  const u=new URL(r.request().url()),n=u.pathname;
  if(n.startsWith('/api/v2/')){
   if(n.endsWith('/auth/me'))return r.fulfill({json:{user:{id:'nav-fixture',username:'fixture',nickname:'导航测试员',is_admin:admin},csrf:'fixture'}});
   if(n.endsWith('/accounts'))return r.fulfill({json:{items:[]}});
   if(n.endsWith('/feedback'))return r.fulfill({json:{items:[],total:0,page:1,page_size:20}});
   return r.fulfill({status:404,json:{error:'fixture'}});
  }
  const f=path.resolve(root,'web',n==='/'?'index.html':decodeURIComponent(n).slice(1));
  if(!f.startsWith(path.join(root,'web')+path.sep)||!fs.existsSync(f))return r.fulfill({status:404,body:''});
  return r.fulfill({body:fs.readFileSync(f),contentType:({'.js':'text/javascript','.css':'text/css','.html':'text/html','.json':'application/json','.svg':'image/svg+xml','.woff2':'font/woff2','.webp':'image/webp'})[path.extname(f)]||'application/octet-stream'});
 });
 const drawer=page.locator('#navDrawer'),fold=drawer.locator('[data-close-drawer]'),feedback=drawer.locator('[data-view=feedback]');
 const railNav=page.locator('#navRail'),openMenu=railNav.locator('[data-open-navigation]'),railFeedback=railNav.locator('[data-view=feedback]');
 const noOverflow=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'page width overflow');
 const contentRect=()=>page.locator('#content').boundingBox();
 const rail=async()=>{assert(await railNav.isVisible());assert((await railNav.boundingBox()).width<80);assert.equal(await drawer.isVisible(),false);};
 fs.mkdirSync('output/playwright',{recursive:true});
 await page.goto(base+'/#/about');await page.locator('.support-hero').waitFor();await page.locator('#sessionButton.member-session').waitFor();
 await rail();assert.equal(await railNav.getAttribute('aria-label'),'快捷导航');assert.equal(await drawer.locator('[data-admin-entry]').isVisible(),false);
 assert(await railFeedback.isVisible());await noOverflow();assert((await contentRect()).width>1320,'content should keep almost the full viewport');
 await page.screenshot({path:'output/playwright/sidebar-rail-1440.png'});
 const before=await contentRect();await openMenu.click();assert(await drawer.evaluate(e=>e.matches(':modal')));
 const after=await contentRect();assert.equal(after.x,before.x);assert.equal(after.width,before.width,'opening menu must not squeeze content');
 await page.screenshot({path:'output/playwright/sidebar-menu-1440.png'});
 for(let i=0;i<22;i++){await page.keyboard.press('Tab');assert(await drawer.evaluate(e=>e.contains(document.activeElement)),'menu focus left drawer');}
 await page.keyboard.press('Escape');await rail();assert.equal(await openMenu.evaluate(e=>e===document.activeElement),true);
 await railFeedback.click();await page.locator('#contentFeedbackForm').waitFor();assert.equal(await railFeedback.getAttribute('aria-current'),'page');assert.equal(await railNav.locator('nav [aria-current=page]').count(),1);
 await page.setViewportSize({width:1366,height:768});await openMenu.click();await drawer.locator('[data-section-tab=items]').click();await page.locator('.ib-card').first().waitFor();await rail();await noOverflow();
 assert.equal(await railNav.locator('[data-section-tab=heroes]').getAttribute('aria-current'),'page');
 await page.screenshot({path:'output/playwright/sidebar-items-1366.png'});
 await openMenu.click();assert.equal(await drawer.locator('[data-section-tab=items]').getAttribute('aria-current'),'page');assert.equal(await drawer.locator('nav [aria-current=page]').count(),1);await page.mouse.click(600,400);await rail();
 await page.reload();await page.locator('.ib-card').first().waitFor();await rail();
 await page.setViewportSize({width:390,height:844});assert.equal(await railNav.isVisible(),false);assert.equal(await drawer.isVisible(),false);await noOverflow();assert.match(await page.locator('#navToggle').innerText(),/导航/);
 await page.locator('#navToggle').click();assert(await drawer.evaluate(e=>e.matches(':modal')));await drawer.locator('#largeText').click();assert.equal(await drawer.locator('#largeText').getAttribute('aria-pressed'),'true');
 await page.screenshot({path:'output/playwright/sidebar-mobile-390.png'});
 await page.keyboard.press('Escape');assert.equal(await drawer.isVisible(),false);assert.equal(await page.locator('#navToggle').evaluate(e=>e===document.activeElement),true);await noOverflow();
 await page.locator('#navToggle').click();await feedback.click();await page.locator('#contentFeedbackForm').waitFor();assert.equal(await drawer.isVisible(),false);await noOverflow();
 await page.locator('#navToggle').click();await page.mouse.click(360,400);assert.equal(await drawer.isVisible(),false);
 admin=true;await page.reload();await page.locator('#sessionButton.member-session').waitFor();await page.locator('#navToggle').click();assert(await drawer.locator('[data-admin-entry]').isVisible());
 await page.setViewportSize({width:1024,height:768});await rail();await noOverflow();
 await openMenu.click();const narrowBefore=await contentRect();await fold.click();assert.equal((await contentRect()).width,narrowBefore.width);
 await page.setViewportSize({width:390,height:844});await page.locator('#navToggle').click();for(let i=0;i<20;i++){await page.keyboard.press('Tab');assert(await drawer.evaluate(e=>e.contains(document.activeElement)),'mobile focus left drawer');}
 await page.setViewportSize({width:1440,height:900});await rail();assert.equal(await page.locator('body').evaluate(e=>e.classList.contains('nav-modal-open')),false);
 await page.setViewportSize({width:390,height:844});await page.locator('.usage-entry').click();await page.setViewportSize({width:1440,height:900});await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('#usageDialog').open);
 assert.deepEqual(errors,[]);
 console.log('PASS: visible slim rail, menu never squeezes content, route highlighting, fixed feedback, equipment width, modal/Escape/backdrop/focus, resize, other dialogs, permissions, text size and no browser errors');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
