const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('../tmp/browser/node_modules/playwright'),root=path.resolve(__dirname,'..'),base=process.env.NAVIGATION_ORIGIN||'http://localhost:5182';
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:'C:/Users/admin/AppData/Local/ms-playwright/chromium-1217/chrome-win64/chrome.exe'});
 try{
 const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];let admin=false;
 page.on('pageerror',e=>errors.push(e.message));
 await page.route(base+'/**',async r=>{
  const u=new URL(r.request().url()),n=u.pathname;
  if(n.startsWith('/api/v2/')){
   if(n.endsWith('/auth/me'))return r.fulfill({json:{user:{id:'nav-fixture',username:'fixture',nickname:'导航测试员',is_admin:admin},csrf:'fixture'}});
   if(n.endsWith('/accounts'))return r.fulfill({json:{items:[{id:'nav-game-account',platform_id:'HN1',puuid:'nav-player',game_name:'布局测试玩家',tag_line:'TEST'}]}});
   if(n.endsWith('/patches'))return r.fulfill({json:{items:['16.23','15.24']}});
   if(n.endsWith('/profile'))return r.fulfill({json:{games:961,wins:456,complete_games:961,champions:[{champion_id:136,games:28,wins:14,decided_games:28}],favorite_champion:{champion_id:136,games:28,wins:14,decided_games:28}}});
   if(n.endsWith('/matches'))return r.fulfill({json:{items:[{game_id:'FIXTURE:1',champion_id:136,patch:'16.23',game_created_at:'2026-11-28T15:11:00Z',duration_seconds:1200,queue_id:2400,is_win:true,kills:12,deaths:4,assists:25,items:[3006,3031,0,0,0,0,0],payload:{augments:[]},damage_to_champions:12345,data_complete:true}],next_cursor:''}});
   if(n.endsWith('/insights'))return r.fulfill({json:{games:961,companions:[],highlights:{},records:{longest:[],damage:[],taken:[]},heroes:[]}});
   if(n.endsWith('/feedback'))return r.fulfill({json:{items:[],total:0,page:1,page_size:20}});
   return r.fulfill({status:404,json:{error:'fixture'}});
  }
  // A live-origin run loads deployed assets while keeping all account APIs synthetic.
  if(process.env.NAVIGATION_ORIGIN)return r.continue();
  const f=path.resolve(root,'web',n==='/'?'index.html':decodeURIComponent(n).slice(1));
  if(!f.startsWith(path.join(root,'web')+path.sep)||!fs.existsSync(f))return r.fulfill({status:404,body:''});
  return r.fulfill({body:fs.readFileSync(f),contentType:({'.js':'text/javascript','.css':'text/css','.html':'text/html','.json':'application/json','.svg':'image/svg+xml','.woff2':'font/woff2','.webp':'image/webp'})[path.extname(f)]||'application/octet-stream'});
 });
 const drawer=page.locator('#navDrawer'),fold=drawer.locator('[data-close-drawer]'),feedback=drawer.locator('[data-view=feedback]');
 const railNav=page.locator('#navRail'),openMenu=railNav.locator('[data-open-navigation]'),railFeedback=railNav.locator('[data-view=feedback]');
 const noOverflow=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'page width overflow');
 const contentRect=()=>page.locator('#content').boundingBox();
 const topNav=page.locator('.topbar .desktop-nav');
 const horizontalNav=async()=>{
  assert(await topNav.isVisible(),'horizontal navigation must coexist with the sidebar');
  assert(await page.locator('.topbar .brand').isVisible(),'restore the original full brand in the top bar');
  assert(await page.locator('#navToggle').isVisible(),'keep the original top menu button');
  assert.equal(await topNav.locator('button:visible').count(),6);
  const geometry=await page.locator('.topbar').evaluate(el=>{
   const rect=e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom}};
   return {outer:rect(el),controls:rect(el.querySelector('.topbar-controls')),links:[...el.querySelectorAll('.nav-link')].map(rect)};
  });
  assert.equal(geometry.outer.left,0,'the original header spans the full page, above the sidebar');
  for(const b of geometry.links){
   assert(b.left>=geometry.outer.left&&b.right<=geometry.outer.right&&b.top>=geometry.outer.top&&b.bottom<=geometry.outer.bottom,'top links must fit inside the header');
   const c=geometry.controls;assert(b.right<=c.left||b.left>=c.right||b.top>=c.bottom||b.bottom<=c.top,'top links must not overlap account controls');
  }
 };
 const rail=async()=>{
  assert(await railNav.isVisible());assert((await railNav.boundingBox()).width<80);assert.equal(await drawer.isVisible(),false);
  await horizontalNav();
  assert((await railNav.boundingBox()).y>=(await page.locator('.topbar').boundingBox()).height,'sidebar must start below the full-width top bar');
  const layout=await railNav.evaluate(el=>{
   const rect=e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom}};
   return {outer:rect(el),sections:[...el.children].map(rect),buttons:[...el.querySelectorAll('button')].filter(b=>b.getClientRects().length).map(rect)};
  });
  for(const b of [...layout.sections,...layout.buttons])assert(b.left>=layout.outer.left&&b.right<=layout.outer.right,'rail contents must stay inside its horizontal edges');
  for(let i=1;i<layout.sections.length;i++)assert(layout.sections[i].top>=layout.sections[i-1].bottom,'rail sections must stack vertically');
  for(const b of layout.buttons)assert(b.top>=layout.outer.top&&b.bottom<=layout.outer.bottom,'rail buttons must stay within the viewport rail');
 };
 fs.mkdirSync('output/playwright',{recursive:true});
 await page.goto(base+'/#/about');await page.locator('.support-hero').waitFor();await page.locator('#sessionButton.member-session').waitFor();
 await rail();assert.equal(await railNav.getAttribute('aria-label'),'快捷导航');assert.equal(await drawer.locator('[data-admin-entry]').isVisible(),false);
 const originalHeader=await page.locator('.topbar-inner').evaluate(e=>{const c=getComputedStyle(e),brand=getComputedStyle(e.querySelector('.brand-mark')),nav=getComputedStyle(e.querySelector('.nav-link'));return {maxWidth:c.maxWidth,gap:c.gap,padding:c.padding,brandWidth:brand.width,brandHeight:brand.height,navFont:nav.fontSize,navTransform:nav.transform}});
 assert.deepEqual(originalHeader,{maxWidth:'1536px',gap:'24px',padding:'0px 32px',brandWidth:'51px',brandHeight:'48px',navFont:'13px',navTransform:'matrix(1, 0, -0.176327, 1, 0, 0)'},'desktop header must retain the pre-sidebar geometry and typography');
 assert.match(await page.locator('#navToggle').innerText(),/目录/);
 await page.locator('#navToggle').click();assert(await drawer.evaluate(e=>e.matches(':modal')));await page.keyboard.press('Escape');assert(await page.locator('#navToggle').evaluate(e=>document.activeElement===e));
 assert(await railFeedback.isVisible());await noOverflow();assert((await contentRect()).width>1320,'content should keep almost the full viewport');
 await topNav.locator('[data-view=dashboard]').click();await page.locator('.overview-panel').waitFor();
 assert.equal(await topNav.locator('[data-view=dashboard]').getAttribute('aria-current'),'page');
 assert.equal(await railNav.locator('[data-nav-rail][data-view=dashboard]').getAttribute('aria-current'),'page');
 await page.evaluate(()=>window.HextechAssets.ready());await page.waitForFunction(()=>!document.querySelector('.overview-panel').textContent.includes('未知英雄'));
 for(const width of [1536,1440,1366,1024,1000]){
  await page.setViewportSize({width,height:900});await rail();await noOverflow();
  const bounds=await page.locator('.overview-panel').boundingBox();assert(bounds.x>=88&&bounds.x<160&&bounds.x+bounds.width<=width,'signed-in dashboard must fit next to the slim rail');
 }
 await page.setViewportSize({width:1440,height:900});await page.screenshot({path:'output/playwright/sidebar-dashboard-1440.png'});
 await page.goto(base+'/#/about');await page.locator('.support-hero').waitFor();
 await page.screenshot({path:'output/playwright/sidebar-rail-1440.png'});
 const before=await contentRect();await openMenu.click();assert(await drawer.evaluate(e=>e.matches(':modal')));
 const after=await contentRect();assert.equal(after.x,before.x);assert.equal(after.width,before.width,'opening menu must not squeeze content');
 await page.screenshot({path:'output/playwright/sidebar-menu-1440.png'});
 for(let i=0;i<22;i++){await page.keyboard.press('Tab');assert(await drawer.evaluate(e=>e.contains(document.activeElement)),'menu focus left drawer');}
 await page.keyboard.press('Escape');await rail();assert.equal(await openMenu.evaluate(e=>e===document.activeElement),true);
 await railFeedback.click();await page.locator('#contentFeedbackForm').waitFor();assert.equal(await railFeedback.getAttribute('aria-current'),'page');assert.equal(await railNav.locator('nav [aria-current=page]').count(),1);
 await page.setViewportSize({width:1366,height:768});await openMenu.click();await drawer.locator('[data-section-tab=items]').click();await page.locator('.ib-card').first().waitFor();await rail();await noOverflow();
 assert.equal(await railNav.locator('[data-section-tab=heroes]').getAttribute('aria-current'),'page');
 assert.equal(await topNav.locator('[data-view=library]').getAttribute('aria-current'),'page','sidebar navigation must also update the top navigation');
 await page.screenshot({path:'output/playwright/sidebar-items-1366.png'});
 await openMenu.click();assert.equal(await drawer.locator('[data-section-tab=items]').getAttribute('aria-current'),'page');assert.equal(await drawer.locator('nav [aria-current=page]').count(),1);await page.mouse.click(600,400);await rail();
 await page.reload();await page.locator('.ib-card').first().waitFor();await rail();
 for(const width of [999,820,768]){await page.setViewportSize({width,height:900});await horizontalNav();await noOverflow();assert(await page.locator('#navToggle').isVisible());}
 await page.screenshot({path:'output/playwright/navigation-tablet-768.png'});
 await page.setViewportSize({width:390,height:844});assert.equal(await railNav.isVisible(),false);assert.equal(await drawer.isVisible(),false);await noOverflow();assert.match(await page.locator('#navToggle').innerText(),/目录/);
 assert(await page.locator('.mobile-nav').isVisible(),'phone keeps horizontal shortcuts alongside the navigation menu');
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
 console.log('PASS: horizontal navigation coexists with the rail, links and account controls never overlap, top/sidebar highlighting stays in sync, tablet navigation wraps, phone shortcuts remain available, rail children contained, dashboard fits at 1000/1024/1366/1440/1536, modal focus/Escape/backdrop, permissions and no browser errors');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
