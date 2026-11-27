/* Exact-patch catalogue and match rule regression tests. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const web = path.resolve(__dirname, '../web');
const archive = JSON.parse(fs.readFileSync(path.join(web, 'ui/mayhem-archive.json')));
const window = {};
const sandbox = {window,fetch:async () => ({ok:true,json:async () => archive})};
vm.runInNewContext(fs.readFileSync(path.join(web, 'ui/mayhem-eras.js'), 'utf8'), sandbox);
const api = window.MayhemEras;

(async () => {
  assert(await api.ready());
  assert.equal(Object.keys(archive.patches).length, 29);
  for(const [version,p] of Object.entries(archive.patches)) {
    const cards=p.cards.map(i=>archive.cards[i]);
    for(const c of cards) {
      assert(c.name && c.description && !c.name.includes('�'), version+' '+c.id);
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
  assert.match(api.render(null,'16.23'),/13 组乐队/);
  assert.match(api.render(null,'16.22'),/9 组乐队/);
  assert.match(api.render(null,'16.21'),/8 组乐队/);
  assert.match(api.render(null,'16.3'),/强化套装/);
  assert.equal(archive.patches['16.3'].sets.length,9);
  assert.equal(archive.patches['16.12'].sets.length,0);
  assert.match(api.render(null,'16.15',{classic:true}),/188 项/);
  assert.match(api.render(null,'16.24'),/没有可核验/);
  assert.equal(new Set(archive.patches['16.23'].bands.map(b=>b.art.image)).size,13);
  assert.equal(new Set(archive.patches['16.23'].bands.map(b=>b.icon)).size,13);
  console.log('29 versioned catalogues, 13 bands, 311 verified assets, match ID and map checks passed.');
})().catch(error=>{console.error(error);process.exitCode=1;});
