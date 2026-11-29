// Exercise long imports with a virtual clock; never launch a real syncer.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..'), web = path.join(root, 'web');
const {chromium} = require(path.join(root, 'tmp/browser/node_modules/playwright'));
(async () => {
  const browser = await chromium.launch({headless:true, executablePath:process.env.LOCALAPPDATA+'/ms-playwright/chromium-1217/chrome-win64/chrome.exe'});
  try {
    const page = await browser.newPage(), origin = 'http://long-sync.test', errors = [];
    const start = Date.parse('2026-11-29T00:00:00Z');
    let state = 'ready', polls = 0, tickets = 0;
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
          data = {id:'job1', version:state==='completed'?3:2, state, account_id:account.id, identity:account, expires_at:new Date(start+4*60*60*1000).toISOString(), scanned:2000, uploaded:2000, pages:100, skipped:0, stop_reason:state==='completed'?'empty_page':''};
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
    const firstPolls = polls;
    await page.clock.fastForward(11*60*1000);
    await page.waitForTimeout(100);
    assert.equal(await page.locator('#syncTitle').innerText(),'正在同步战绩','long import was stopped after ten minutes');
    assert(polls > firstPolls,'long import no longer polls its receipt');
    assert.equal(tickets,1,'polling created a replacement job');
    state = 'completed';
    await page.clock.fastForward(3100);
    await page.waitForFunction(() => document.querySelector('#syncTitle')?.textContent==='本次同步完成');
    assert.match(await page.locator('.sync-counters').innerText(),/2,000/);
    // Reopen the same task; its original server expiry must still apply.
    state = 'ready';
    await page.reload();
    await page.waitForFunction(()=>document.querySelector('#sessionButton').textContent!=='账号登录');
    assert.equal(await page.locator('#syncDialog[open]').count(),0);
    await page.locator('#sessionButton').click();
    await page.locator('#accountMenu [data-account-menu-action="profile"]').click();
    await page.locator('[data-member-tab="games"]').click();
    await page.locator('[data-action="resume-sync"]').click();
    await page.waitForFunction(() => document.querySelector('#syncTitle')?.textContent==='正在同步战绩');
    await page.clock.fastForward(4*60*60*1000);
    await page.waitForTimeout(100);
    assert.equal(await page.locator('#syncTitle').innerText(),'任务已过期');
    assert.equal(tickets,1,'reopening extended/replaced the task');
    assert.deepEqual(errors,[]);
    console.log('PASS: 2,000-match progress and completion after eleven minutes; reopening retains the server deadline; no extra ticket or real protocol launch.');
  } finally { await browser.close(); }
})().catch(error => {console.error(error);process.exitCode=1;});
