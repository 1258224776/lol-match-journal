const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('../tmp/browser/node_modules/playwright');
const root=path.resolve(__dirname,'..'),out=path.join(root,'docs/verification');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:'C:/Users/admin/AppData/Local/ms-playwright/chromium-1217/chrome-win64/chrome.exe'});
 const context=await browser.newContext({viewport:{width:1440,height:1000}});
 let signed=true,role='owner',setup=true,emailReads=0,accountReads=0,resetCount=0,adminReads=0,created=false;
 const queries=[],errors=[],user=()=>({id:'owner',username:'fixture_owner',is_admin:role==='owner',must_change_password:setup,setup_required:setup,email_verified:false});
 const friend={id:'friend',username:'friend_test',is_admin:false,must_change_password:false,setup_required:false,email_verified:true,created_at:'2026-11-20T12:00:00Z',last_login_at:null,last_sync_at:null,accounts:2,matches:123};
 const tables=[{name:'matches',rows:123,bytes:1048576},{name:'users',rows:26,bytes:32768}];
 await context.route('http://admin-console.test/**',async route=>{
  const url=new URL(route.request().url()),n=url.pathname,method=route.request().method(),body=()=>route.request().postDataJSON();
  if(n.startsWith('/api/v2/')){
   let status=200,data={};
   if(n.endsWith('/auth/me')){status=signed?200:401;data={user_id:'owner',username:user().username,user:user(),csrf:'fixture-csrf'};}
   else if(n.endsWith('/auth/login')){signed=true;data={user:user(),csrf:'fixture-csrf'};}
   else if(n.endsWith('/auth/password')){assert.equal(body().current_password,'67890');assert.equal(route.request().headers()['x-csrf-token'],'fixture-csrf');setup=false;signed=false;data={changed:true,reauthenticate:true};}
   else if(n.endsWith('/auth/logout')){signed=false;data={logged_out:true};}
   else if(n.endsWith('/accounts')){accountReads++;assert(!setup);data={items:[]};}
   else if(n.includes('/auth/email')){emailReads++;data={email:'',verified:false,mail_available:true};}
   else if(n.includes('/admin/')){
    adminReads++;assert(signed&&role==='owner'&&!setup);
    if(n.endsWith('/admin/overview'))data={users:26,active_seven_days:2,pending:1,accounts:2,matches:123,database_bytes:2097152,tables,actions:resetCount?[{actor:'fixture_owner',target:'friend_test',action:'password_reset',created_at:new Date().toISOString()}]:[],as_of:new Date().toISOString()};
    else if(n.endsWith('/admin/usage')){const search=url.searchParams.get('search'),page=Number(url.searchParams.get('page'));queries.push({search,page});data={items:search&&!friend.username.includes(search)?[]:[friend],total:search?1:26,page,page_size:25};}
    else if(n.endsWith('/reset-password')){assert.equal(n,'/api/v2/admin/users/friend/reset-password');assert.equal(body().username,'friend_test');assert.equal(route.request().headers()['x-csrf-token'],'fixture-csrf');if(body().current_password!=='owner-new-password'){status=400;data={error:'current password is incorrect'};}else{resetCount++;friend.must_change_password=true;friend.setup_required=true;data={reset:true,username:'friend_test',data_preserved:true,initial_password_same_as_username:true};}}
    else if(n.endsWith('/admin/users')){if(method==='POST'){created=true;data={user:{username:body().username},initial_password_same_as_username:true};status=201;}else data={items:[user(),...(created?[{username:'new_friend',must_change_password:true}]:[])]};}
    else throw Error('Unknown admin route '+n);
   }else {status=404;data={error:'fixture route absent'};}
   return route.fulfill({status,json:data});
  }
  const file=path.join(root,'web',n==='/'?'index.html':decodeURIComponent(n));
  if(!file.startsWith(path.join(root,'web')+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:''});
  return route.fulfill({body:fs.readFileSync(file),contentType:({'.js':'application/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'})[path.extname(file)]||'application/octet-stream'});
 });
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 try{
  await page.goto('http://admin-console.test/#/admin',{waitUntil:'networkidle'});
  assert(await page.locator('.setup-admin').isVisible());assert.equal(await page.locator('.setup-step').count(),1);assert.equal(await page.locator('[data-setup-email]').count(),0);assert.equal(accountReads,0);assert.equal(adminReads,0);
  await page.locator('[data-setup-password]').click();await page.locator('#currentPassword').fill('67890');await page.locator('#newPassword').fill('owner-new-password');await page.locator('#confirmPassword').fill('owner-new-password');await page.locator('#passwordSubmit').click();await page.locator('#authDialog[open]').waitFor();await page.locator('#password').fill('owner-new-password');await page.locator('#authSubmit').click();
  await page.locator('.admin-table').waitFor();assert.equal(emailReads,0);assert(accountReads>0);assert((await page.locator('.admin-table').innerText()).includes('暂无记录'));
  await page.locator('[data-admin-page="2"]').click();await page.waitForFunction(()=>document.querySelector('.admin-pagination').textContent.includes('第 2'));
  await page.locator('#adminSearch').fill('friend');await page.locator('#adminSearchForm button').click();await page.waitForFunction(()=>document.querySelector('.admin-pagination').textContent.includes('共 1'));assert.deepEqual(queries.at(-1),{search:'friend',page:1});
  await page.locator('[data-admin-reset]').click();assert.equal(await page.locator('#adminResetTarget').innerText(),'friend_test');await page.locator('#adminResetPassword').fill('wrong-password');await page.locator('#adminResetSubmit').click();await page.waitForFunction(()=>document.querySelector('#adminResetError').textContent.includes('不正确'));assert.equal(resetCount,0);assert.equal(await page.locator('#adminResetPassword').inputValue(),'');
  await page.locator('#adminResetPassword').fill('owner-new-password');await page.locator('#adminResetSubmit').click();await page.locator('.admin-result').waitFor();assert.equal(resetCount,1);assert((await page.locator('.admin-table').innerText()).includes('待修改密码'));assert((await page.locator('.admin-table').innerText()).includes('已验证'));assert((await page.locator('.admin-table').innerText()).includes('123'));assert.equal(await page.locator('#adminResetPassword').inputValue(),'');
  await page.locator('[data-admin-tab="actions"]').click();assert((await page.locator('.admin-audit').innerText()).includes('friend_test'));await page.locator('[data-admin-tab="database"]').click();assert.equal(await page.locator('.admin-database-grid article').count(),2);
  fs.mkdirSync(out,{recursive:true});await page.screenshot({path:path.join(out,'admin-database-desktop-20261128.png')});
  await page.locator('[data-admin-tab="users"]').click();await page.screenshot({path:path.join(out,'admin-console-desktop-20261128.png')});
  await page.setViewportSize({width:390,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.screenshot({path:path.join(out,'admin-console-mobile-20261128.png')});await page.setViewportSize({width:1440,height:1000});
  await page.locator('[data-admin-create]').click();await page.locator('#provisionDialog[open]').waitFor();await page.locator('#provisionUsername').fill('new_friend');await page.locator('#provisionSubmit').click();await page.waitForFunction(()=>document.querySelector('#provisionResult').textContent.includes('已创建'));assert(created);await page.keyboard.press('Escape');
  role='friend';const before=adminReads;await page.reload({waitUntil:'networkidle'});assert((await page.locator('#viewContent').innerText()).includes('仅站长可进入'));assert.equal(adminReads,before);assert(await page.locator('[data-admin-entry]').isHidden());assert.equal(await page.locator('.admin-table').count(),0);
  signed=false;await page.reload({waitUntil:'networkidle'});assert((await page.locator('#viewContent').innerText()).includes('登录站长账号'));assert.equal(adminReads,before);
  assert.deepEqual(errors,[]);const report={synthetic_accounts_only:true,admin_one_step_no_email:true,short_initial_password_change:true,search_and_pagination:true,reset_current_password_validation:true,reset_result_and_audit:true,verified_email_and_matches_retained_in_display:true,database_rows_and_size:true,provisioning_from_console:true,nonadmin_and_guest_no_admin_reads:true,mobile_no_overflow:true,browser_errors:errors};fs.writeFileSync(path.join(out,'admin-console-browser-20261128.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
