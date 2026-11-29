// Synthetic credentials/cookies only. Never opens the native sync protocol.
const fs=require('fs'),path=require('path'),http=require('http'),assert=require('assert/strict');
const root=path.resolve(__dirname,'../web'),{chromium}=require('../tmp/browser/node_modules/playwright');
let loginCount=0,receiptCount=0,ticketCount=0,allowSession=true,lastLogin,jobState='completed';
const user={id:'persistence-fixture',username:'fixture_player',setup_required:false};
const types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.webp':'image/webp','.jpg':'image/jpeg','.png':'image/png','.ttf':'font/ttf'};
const server=http.createServer(async(req,res)=>{
 const url=new URL(req.url,'http://fixture'),p=url.pathname;
 const json=(status,data,headers={})=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store',...headers});res.end(JSON.stringify(data));};
 if(p.startsWith('/api/')){
  if(p.endsWith('/auth/me'))return json(req.headers.cookie?.includes('test_session=synthetic-token')&&allowSession?200:401,{user,csrf:'synthetic-csrf'});
  if(p.endsWith('/auth/login')){let body='';for await(const part of req)body+=part;lastLogin=JSON.parse(body);loginCount++;allowSession=true;return json(200,{user,csrf:'synthetic-csrf'},{'Set-Cookie':'test_session=synthetic-token; Path=/api/; HttpOnly; SameSite=Strict'+(lastLogin.remember?'; Max-Age=2592000':'')});}
  if(p.endsWith('/accounts'))return json(200,{items:[]});
  if(p.endsWith('/sync/tickets')){ticketCount++;return json(500,{error:'must not auto sync'});}
  if(p.endsWith('/sync/old-job')){receiptCount++;return json(200,{id:'old-job',version:4,state:jobState,stop_reason:'caught_up',scanned:10,uploaded:10,skipped:0,expires_at:new Date(Date.now()+3600000).toISOString()});}
  return json(404,{error:'fixture'});
 }
 const file=path.resolve(root,p==='/'?'index.html':'.'+p);
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end();}
 res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'});res.end(fs.readFileSync(file));
});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true,executablePath:process.env.LOCALAPPDATA+'/ms-playwright/chromium-1217/chrome-win64/chrome.exe'});
 try{
  const context=await browser.newContext({reducedMotion:'reduce'}),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const notice=JSON.parse(fs.readFileSync(path.join(root,'ui/site-updates.json'))).version;
  await context.addInitScript(({notice})=>{localStorage.setItem('haidou.notice.'+notice+'.persistence-fixture','hidden');},{notice});
  const signedIn=()=>page.waitForFunction(()=>document.querySelector('#sessionButton').textContent!=='账号登录'&&!document.body.innerText.includes('正在读取登录状态'));
  const login=async()=>{await page.locator('#sessionButton').click();await page.locator('#username').fill('fixture_player');await page.locator('#password').fill('synthetic-password');await page.locator('#authSubmit').click();await page.locator('#authDialog').waitFor({state:'hidden'});};
  await page.goto(origin);await page.locator('.entry-action').waitFor();assert(await page.locator('#rememberPassword').isChecked());
  await login();await page.locator('#usageDialog[open]').waitFor();assert(lastLogin.remember);assert.equal(ticketCount,0);
  await page.locator('#usageDialog [data-account-close=usage]').first().click();
  await page.evaluate(()=>sessionStorage.setItem('haidou.sync_id','old-job'));
  for(const state of ['completed','ready']){jobState=state;await page.reload();await signedIn();await page.waitForTimeout(250);assert.equal(await page.locator('#syncDialog[open],#usageDialog[open],#authDialog[open]').count(),0);assert.equal(receiptCount,0);}
  assert.equal(loginCount,1,'refresh must reuse the session without password login');
  await page.locator('#sessionButton').click();await page.locator('[data-member-tab=games]').click();await page.locator('[data-action=resume-sync]').click();await page.locator('#syncDialog[open]').waitFor();await page.waitForFunction(()=>document.querySelector('#syncContent').textContent.includes('10'));assert(receiptCount>0);
  // A separate browser context restored from persistent storage stays signed in.
  const storage=await context.storageState();const cookie=storage.cookies.find(c=>c.name==='test_session');assert(cookie.httpOnly&&cookie.expires>Date.now()/1000+29*86400);
  const saved=JSON.stringify(storage.origins);assert(!saved.includes('synthetic-password')&&!saved.includes('synthetic-token'));
  const restarted=await browser.newContext({storageState:storage}),again=await restarted.newPage();await again.goto(origin);await again.waitForFunction(()=>document.querySelector('#sessionButton').textContent!=='账号登录');assert.equal(await again.locator('#authDialog[open],#syncDialog[open],#usageDialog[open]').count(),0);assert.equal(loginCount,1);await restarted.close();
  await context.clearCookies();await page.goto(origin);await page.locator('.entry-action').waitFor();await login();await page.waitForTimeout(250);assert.equal(await page.locator('#usageDialog[open],#syncDialog[open]').count(),0,'repeat explicit login must not reopen sync');
  await context.clearCookies();await page.reload();await page.locator('.entry-action').waitFor();await page.locator('#sessionButton').click();await page.locator('#rememberPassword').uncheck();await page.reload();await page.locator('.entry-action').waitFor();assert.equal(await page.locator('#rememberPassword').isChecked(),false);
  await login();assert.equal(lastLogin.remember,false);const session=(await context.cookies()).find(c=>c.name==='test_session');assert.equal(session.expires,-1);
  assert.equal(ticketCount,0);assert.deepEqual(errors,[]);
  console.log('PASS: first-login guide once; refresh never opens or polls sync; manual status works; persistent cookie survives browser context restore; opt-out persists; no password/token in web storage.');
 }finally{await browser.close();server.close();}})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
