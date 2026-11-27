/* Browser regression coverage using synthetic, public-safe fixtures only. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || path.join(root, 'tmp/browser/node_modules/playwright'));
const base = 'http://brief-fixture.test';
const accounts = [0, 6].map((i, n) => ({id: 'fixture-account-' + n, puuid: 'fixture-player-' + i, platform_id: 'HN1', game_name: '测试账号' + n, tag_line: 'TEST'}));
const matches = Array.from({length: 24}, (_, i) => ({game_id: 'FIXTURE:' + i, patch: '16.23', queue_id: 2400, platform_id: 'HN1', game_created_at: '2026-11-25T10:00:00Z', duration_seconds: 1205, champion_id: 14, is_win: i % 2 === 0, kills: 5, deaths: 2, assists: 8, damage_to_champions: 10000, damage_taken: 12000, gold_earned: 9000, data_complete: true, items: [3006, 3031, 0, 0, 0, 0, 0], payload: {augments: [{augment_id: 1001}]}}));
function detail(index = 0, marker = '') {
  const m = structuredClone(matches[index]);
  m.participants = Array.from({length: 10}, (_, i) => ({puuid: 'fixture-player-' + i, champion_id: i % 2 ? 136 : 14, is_win: i < 5, kills: i, deaths: 2, assists: 8, damage_to_champions: 10000, gold_earned: 9000, items: [3006, 3031, 0, 0, 0, 0, 0], augments: [{augment_id: 1001}, {augment_id: 1002}], details: {teamId: i < 5 ? 100 : 200, riotIdGameName: marker || (i === 2 ? '<img src=x onerror=alert(1)>' : '测试玩家' + i), riotIdTagline: 'TEST'}}));
  return m;
}
const deferred = () => {let resolve; const promise = new Promise(r => {resolve = r;}); return {promise, resolve};};
(async () => {
  const localChrome = 'C:/Users/admin/AppData/Local/ms-playwright/chromium-1217/chrome-win64/chrome.exe';
  const browser = await chromium.launch({headless: true, ...(process.env.PLAYWRIGHT_CHROMIUM || fs.existsSync(localChrome) ? {executablePath: process.env.PLAYWRIGHT_CHROMIUM || localChrome} : {})});
  const context = await browser.newContext({viewport: {width: 1440, height: 1000}});
  const calls = [], handlers = new Map(), errors = [];
  let user = 'fixture-user', signedIn = true;
  await context.route(base + '/**', async route => {
    const u = new URL(route.request().url()), p = u.pathname;
    if (p.startsWith('/api/v2/')) {
      if (p.endsWith('/auth/logout')) {signedIn = false; return route.fulfill({json: {ok: true}});}
      if (p.endsWith('/auth/login')) {signedIn = true; return route.fulfill({json: {user: {id: user}, csrf: 'fixture'}});}
      if (!signedIn) return route.fulfill({status: 401, json: {error: 'unauthorized'}});
      if (p.includes('/matches/')) {
        const id = decodeURIComponent(p.split('/').at(-1));
        calls.push({id, user});
        const answer = handlers.has(id) ? await handlers.get(id)() : {json: detail(Number(id.split(':')[1]))};
        return route.fulfill(answer);
      }
      let data;
      if (p.endsWith('/auth/me')) data = {user_id: user, csrf: 'fixture'};
      else if (p.endsWith('/accounts')) data = {items: accounts};
      else if (p.endsWith('/patches')) data = {items: ['16.23']};
      else if (p.endsWith('/profile')) data = {games: matches.length, wins: 12, complete_games: 24, favorite_champion: {champion_id: 14, games: 24}, kills: 5, deaths: 2, assists: 8};
      else if (p.endsWith('/insights')) data = {games: 24, companions: [], highlights: {}, records: {longest: [], damage: [], taken: []}, heroes: [], unknown_team_games: 0};
      else if (p.endsWith('/matches')) {const start = Number(u.searchParams.get('cursor') || 0), limit = Number(u.searchParams.get('limit') || 20); data = {items: matches.slice(start, start + limit), next_cursor: start + limit < matches.length ? String(start + limit) : ''};}
      else return route.fulfill({status: 404, json: {error: 'fixture endpoint absent'}});
      return route.fulfill({json: data});
    }
    const relative = p === '/' ? 'index.html' : decodeURIComponent(p).slice(1), file = path.resolve(root, 'web', relative);
    assert(file.startsWith(path.join(root, 'web') + path.sep));
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return route.fulfill({status: 404, body: ''});
    const types = {'.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.ttf': 'font/ttf'};
    return route.fulfill({body: fs.readFileSync(file), contentType: types[path.extname(file)] || 'text/html'});
  });
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  const ready = () => page.waitForFunction(() => document.querySelectorAll('.match-open').length >= 20);
  const toggle = n => page.locator('[data-brief="FIXTURE:' + n + '"]');
  const brief = n => page.locator('[id="brief-FIXTURE:' + n + '"]');
  const rows = n => brief(n).locator('.brief-player');
  const count = n => calls.filter(c => c.id === 'FIXTURE:' + n).length;
  try {
    await page.goto(base, {waitUntil: 'networkidle'}); await ready();
    assert.equal(calls.length, 0, 'collapsed history must not fetch match details');
    const mixed = detail(0);
    for (const i of [1, 2, 6, 7]) delete mixed.participants[i].details.teamId;
    const mixedGroups = await page.evaluate(({match, account}) => {
      const container = document.createElement('div');
      container.innerHTML = MatchBriefUI.render(match, account, match);
      return [...container.querySelectorAll('.brief-team')].map(el => ({label: el.getAttribute('aria-label'), count: el.querySelectorAll('.brief-player').length, gold: el.querySelector('[data-total="gold"]').textContent}));
    }, {match: mixed, account: accounts[0]});
    assert.deepEqual(mixedGroups, [{label: '我方', count: 5, gold: '45,000'}, {label: '敌方', count: 5, gold: '45,000'}], 'mixed teamId and result-only records must resolve to the same two teams');
    const oneExplicitTeam = detail(0);
    for (const p of oneExplicitTeam.participants.slice(5)) delete p.details.teamId;
    const oppositeGroups = await page.evaluate(({match, account}) => {
      const container = document.createElement('div'); container.innerHTML = MatchBriefUI.render(match, account, match);
      return [...container.querySelectorAll('.brief-team')].map(el => ({label: el.getAttribute('aria-label'), count: el.querySelectorAll('.brief-player').length, gold: el.querySelector('[data-total="gold"]').textContent, share: el.querySelector('.brief-share').textContent}));
    }, {match: oneExplicitTeam, account: accounts[0]});
    assert.deepEqual(oppositeGroups, [{label: '我方', count: 5, gold: '45,000', share: '队伍占比 20%'}, {label: '敌方', count: 5, gold: '45,000', share: '队伍占比 20%'}], 'an explicit winning team and a result-only losing team form an unambiguous two-sided match');
    const ambiguous = detail(0);
    ambiguous.participants[1].details.teamId = 300;
    delete ambiguous.participants[2].details.teamId;
    const uncertain = await page.evaluate(({match, account}) => {
      const container = document.createElement('div'); container.innerHTML = MatchBriefUI.render(match, account, match);
      const group = container.querySelector('.brief-team[aria-label="队伍未知"]');
      return group ? {count: group.querySelectorAll('.brief-player').length, total: group.querySelector('[data-total="gold"]').textContent, share: group.querySelector('.brief-share').textContent} : null;
    }, {match: ambiguous, account: accounts[0]});
    assert.deepEqual(uncertain, {count: 1, total: '—', share: '队伍占比 —'}, 'ambiguous team-result associations must be shown as unknown');

    const invalidation = await page.evaluate(async ({account, summary, match}) => {
      const tick = () => new Promise(resolve => setTimeout(resolve, 0));
      const pending = [], controller = MatchBriefUI.create({request: () => new Promise(resolve => pending.push(resolve))});
      if (typeof controller.invalidate !== 'function') return {supported: false};
      const container = document.createElement('div');
      container.innerHTML = '<div data-match-brief="' + summary.game_id + '"></div>';
      controller.setScope('invalidation-fixture', account); controller.mount(container, [summary]); await tick();
      const marked = name => {const m = structuredClone(match); m.participants[0].details.riotIdGameName = name; return m;};
      pending[0](marked('原缓存')); await tick();
      const cached = controller.content(summary).includes('原缓存');
      controller.invalidate();
      const cleared = !controller.content(summary).includes('原缓存');
      controller.mount(container, [summary]); await tick();
      controller.invalidate(); controller.mount(container, [summary]); await tick();
      pending[1](marked('过期请求')); await tick();
      const staleIgnored = !container.textContent.includes('过期请求');
      pending[2](marked('刷新结果')); await tick();
      return {supported: true, cached, cleared, staleIgnored, freshRendered: container.textContent.includes('刷新结果'), requests: pending.length};
    }, {account: accounts[0], summary: matches[0], match: detail(0)});
    assert.deepEqual(invalidation, {supported: true, cached: true, cleared: true, staleIgnored: true, freshRendered: true, requests: 3}, 'explicit refresh invalidates cached and pending details while preserving account scope');
    await toggle(0).click();
    await rows(0).first().waitFor({timeout: 2500});
    assert.equal(await rows(0).count(), 10, 'expanded brief must show all ten players');
    assert.deepEqual(await brief(0).locator('.brief-team').evaluateAll(xs => xs.map(x => x.querySelectorAll('.brief-player').length)), [5, 5]);
    assert.equal(await brief(0).locator('.brief-player.is-me').count(), 1);
    assert((await brief(0).locator('.brief-player.is-me').innerText()).includes('测试玩家0#TEST'));
    assert((await brief(0).innerText()).includes('20:05'));
    assert((await brief(0).locator('.brief-team').first().innerText()).includes('45,000'));
    assert((await brief(0).locator('.brief-team').first().innerText()).includes('10'));
    assert((await brief(0).locator('.brief-damage').first().innerText()).includes('20%'));
    assert.equal(await brief(0).locator('[data-asset-kind="item"]').count(), 20);
    assert.equal(await brief(0).locator('[data-asset-kind="augment"]').count(), 20);
    assert((await brief(0).innerText()).includes('<img src=x onerror=alert(1)>'));
    assert.equal(await brief(0).locator('img[src="x"]').count(), 0, 'player names must be escaped');
    assert.equal(await toggle(0).getAttribute('aria-expanded'), 'true');
    await toggle(0).click(); await toggle(0).click();
    assert.equal(count(0), 1, 'reopening must reuse a successful detail');
    await page.locator('[data-history="win"]').click(); await rows(0).first().waitFor();
    assert.equal(count(0), 1, 'full dashboard re-render must reuse cache');
    await page.locator('[data-history="all"]').click();

    // A request finishes while the card has been replaced by an app render.
    const pendingRender = deferred(); handlers.set('FIXTURE:1', () => pendingRender.promise);
    await toggle(1).click();
    await page.waitForFunction(() => document.querySelector('[id="brief-FIXTURE:1"]')?.getAttribute('aria-busy') === 'true');
    await page.locator('.desktop-nav [data-view="settings"]').click();
    await page.locator('.desktop-nav [data-view="dashboard"]').click();
    pendingRender.resolve({json: detail(1)}); await rows(1).first().waitFor();
    assert.equal(await rows(1).count(), 10); assert.equal(count(1), 1);

    // A result received while collapsed must appear when the same node reopens.
    const collapsedPending = deferred(); handlers.set('FIXTURE:7', () => collapsedPending.promise);
    await toggle(7).click(); await toggle(7).click();
    collapsedPending.resolve({json: detail(7)}); await page.waitForTimeout(50);
    await toggle(7).click(); await rows(7).first().waitFor({timeout: 2500});
    assert.equal(count(7), 1);

    // Absent values and incomplete rosters cannot yield invented totals/shares.
    const partial = detail(2); delete partial.participants[0].gold_earned; delete partial.participants[1].damage_to_champions;
    partial.participants[5].kills = null; partial.duration_seconds = null;
    partial.participants[0].details.assists = '<img src="invalid-stat" onerror="alert(1)">';
    handlers.set('FIXTURE:2', () => ({json: partial}));
    await toggle(2).click(); await rows(2).first().waitFor();
    const partialTeams = brief(2).locator('.brief-team');
    assert.equal(await partialTeams.first().locator('[data-total="gold"]').innerText(), '—');
    assert.equal(await partialTeams.nth(1).locator('[data-total="kills"]').innerText(), '—');
    assert.equal(await partialTeams.first().locator('.brief-share').first().innerText(), '队伍占比 —');
    assert.equal(await partialTeams.first().locator('.brief-damage-value').nth(1).innerText(), '—');
    assert.equal(await brief(2).locator('.brief-duration').innerText(), '时长 —');
    assert.equal(await brief(2).locator('img[src="invalid-stat"]').count(), 0, 'non-numeric source statistics must never become markup');
    assert((await rows(2).first().locator('.brief-kda').innerText()).endsWith('/—'));
    const sparse = detail(3); sparse.participants = sparse.participants.slice(0, 1);
    handlers.set('FIXTURE:3', () => ({json: sparse}));
    await toggle(3).click(); await rows(3).first().waitFor();
    assert((await brief(3).innerText()).includes('1 / 10'));
    assert.equal(await brief(3).locator('[data-total="kills"]').first().innerText(), '—');

    let failures = 0;
    handlers.set('FIXTURE:4', () => ++failures === 1 ? {status: 503, json: {error: 'fixture unavailable'}} : {json: detail(4)});
    await toggle(4).click(); await brief(4).locator('[data-brief-retry]').waitFor();
    assert.equal(await brief(4).getAttribute('aria-busy'), 'false');
    await brief(4).locator('[data-brief-retry]').click(); await rows(4).first().waitFor(); assert.equal(failures, 2);

    // Late old-account detail must neither populate nor overwrite the new card.
    const oldAccount = deferred(); let scopeCalls = 0;
    handlers.set('FIXTURE:5', () => ++scopeCalls === 1 ? oldAccount.promise : {json: detail(5, '新账号数据')});
    await toggle(5).click(); await page.selectOption('#accountSelect', accounts[1].id); await ready();
    assert.equal(await toggle(5).getAttribute('aria-expanded'), 'false');
    await toggle(5).click(); await rows(5).first().waitFor();
    oldAccount.resolve({json: detail(5, '旧账号数据')}); await page.waitForTimeout(50);
    assert(!(await brief(5).innerText()).includes('旧账号数据'));
    assert((await brief(5).locator('.brief-player.is-me').innerText()).includes('新账号数据'));
    await page.selectOption('#accountSelect', accounts[0].id); await ready();
    await toggle(0).click(); await rows(0).first().waitFor(); assert.equal(count(0), 2, 'switching accounts clears previous cache');

    // Old 401 after logout/login cannot expire the next identity.
    const oldUser = deferred(); handlers.set('FIXTURE:6', () => oldUser.promise);
    await toggle(6).click(); await page.locator('.desktop-nav [data-view="settings"]').click();
    await page.locator('[data-action="logout"]').click(); await page.waitForFunction(() => document.querySelector('#sessionButton').textContent === '账号登录');
    user = 'fixture-user-next'; await page.locator('#sessionButton').click();
    await page.locator('#username').fill('fixture_next'); await page.locator('#password').fill('fixture-password'); await page.locator('#authSubmit').click();
    await page.locator('.desktop-nav [data-view="dashboard"]').click(); await ready();
    oldUser.resolve({status: 401, json: {error: 'old expired session'}}); await page.waitForTimeout(100);
    assert.equal(await page.locator('#sessionButton').innerText(), '账号设置');
    assert.equal(await toggle(0).getAttribute('aria-expanded'), 'false');
    await toggle(0).click(); await rows(0).first().waitFor(); assert.equal(count(0), 3);

    // Loading more preserves the existing expanded DOM and inner scroll.
    await page.locator('#matchList').evaluate(el => {el.scrollTop = 130;});
    const before = await page.locator('#matchList').evaluate(el => el.scrollTop);
    await page.locator('[data-action="load-all"]').click();
    await page.waitForFunction(() => document.querySelectorAll('.match-open').length === 24);
    assert.equal(await rows(0).count(), 10);
    assert.equal(await page.locator('#matchList').evaluate(el => el.scrollTop), before);
    assert.equal(count(0), 3);

    // Same-window full report and back restore expanded cards/count/scroll safely.
    await page.locator('#matchList').evaluate(el => {el.scrollTop = 0;});
    await brief(0).locator('.brief-report-link').click(); await page.locator('#backToHistory').waitFor();
    assert(page.url().includes('/match.html?'));
    await page.locator('#backToHistory').click(); await ready(); await rows(0).first().waitFor();
    await page.waitForFunction(() => document.querySelectorAll('.match-open').length === 24);
    assert.equal(await toggle(0).getAttribute('aria-expanded'), 'true');
    assert.equal(await rows(0).count(), 10);

    const out = path.join(root, 'output/playwright'); fs.mkdirSync(out, {recursive: true});
    // Expand only the ancestor's clipping for isolated component review screenshots.
    // Production scrolling is checked above and retained in the viewport screenshots.
    const reviewStyle = '#matchList{height:auto!important;overflow:visible!important}.topbar,.mobile-nav,.history-toolbar{visibility:hidden!important}';
    await brief(0).screenshot({path: path.join(out, 'match-brief-desktop.png'), style: reviewStyle});
    await page.setViewportSize({width: 390, height: 844});
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'mobile page must not overflow');
    const scroll = brief(0).locator('.brief-scoreboard');
    assert.equal(await scroll.getAttribute('tabindex'), '0');
    assert(await scroll.evaluate(el => el.scrollWidth > el.clientWidth), 'mobile scoreboard scroll stays within card');
    await scroll.focus(); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(150);
    assert(await scroll.evaluate(el => el.scrollLeft > 0));
    await scroll.evaluate(el => {el.scrollLeft = 0;});
    await brief(0).screenshot({path: path.join(out, 'match-brief-mobile.png'), style: reviewStyle});
    await page.locator('#matchList').evaluate(el => {el.scrollTop = 0;});
    await page.evaluate(() => window.scrollTo(0, document.querySelector('.history-panel').getBoundingClientRect().top + scrollY - 80));
    await page.screenshot({path: path.join(out, 'match-brief-mobile-viewport.png')});
    handlers.set('FIXTURE:8', () => ({status: 401, json: {error: 'current session expired'}}));
    await toggle(8).click(); await page.waitForFunction(() => document.querySelector('#sessionButton').textContent === '账号登录');
    assert.deepEqual(errors, []);
    const result = {fixture_only: true, ten_players: true, lazy_cached_details: true, retry: true, unknown_is_not_zero: true, scoped_account_and_identity: true, stale_401_ignored: true, rebind_after_render: true, pagination_and_back: true, mobile_contained_scroll: true, script_errors: errors};
    fs.writeFileSync(path.join(out, 'match-brief-check.json'), JSON.stringify(result, null, 2));
    console.log(JSON.stringify(result));
  } finally {await browser.close();}
})().catch(error => {console.error(error.stack); process.exitCode = 1;});
