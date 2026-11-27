/* Browser regression coverage uses synthetic peers and account-scoped API fixtures. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || path.join(root, 'tmp/browser/node_modules/playwright'));
const base = 'http://friends.test';
const artifacts = path.join(root, 'output/playwright/friends');
const accounts = ['a', 'b'].map(id => ({id: 'account-' + id, platform_id: 'HN1', puuid: 'owner-' + id, game_name: '本人' + id, tag_line: 'TEST'}));
const peer = (id, score, status = 'unconfirmed', games = 20) => ({
  puuid: id, name: id, tag: 'TEST', champion_id: 14, games, wins: Math.floor(games / 2),
  score, score_games: games, kda: 4, is_friend: status === 'manual', friend_status: status
});
const a = peer('伙伴甲', 51.2, 'manual', 293), b = peer('伙伴乙', 63.9, 'unconfirmed', 494);
const c = {...peer('伙伴丙', 46.5, 'unconfirmed', 494), name: '<伙伴丙>'};

function data(peers, reason = 'ranked', sync = {last_attempt_status: 'complete', last_complete_at: '2026-11-26T03:00:00Z', current_count: 8}) {
  const list = [...peers].sort((x, y) => y.games - x.games);
  const eligible = list.filter(p => p.score_games >= 5 && p.score !== null).sort((x, y) => y.score - x.score);
  return {
    games: 942, companions: list,
    highlights: {
      most: list[0] || null, carry: reason === 'ranked' ? eligible[0] : null, rough: reason === 'ranked' ? eligible.at(-1) : null,
      scope: 'companions', confirmed_only: false, candidate_count: peers.length, eligible_count: eligible.length, reason
    },
    friend_sync: sync, records: {longest: [], damage: [], taken: []}, heroes: [], unknown_team_games: 0, minimum_games: 5
  };
}

function deferred() {
  let resolve;
  const promise = new Promise(done => {resolve = done;});
  return {promise, resolve};
}

(async () => {
  const localChrome = 'C:/Users/admin/AppData/Local/ms-playwright/chromium-1217/chrome-win64/chrome.exe';
  const exe = process.env.PLAYWRIGHT_CHROMIUM || (fs.existsSync(localChrome) ? localChrome : null);
  const browser = await chromium.launch({headless: true, ...(exe ? {executablePath: exe} : {})});
  try {
    fs.mkdirSync(artifacts, {recursive: true});
    const context = await browser.newContext({viewport: {width: 1440, height: 1000}});
    let current = data([a, b, c]), signedIn = true, user = 'fixture-1', postCount = 0, mark;
    const honorCalls = [], errors = [];
    let honorReply;
    await context.route(base + '/**', async route => {
      const url = new URL(route.request().url()), p = url.pathname;
      if (p.startsWith('/api/v2/')) {
        if (p.endsWith('/auth/logout')) {signedIn = false; return route.fulfill({json: {ok: true}});}
        if (p.endsWith('/auth/login')) {signedIn = true; return route.fulfill({json: {csrf: 'csrf', user: {id: user, username: user}}});}
        if (!signedIn) return route.fulfill({status: 401, json: {error: 'unauthorized'}});
        let value;
        if (p.endsWith('/auth/me')) value = {user_id: user, username: user, csrf: 'csrf'};
        else if (p.endsWith('/accounts')) value = {items: accounts};
        else if (p.endsWith('/patches')) value = {items: ['16.23', '16.22']};
        else if (p.endsWith('/profile')) value = {games: 942, wins: 420, complete_games: 942, favorite_champion: {champion_id: 14, games: 10}};
        else if (p.endsWith('/matches')) value = {items: []};
        else if (p.endsWith('/insights')) value = current;
        else if (p.endsWith('/companions')) {
          postCount++;
          const body = route.request().postDataJSON();
          assert.deepEqual(body, {account_id: accounts[0].id, puuid: b.puuid, is_friend: true});
          await mark.promise;
          current = data([a, {...b, friend_status: 'manual', is_friend: true}, c]);
          value = {saved: true};
        } else if (p.endsWith('/stranger-honor')) {
          honorCalls.push({method: route.request().method(), query: Object.fromEntries(url.searchParams), user});
          return route.fulfill(await honorReply);
        } else return route.fulfill({status: 404, json: {error: 'fixture missing'}});
        return route.fulfill({json: value});
      }
      const file = path.join(root, 'web', p === '/' ? 'index.html' : decodeURIComponent(p));
      if (!file.startsWith(path.join(root, 'web') + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return route.fulfill({status: 404, body: ''});
      const mime = {'.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.html': 'text/html', '.svg': 'image/svg+xml', '.ttf': 'font/ttf'};
      return route.fulfill({body: fs.readFileSync(file), contentType: mime[path.extname(file)] || 'application/octet-stream'});
    });
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    const stamp = page.getByRole('button', {name: '最有缘的陌生人', exact: true});
    const winners = page.locator('.stranger-winners li');
    const list = page.locator('.companion-list');
    const hasText = (selector, text) => page.locator(selector).filter({hasText: text}).first().waitFor();
    const loaded = () => page.waitForFunction(() => document.querySelector('#viewContent')?.getAttribute('aria-busy') === 'false' && !!document.querySelector('.stranger-stamp'));
    const idle = async () => {
      await loaded();
      assert.equal(await winners.count(), 0);
      assert.match(await page.locator('#stranger-result').innerText(), /至少同队 2 场/);
      assert.equal(await stamp.isEnabled(), true);
    };
    const clickHonor = async reply => {
      honorReply = reply;
      const request = page.waitForRequest(r => new URL(r.url()).pathname === '/api/v2/stranger-honor');
      await stamp.click();
      await request;
    };
    const refresh = async () => {
      const res = page.waitForResponse(r => r.url().includes('/api/v2/insights?'));
      await page.locator('#filterBar [data-action="refresh"]').click();
      await res;
      await loaded();
    };
    const tied = {json: {reason: 'ranked', games: 494, items: [b, c]}};
    await page.goto(base, {waitUntil: 'networkidle'});
    await idle();
    assert.equal(honorCalls.length, 0);
    assert.match(await page.locator('.insight-card.most').innerText(), /伙伴乙/);
    assert.match(await page.locator('.insight-card.carry').innerText(), /伙伴乙/);
    assert.match(await page.locator('.insight-card.rough').innerText(), /伙伴丙/);
    assert.match(await page.locator('.friend-sync-summary').innerText(), /8 位当前好友/);
    await list.locator('summary').click();
    assert.deepEqual(await list.locator('tbody tr td:nth-child(2)').allTextContents(), ['494', '494', '293']);
    assert.match(await list.innerText(), /手动标记/);
    await page.locator('[data-insight-tab="records"]').click();
    await page.locator('[data-insight-tab="companions"]').click();
    assert.equal(honorCalls.length, 0);

    const pending = deferred();
    await clickHonor(pending.promise);
    assert(await stamp.isDisabled());
    assert.match(await page.locator('#stranger-result').innerText(), /正在查找/);
    pending.resolve(tied);
    await winners.nth(1).waitFor();
    assert.deepEqual(await winners.allTextContents(), ['伙伴乙#TEST494 场同队', '<伙伴丙>#TEST494 场同队']);
    assert.match(await page.locator('#stranger-result').innerText(), /2 位队友并列第一/);
    assert.equal(honorCalls[0].method, 'GET');
    assert.equal(honorCalls[0].query.account_id, accounts[0].id);
    assert.equal(honorCalls[0].query.queue_id, '2400');
    assert.equal(honorCalls[0].query.patch, undefined);
    await page.locator('.insights-panel').screenshot({path: path.join(artifacts, 'desktop.png')});
    await page.setViewportSize({width: 390, height: 844});
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.locator('.stranger-honor').screenshot({path: path.join(artifacts, 'mobile.png')});
    await page.setViewportSize({width: 1440, height: 1000});

    const oldMark = deferred();
    await clickHonor(oldMark.promise);
    mark = deferred();
    await list.locator('summary').click();
    await page.locator('[data-peer="伙伴乙"]').click();
    await page.locator('.friend-update-status').waitFor();
    assert(await page.locator('[data-peer="伙伴丙"]').isDisabled());
    assert(await stamp.isDisabled());
    oldMark.resolve(tied);
    mark.resolve();
    await page.locator('[data-peer="伙伴乙"]').filter({hasText: '取消手动标记'}).waitFor();
    await idle();
    assert.equal(postCount, 1);
    assert(await list.evaluate(el => el.open));
    assert.match(await page.locator('.insight-card.rough').innerText(), /伙伴丙/);
    assert.equal(honorCalls.length, 2);

    await page.locator('#versionSelect').selectOption('16.23');
    await idle();
    await clickHonor({json: {reason: 'no_matches', games: 0, items: []}});
    await hasText('#stranger-result', '没有符合条件');
    assert.equal(honorCalls.at(-1).query.patch, '16.23');
    await clickHonor({json: {reason: 'friends_unavailable', games: 0, items: []}});
    await page.locator('#stranger-result [data-action="sync"]').waitFor();
    await clickHonor({status: 503, json: {error: 'temporarily unavailable'}});
    const retry = page.locator('#stranger-result [data-stranger-honor]');
    await retry.waitFor();
    honorReply = tied;
    await retry.click();
    await winners.nth(1).waitFor();
    const seen = honorCalls.length;
    await refresh();
    await idle();
    assert.equal(honorCalls.length, seen);

    // A late response from an earlier patch or account must not win a rendering race.
    const oldPatch = deferred();
    await clickHonor(oldPatch.promise);
    await page.locator('#versionSelect').selectOption('16.22');
    await idle();
    oldPatch.resolve(tied);
    await page.waitForLoadState('networkidle');
    await idle();
    const oldAccount = deferred();
    await clickHonor(oldAccount.promise);
    await page.locator('#accountSelect').selectOption(accounts[1].id);
    await idle();
    await clickHonor({json: {reason: 'ranked', games: 8, items: [peer('账号乙专属队友', 50, 'unconfirmed', 8)]}});
    await hasText('.stranger-winners', '账号乙专属队友');
    assert.equal(honorCalls.at(-1).query.account_id, accounts[1].id);
    oldAccount.resolve({status: 401, json: {error: 'expired on old account'}});
    await page.waitForLoadState('networkidle');
    assert.equal(await page.locator('#sessionButton').innerText(), '账号设置');
    assert.equal(await winners.count(), 1);
    assert.match(await winners.innerText(), /账号乙专属队友/);

    const lateAuth = deferred();
    await clickHonor(lateAuth.promise);
    await page.locator('#sessionButton').click();
    await page.locator('[data-action="logout"]').click();
    await hasText('#sessionButton', '账号登录');
    user = 'fixture_2';
    await page.locator('#sessionButton').click();
    await page.locator('#username').fill(user);
    await page.locator('#password').fill('fixture-password');
    await page.locator('#authSubmit').click();
    await page.locator('.desktop-nav [data-view="dashboard"]').click();
    await idle();
    lateAuth.resolve({status: 401, json: {error: 'old session expired'}});
    await page.waitForLoadState('networkidle');
    await idle();
    assert.equal(await page.locator('#sessionButton').innerText(), '账号设置');

    current = data([
      {...a, friend_status: 'current'}, {...b, friend_status: 'historical'}, {...c, friend_status: 'pending_absence'}
    ], 'ranked', {last_attempt_status: 'unavailable', last_complete_at: '2026-11-26T03:00:00Z', current_count: 20, historical_count: 1, pending_count: 1});
    await refresh();
    assert.match(await page.locator('.friend-sync-summary').innerText(), /上次完整同步/);
    await list.locator('summary').click();
    const table = await list.innerText();
    for (const label of ['当前好友', '历史好友', '本次未见', '另有手动标记']) assert(table.includes(label), label);
    assert.match(await page.locator('[data-peer="伙伴甲"]').innerText(), /取消手动标记/);
    current = data([a], 'single_candidate');
    await refresh();
    for (const card of ['.carry', '.rough']) assert.match(await page.locator('.insight-card' + card).innerText(), /仅 1 位符合条件/);
    current = data([peer('并列甲', 50), peer('并列乙', 50)], 'tied');
    await refresh();
    assert.match(await page.locator('.insight-card.rough').innerText(), /贡献分并列/);
    current = data([peer('高分甲', 70), peer('高分乙', 70), peer('低分丙', 40)]);
    current.highlights.carry = null; current.highlights.carry_tie_count = 2;
    await refresh();
    assert.match(await page.locator('.insight-card.carry').innerText(), /2 位贡献分并列/);
    assert.match(await page.locator('.insight-card.rough').innerText(), /低分丙/);
    current = data([peer('不足甲', null, 'manual', 2), peer('不足乙', null, 'manual', 2)], 'insufficient_samples');
    await refresh();
    assert.match(await page.locator('.insight-card.carry').innerText(), /评分样本不足/);
    current = data([], 'no_companions', {last_attempt_status: 'not_synced'});
    await refresh();
    assert.match(await page.locator('.insight-card.most').innerText(), /暂无同队记录/);
    assert.match(await page.locator('.friend-sync-summary').innerText(), /尚未同步/);
    await clickHonor({status: 401, json: {error: 'current session expired'}});
    await hasText('#sessionButton', '账号登录');
    assert.equal(await stamp.count(), 0);
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({fixture_only: true, all_teammates_ranked: true, source_badges: true, manual_only_honor: true, tied_winners: true, explicit_empty_states: true, account_patch_session_isolation: true, manual_update_invalidation: true, mobile_no_overflow: true, browser_errors: errors}));
  } finally {
    await browser.close();
  }
})().catch(error => {console.error(error); process.exitCode = 1;});
