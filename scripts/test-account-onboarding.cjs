const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('../tmp/browser/node_modules/playwright');
const root=path.resolve(__dirname,'..'),out=path.join(root,'docs/verification');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:'C:/Users/admin/AppData/Local/ms-playwright/chromium-1217/chrome-win64/chrome.exe'});
 const context=await browser.newContext({viewport:{width:1440,height:1000}});
 let signed=false,role='friend',passwordDone=false,emailDone=false,accountReads=0,provisions=[],issued=false;
 const user=()=>({id:'fixture-user',username:role==='owner'?'fixture_owner':'friend1',is_admin:role==='owner',must_change_password:role==='friend'&&!passwordDone,setup_required:role==='friend'&&!(passwordDone&&emailDone),email_verified:emailDone});
 await context.route('http://account-onboarding.test/**',async route=>{
  const n=new URL(route.request().url()).pathname,method=route.request().method();
  if(n.startsWith('/api/v2/')){
   let status=200,data={};const body=()=>route.request().postDataJSON();
   if(n.endsWith('/auth/me')){status=signed?200:401;data={user_id:user().id,username:user().username,user:user(),csrf:'fixture-csrf'};}
   else if(n.endsWith('/auth/login')){signed=true;data={user:user(),csrf:'fixture-csrf'};}
   else if(n.endsWith('/auth/password')){assert.equal(body().current_password,'friend1');assert.equal(route.request().headers()['x-csrf-token'],'fixture-csrf');passwordDone=true;signed=false;data={changed:true,reauthenticate:true};}
   else if(n.endsWith('/accounts')){accountReads++;assert(!user().setup_required);data={items:[]};}
   else if(n.endsWith('/auth/email')){assert(passwordDone);data={email:'',verified:false,mail_available:true};}
   else if(n.endsWith('/auth/email/request')){assert.equal(body().current_password,'friend-new-password');data={challenge_id:'b'.repeat(32)};}
   else if(n.endsWith('/auth/email/verify')){assert.equal(body().code,'123456');emailDone=true;data={verified:true};}
   else if(n.endsWith('/admin/overview'))data={users:1,active_seven_days:1,pending:0,accounts:0,matches:0,database_bytes:0,tables:[],actions:[],as_of:new Date().toISOString()};
   else if(n.endsWith('/admin/usage'))data={items:[user()],total:1,page:1,page_size:25};
   else if(n.endsWith('/admin/users')){
    assert.equal(role,'owner');if(method==='POST'){assert.equal(route.request().headers()['x-csrf-token'],'fixture-csrf');provisions.push(body());if(issued){status=409;data={error:'conflict'};}else{issued=true;status=201;data={user:{username:body().username},initial_password_same_as_username:true};}}
    else data={items:[user(),...(issued?[{username:'Friend2',must_change_password:true,setup_required:true}]:[])]};
   }else{status=404;data={error:'fixture route absent'};}
   return route.fulfill({status,json:data});
  }
  const file=path.join(root,'web',n==='/'?'index.html':decodeURIComponent(n));
  if(!file.startsWith(path.join(root,'web')+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:''});
  return route.fulfill({body:fs.readFileSync(file),contentType:({'.js':'application/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'})[path.extname(file)]||'application/octet-stream'});
 });
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 try{
  await page.goto('http://account-onboarding.test/',{waitUntil:'networkidle'});await page.locator('#sessionButton').click();await page.locator('#username').fill('friend1');await page.locator('#password').fill('friend1');await page.locator('#rememberPassword').check();await page.locator('#authSubmit').click();
  await page.locator('#passwordDialog[open]').waitFor();assert.equal(accountReads,0);assert.equal(await page.evaluate(()=>localStorage.getItem('haidou.login-preference')),null);
  await page.keyboard.press('Escape');assert(await page.locator('.setup-panel').isVisible());assert(await page.locator('[data-setup-email]').isDisabled());assert(await page.locator('.sync-button').isDisabled());
  await page.locator('[data-view="library"]').first().click();assert(await page.locator('.setup-panel').isVisible());assert.equal(accountReads,0);
  await page.reload({waitUntil:'networkidle'});assert(await page.locator('.setup-panel').isVisible());assert.equal(accountReads,0);
  fs.mkdirSync(out,{recursive:true});await page.screenshot({path:path.join(out,'account-onboarding-desktop-20261128.png')});await page.setViewportSize({width:390,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.screenshot({path:path.join(out,'account-onboarding-mobile-20261128.png')});await page.setViewportSize({width:1440,height:1000});
  await page.locator('[data-setup-password]').click();await page.locator('#currentPassword').fill('friend1');await page.locator('#newPassword').fill('friend-new-password');await page.locator('#confirmPassword').fill('friend-new-password');await page.locator('#passwordSubmit').click();await page.locator('#authDialog[open]').waitFor();
  await page.locator('#password').fill('friend-new-password');await page.locator('#authSubmit').click();await page.locator('#emailDialog[open]').waitFor();assert.equal(accountReads,0);
  await page.locator('#emailPassword').fill('friend-new-password');await page.locator('#bindingEmail').fill('fixture@example.com');await page.locator('#bindingSend').click();await page.waitForFunction(()=>document.querySelector('#emailFeedback').textContent.includes('已发送'));await page.locator('#bindingCode').fill('123456');await page.locator('#emailSubmit').click();await page.waitForFunction(()=>!document.body.classList.contains('setup-required'));assert(accountReads>0);assert.equal(await page.locator('.setup-panel').count(),0);assert(!(await page.locator('.sync-button').isDisabled()));
  await page.locator('#sessionButton').click();assert.equal(await page.locator('[data-provision-open]').count(),0);
  role='owner';await page.goto('http://account-onboarding.test/#/admin',{waitUntil:'networkidle'});await page.reload({waitUntil:'networkidle'});await page.locator('[data-admin-create]').click();await page.locator('#provisionDialog[open]').waitFor();await page.locator('#provisionUsername').fill('Friend2');await page.locator('#provisionSubmit').click();await page.waitForFunction(()=>document.querySelector('#provisionResult').textContent.includes('已创建 Friend2'));assert.deepEqual(provisions[0],{username:'Friend2'});assert((await page.locator('#provisionList').innerText()).includes('待修改初始密码'));
  await page.locator('#provisionUsername').fill('friend2');await page.locator('#provisionSubmit').click();await page.waitForFunction(()=>document.querySelector('#provisionError').textContent.includes('已存在'));
  assert.deepEqual(errors,[]);const report={synthetic_accounts_only:true,short_initial_password:true,initial_password_not_remembered:true,setup_cannot_be_dismissed_or_skipped_by_navigation:true,reload_resumes_step:true,no_match_requests_before_setup:true,old_session_requires_relogin_after_password:true,email_completion_opens_site:true,admin_only_provisioning:true,preserved_account_case:true,duplicate_account_feedback:true,mobile_no_overflow:true,browser_errors:errors};fs.writeFileSync(path.join(out,'account-onboarding-browser-20261128.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
 }catch(e){console.error({browserErrors:errors,authError:await page.locator('#authError').innerText(),phase:{signed,role,passwordDone,emailDone,accountReads}});throw e;}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
