// Synthetic sessions only. Source entry points keep this independent of bundle regeneration.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../web'),{chromium}=require('../tmp/browser/node_modules/playwright');
const user={id:'logout-fixture',username:'fixture_player',nickname:'测试玩家',setup_required:false,is_admin:false},csrf='fixture-csrf';
let authenticated=true,failLogout=false,logoutCalls=0,authCalls=0;
const types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.webp':'image/webp','.jpg':'image/jpeg','.png':'image/png','.ttf':'font/ttf'};
const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://fixture'),name=url.pathname;
  const json=(status,data,headers={})=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store',...headers});res.end(JSON.stringify(data));};
  if(name.startsWith('/api/')){
    const signed=authenticated&&req.headers.cookie?.includes('fixture_session=synthetic');
    if(name.endsWith('/auth/me')){authCalls++;return json(signed?200:401,signed?{user,csrf}:{error:'login required'});}
    if(name.endsWith('/auth/logout')){
      logoutCalls++;
      assert.equal(req.method,'POST');assert.equal(req.headers['x-csrf-token'],csrf);
      if(failLogout)return json(503,{error:'service unavailable'});
      authenticated=false;return json(200,{logged_out:true},{'Set-Cookie':'fixture_session=; Path=/api/; HttpOnly; SameSite=Strict; Max-Age=0'});
    }
    if(!signed)return json(401,{error:'login required'});
    if(name.endsWith('/accounts'))return json(200,{items:[]});
    if(name.includes('/matches/'))return json(404,{error:'fixture match unavailable'});
    return json(404,{error:'fixture'});
  }
  const file=path.resolve(root,name==='/'?'index.html':'.'+name);
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end();}
  let body=fs.readFileSync(file);
  if(name==='/'||name==='/match.html'){
    const match=name==='/match.html',sources=JSON.parse(fs.readFileSync(path.join(root,'ui',match?'match-bundle-sources.json':'bundle-sources.json')));
    const tags=[...sources.css.map(src=>`<link rel="stylesheet" href="${src}">`),...sources.js.map(src=>`<script src="${src}" defer></script>`),...(match?[]:['<script src="/app.js" defer></script>'])];
    const marker=match?'match-bundle':'site-bundle';body=Buffer.from(body.toString().replace(new RegExp(`<!-- ${marker}:start -->[\\s\\S]*?<!-- ${marker}:end -->`),tags.join('\n')));
  }
  res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'});res.end(body);
});
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({headless:true,executablePath:process.env.LOCALAPPDATA+'/ms-playwright/chromium-1217/chrome-win64/chrome.exe'});
  try{
    const context=await browser.newContext({reducedMotion:'reduce'}),page=await context.newPage(),errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const notice=JSON.parse(fs.readFileSync(path.join(root,'ui/site-updates.json'))).version;
    await context.addInitScript(({notice})=>localStorage.setItem('haidou.notice.'+notice+'.logout-fixture','hidden'),{notice});
    const restore=async()=>{authenticated=true;await context.addCookies([{name:'fixture_session',value:'synthetic',domain:'127.0.0.1',path:'/api/',httpOnly:true,sameSite:'Strict',expires:Date.now()/1000+30*86400}]);};
    await restore();await page.goto(origin);await page.waitForFunction(()=>document.querySelector('#sessionButton')?.textContent!=='账号登录');
    const trigger=page.locator('#sessionButton'),menu=page.locator('#accountMenu'),button=menu.locator('[data-account-menu-action="logout"]');
    assert.equal(await menu.count(),1,'signed-in header must provide the shared account menu');
    const open=async()=>{await trigger.click();await menu.waitFor({state:'visible'});};
    await trigger.hover();await menu.waitFor({state:'visible'});await button.hover();
    assert.equal(await menu.locator('.account-menu-heading strong').textContent(),'测试玩家');assert.equal(await menu.locator('.account-menu-username').textContent(),'网站账号：fixture_player');
    await page.waitForTimeout(220);assert(await menu.isVisible(),'moving from the nickname into menu must not dismiss it');
    assert.equal(await menu.locator('[data-account-menu-action="admin"]').isVisible(),false,'ordinary users must not see site management');
    await page.mouse.move(2,350);await menu.waitFor({state:'hidden'});
    await trigger.focus();await page.keyboard.press('ArrowDown');await menu.waitFor({state:'visible'});
    assert.equal(await page.locator(':focus').getAttribute('data-account-menu-action'),'profile');
    await page.keyboard.press('ArrowDown');assert.equal(await page.locator(':focus').getAttribute('data-account-menu-action'),'security');
    await page.keyboard.press('Escape');await menu.waitFor({state:'hidden'});assert(await trigger.evaluate(el=>el===document.activeElement));
    await page.keyboard.press('Enter');await menu.waitFor({state:'visible'});
    await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');await page.locator('[data-member-tab="security"][aria-pressed="true"]').waitFor();
    await page.locator('[data-member-tab="profile"]').click();await open();await menu.locator('[data-account-menu-action="security"]').click();await page.locator('[data-member-tab="security"][aria-pressed="true"]').waitFor();
    await open();await menu.locator('[data-account-menu-action="profile"]').click();await page.locator('[data-member-tab="profile"][aria-pressed="true"]').waitFor();
    for(const width of [1440,768,375,320]){
      await page.setViewportSize({width,height:900});
      await open();
      assert(await button.evaluate(el=>{const r=el.getBoundingClientRect();return r.width>=44&&r.height>=44&&r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight;}),'logout menu item must remain a visible touch target at '+width);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'header must not overflow at '+width);
      if([1440,375].includes(width))await page.screenshot({path:path.join(os.tmpdir(),'haidou-account-menu-'+width+'.png')});
      await page.keyboard.press('Escape');
    }
    await open();await button.click();await page.locator('#arcadeConfirm[open]').waitFor();
    await page.locator('#arcadeConfirm [data-decision="cancel"]').click();await page.locator('#arcadeConfirm').waitFor({state:'hidden'});assert.equal(logoutCalls,0);
    failLogout=true;await open();await button.click();await page.locator('#arcadeConfirm [data-decision="accept"]').click();
    await page.waitForFunction(()=>document.querySelector('#toasts')?.textContent.includes('服务暂时不可用'));
    assert(await button.isEnabled());assert.equal(await trigger.getAttribute('aria-haspopup'),'menu');assert.equal(logoutCalls,1);
    failLogout=false;await page.evaluate(()=>sessionStorage.setItem('haidou.sync_id','fixture-old-job'));
    await open();await button.click();await page.locator('#arcadeConfirm [data-decision="accept"]').click();
    await page.waitForFunction(()=>document.querySelector('#sessionButton').textContent==='账号登录');
    assert.equal(await button.isVisible(),false);assert.equal(await page.evaluate(()=>sessionStorage.getItem('haidou.sync_id')),null);
    assert.equal((await context.cookies()).some(c=>c.name==='fixture_session'),false,'remembered session cookie survived logout');
    await page.goto(origin);await page.locator('.entry-action').waitFor();assert.equal(await button.isVisible(),false);assert.equal(logoutCalls,2);
    await trigger.hover();assert.equal(await menu.isVisible(),false,'guest trigger must not open account actions');
    await trigger.click();await page.locator('#authDialog[open]').waitFor();await page.keyboard.press('Escape');

    user.is_admin=true;await restore();await page.goto(origin);await trigger.hover();await menu.waitFor({state:'visible'});
    assert(await menu.locator('[data-account-menu-action="admin"]').isVisible(),'site owner must have management entry');
    user.is_admin=false;await page.goto(origin+'/match.html?id=TEST%3A42');
    await page.waitForFunction(()=>document.querySelector('#sessionButton')?.getAttribute('aria-haspopup')==='menu');
    for(const width of [1440,375,320]){
      await page.setViewportSize({width,height:900});
      await open();assert(await button.evaluate(el=>{const r=el.getBoundingClientRect();return r.width>=44&&r.height>=44&&r.left>=0&&r.right<=innerWidth;}),'report menu must fit '+width);
      assert.equal(await menu.locator('[data-account-menu-action="admin"]').isVisible(),false);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'report header overflow at '+width);
      await page.keyboard.press('Escape');
    }
    await open();await menu.locator('[data-account-menu-action="security"]').click();await page.locator('[data-member-tab="security"][aria-pressed="true"]').waitFor();
    await page.goto(origin+'/match.html?id=TEST%3A42');await page.waitForFunction(()=>document.querySelector('#sessionButton')?.getAttribute('aria-haspopup')==='menu');
    await open();await button.click();await page.locator('#arcadeConfirm[open]').waitFor();
    assert.equal(new URL(page.url()).pathname,'/');assert.equal(new URL(page.url()).search,'');assert.equal(logoutCalls,2,'report link must require confirmation before logout');
    await page.locator('#arcadeConfirm [data-decision="accept"]').click();await page.waitForFunction(()=>document.querySelector('#sessionButton').textContent==='账号登录');
    assert.equal(logoutCalls,3);assert.equal(await button.isVisible(),false);
    await page.goto(origin+'/match.html?id=TEST%3A42');await page.locator('.report-empty').waitFor();await trigger.hover();assert.equal(await menu.isVisible(),false,'guest report must hide account actions');
    const touch=await browser.newContext({viewport:{width:375,height:812},isMobile:true,hasTouch:true,reducedMotion:'reduce'}),touchPage=await touch.newPage();
    await restore();await touch.addCookies(await context.cookies());await touchPage.goto(origin+'/match.html?id=TEST%3A42');await touchPage.waitForFunction(()=>document.querySelector('#sessionButton')?.getAttribute('aria-haspopup')==='menu');
    await touchPage.locator('#sessionButton').tap();await touchPage.locator('#accountMenu').waitFor({state:'visible'});await touchPage.locator('#sessionButton').tap();await touchPage.locator('#accountMenu').waitFor({state:'hidden'});await touch.close();
    assert(authCalls>=5);assert.deepEqual(errors,[]);
    console.log('PASS: shared account menu hover/keyboard/touch; profile/security routes; guest/admin visibility; logout cancel/error/retry; remembered-session removal; report confirmation.');
  }finally{await browser.close();server.close();}
})().catch(error=>{console.error(error);server.close();process.exitCode=1;});
