/* Synthetic browser-only credentials; no mail sent and no production user touched. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('../tmp/browser/node_modules/playwright');
const root=path.resolve(__dirname,'..'),output=path.join(root,'docs/verification');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:'C:/Users/admin/AppData/Local/ms-playwright/chromium-1217/chrome-win64/chrome.exe'});
 const ctx=await browser.newContext({viewport:{width:1440,height:1000}});
 let authenticated=false,loginFail=false,resetOutcome='wrong',bound=false,codeRequests=0,logins=[],resets=[],binds=[],release;
 await ctx.addInitScript(notice=>{
  localStorage.setItem('haidou.notice.'+notice+'.fixture-user','hidden');
  Object.defineProperty(window,'isSecureContext',{get:()=>true});window.PasswordCredential=class{constructor(v){Object.assign(this,v)}};
  window.credentialOffers=[];Object.defineProperty(navigator,'credentials',{value:{store:async c=>{window.credentialOffers.push({id:c.id,password:c.password});if(window.rejectStore)throw new Error('user declined');}}});
 },JSON.parse(fs.readFileSync(path.join(root,'web/ui/site-updates.json'))).version);
 await ctx.route('http://auth-recovery.test/**',async route=>{
  const name=new URL(route.request().url()).pathname;
  if(name.startsWith('/api/v2/')){
   let status=200,data={};const body=()=>route.request().postDataJSON();
   if(name.endsWith('/auth/me')){status=authenticated?200:401;data={user_id:'fixture-user',username:'fixture_player',csrf:'fixture-csrf'};}
   else if(name.endsWith('/auth/login')){logins.push(body());if(loginFail){status=401;data={error:'invalid credentials'};}else{authenticated=true;data={user:{id:'fixture-user',username:'fixture_player'},csrf:'fixture-csrf'};}}
   else if(name.endsWith('/accounts'))data={items:[]};
   else if(name.endsWith('/auth/email'))data={email:bound?'fixture@example.com':'',verified:bound,mail_available:true};
   else if(name.endsWith('/auth/email/request')){binds.push({body:body(),csrf:route.request().headers()['x-csrf-token']});data={challenge_id:'b'.repeat(32),expires_in:600};}
   else if(name.endsWith('/auth/email/verify')){binds.push({body:body(),csrf:route.request().headers()['x-csrf-token']});bound=true;data={verified:true};}
   else if(name.endsWith('/auth/recovery/request')){codeRequests++;data={challenge_id:'a'.repeat(32),expires_in:600,accepted:true};status=202;}
   else if(name.endsWith('/auth/recovery/confirm')){
    resets.push(body());if(resetOutcome==='wait')await new Promise(resolve=>release=resolve);
    if(resetOutcome==='wrong'){status=400;data={error:'email code invalid or expired'};}
    else if(resetOutcome==='disconnect')return route.abort('connectionreset');
    else {authenticated=false;data={changed:true,reauthenticate:true};}
   }else{status=404;data={error:'fixture route absent'};}
   return route.fulfill({status,json:data});
  }
  const file=path.join(root,'web',name==='/'?'index.html':decodeURIComponent(name));
  if(!file.startsWith(path.join(root,'web')+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:''});
  return route.fulfill({body:fs.readFileSync(file),contentType:({'.js':'application/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'})[path.extname(file)]||'application/octet-stream'});
 });
 const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 const login=async(remember)=>{await page.locator('#sessionButton').click();await page.locator('#username').fill('fixture_player');await page.locator('#password').fill('fixture-old-password');await page.locator('#rememberPassword').setChecked(remember);await page.locator('#authSubmit').click();};
 const requestCode=async()=>{await page.locator('#recoveryEmail').fill('fixture@example.com');await page.locator('#recoverySend').click();await page.waitForFunction(()=>document.querySelector('#recoveryFeedback').textContent.includes('验证码'));};
 const fillReset=async(secret='654321')=>{await page.locator('#recoveryCode').fill('123456');await page.locator('#recoveryPassword').fill(secret);await page.locator('#recoveryConfirm').fill(secret);};
 try{
  await page.goto('http://auth-recovery.test/',{waitUntil:'networkidle'});assert.equal(await page.locator('#rememberPassword').isChecked(),true);
  loginFail=true;await login(true);await page.waitForFunction(()=>document.querySelector('#authError').textContent.length>0);
  assert.equal(await page.evaluate(()=>localStorage.getItem('haidou.login-preference')),null);assert.equal(await page.evaluate(()=>credentialOffers.length),0);
  loginFail=false;await page.locator('#authSubmit').click();await page.waitForFunction(()=>document.querySelector('#sessionButton').textContent!=='账号登录');
  assert.equal(logins.at(-1).remember,true);assert.equal(await page.evaluate(()=>credentialOffers.length),1);
  assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('haidou.login-preference'))),{username:'fixture_player',remember:true});
  await page.locator('#usageDialog[open]').waitFor();await page.locator('#usageDialog [data-account-close=usage]').first().click();
  await page.locator('#sessionButton').click();await page.locator('[data-member-tab=security]').click();await page.locator('[data-account-tool=password]').last().click();await page.locator('#passwordDialog[open]').waitFor();await page.keyboard.press('Escape');
  await page.locator('#sessionButton').click();await page.locator('[data-member-tab=security]').click();await page.locator('[data-email-bind]').click();await page.waitForFunction(()=>!document.querySelector('#bindingEmail').disabled);
  await page.locator('#emailPassword').fill('fixture-old-password');await page.locator('#bindingEmail').fill('fixture@example.com');await page.locator('#bindingSend').click();await page.waitForFunction(()=>document.querySelector('#emailFeedback').textContent.includes('已发送'));
  assert.equal(await page.locator('#emailPassword').inputValue(),'');assert.equal(binds[0].csrf,'fixture-csrf');
  await page.locator('#bindingCode').fill('123456');await page.locator('#emailSubmit').click();await page.waitForFunction(()=>document.querySelector('#emailStatus').textContent.includes('已验证'));
  assert.equal(binds[1].csrf,'fixture-csrf');assert.equal(await page.locator('#bindingCode').inputValue(),'');await page.keyboard.press('Escape');
  authenticated=false;await page.reload({waitUntil:'networkidle'});await page.locator('#sessionButton').click();assert.equal(await page.locator('#username').inputValue(),'fixture_player');assert(await page.locator('#rememberPassword').isChecked());assert.equal(await page.locator('#password').inputValue(),'');
  await page.locator('#rememberPassword').uncheck();assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('haidou.login-preference'))),{remember:false});
  await page.locator('#password').fill('fixture-old-password');await page.locator('[data-password-reveal]').click();assert.equal(await page.locator('#password').getAttribute('type'),'text');
  fs.mkdirSync(output,{recursive:true});await page.locator('[data-password-reveal]').click();await page.locator('#password').fill('');await page.screenshot({path:path.join(output,'auth-login-20261127.png')});
  await page.locator('[data-forgot-password]').click();await page.locator('#recoveryDialog[open]').waitFor();assert.equal(await page.locator('#recoveryUsername').inputValue(),'fixture_player');assert.equal(await page.locator('#password').inputValue(),'');
  await fillReset();await page.locator('#recoverySubmit').click();assert.equal(resets.length,0);assert((await page.locator('#recoveryError').innerText()).includes('先'));
  await requestCode();assert(await page.locator('#recoverySend').isDisabled());await page.locator('#recoveryConfirm').fill('mismatch');await page.locator('#recoverySubmit').click();assert.equal(resets.length,0);
  await fillReset('海'.repeat(5));await page.locator('#recoverySubmit').click();assert.equal(resets.length,0);assert((await page.locator('#recoveryError').innerText()).includes('6 个字符'));
  await fillReset();await page.locator('#recoverySubmit').click();await page.waitForFunction(()=>document.querySelector('#recoveryError').textContent.includes('验证码不正确'));
  assert.equal(resets.at(-1).new_password,'654321');
  resetOutcome='wait';await page.locator('#recoverySubmit').click();await page.waitForFunction(()=>document.querySelector('#recoverySubmit').disabled);await page.keyboard.press('Escape');assert(await page.locator('#recoveryDialog').isVisible());
  while(!release)await new Promise(r=>setTimeout(r,10));resetOutcome='success';release();await page.locator('#authDialog[open]').waitFor();assert.equal(await page.locator('#recoveryCode').inputValue(),'');assert.equal(await page.locator('#recoveryPassword').inputValue(),'');assert((await page.locator('#authHelp').innerText()).includes('已重置'));
  await page.locator('[data-forgot-password]').click();await requestCode();await fillReset();resetOutcome='disconnect';await page.locator('#recoverySubmit').click();await page.locator('#authDialog[open]').waitFor();assert((await page.locator('#authHelp').innerText()).includes('无法确认'));
  await page.locator('#password').fill('654321');await page.locator('#rememberPassword').check();await page.evaluate(()=>window.rejectStore=true);await page.locator('#authSubmit').click();await page.waitForFunction(()=>document.querySelector('#sessionButton').textContent!=='账号登录');
  assert.equal(await page.evaluate(()=>JSON.stringify({...localStorage,...sessionStorage}).includes('654321')),false);assert.equal(await page.evaluate(()=>JSON.stringify({...localStorage,...sessionStorage}).includes('123456')),false);
  authenticated=false;await page.reload({waitUntil:'networkidle'});await page.locator('#sessionButton').click();await page.locator('[data-forgot-password]').click();await page.screenshot({path:path.join(output,'auth-recovery-desktop-20261127.png')});
  await page.setViewportSize({width:390,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert(await page.locator('#recoveryDialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1));await page.screenshot({path:path.join(output,'auth-recovery-mobile-20261127.png')});
  assert.deepEqual(errors,[]);const report={synthetic_only:true,remember_default_on_opt_out_persists:true,native_password_manager_handoff:true,declined_password_save_does_not_block_login:true,username_preference_only:true,member_security_password_entry:true,verified_email_csrf:true,recovery_flow:true,resend_cooldown:true,mismatch_validation:true,pending_locked:true,one_time_fields_cleared:true,uncertain_reset_requires_relogin:true,no_secrets_in_web_storage:true,mobile_no_overflow:true,browser_errors:errors};
  fs.writeFileSync(path.join(output,'auth-recovery-browser-20261127.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
