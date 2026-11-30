/* Browser verification with synthetic accounts; never touches real credentials. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('../tmp/browser/node_modules/playwright');
const root = path.resolve(__dirname, '..');
(async () => {
  const browser = await chromium.launch({headless:true, executablePath:'C:/Users/admin/AppData/Local/ms-playwright/chromium-1217/chrome-win64/chrome.exe'});
  const context = await browser.newContext({viewport:{width:1440,height:1000}});
  let authenticated = false, outcome = 'wrong', submissions = [], release, delayAccounts=false, releaseAccounts;
  await context.route('http://account-tools.test/**', async route => {
    const url = new URL(route.request().url()), name = url.pathname;
    if (name.startsWith('/api/v2/')) {
      let status = 200, data = {};
      if (name.endsWith('/auth/me')) { status=authenticated?200:401; data={user_id:'fixture-user',username:'fixture_player',csrf:'fixture-csrf'}; }
      else if (name.endsWith('/auth/login')) { authenticated=true; data={user:{id:'fixture-user',username:'fixture_player'},csrf:'fixture-csrf'}; }
      else if (name.endsWith('/accounts')) {
        if(delayAccounts){delayAccounts=false;await new Promise(resolve=>{releaseAccounts=resolve;});status=401;data={error:'login required'};}
        else data={items:[]};
      }
      else if (name.endsWith('/auth/password')) {
        submissions.push({body:route.request().postDataJSON(),csrf:route.request().headers()['x-csrf-token']});
        if(outcome==='committed-disconnect'){authenticated=false;return route.abort('connectionreset');}
        if(outcome==='success-after-401'){releaseAccounts();await page.waitForFunction(()=>document.querySelector('#sessionButton').textContent==='账号登录');}
        if(outcome==='late-old-401'){releaseAccounts();await new Promise(resolve=>{release=resolve;});return route.fulfill({status:401,json:{error:'login required'}});}
        if(outcome==='waiting') await new Promise(resolve=>{release=resolve;});
        if(outcome==='wrong') {status=400;data={error:'current password is incorrect'};}
        else if(outcome==='expired') {status=401;data={error:'login required'};}
        else {data={changed:true,reauthenticate:true};authenticated=false;}
      } else {status=404;data={error:'fixture route absent'};}
      return route.fulfill({status,json:data});
    }
    const file = path.join(root,'web',name==='/'?'index.html':decodeURIComponent(name));
    if(!file.startsWith(path.join(root,'web')+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:''});
    const types={'.js':'application/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.html':'text/html','.woff2':'font/woff2','.ttf':'font/ttf'};
    return route.fulfill({body:fs.readFileSync(file),contentType:types[path.extname(file)]||'application/octet-stream'});
  });
  const page = await context.newPage(), errors=[];
  page.on('pageerror', e=>errors.push(e.message));
  const fill = async (newPassword='fixture-new-password', confirmation=newPassword) => {
    await page.locator('#currentPassword').fill('fixture-old-password');
    await page.locator('#newPassword').fill(newPassword);
    await page.locator('#confirmPassword').fill(confirmation);
  };
  const openPassword = async()=>{await page.locator('#sessionButton').click();await page.locator('[data-member-tab=security]').click();await page.locator('[data-account-tool="password"]').click();};
  try {
    await page.goto('http://account-tools.test/',{waitUntil:'networkidle'});
    await page.locator('.usage-entry').click({timeout:5000});
    await page.locator('#usageDialog[open]').waitFor();
    const guide=await page.locator('#usageDialog').innerText();
    for(const text of ['登录 LOL 客户端','大厅','安装','浏览器','绑定','其他盘','历史'])assert(guide.includes(text),text);
    await page.keyboard.press('Escape');
    await page.locator('#sessionButton').click();await page.locator('#username').fill('fixture_player');await page.locator('#password').fill('fixture-old-password');await page.locator('#authSubmit').click();
    await page.waitForFunction(()=>document.querySelector('#sessionButton').dataset.action==='account-settings');
    await openPassword();await fill('fixture-new-password','not-the-same-password');await page.locator('#passwordSubmit').click();
    assert.equal(submissions.length,0);assert((await page.locator('#passwordError').innerText()).includes('不一致'));
    await fill('😀'.repeat(5));await page.locator('#passwordSubmit').click();assert.equal(submissions.length,0);assert((await page.locator('#passwordError').innerText()).includes('6 个字符'));
    await fill('汉'.repeat(43));await page.locator('#passwordSubmit').click();assert.equal(submissions.length,0);assert((await page.locator('#passwordError').innerText()).includes('128'));
    await fill('abcdef');await page.locator('#passwordSubmit').click();await page.waitForFunction(()=>document.querySelector('#passwordError').textContent.includes('当前密码不正确'));
    assert.equal(submissions.length,1);assert.equal(submissions[0].csrf,'fixture-csrf');
    assert.equal(submissions[0].body.new_password,'abcdef');
    assert.deepEqual(Object.keys(submissions[0].body).sort(),['current_password','new_password']);
    await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('#passwordDialog').open&&document.querySelector('#currentPassword').value==='');assert.equal(await page.locator('#newPassword').inputValue(),'');
    await page.locator('[data-account-tool="password"]').click();await fill();outcome='waiting';await page.locator('#passwordSubmit').click();
    await page.waitForFunction(()=>document.querySelector('#passwordSubmit').disabled);
    assert(await page.locator('#currentPassword').isDisabled());
    await page.keyboard.press('Escape');assert(await page.locator('#passwordDialog').isVisible());
    while(!release)await new Promise(resolve=>setTimeout(resolve,10));outcome='success';release();
    await page.locator('#authDialog[open]').waitFor();assert.equal(await page.locator('#passwordDialog').getAttribute('open'),null);
    assert.equal(await page.locator('#newPassword').inputValue(),'');assert.equal(await page.locator('#sessionButton').innerText(),'账号登录');
    assert.equal(await page.evaluate(()=>JSON.stringify({...localStorage,...sessionStorage}).includes('fixture-new-password')),false);
    assert((await page.locator('#toasts').innerText()).includes('密码已修改'));
    await page.keyboard.press('Escape');authenticated=true;await page.reload({waitUntil:'networkidle'});await openPassword();
    await fill();outcome='expired';await page.locator('#passwordSubmit').click();await page.waitForFunction(()=>document.querySelector('#sessionButton').textContent==='账号登录');
    assert.equal(await page.locator('#passwordDialog').getAttribute('open'),null);assert.equal(await page.locator('#currentPassword').inputValue(),'');
    await page.keyboard.press('Escape');authenticated=true;await page.reload({waitUntil:'networkidle'});await openPassword();await fill();outcome='committed-disconnect';await page.locator('#passwordSubmit').click();
    await page.locator('#authDialog[open]').waitFor({timeout:5000});assert((await page.locator('#toasts').innerText()).includes('无法确认'));assert.equal(await page.locator('#newPassword').inputValue(),'');
    await page.keyboard.press('Escape');authenticated=true;delayAccounts=true;await page.reload({waitUntil:'domcontentloaded'});await page.waitForFunction(()=>document.querySelector('#sessionButton').dataset.action==='account-settings');await openPassword();
    await fill();outcome='success-after-401';await page.locator('#passwordSubmit').click();await page.locator('#authDialog[open]').waitFor({timeout:5000});assert((await page.locator('#toasts').innerText()).includes('密码已修改'));
    await page.keyboard.press('Escape');authenticated=true;delayAccounts=true;await page.reload({waitUntil:'domcontentloaded'});await page.waitForFunction(()=>document.querySelector('#sessionButton').dataset.action==='account-settings');await openPassword();
    await fill();outcome='late-old-401';await page.locator('#passwordSubmit').click();await page.waitForFunction(()=>document.querySelector('#sessionButton').textContent==='账号登录');
    await page.locator('#sessionButton').click();await page.locator('#username').fill('new_player');await page.locator('#password').fill('fixture-other-password');await page.locator('#authSubmit').click();await page.waitForFunction(()=>document.querySelector('#sessionButton').dataset.action==='account-settings');
    const oldResponse=page.waitForResponse(r=>r.url().endsWith('/auth/password'));release();await oldResponse;await page.waitForTimeout(150);assert.equal(await page.locator('#sessionButton').getAttribute('data-action'),'account-settings');
    authenticated=true;await page.reload({waitUntil:'networkidle'});await page.locator('#sessionButton').click();
    await page.locator('[data-member-tab=security]').click();assert((await page.locator('.member-security-list').innerText()).includes('fixture_player'));
    await page.setViewportSize({width:390,height:844});await page.locator('.usage-entry').click();
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    assert(await page.locator('#usageDialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    fs.mkdirSync(path.join(root,'docs/verification'),{recursive:true});
    await page.screenshot({path:path.join(root,'docs/verification/usage-mobile-20261127.png')});
    await page.setViewportSize({width:1440,height:1000});await page.screenshot({path:path.join(root,'docs/verification/usage-desktop-20261127.png')});
    await page.keyboard.press('Escape');await page.locator('[data-account-tool="password"]').click();await page.screenshot({path:path.join(root,'docs/verification/password-desktop-20261127.png')});
    assert.deepEqual(errors,[]);
    const report={synthetic_accounts_only:true,guest_usage_guide:true,confirmation_and_utf8_validation:true,current_password_error:true,csrf_sent:true,close_clears_fields:true,pending_submission_locked:true,success_requires_login:true,expired_session_clears_fields:true,uncertain_commit_requires_reauthentication:true,concurrent_401_preserves_confirmed_success:true,late_401_does_not_expire_new_login:true,no_password_storage:true,username_after_reload:true,mobile_no_overflow:true,browser_errors:errors};
    fs.writeFileSync(path.join(root,'docs/verification/account-tools-browser-20261127.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
