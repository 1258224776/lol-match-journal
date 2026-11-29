// Exercise long imports with a virtual clock; never launch a real syncer.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..'), web = path.join(root, 'web');
const {chromium} = require(path.join(root, 'tmp/browser/node_modules/playwright'));
(async () => {
  const browser = await chromium.launch({headless:true, executablePath:process.env.LOCALAPPDATA+'/ms-playwright/chromium-1217/chrome-win64/chrome.exe'});
  try {
    const page = await browser.newPage(), origin = 'http://long-sync.test', errors = [];
    const start = Date.parse('2026-11-29T00:00:00Z');
    let state = 'ready', polls = 0, tickets = 0, phase = 'reading', message = '', uploaded = 30, responseStatus = 200;
    const account = {id:'account1', platform_id:'LOAD', puuid:'synthetic-player', game_name:'测试玩家', tag_line:'TEST'};
    page.on('pageerror', error => errors.push(error.message));
    await page.clock.install({time:new Date(start)});
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname.startsWith('/api/')) {
        const name = url.pathname;
        let data;
        if (name.endsWith('/auth/me')) data = {user_id:'user1', username:'Fixture', csrf:'test'};
        else if (name.endsWith('/accounts')) data = {items:[account]};
        else if (name.endsWith('/patches')) data = {items:['16.23']};
        else if (name.endsWith('/matches')) data = {items:[]};
        else if (name.endsWith('/profile')) data = {games:0, wins:0};
        else if (name.endsWith('/insights')) data = {games:0, companions:[], highlights:{}, records:{longest:[], damage:[], taken:[]}, heroes:[], unknown_team_games:0};
        else if (name.endsWith('/sync/tickets')) { tickets++; data = {sync_id:'job1', ticket:'synthetic-ticket', expires_in:60}; }
        else if (name.endsWith('/sync/job1')) {
          polls++;
          data = {id:'job1', version:polls+2, state, phase, message, started_at_ms:start, phase_at_ms:start, progress_at_ms:start, account_id:account.id, identity:account, expires_at:new Date(start+4*60*60*1000).toISOString(), scanned:100, uploaded, pages:5, skipped:70, stop_reason:state==='completed'?'empty_page':''};
          if(responseStatus!==200)return route.fulfill({status:responseStatus,json:{error:'raw-secret-id'}});
        } else return route.fulfill({status:404,json:{error:'fixture'}});
        return route.fulfill({json:data});
      }
      const file = path.resolve(web, url.pathname==='/'?'index.html':url.pathname.slice(1));
      if (!file.startsWith(web+path.sep) || !fs.existsSync(file)) return route.fulfill({status:404,body:''});
      let body = fs.readFileSync(file);
      if (url.pathname==='/app.js') {
        const launch = "window.location.assign('haidou://sync?ticket='+encodeURIComponent(ticket.ticket));";
        assert(body.toString().includes(launch));
        body = Buffer.from(body.toString().replace(launch,"window.__syntheticLaunch=true;"));
      }
      return route.fulfill({body,contentType:({'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.ttf':'font/ttf'})[path.extname(file)]||'application/octet-stream'});
    });
    await page.goto(origin+'/');
    await page.waitForFunction(() => document.querySelector('#accountSelect')?.value==='account1');
    await page.locator('.topbar [data-action="sync"],#syncButton').first().click();
    await page.waitForFunction(() => document.querySelector('#syncTitle')?.textContent==='正在同步战绩');
    const advance=async()=>{const before=polls;await page.clock.fastForward(3100);await page.waitForTimeout(80);assert(polls>before);};
    assert.match(await page.locator('.sync-feedback').innerText(),/正在读取游戏数据/);
    assert.match(await page.locator('#syncDialog .sync-counters').innerText(),/已确认保存\s*30/);
    phase='uploading';await advance();
    assert.match(await page.locator('.sync-feedback').innerText(),/上传.*等待网站处理/);
    await page.clock.fastForward(90*1000);await page.waitForTimeout(80);
    let text=await page.locator('.sync-feedback').innerText();
    assert.match(text,/暂未收到新的保存进度/);assert.match(text,/已用时/);assert.match(text,/最近确认进度/);
    assert.equal(await page.locator('.sync-eta').innerText(),'尚无法估算','missing work telemetry must not invent ETA');
    assert.match(text,/正在确认总量/);
    assert.doesNotMatch(text,/服务器繁忙|网站暂时繁忙|预计整体进度|排在第|\d+%/,'elapsed time invented overload or overall progress');
    phase='retry_busy';await advance();
    assert.match(await page.locator('.sync-feedback').innerText(),/网站暂时繁忙.*自动重试/s);
    await page.setViewportSize({width:390,height:844});
    assert(await page.locator('#syncDialog').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'mobile waiting dialog overflows');
    await page.locator('#syncDialog .sync-counters').scrollIntoViewIfNeeded();
    assert(await page.locator('#syncDialog .sync-counters').evaluate(el=>{const box=el.getBoundingClientRect();return box.top>=0&&box.bottom<=innerHeight;}),'saved counts must remain reachable by scrolling');
    await page.locator('.sync-feedback').scrollIntoViewIfNeeded();
    fs.mkdirSync(path.join(root,'tmp/sync-feedback'),{recursive:true});
    await page.screenshot({path:path.join(root,'tmp/sync-feedback/waiting-mobile.png')});
    await page.setViewportSize({width:1440,height:1000});
    await page.screenshot({path:path.join(root,'tmp/sync-feedback/waiting-desktop.png')});
    phase='uploading';uploaded=40;await advance();
    assert.doesNotMatch(await page.locator('.sync-feedback').innerText(),/网站暂时繁忙/);
    assert.match(await page.locator('#syncDialog .sync-counters').innerText(),/已确认保存\s*40/);
    responseStatus=503;await advance();
    assert.match(await page.locator('#syncContent .inline-error').innerText(),/网页.*回执/);
    assert.match(await page.locator('#syncDialog .sync-counters').innerText(),/已确认保存\s*40/);
    assert.doesNotMatch(await page.locator('#syncContent').innerText(),/raw-secret-id/);
    responseStatus=200;await advance();assert.equal(await page.locator('#syncContent .inline-error').count(),0);
    for(const [code,action] of [['invalid_data',/更新.*同步器/],['identity_changed',/核对.*账号/],['game_unavailable',/登录英雄联盟/],['network_error',/检查网络/],['server_busy',/稍后/],['rate_limited',/稍后/],['auth_expired',/重新登录/]]) {
      message=code;state='failed';await advance();
      assert.match(await page.locator('#syncContent').innerText(),action);
      assert.match(await page.locator('#syncDialog .sync-counters').innerText(),/已确认保存\s*40/);
      if(code==='invalid_data')await page.screenshot({path:path.join(root,'tmp/sync-feedback/failure-desktop.png')});
      const ended=polls;await page.clock.fastForward(6000);await page.waitForTimeout(40);assert.equal(polls,ended,'terminal failure kept polling');
      state='ready';await page.reload();
      await page.waitForFunction(()=>document.querySelector('#sessionButton').textContent!=='账号登录');
      assert.equal(await page.locator('#syncDialog[open]').count(),0);
      await page.locator('#sessionButton').click();await page.locator('#accountMenu [data-account-menu-action="profile"]').click();await page.locator('[data-member-tab="games"]').click();
      await page.locator('[data-action="resume-sync"]').click();
      await page.waitForFunction(()=>document.querySelector('#syncTitle')?.textContent==='正在同步战绩');
    }
    state='completed';await advance();
    assert.equal(await page.locator('#syncTitle').innerText(),'本次同步完成');
    const ended=polls;await page.clock.fastForward(6000);await page.waitForTimeout(40);assert.equal(polls,ended);
    assert.equal(tickets,1,'observation or recovery silently created a new task');
    await page.setViewportSize({width:390,height:844});
    assert(await page.locator('#syncDialog').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'mobile dialog overflows');
    assert.deepEqual(errors,[]);
    console.log('PASS: truthful reading/upload/idle/retry/recovery receipts, saved counts, actionable failures, terminal polling, mobile width.');
  } finally { await browser.close(); }
})().catch(error => {console.error(error);process.exitCode=1;});
