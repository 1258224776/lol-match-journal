/* Browser regression tests for account isolation, owned-only joins, filtering and archived artwork. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname,'..');
const web = path.join(root,'web');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || path.join(root,'tmp/browser/node_modules/playwright'));
const origin = 'http://127.0.0.1:18527';
const read = name => JSON.parse(fs.readFileSync(path.join(web,name),'utf8'));
const types = {'.js':'text/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp'};
const snapshot = ids => ({available:true,skin_ids:ids,champion_ids:[1,103],observed_at:'2026-11-26T11:38:00Z'});

(async () => {
  const catalog = read('ui/skin-data/index.json');
  const atlas = read('ui/atlas-data/index.json');
  const splash = catalog.skins.find(s => s.kind === 'skin' && s.lines.length);
  const model = catalog.skins.find(s => s.kind === 'chroma' && s.parent !== splash.id);
  const base = catalog.skins.find(s => s.kind === 'base');
  const unowned = catalog.skins.find(s => s.kind === 'skin' && ![splash.id,model.parent].includes(s.id));
  const classics = read('ui/skin-data/classics.json');
  assert.equal(Object.keys(classics).length,atlas.champions.length);
  assert.equal(catalog.skins.filter(s => s.kind !== 'chroma' && s.edition !== 'classic').length,atlas.skin_count);
  assert.equal(catalog.skins.filter(s => s.kind === 'chroma' && s.edition !== 'classic').length,atlas.chroma_count);
  for (const row of catalog.skins) {
    assert.match(row.image,/^[a-f0-9]{2}\/[a-f0-9]{64}\.webp$/);
    assert(fs.existsSync(path.join(web,'skin-art',row.image)));
    if (row.kind === 'base') assert.equal(classics[row.hero],row.image);
  }
  const browser = await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM ||
    'C:/Users/admin/AppData/Local/ms-playwright/chromium-1217/chrome-win64/chrome.exe'});
  try {
    const page = await browser.newPage({viewport:{width:1280,height:850}});
    const requests=[], errors=[];
    let rejectAssets=false;
    page.on('pageerror',error => errors.push(String(error)));
    await page.route('**/*',route => {
      const {origin:host,pathname} = new URL(route.request().url());
      requests.push(pathname);assert.equal(host,origin);
      if (pathname === '/') return route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/ui/wardrobe.css"><script src="/ui/wardrobe.js"></script><main id="host"></main></html>'});
      if (rejectAssets && pathname.startsWith('/skin-art/')) return route.fulfill({status:404,body:''});
      const file = path.resolve(web,'.'+pathname);
      if (!file.startsWith(web+path.sep) || !fs.existsSync(file)) return route.fulfill({status:404,body:''});
      return route.fulfill({contentType:types[path.extname(file)],body:fs.readFileSync(file)});
    });
    await page.goto(origin);
    const mount = (user,account,snapshot) => page.evaluate(([user,account,record]) =>
      Wardrobe.mount(document.querySelector('main'),{user,account,accountName:'测试大区 · 藏品',api:async url => {
        window.lastRequest = url; return record;
      }}),[user,account,snapshot]);
    await mount(null,'a',null);
    assert.match(await page.locator('main').innerText(),/登录后/);
    await mount('u','all',null);
    assert.match(await page.locator('main').innerText(),/请选择游戏账号/);
    assert.equal(await page.evaluate(() => window.lastRequest),undefined);
    await mount('u','a',{available:false,skin_ids:[]});
    assert.match(await page.locator('main').innerText(),/尚未同步/);
    await mount('u','a',snapshot([]));
    assert.match(await page.locator('main').innerText(),/空的永久皮肤清单/);
    assert(!requests.includes('/ui/skin-data/index.json'));
    const missing = 99999999;
    await mount('u','other/account',snapshot([splash.id,model.id,base.id,missing,splash.id]));
    assert.equal(await page.evaluate(() => window.lastRequest),'collection?account_id=other%2Faccount');
    const cards = page.locator('.wd-card');
    assert.equal(await cards.count(),3);
    assert.equal(await page.locator('[data-wd-kind="base"]').count(),0);
    assert.doesNotMatch(await page.locator('main').innerText(),/经典造型|经典原画/);
    assert.equal(await page.locator('.wd-card[data-wd-open="'+unowned.id+'"]').count(),0);
    assert.equal(await page.locator('.wd-card[data-wd-open="'+model.parent+'"]').count(),0);
    await page.locator('.wd-card[data-wd-open="'+model.id+'"]').click();
    const dialog = page.getByRole('dialog');
    assert.match(await dialog.innerText(),/所属皮肤/);
    assert(await dialog.locator('.wd-detail-figure img').evaluate(img => img.decode().then(() => img.naturalWidth > 0)));
    await dialog.locator('summary').click();
    assert(await dialog.locator('.wd-parent img').evaluate(img => img.decode().then(() => img.naturalWidth > 900)));
    await page.keyboard.press('Escape');
    await page.locator('[data-wd-kind="unknown"]').click();
    assert.equal(await cards.count(),1);
    await page.locator('.wd-cover').click();
    assert.equal(await dialog.locator('.wd-dialog-foot').count(),0);
    await page.keyboard.press('Escape');
    await page.locator('[data-wd-kind=""]').click();
    await page.locator('[data-wd-filter="line"]').selectOption(catalog.lines[splash.lines[0]]);
    assert(await cards.count() >= 1);assert.equal(await cards.filter({hasText:'待补录藏品'}).count(),0);
    await page.locator('[data-wd-filter="line"]').selectOption('');
    await page.locator('[data-wd-filter="query"]').fill(String(missing));
    assert.equal(await cards.count(),1);
    await page.locator('[data-wd-filter="query"]').fill('');
    await page.locator('.wd-card img').evaluateAll(images => Promise.all(images.map(image => image.decode())));
    if (process.env.WARDROBE_SCREENSHOT_DIR) {
      fs.mkdirSync(process.env.WARDROBE_SCREENSHOT_DIR,{recursive:true});
      await page.screenshot({path:path.join(process.env.WARDROBE_SCREENSHOT_DIR,'wardrobe-desktop.png')});
    }
    await page.setViewportSize({width:360,height:780});
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (process.env.WARDROBE_SCREENSHOT_DIR) await page.screenshot({path:path.join(process.env.WARDROBE_SCREENSHOT_DIR,'wardrobe-mobile.png')});
    const many = catalog.skins.filter(s => s.kind === 'skin').slice(0,24).map(s => s.id);
    await mount('u','a',snapshot(many));
    assert.equal(await cards.count(),18);await page.locator('[data-wd-page="1"]').click();assert.equal(await cards.count(),6);
    await page.evaluate(() => {
      window.stale = Wardrobe.mount(document.querySelector('main'),{user:'old',account:'a',api:() => new Promise(res => {window.finishOld=res;})});
    });
    await mount('new','b',snapshot([model.id]));
    await page.evaluate(async id => {window.finishOld({available:true,skin_ids:[id]});await window.stale;},splash.id);
    assert.equal(await cards.count(),1);assert.equal(await cards.first().getAttribute('data-wd-open'),String(model.id));
    await page.evaluate(() => {
      window.stale = Wardrobe.mount(document.querySelector('main'),{user:'old',account:'c',api:() => new Promise((res,rej) => {window.failOld=rej;})});
    });
    await mount(null,'',null);
    await page.evaluate(async () => {window.failOld(Error('private detail'));await window.stale;});
    assert.match(await page.locator('main').innerText(),/登录后/);
    await mount('u','a',{available:true,skin_ids:null});
    assert.match(await page.locator('main').innerText(),/读取失败/);assert.equal(await cards.count(),0);
    // These public inventory IDs have explicit Riot links; no offset fallback is allowed.
    const inventoryAlias=60002016, independentClassic=60001301;
    assert.equal(catalog.aliases[String(inventoryAlias)].target,2016);
    await mount('u','variants',snapshot([2016,inventoryAlias,independentClassic]));
    assert.equal(await cards.count(),2);
    assert.equal(await cards.locator('img').count(),2);
    assert.match(await cards.filter({hasText:'屠龙勇士 奥拉夫'}).innerText(),/常规模式.*经典模式/s);
    await page.locator('[data-wd-filter="query"]').fill(String(inventoryAlias));assert.equal(await cards.count(),1);
    await cards.first().click();assert.match(await dialog.innerText(),/2016.*60002016/s);await page.keyboard.press('Escape');
    await page.locator('[data-wd-filter="query"]').fill('');
    assert.equal(await cards.filter({hasText:'待补录'}).count(),0);
    await cards.locator('img').evaluateAll(images=>Promise.all(images.map(i=>i.decode())));
    await page.locator('[data-wd-filter="edition"]').selectOption('classic');
    assert.equal(await cards.count(),2);
    assert.equal(await cards.filter({hasText:'经典模式'}).count(),2);
    await page.locator('[data-wd-filter="edition"]').selectOption('standard');
    assert.equal(await cards.count(),1);
    await mount('u','only-classic',snapshot([inventoryAlias]));
    assert.equal(await cards.count(),1);
    assert.equal(await page.locator('[data-wd-open="2016"]').count(),0);
    assert.doesNotMatch(await cards.innerText(),/常规模式/);
    await mount('u','only-base',snapshot([base.id]));assert.equal(await cards.count(),0);assert.doesNotMatch(await page.locator('main').innerText(),/经典造型/);
    rejectAssets=true;
    await mount('u','a',snapshot([unowned.id]));
    await page.locator('.wd-card .wd-art-missing').waitFor();
    assert.deepEqual(errors,[]);
    console.log('PASS wardrobe: catalog, both image types, guest/sync/error, account races, owned-only, filters, detail, paging, 360px and missing media');
  } finally {await browser.close();}
})().catch(error => {console.error(error);process.exitCode=1;});
