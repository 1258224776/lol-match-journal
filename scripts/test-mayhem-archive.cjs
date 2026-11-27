/* Exact-patch catalogue and match rule regression tests. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const web = path.resolve(__dirname, '../web');
const archive = JSON.parse(fs.readFileSync(path.join(web, 'ui/mayhem-archive.json')));
const window = {PatchLabels:{name:p=>String(p).replace(/^16\./,'26.'),series:p=>p==='15'?'2025 · 15 系列':'2026 · 26 系列'}};
const sandbox = {window,fetch:async () => ({ok:true,json:async () => archive})};
vm.runInNewContext(fs.readFileSync(path.join(web, 'ui/mayhem-design.js'), 'utf8'), sandbox);
vm.runInNewContext(fs.readFileSync(path.join(web, 'ui/augment-browser.js'), 'utf8'), sandbox);
vm.runInNewContext(fs.readFileSync(path.join(web, 'ui/mayhem-eras.js'), 'utf8'), sandbox);
const api = window.MayhemEras;

(async () => {
  assert(await api.ready());
  assert.equal(Object.keys(archive.patches).length, 27);
  assert(Object.keys(archive.patches).every(p=>!p.includes('classic')));
  for(const [version,p] of Object.entries(archive.patches)) {
    const cards=p.cards.map(i=>archive.cards[i]);
    for(const c of cards) {
      assert(c.name && c.description && !c.name.includes('�'), version+' '+c.id);
      assert(!/动态数值|随游戏状态变化|@[^@]+@|\{\{/.test(c.description),version+' unresolved '+c.key);
      assert(['gold','silver','prism'].includes(c.rarity));
      assert(!api.isRuleSlot(c.id,version));
      assert(fs.existsSync(path.join(web,c.icon)));
    }
    for(const set of p.sets) {
      assert(set.members.length>=2 && set.members.every(id=>cards.some(c=>c.id===id)));
    }
    for(const s of p.sources) assert.match(archive.sources[s].url,/raw\.communitydragon\.org\/\d+\.\d+\//);
  }
  for (const [file,spec] of Object.entries(archive.media)) {
    assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(web,'game-assets/mayhem',file))).digest('hex'),spec.sha256);
  }
  const fixture = {patch:'16.23',participants:[{augments:[{slot:1,augment_id:3170},{slot:2,augment_id:3048}]}],details:{gameModeMutators:['mapskin_map12_bloom']}};
  assert.equal(api.identify(fixture).band.name,'五杀乐队');
  assert.equal(api.identify(fixture).mapName,'莲华栈桥');
  assert.equal(api.ordinary(fixture.participants[0].augments,'26.23').length,1);
  assert.match(api.matchRules(fixture),/五杀乐队/);
  assert.equal(api.identify({...fixture,patch:'16.12'}).band,null);
  assert.equal(api.isRuleSlot(3170,'16.24'),false);
  assert.equal(api.identify({patch:'16.23',participants:[{augments:[3086]},{augments:[3086]}]}).band,null);
  assert.equal(api.identify({patch:'16.23',details:{gameModeMutators:['KiwiS3_GoH_Maestro']}}).band.name,'音乐大师');
  assert.equal(api.identify({...fixture,details:{gameModeMutators:['KiwiS3_GoH_Maestro']}}).conflict,true);
  assert.equal(api.augment(3170,'16.21'),null);
  assert.equal(api.augment(3264,'16.22'),null);
  assert.equal(api.augment(3264,'16.23').name,'秘术卫士');
  assert.match(api.augment(1345,'15.21').description,/同一 ID/);
  assert.match(api.render(null,'16.23'),/13 支乐队/);
  assert.match(api.render(null,'16.22'),/9 支乐队/);
  assert.match(api.render(null,'16.21'),/8 支乐队/);
  assert.doesNotMatch(api.render(null,'16.3'),/era-set|data-era-pick|强化符文套装/);
  assert.match(api.render(null,'16.3'),/尚未推出城邦乐队/);
  assert.equal(archive.patches['16.3'].sets.length,9);
  assert.equal(archive.patches['16.12'].sets.length,0);
  assert.equal(api.identify({patch:'16.15',details:{gameModeMutators:['MapSkin_Map12_Jade']}}).mapName,'经典主题地图');
  assert.equal(api.identify({patch:'16.23',details:{gameModeMutators:[]}}).mapName,'');
  assert.equal(api.render(null,'16.15',{classic:true,view:'augments'}),api.render(null,'16.15',{view:'augments'}));
  assert.match(api.render(null,'16.24'),/没有可核验/);
  assert.equal(new Set(archive.patches['16.23'].bands.map(b=>b.art.image)).size,13);
  assert.equal(new Set(archive.patches['16.23'].bands.map(b=>b.icon)).size,13);
  for(const [patch,snapshot] of Object.entries(archive.patches)) {
    const rules=api.render(null,patch,{view:'rules'});
    const cards=api.render(null,patch,{view:'augments'});
    assert.match(rules,/data-era-view="rules"/);
    assert.doesNotMatch(rules,/data-era-(?:search|results|tier)/);
    assert.match(cards,new RegExp(snapshot.cards.length+' 项'));
    assert.doesNotMatch(cards,/(class="era-(?:band|rules|set|change)|data-era-pick="history")/);
    assert.doesNotMatch(rules+cards,/经典模式版|经典主题地图|进步之桥|14\.22|16\.15-classic|map-classic|map-progress|符文之地传说/);
    assert.deepEqual(snapshot.maps,patch==='16.21'?['abyss']:['abyss','bloom','bilgewater']);
    assert(snapshot.mapSources.length>0);
    for(const source of snapshot.mapSources)assert.match(archive.mapReferences[source].url,/leagueoflegends\.com|lol\.qq\.com/);
  }
  const history=api.render(null,'history',{view:'rules'});
  assert.match(history,/没有可核验/);
  assert.doesNotMatch(history,/进步之桥|14\.22|data-era-results/);
  assert.match(api.render(null,'16.15-classic'),/没有可核验/);
  assert.match(api.render(null,'16.21',{view:'rules',mode:'maps'}),/1 张地图/);
  assert.match(api.render(null,'16.22',{view:'rules',mode:'maps'}),/3 张地图/);
  assert.equal(Object.keys(archive.mapArt).length,3);
  assert.match(archive.mapArt.abyss.caption,/海斗首发实机/);
  assert.match(archive.media['map-abyss.webp'].url,/b4365405e4da6f08348ef4a582c28633e346644b/);
  assert(!archive.media['map-classic.webp']);
  assert(!archive.media['map-progress.webp']);
  const onlyMaps=api.render(null,'16.21',{mode:'maps'}).split('data-era-maps')[1];
  assert.doesNotMatch(onlyMaps,/<h4>(莲华栈桥|屠夫之桥)<\/h4>|src="[^"]*map-(bloom|bilgewater)/);
  for(const art of Object.values(archive.mapArt)) {
    const media=archive.media[art.image.split('/').pop()];
    assert.match(media.source_sha256,/^[a-f0-9]{64}$/);
  }
  assert.notEqual(archive.patches['16.21'].bands[0].art.image,archive.patches['16.22'].bands[0].art.image);
  console.log(`27 Mayhem catalogues, 13 current bands, ${Object.keys(archive.media).length} verified assets. Classic exclusion, rules, augments, match IDs and map availability passed.`);
})().catch(error=>{console.error(error);process.exitCode=1;});
