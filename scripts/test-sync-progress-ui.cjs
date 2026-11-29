// All API responses are synthetic; virtual time never launches a real syncer.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..'), web = path.join(root, 'web');
const {chromium} = require(path.join(root, 'tmp/browser/node_modules/playwright'));
(async () => {
  const browser = await chromium.launch({headless:true, executablePath:process.env.LOCALAPPDATA+'/ms-playwright/chromium-1217/chrome-win64/chrome.exe'});
  try {
    const page = await browser.newPage({viewport:{width:1440,height:1080}}), origin = 'http://sync-progress.test', errors = [];
    const start = Date.parse('2026-11-29T00:00:00Z');
    const accounts = [1,2].map(n => ({id:'account'+n,platform_id:'LOAD',puuid:'synthetic-'+n,game_name:'测试玩家'+n,tag_line:'TEST'}));
    let tickets = 0, polls = 0;
    let job = {id:'job1',version:2,state:'ready',account_id:accounts[0].id,identity:accounts[0],binding_status:'bound_here',
      started_at_ms:start-60000,progress_at_ms:start-1000,phase_at_ms:start,work_at_ms:start,phase:'uploading',
      expires_at:new Date(start+4*60*60*1000).toISOString(),scanned:1000,uploaded:980,pages:10,skipped:20,
      work:{estimated_total:2000,covered:1000,page_total:100,page_done:50,rate:10,eta_seconds:100,estimate_kind:'source_boundary'}};
    page.on('pageerror', error => errors.push(error.message));
    await page.clock.install({time:new Date(start)});
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname.startsWith('/api/')) {
        const name = url.pathname; let data;
        if (name.endsWith('/auth/me')) data = {user_id:'user1',username:'Fixture',csrf:'test'};
        else if (name.endsWith('/accounts')) data = {items:accounts};
        else if (name.endsWith('/patches')) data = {items:['16.23']};
        else if (name.endsWith('/matches')) data = {items:[]};
        else if (name.endsWith('/profile')) data = {games:0,wins:0};
        else if (name.endsWith('/insights')) data = {games:0,companions:[],highlights:{},records:{longest:[],damage:[],taken:[]},heroes:[],unknown_team_games:0};
        else if (name.endsWith('/sync/tickets')) {tickets++;data = {sync_id:job.id,ticket:'synthetic-ticket',expires_in:60};}
        else if (name.endsWith('/sync/'+job.id)) {polls++;data = job;}
        else return route.fulfill({status:404,json:{error:'fixture'}});
        return route.fulfill({json:data});
      }
      const file = path.resolve(web,url.pathname==='/'?'index.html':url.pathname.slice(1));
      if (!file.startsWith(web+path.sep)||!fs.existsSync(file)) return route.fulfill({status:404,body:''});
      let body = fs.readFileSync(file);
      if (url.pathname==='/app.js') {
        const launch = "window.location.assign('haidou://sync?ticket='+encodeURIComponent(ticket.ticket));";
        assert(body.toString().includes(launch));
        body = Buffer.from(body.toString().replace(launch,'window.__syntheticLaunch=true;'));
      }
      return route.fulfill({body,contentType:({'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.ttf':'font/ttf'})[path.extname(file)]||'application/octet-stream'});
    });
    const content = () => page.locator('#syncContent').innerText();
    const progress = () => page.locator('#syncDialog [role="progressbar"]');
    const now = () => page.evaluate(() => Date.now());
    async function tick(ms=3100) {
      const response = page.waitForResponse(r => r.url().endsWith('/sync/'+job.id));
      await page.clock.fastForward(ms); await (await response).finished();
      await page.waitForTimeout(50);
    }
    async function update(patch) {job = {...job,...patch,version:job.version+1};await tick();}
    async function fresh(patch={}) {
      const at = await now();
      await update({progress_at_ms:at,phase_at_ms:at,work_at_ms:at,...patch});
    }
    await page.goto(origin+'/');
    await page.waitForFunction(() => document.querySelector('#accountSelect')?.value==='account1');
    await page.locator('.topbar [data-action="sync"],#syncButton').first().click();
    await page.waitForFunction(() => document.querySelector('#syncTitle')?.textContent==='正在同步战绩');
    assert.equal(await progress().count(),1,'known source estimate must render one progress bar');
    assert.equal(await progress().getAttribute('aria-valuenow'),'50');
    assert.match(await content(),/本次客户端读取进度[\s\S]*50%/);
    assert.match(await content(),/本次可读取范围约[\s\S]*不等于网站累计收录场数/);
    assert.match(await page.locator('.sync-eta').innerText(),/约.*分/);
    assert.match(await content(),/10\s*场\/秒/);
    assert.match(await content(),/已用时/);
    assert.match(await page.locator('.sync-counters').innerText(),/980/);
    const eta = await page.locator('.sync-eta').innerText();
    await tick(6000);
    assert.equal(await page.locator('.sync-eta').innerText(),eta,'ETA must not count down without a new receipt');
    await page.screenshot({path:path.join(root,'tmp/sync-progress-ui-desktop.png')});

    // A corrected source boundary can lower the estimate; never reuse an old maximum.
    await fresh({work:{...job.work,estimated_total:4000}});
    assert.equal(await progress().getAttribute('aria-valuenow'),'25');
    await fresh({work:{...job.work,estimated_total:1000}});
    assert.equal(await progress().getAttribute('aria-valuenow'),'99','unconfirmed end cannot show 100%');
    assert.doesNotMatch(await page.locator('.sync-eta').innerText(),/约.*分/);

    await fresh({phase:'estimating',work:{estimated_total:0,covered:0,page_total:100,page_done:20,rate:4,eta_seconds:0,estimate_kind:''}});
    assert.match(await content(),/正在估算历史范围/);
    assert.match(await content(),/本批进度[\s\S]*20\s*\/\s*100/);
    assert.match(await content(),/持续扫描/);
    assert.match(await content(),/正在确认总量/);
    assert.match(await page.locator('.sync-eta').innerText(),/尚无法估算/);
    assert.doesNotMatch(await content(),/本次客户端读取进度/);
    // A number without its supported source kind is not an overall estimate.
    await fresh({work:{...job.work,estimated_total:9999,eta_seconds:99}});
    assert.doesNotMatch(await content(),/9,999|本次客户端读取进度/);

    const known = {estimated_total:2000,covered:1000,page_total:100,page_done:50,rate:10,eta_seconds:100,estimate_kind:'source_boundary'};
    await fresh({phase:'uploading',work:known});
    await tick(31000);
    assert.doesNotMatch(await page.locator('.sync-eta').innerText(),/约.*分/);
    assert.match(await page.locator('.sync-eta').innerText(),/重估|等待/);
    const at = await now();
    await update({work_at_ms:at,phase_at_ms:at,progress_at_ms:at-46000});
    assert.doesNotMatch(await page.locator('.sync-eta').innerText(),/约.*分/,'heartbeat cannot make stalled work ETA fresh');
    assert.match(await content(),/暂未收到新的保存进度/);
    for (const phase of ['retry_busy','retry_rate','retry_network']) {
      await fresh({phase});
      assert.doesNotMatch(await page.locator('.sync-eta').innerText(),/约.*分/);
      assert.match(await page.locator('.sync-eta').innerText(),/重新估算|等待/);
    }
    await fresh({phase:'reading'});
    assert.match(await page.locator('.sync-eta').innerText(),/约.*分/);
    // Reopening observes server timestamps; it cannot renew an old estimate.
    await page.locator('#syncDialog [data-action="close-sync"]').first().click();
    const beforeReopen = polls;
    await page.clock.fastForward(46000);
    await page.reload();
    await page.waitForFunction(() => document.querySelector('#accountSelect')?.value==='account1');
    assert.equal(await page.locator('#syncDialog[open]').count(),0);
    assert.equal(polls,beforeReopen);
    await page.locator('#sessionButton').click();await page.locator('#accountMenu [data-account-menu-action="profile"]').click();await page.locator('[data-member-tab="games"]').click();
    await page.locator('[data-action="resume-sync"]').click();
    await page.waitForFunction(() => document.querySelector('#syncTitle')?.textContent==='正在同步战绩');
    assert(polls>beforeReopen);
    assert.equal(tickets,1);
    assert.doesNotMatch(await page.locator('.sync-eta').innerText(),/约.*分/);

    // A new task for another account without work telemetry starts unknown.
    await page.locator('#syncDialog [data-action="close-sync"]').first().click();
    await page.locator('.topbar [data-view="dashboard"]').first().click();
    await page.selectOption('#accountSelect','account2');
    const nextAt = await now();
    job = {...job,id:'job2',version:2,account_id:'account2',identity:accounts[1],started_at_ms:nextAt,progress_at_ms:0,phase_at_ms:nextAt,work_at_ms:0,phase:'reading',work:undefined,scanned:0,uploaded:0,pages:0,skipped:0};
    await page.locator('.topbar [data-action="sync"],#syncButton').first().click();
    await page.waitForFunction(() => document.querySelector('#syncTitle')?.textContent==='正在同步战绩');
    assert.doesNotMatch(await content(),/本次客户端读取进度|2,000|50%/);
    assert.match(await page.locator('.sync-eta').innerText(),/尚无法估算/);
    await fresh({work:known});
    await page.setViewportSize({width:375,height:812});
    await page.screenshot({path:path.join(root,'tmp/sync-progress-ui-mobile.png')});
    assert(await page.evaluate(() => [...document.querySelectorAll('#syncDialog,#syncContent,.sync-feedback,.sync-work,.sync-timing')].every(el => el.scrollWidth<=el.clientWidth+1)),'mobile sync content must not overflow horizontally');
    await page.setViewportSize({width:320,height:740});
    assert(await page.evaluate(() => [...document.querySelectorAll('#syncDialog,#syncContent,.sync-feedback,.sync-work,.sync-timing')].every(el => el.scrollWidth<=el.clientWidth+1)),'320px layout must not overflow');
    await fresh({scanned:100000,uploaded:99999,pages:1000,skipped:1,work:{...known,estimated_total:100000,covered:99999,rate:100000,eta_seconds:14400}});
    assert(await page.evaluate(() => [...document.querySelectorAll('#syncDialog,#syncContent,.sync-feedback,.sync-work,.sync-timing,.sync-counters,.sync-counters>span')].every(el => el.scrollWidth<=el.clientWidth+1)),'largest supported counts must fit the 320px layout');
    const close = page.locator('#syncDialog .dialog-actions [data-action="close-sync"]');
    await close.scrollIntoViewIfNeeded();
    const closeBox = await close.boundingBox();
    assert(closeBox&&closeBox.y>=0&&closeBox.y+closeBox.height<=740,'mobile actions must remain reachable by scrolling');

    // Terminal results never inherit success from a completed state alone.
    for (const [state,reason,success] of [['completed','partial',false],['completed','page_limit',false],['failed','',false],['completed','empty_page',true],['completed','caught_up',true]]) {
      job = {...job,version:job.version+1,state,stop_reason:reason,scanned:2000,uploaded:1800,pages:20,skipped:200,work:{...known,covered:2000},message:state==='failed'?'server_busy':''};
      await page.reload();
      await page.waitForFunction(()=>document.querySelector('#sessionButton').textContent!=='账号登录');
      assert.equal(await page.locator('#syncDialog[open]').count(),0);
      await page.locator('#sessionButton').click();await page.locator('#accountMenu [data-account-menu-action="profile"]').click();await page.locator('[data-member-tab="games"]').click();
      await page.locator('[data-action="resume-sync"]').click();
      await page.waitForFunction(() => document.querySelector('#syncDialog')?.open && !document.querySelector('#syncTitle')?.textContent.includes('读取同步状态'));
      assert.equal(await progress().getAttribute('aria-valuenow'),success?'100':'99',state+'/'+reason);
      assert.equal(await page.locator('.sync-eta').count(),0,'terminal work must not show a running ETA');
      if (state==='completed'&&!success) {
        assert.match(await page.locator('#syncTitle').innerText(),/尚未全部完成/);
        assert.doesNotMatch(await content(),/SYNC COMPLETE/);
        await page.screenshot({path:path.join(root,'tmp/sync-progress-ui-partial.png')});
      } else if (success) assert.equal(await page.locator('#syncTitle').innerText(),'本次同步完成');
    }
    assert.deepEqual(errors,[]);
    console.log('PASS sync progress UI: known/unknown/corrected estimates, bounded completion, static ETA, stale heartbeat, stalled progress, all retries, estimating, reopen/account isolation, 375px/320px overflow, partial/failure/success; screenshots saved in tmp.');
  } finally {await browser.close();}
})().catch(error => {console.error(error);process.exitCode=1;});
