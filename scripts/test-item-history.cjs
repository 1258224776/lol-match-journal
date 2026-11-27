/* Validate every release group and exercise the real equipment library route. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const root = path.resolve(__dirname,'..');
const web = path.join(root,'web');
const dir = path.join(web,'ui/item-history');
const read = file => JSON.parse(fs.readFileSync(file,'utf8'));
const index = read(path.join(dir,'index.json'));
const numeric = ids => (ids||[]).filter(x=>Number.isInteger(Number(x))&&Number(x)>0).map(Number);
const sha = raw => crypto.createHash('sha256').update(raw).digest('hex');
const byVersion=new Map(index.builds.map(b=>[b.v,b]));
const groups=new Set(index.builds.map(b=>b.file));
const modeDir=path.join(dir,'modes'),modeIndex=read(path.join(modeDir,'index.json'));
assert.equal(modeIndex.schema,'haidou-item-modes/v1');
const currentModes=read(path.join(modeDir,modeIndex.patches['16.23'].file));
const modesAt=patch=>read(path.join(modeDir,modeIndex.patches[patch].file));
assert(currentModes.modes.mayhem.includes(226668),'Ultra Hydra belongs to KIWI');
assert(!currentModes.modes.arena.includes(226668),'22 prefix is not an Arena membership rule');
assert(!currentModes.modes.sr.includes(226668));
assert(!currentModes.modes.aram.includes(226668),'Map12 alone does not establish normal ARAM availability');
assert(currentModes.modes.sr.includes(3031) && currentModes.modes.mayhem.includes(3031));
assert(currentModes.modes.arena.includes(223031) && !currentModes.modes.mayhem.includes(223031));
assert(currentModes.modes.classic.includes(773074) && !currentModes.modes.mayhem.includes(773074));
assert.deepEqual(currentModes.rewards['226668'].requires,[3074,6698,3748]);
assert.deepEqual(currentModes.upgrades.map(i=>i.augment).sort((a,b)=>a-b),[1318,1319,1320,1336,1379,1996,2140,2143,2157,3150]);
assert(!modesAt('16.16').modes.mayhem.includes(226668));
assert(modesAt('16.17').modes.mayhem.includes(226668),'26.17 introduced Ultra Hydra');
assert(!modesAt('15.21').upgrades.find(u=>u.augment===1996).bases.includes(3508),'old Essence Reaver lacked Spellblade');
assert(currentModes.upgrades.find(u=>u.augment===1996).bases.includes(3508),'current Essence Reaver has Spellblade');
assert.deepEqual(modesAt('15.21').upgrades.find(u=>u.augment===1338).bases,[126697]);
assert.deepEqual(currentModes.upgrades.find(u=>u.augment===1379).bases,[124011]);
for (const [patch,entry] of Object.entries(modeIndex.patches)) {
  const raw=fs.readFileSync(path.join(modeDir,entry.file)),data=JSON.parse(raw);
  assert(entry.file.endsWith(sha(raw).slice(0,16)+'.json'));
  assert.equal(data.patch,patch);
  for (const source of data.sources) {
    const map=source.url.match(/\/map(\d+)\/map\d+\.bin\.json$/)[1];
    const cached=path.join(root,'tmp/equipment-mode',patch+'-map'+map+'-lists.json');
    if(!fs.existsSync(cached)) continue;
    const projected=read(cached);
    const record=Object.values(projected.modes).find(m=>m.key===source.key);
    assert.equal(source.sha256,projected.sha256);
    assert.deepEqual(data.modes[source.mode],record.ids,'exact client mode list '+patch+'/'+source.mode);
  }
}
let sourceCount=0,snapshots=0;
for (const file of groups) {
  const raw=fs.readFileSync(path.join(dir,file));
  assert(file.endsWith(sha(raw).slice(0,16)+'.json'));
  const rows = new Map();
  for (const step of JSON.parse(raw)) {
    for (const id of step.del) rows.delete(String(id));
    for (const [id,row] of Object.entries(step.set)) rows.set(id,row);
    const entry=byVersion.get(step.v);
    assert.equal(entry.file,file);
    assert.equal(rows.size,entry.count,step.v);
    snapshots++;
    const cache=path.join(root,'tmp/item-history',step.v+'.json.gz');
    if (!fs.existsSync(cache)) continue;
    const source=zlib.gunzipSync(fs.readFileSync(cache));
    assert.equal(sha(source),entry.sha256,step.v);
    const data=JSON.parse(source);
    assert.equal(data.version,entry.payload||step.v);
    for (const [id,i] of Object.entries(data.data)) {
      const item=rows.get(id);
      assert(item,step.v+'/'+id);
      assert.equal(item.price,i.gold.total);
      assert.deepEqual(item.from||[],numeric(i.from));
      assert.deepEqual(item.into||[],numeric(i.into));
      assert.equal(item.special||0,Number(i.specialRecipe)||0);
      assert.equal(item.iconFile??(id+'.png'),i.image.full);
    }
    sourceCount++;
  }
}
assert.equal(snapshots,index.builds.length);
assert.equal(index.earliest,'0.151.101');
assert.equal(byVersion.get('0.151.2').sha256,byVersion.get(index.earliest).sha256);
assert(index.clients['12.12'].url.endsWith('a7a69bc146f256b7.bin.json'));
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||path.join(root,'tmp/browser/node_modules/playwright'));
const origin='http://127.0.0.1:18179';
const mime={'.js':'text/javascript','.json':'application/json','.css':'text/css','.ttf':'font/ttf','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.html':'text/html'};
(async () => {
  const opts={headless:true};
  const exe=process.env.PLAYWRIGHT_CHROMIUM||path.join(process.env.LOCALAPPDATA||'','ms-playwright/chromium-1217/chrome-win64/chrome.exe');
  if (fs.existsSync(exe)) opts.executablePath=exe;
  const browser=await chromium.launch(opts);
  try {
    const page=await browser.newPage({viewport:{width:1300,height:840}}),errors=[],loads=[];
    let holdFile='',releaseHold,blockedFile='';
    const held=new Promise(resolve=>{releaseHold=resolve;});
    page.on('pageerror',e=>errors.push(String(e)));
    await page.route('**/*', async route=>{
      const u=new URL(route.request().url());
      if(holdFile && u.pathname.endsWith('/'+holdFile))await held;
      if(blockedFile && u.pathname.endsWith('/'+blockedFile))return route.fulfill({status:503,body:''});
      if (u.origin!==origin) return route.fulfill({body:fs.readFileSync(path.join(web,'game-assets/unknown.svg')),contentType:'image/svg+xml'});
      if (u.pathname.startsWith('/api/')) return route.fulfill({status:401,json:{error:'guest'}});
      const file=path.resolve(web,u.pathname==='/'?'index.html':u.pathname.slice(1));
      if (!file.startsWith(web+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()) return route.fulfill({status:404,body:''});
      if (u.pathname.startsWith('/ui/item-history/')) loads.push(path.basename(file));
      return route.fulfill({body:fs.readFileSync(file),contentType:mime[path.extname(file)]||'application/octet-stream'});
    });
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    await page.locator('.desktop-nav [data-view="library"]').click();
    await page.locator('[data-public-tab="items"]').click();
    const book=page.locator('.items-book');
    await book.locator('.ib-grid').waitFor();
    const select=book.locator('[data-ib-version]'),search=book.getByLabel('搜索装备');
    const detail=book.locator('.ib-detail'), tree=book.locator('.ib-tree');
    const pick=async id=>book.locator('.ib-card[data-ib-open="'+id+'"]').click();
    const chosen=async id=>assert.equal(await detail.getAttribute('data-ib-detail'),String(id));
    const mode=async id=>book.locator('[data-ib-mode="'+id+'"]').click();
    const version=async v=>{await select.selectOption(v);await page.waitForFunction(v=>document.querySelector('.items-book').getAttribute('aria-busy')==='false'&&document.querySelector('[data-ib-version]').value===v,v);};
    assert.equal(await select.locator('option').count(),snapshots);
    assert.equal(await book.locator('.ib-total').innerText(),'895');
    assert.equal(await book.locator('.ib-fold,[data-ib-page],[data-ib-lane]').count(),0);
    assert.equal(await book.locator('.ib-card').count(),260,'all Mayhem rows, not first page only');
    assert.equal(await book.locator('[data-ib-mode="mayhem"]').getAttribute('aria-pressed'),'true');
    assert.equal(await book.locator('.ib-card').first().getAttribute('data-ib-item'),'226668');
    await chosen(226668);
    assert.match(await detail.innerText(),/海斗专属/);
    assert.match(await tree.innerText(),/任务所需装备/);
    assert.match(await book.locator('.ib-money').innerText(),/装备价值/);
    assert(!/0秒/.test(await book.locator('.ib-body>.ib-description').innerText()));
    assert.equal((await book.locator('.ib-body>.ib-description').innerText()).split('主动使用以强化你的下次普攻').length-1,1);
    for(const id of [3074,6698,3748])assert(await tree.locator('[data-ib-open="'+id+'"]').isVisible());
    assert(await book.locator('.ib-grid-scroll').evaluate(el=>el.scrollHeight>el.clientHeight));
    assert((await book.locator('.ib-card').first().boundingBox()).y<350,'compact first screen');
    assert.equal(await book.locator('.ib-workbench').evaluate(el=>getComputedStyle(el).position),'sticky');
    assert.equal(loads.filter(f=>groups.has(f)).length,1);
    // Different IDs for the same item are mode variants, not exclusive items.
    await mode('sr');await search.fill('狂妄');await chosen(6697);
    assert.doesNotMatch(await detail.locator('.ib-mode').innerText(),/专属/,'Hubris is also available in Mayhem and Arena');
    assert.equal(await detail.locator('.ib-stat-grid dd').first().innerText(),'55');
    await book.locator('[data-ib-stage="exclusive"]').click();assert.equal(await book.locator('.ib-card').count(),0);
    await book.locator('[data-ib-stage="all"]').click();await mode('arena');await chosen(226697);
    assert.doesNotMatch(await detail.locator('.ib-mode').innerText(),/专属/);
    assert.equal(await detail.locator('.ib-stat-grid dd').first().innerText(),'50','Arena keeps its own stats');
    await mode('mayhem');await chosen(126697);
    assert.doesNotMatch(await detail.locator('.ib-mode').innerText(),/专属/);
    await search.fill('花晓之剑');await chosen('mayhem-1379-124011');
    assert.match(await book.locator('.ib-card[data-ib-item="mayhem-1379-124011"] .ib-card-scope').innerText(),/海斗专属/);
    await pick(124011);assert.doesNotMatch(await detail.locator('.ib-mode').innerText(),/专属/,'base Dawn sword also has an Arena variant');
    await search.fill('升级无尽');await chosen('mayhem-1336-3031');
    assert.match(await book.locator('.ib-card').first().innerText(),/海斗专属/);
    await book.locator('[data-ib-stage="exclusive"]').click();assert.equal(await book.locator('.ib-card').count(),1);
    await search.fill('无尽之刃');assert.equal(await book.locator('.ib-card').count(),1,'base item must not enter the exclusive filter');
    await book.locator('[data-ib-stage="all"]').click();await mode('all');await search.fill('');
    const currentAtlas=read(path.join(web,'ui/atlas-data/16.23.1/items.json'));
    const sharedNames=new Map();
    for(const row of currentAtlas){const active=Object.entries(currentModes.modes).filter(([,ids])=>ids.includes(row.id)).map(([m])=>m);if(!active.length)continue;const family=sharedNames.get(row.name)||new Set();active.forEach(m=>family.add(m));sharedNames.set(row.name,family);}
    const sharedIDs=currentAtlas.filter(row=>sharedNames.get(row.name)?.size>1&&Object.values(currentModes.modes).some(ids=>ids.includes(row.id))).map(row=>String(row.id));
    const scopes=await book.locator('.ib-card').evaluateAll(cards=>Object.fromEntries(cards.map(c=>[c.dataset.ibItem,c.querySelector('.ib-card-scope')?.textContent||''])));
    for(const id of sharedIDs){assert(scopes[id],'visible mode label for '+id);assert.doesNotMatch(scopes[id],/专属/,'same-name mode variants are not exclusive: '+id);}
    const upgradeScopes=Object.entries(scopes).filter(([id])=>id.startsWith('mayhem-'));
    assert.equal(upgradeScopes.length,17);for(const [,scope] of upgradeScopes)assert.equal(scope,'海斗专属');
    assert.equal(scopes['664011'],'','inactive records do not borrow availability from same-name active items');
    await book.locator('[data-ib-stage="exclusive"]').click();
    const exclusiveIDs=await book.locator('.ib-card').evaluateAll(cards=>cards.map(c=>c.dataset.ibItem));
    for(const id of sharedIDs)assert(!exclusiveIDs.includes(id),'all-modes exclusive filter must also use shared identity: '+id);
    assert(exclusiveIDs.includes('mayhem-1336-3031'));await book.locator('[data-ib-stage="all"]').click();
    await mode('mayhem');await search.fill('226668');await chosen(226668);
    assert.match(await book.locator('.ib-card .ib-card-scope').innerText(),/海斗专属/,'real mode-exclusive reward keeps its label');
    await search.fill('');
    // Selection changes the workbench without losing the list's scroll position.
    await book.locator('.ib-grid-scroll').evaluate(el=>el.scrollTop=400);
    const before=await book.locator('.ib-grid-scroll').evaluate(el=>el.scrollTop);
    await tree.locator('[data-ib-open="3074"]').click();await chosen(3074);
    assert.equal(await book.locator('.ib-grid-scroll').evaluate(el=>el.scrollTop),before);
    await book.locator('[data-ib-back]').click();await chosen(226668);
    await search.fill('无尽之刃');
    assert.equal(await book.locator('.ib-card').first().getAttribute('data-ib-item'),'mayhem-1336-3031');
    await chosen('mayhem-1336-3031');assert.match(await detail.innerText(),/海克斯升级/);
    await tree.locator('[data-ib-open="3031"]').click();await chosen(3031);
    assert(await book.locator('.ib-outcomes [data-ib-open="mayhem-1336-3031"]').isVisible());
    await mode('arena');assert.equal(await book.locator('.ib-card').count(),1);await chosen(223031);
    await search.fill('226668');assert.equal(await book.locator('.ib-card').count(),0);assert.equal(await detail.count(),0);
    await mode('sr');assert.equal(await book.locator('.ib-card').count(),0);
    await search.fill('无尽之刃');await chosen(3031);
    assert.equal(await book.locator('.ib-outcomes [data-ib-open="mayhem-1336-3031"]').count(),0,'no Mayhem targets in SR');
    await search.fill('');
    await book.locator('[data-ib-stage="exclusive"]').click();
    assert(await book.locator('.ib-card').count()>0);assert.equal(await book.locator('.ib-card[data-ib-item="3031"]').count(),0);
    await book.locator('[data-ib-stage="all"]').click();
    await book.locator('[data-ib-attribute="health"]').click();assert(await book.locator('.ib-card').count()>0);
    assert.equal(await book.locator('.ib-card[data-ib-item="3031"]').count(),0);
    await book.locator('[data-ib-attribute="all"]').click();
    await version('15.21.1');await mode('mayhem');await search.fill('3508');
    assert.equal(await book.locator('.ib-card').count(),1);await chosen(3508);
    await search.fill('狂妄');assert.equal(await book.locator('.ib-card').first().getAttribute('data-ib-item'),'mayhem-1338-126697');
    await version('16.16.1');await search.fill('226668');assert.equal(await book.locator('.ib-card').count(),0);
    await version('16.17.1');await chosen(226668);
    await version('16.23.1');await mode('sr');await search.fill('3031');await chosen(3031);
    assert.match(await detail.innerText(),/传说/);assert.match(await book.locator('.ib-money').innerText(),/合成费用/);
    await search.fill('1090');await chosen(1090);assert(await book.getByRole('link',{name:'26.1 分路任务说明'}).isVisible());
    await search.fill('');await version('10.23.1');await search.fill('3078');await pick(3078);
    assert.match(await detail.innerText(),/神话/);
    for(const id of [3057,3051,3067])assert(await tree.locator('[data-ib-open="'+id+'"]').isVisible());
    assert.equal(await tree.locator('.ib-branches>li>ul>li').count(),3);
    assert(await tree.locator('.ib-branches>li>ul>li>ul>li').count()>0);
    assert.match(await detail.locator('header img').getAttribute('src'),/cdn\/10\.23\.1\/img\/item\/3078.png$/);
    assert(await tree.locator('.ib-node small').count()>3,'ingredient prices must be visible');
    await search.fill('3035');await pick(3035);assert.match(await tree.locator('[data-ib-open="1036"]').innerText(),/×2/);
    await tree.locator('[data-ib-open="1036"]').click();await chosen(1036);
    assert(await book.locator('.ib-outcomes .ib-node').count()>=13);
    await book.locator('[data-ib-back]').click();await chosen(3035);
    await search.fill('3040');await pick(3040);assert.match(await tree.innerText(),/特殊转化前置/);assert(await tree.locator('[data-ib-open="3003"]').isVisible());
    await version('0.151.101');await search.fill('');assert.equal(await book.locator('.ib-card').count(),145);
    assert(await book.locator('[data-ib-mode="mayhem"]').isDisabled());assert.match(await book.locator('[data-ib-hint]').innerText(),/全部历史装备/);
    await search.fill('3078');await pick(3078);assert.equal(await book.locator('.ib-rank').count(),0);assert(await tree.locator('[data-ib-open="3086"]').isVisible());
    await version('12.21.1');await search.fill('TalentReaperItem');await pick('TalentReaperItem');await chosen('TalentReaperItem');
    await version('16.23.1');await mode('mayhem');await search.fill('');
    for(const k of ['basic','middle','final','special','exclusive','all']){await book.locator('[data-ib-stage="'+k+'"]').click();assert(await book.locator('.ib-card').count()>0);}
    // Whole-card keyboard activation and visible selected state.
    await book.locator('.ib-card').nth(1).focus();const keyboardID=await book.locator('.ib-card').nth(1).getAttribute('data-ib-item');await page.keyboard.press('Enter');await chosen(keyboardID);
    assert.equal(await book.locator('.ib-card[aria-pressed="true"]').count(),1);
    // Responsive list/details preserves filters and list position, no dialog.
    const shots=path.join(root,'tmp/workbench-release');fs.mkdirSync(shots,{recursive:true});
    await page.screenshot({path:path.join(shots,'test-desktop.png')});
    await page.setViewportSize({width:390,height:844});
    assert(await book.locator('.ib-browser').isVisible());assert.equal(await book.locator('.ib-workbench').isVisible(),false);
    await book.locator('.ib-grid-scroll').evaluate(el=>el.scrollTop=200);
    await book.locator('[data-ib-show]').click();assert(await book.locator('.ib-workbench').isVisible());assert.equal(await book.locator('.ib-browser').isVisible(),false);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.screenshot({path:path.join(shots,'test-mobile-detail.png')});
    await book.locator('[data-ib-list]').click();assert(await book.locator('.ib-browser').isVisible());
    assert.equal(await book.locator('.ib-grid-scroll').evaluate(el=>el.scrollTop),200);
    await search.fill('终极级');await pick(226668);await chosen(226668);
    assert(await tree.locator('[data-ib-open="3074"]').isVisible());
    await book.locator('[data-ib-list]').click();await search.fill('');
    await page.locator('#navToggle').click();await page.locator('#largeText').check();await page.locator('[data-close-drawer]').click();
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.locator('[data-public-tab="heroes"]').click();await page.locator('.bp-hero').first().waitFor();
    assert.equal(await page.locator('body').evaluate(el=>el.classList.contains('item-workspace')),false);
    assert(await page.locator('#pageHeading').isVisible());
    await page.goBack();await book.locator('.ib-card').first().waitFor();
    assert.equal(await book.locator('.library-tabs').count(),1);
    // An older, slower version request must never replace a newer selection.
    const grouped=[...groups].filter(f=>!loads.includes(f)&&index.builds.some(b=>b.file===f&&Number(b.v.split('.')[0])<15));
    const slow=index.builds.find(b=>b.file===grouped[0]),fast=index.builds.find(b=>b.file===grouped[1]);
    holdFile=slow.file;await select.selectOption(slow.v);await select.selectOption(fast.v);
    await page.waitForFunction(v=>document.querySelector('.items-book').getAttribute('aria-busy')==='false'&&document.querySelector('[data-ib-version]').value===v,fast.v);
    releaseHold();await page.waitForTimeout(100);assert.equal(await select.inputValue(),fast.v);
    assert.equal(await book.locator('.ib-total').innerText(),String(fast.count));
    // Failed version loads are retryable, including the moved navigation row.
    const failure=index.builds.find(b=>!loads.includes(b.file));blockedFile=failure.file;
    await select.selectOption(failure.v);await book.getByRole('button',{name:'重新载入',exact:true}).waitFor();
    blockedFile='';await book.getByRole('button',{name:'重新载入',exact:true}).click();
    await book.locator('.ib-card').first().waitFor();assert.equal(await select.inputValue(),failure.v);
    assert.equal(await book.locator('.library-tabs').count(),1);
    assert.deepEqual(errors,[]);
    console.log('PASS',snapshots,'historical builds;',sourceCount,'source/recipe checks; mode-specific workbench, full scrolling list, recursive prices, navigation, 390px and large-text layout.');

  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
