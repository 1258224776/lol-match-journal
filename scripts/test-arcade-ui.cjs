// Synthetic accounts only; no real API calls, passwords or native protocol launches.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),web=path.join(root,'web'),out=path.join(root,'tmp/arcade-verification');
const {chromium}=require(path.join(root,'tmp/browser/node_modules/playwright'));
const noticeData=JSON.parse(fs.readFileSync(path.join(web,'ui/site-updates.json'))),noticeVersion=noticeData.version;
const fixtureHeroes=[{id:222,name:'金克丝',src:'/ui/hero.jpg'},{id:103,name:'阿狸',src:'/game-assets/images/1d26939da5d5fb80763b1c5f.webp'},{id:157,name:'亚索',src:'/game-assets/images/cc28f409ca020ea57e385044.webp'},{id:136,name:'奥瑞利安·索尔',src:'/game-assets/images/51183324b79b08f829bdd9c9.webp'}];
fixtureHeroes[0].src=JSON.parse(fs.readFileSync(path.join(web,'ui/hero-rotation.json'))).heroes.find(h=>h.id===222).src;
fs.mkdirSync(out,{recursive:true});
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.LOCALAPPDATA+'/ms-playwright/chromium-1217/chrome-win64/chrome.exe'});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:1000}}),origin='http://arcade.test',errors=[];
  let loggedIn=false,loginOK=false,loginCalls=0,logoutCalls=0,failHero=false,fullRoster=false;
  const user={id:'arcade-fixture',username:'Fixture',setup_required:false,is_admin:false};
  page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(8000);
  await page.route('**/*',async route=>{
   const u=new URL(route.request().url());if(u.origin!==origin)return route.abort();
   if(u.pathname.startsWith('/api/')){
    if(u.pathname.endsWith('/auth/me'))return route.fulfill({status:loggedIn?200:401,json:loggedIn?{user,csrf:'fixture'}:{error:'unauthorized'}});
    if(u.pathname.endsWith('/auth/login')){loginCalls++;await new Promise(r=>setTimeout(r,200));loggedIn=loginOK;return route.fulfill({status:loginOK?200:401,json:loginOK?{user,csrf:'fixture'}:{error:'unauthorized'}});}
    if(u.pathname.endsWith('/auth/logout')){logoutCalls++;loggedIn=false;return route.fulfill({json:{ok:true}});}
    if(u.pathname.endsWith('/accounts')||u.pathname.endsWith('/patches'))return route.fulfill({json:{items:[]}});
    return route.fulfill({status:404,json:{error:'fixture'}});
   }
   if(u.pathname==='/ui/hero-rotation.json'&&!fullRoster)return route.fulfill({json:{schema:1,heroes:fixtureHeroes}});
   if(failHero&&fixtureHeroes.some(h=>h.src===u.pathname))return route.abort();
   const file=path.resolve(web,u.pathname==='/'?'index.html':u.pathname.slice(1));
   if(!file.startsWith(web+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:''});
   return route.fulfill({body:fs.readFileSync(file),contentType:({'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.woff2':'font/woff2','.ttf':'font/ttf'})[path.extname(file)]||'application/octet-stream'});
  });
  const waitGuest=()=>page.locator('.entry-screen[data-rotation-ready="true"]').waitFor();
  await page.goto(origin);await waitGuest();
  assert.equal(await page.locator('[data-fighter]').count(),4);
  assert.doesNotMatch(await page.locator('body').innerText(),/犟种|天胡|没爽|最后亿把|等我成型/);
  assert.match(await page.locator('.entry-copy').innerText(),/留住高光，复盘每一场/);
  assert.equal(await page.locator('.entry-burst strong').innerText(),'再来一局！');
  assert.equal(await page.locator('[data-admin-entry]:visible').count(),0);
  await page.locator('.entry-pause').click(); // freeze screenshots and marquee
  await page.waitForTimeout(500);await page.screenshot({path:path.join(out,'home-desktop.png'),fullPage:true});
  const labels=await page.locator('[data-fighter]').evaluateAll(bs=>bs.map(b=>b.getAttribute('aria-label')));
  await page.locator('[data-fighter="1"]').click();await page.waitForFunction(label=>document.querySelector('.entry-art img').alt===label,labels[1]);
  assert(await page.locator('.entry-art img').evaluate(e=>e.naturalWidth>=960));
  await page.locator('.entry-art').press('ArrowRight');await page.waitForFunction(label=>document.querySelector('.entry-art img').alt===label,labels[2]);
  await page.locator('.entry-art').press('ArrowLeft');await page.waitForFunction(label=>document.querySelector('.entry-art img').alt===label,labels[1]);
  await page.locator('.entry-action').click();await page.locator('#authDialog[open]').waitFor();
  await page.locator('#authSubmit').click();assert.equal(loginCalls,0);assert.match(await page.locator('#authError').innerText(),/网站账号/);
  await page.locator('#username').fill('Fixture');await page.locator('#password').fill('synthetic-password');
  await page.locator('[data-password-reveal]').click();assert.equal(await page.locator('#password').getAttribute('type'),'text');
  await page.locator('[data-password-reveal]').click();await page.locator('#authSubmit').click();
  await page.locator('#authDialog.is-verifying').waitFor();await page.locator('#authDialog.is-denied').waitFor();
  assert.match(await page.locator('#authError').innerText(),/用户名或密码不正确/);
  await page.waitForTimeout(350);await page.screenshot({path:path.join(out,'login-error.png')});
  loginOK=true;await page.locator('#authSubmit').click();await page.locator('#authDialog.is-verified').waitFor();
  await page.locator('#authDialog').waitFor({state:'hidden'});
  await page.locator('#usageDialog[open]').waitFor();await page.locator('#usageDialog [data-account-close=usage]').first().click();
  await page.locator('#siteNoticeDialog[open]').waitFor();
  assert.equal(await page.locator('.notice-lines li').count(),noticeData.items.length);assert.equal(await page.locator('[data-admin-entry]:visible').count(),0);
  assert.equal(await page.locator('#noticeRelease option').count(),noticeData.releases.length);
  await page.locator('#noticeRelease').selectOption('0.30');
  await page.waitForFunction(()=>document.querySelector('.notice-version').textContent.includes('0.30'));
  assert.equal(await page.locator('.notice-lines li').count(),3);
  await page.locator('#noticeRelease').selectOption(noticeVersion);
  await page.waitForFunction(v=>document.querySelector('.notice-version').textContent.includes(v),noticeVersion);
  await page.screenshot({path:path.join(out,'site-notice.png')});
  await page.locator('#noticeHide').check();await page.locator('.notice-actions [data-notice-close]').click();await page.locator('#siteNoticeDialog').waitFor({state:'hidden'});
  assert.equal(await page.evaluate(v=>localStorage.getItem('haidou.notice.'+v+'.arcade-fixture'),noticeVersion),'hidden');
  await page.reload();await waitGuest();await page.waitForTimeout(1000);assert.equal(await page.locator('#siteNoticeDialog[open]').count(),0);
  await page.locator('[data-site-notice]').click();await page.locator('#siteNoticeDialog[open]').waitFor();await page.keyboard.press('Escape');await page.locator('#siteNoticeDialog').waitFor({state:'hidden'});
  await page.locator('#sessionButton').click();await page.locator('[data-account-menu-action="security"]').click();await page.locator('[data-action="logout"]').waitFor();
  await page.locator('[data-action="logout"]').click();await page.locator('[data-decision="cancel"]').click();await page.locator('#arcadeConfirm').waitFor({state:'hidden'});assert.equal(logoutCalls,0);
  await page.locator('[data-action="logout"]').click();await page.locator('[data-decision="accept"]').click();await page.waitForFunction(()=>document.querySelector('#sessionButton')?.textContent==='账号登录');assert.equal(logoutCalls,1);assert.match(await page.locator('.arcade-toast').innerText(),/已退出网站登录/);
  await page.goto(origin);await waitGuest();
  for(const width of [375,320]){
   await page.setViewportSize({width,height:844});await page.waitForTimeout(400);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'page overflow '+width);
   assert(await page.locator('.entry-select').evaluate(e=>e.scrollWidth<=e.clientWidth+1),'carousel controls overflow '+width);
   await page.screenshot({path:path.join(out,'home-'+width+'.png'),fullPage:true});
   await page.locator('.entry-action').click();await page.waitForTimeout(300);
   assert(await page.locator('#authDialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1),'login overflow '+width);
   await page.screenshot({path:path.join(out,'login-'+width+'.png')});await page.keyboard.press('Escape');await page.locator('#authDialog').waitFor({state:'hidden'});
  }
  // Virtual time exercises rotation, pause/resume, toast expiry and truthful terminal states.
  await page.setViewportSize({width:1440,height:1000});await page.emulateMedia({reducedMotion:'reduce'});await page.reload();await waitGuest();
  await page.clock.install();await page.clock.runFor(9000);assert.equal(await page.locator('.entry-art img').getAttribute('alt'),labels[0]);
  await page.locator('[data-fighter="3"]').click();await page.waitForFunction(label=>document.querySelector('.entry-art img').alt===label,labels[3]);
  await page.emulateMedia({reducedMotion:'no-preference'});await page.mouse.move(0,0);await page.locator('.entry-select button').last().blur();
  await page.evaluate(()=>document.activeElement?.blur());await page.clock.runFor(7200);await page.waitForFunction(label=>document.querySelector('.entry-art img').alt===label,labels[0]);
  await page.locator('.entry-art').hover();await page.clock.runFor(9000);assert.equal(await page.locator('.entry-art img').getAttribute('alt'),labels[0]);
  await page.evaluate(()=>ArcadeUI.toast('测试提示',{kind:'success'}));await page.clock.runFor(250);await page.locator('.arcade-toast').hover();await page.clock.runFor(8000);assert.equal(await page.locator('.arcade-toast').count(),1);
  await page.mouse.move(0,0);await page.clock.runFor(6600);assert.equal(await page.locator('.arcade-toast').count(),0);
  await page.evaluate(()=>{const d=document.querySelector('#syncDialog');d.innerHTML='<div class="dialog-body"><div class="dialog-actions"></div></div>';d.showModal();window.__closed=0;window.__reopened=0;window.__syncOpts={onClose:()=>{window.__closed++;d.close();},onReopen:()=>window.__reopened++};ArcadeUI.sync({id:'test',state:'ready'},window.__syncOpts);ArcadeUI.sync({id:'test',state:'completed',stop_reason:'time_budget'},window.__syncOpts);});
  await page.clock.runFor(5000);assert.equal(await page.evaluate(()=>window.__closed),0);assert.equal(await page.locator('.sync-complete-stamp').count(),0);
  await page.evaluate(()=>ArcadeUI.sync({id:'test',state:'completed',stop_reason:'empty_page'},window.__syncOpts));assert.equal(await page.locator('.sync-complete-stamp').count(),1);
  await page.clock.runFor(3700);assert.equal(await page.evaluate(()=>window.__closed),1);await page.locator('.arcade-toast button').filter({hasText:'查看同步结果'}).click();assert.equal(await page.evaluate(()=>window.__reopened),1);
  // A live page changes groups at an irregular boundary, but waits for user interaction to end.
  fullRoster=true;await page.reload();await waitGuest();
  const oldKey=await page.locator('.entry-screen').getAttribute('data-rotation-key');
  const nextAt=await page.evaluate(async()=>EntryRotation.plan((await (await fetch('/ui/hero-rotation.json')).json()).heroes).nextAt);
  await page.locator('.entry-art').hover();await page.clock.setSystemTime(new Date(nextAt+1000));await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  assert.equal(await page.locator('.entry-screen').getAttribute('data-rotation-key'),oldKey);
  await page.mouse.move(0,0);await page.evaluate(()=>document.activeElement?.blur());await page.waitForFunction(key=>document.querySelector('.entry-screen').dataset.rotationKey!==key,oldKey);
  const newKey=await page.locator('.entry-screen').getAttribute('data-rotation-key');assert.notEqual(newKey,oldKey);
  await page.emulateMedia({reducedMotion:'reduce'});await page.clock.setSystemTime(new Date(nextAt+86400000));await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));assert.equal(await page.locator('.entry-screen').getAttribute('data-rotation-key'),newKey);
  // Catalog art unavailable: keep the initial local artwork and working login.
  fullRoster=false;
  failHero=true;await page.emulateMedia({reducedMotion:'reduce'});await page.reload();await page.locator('.entry-screen[data-rotation-ready="fallback"]').waitFor();
  assert.equal(await page.locator('.entry-art img').getAttribute('alt'),'金克丝原画');
  assert.deepEqual(errors,[]);console.log('PASS: 4-hero carousel, image failure, pause, keyboard, reduced motion; login validation/busy/error/success; version notice and dismissal; logout confirmation; toast countdown; real completion only; desktop/375/320 layout.');
  fs.writeFileSync(path.join(out,'result.json'),JSON.stringify({passed:true,viewports:[1440,375,320],pageErrors:errors,loginCalls,logoutCalls,noticeVersion},null,2));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
