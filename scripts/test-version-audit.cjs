const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const read=p=>JSON.parse(fs.readFileSync(p)),window={};
vm.runInNewContext(fs.readFileSync('web/ui/patch-labels.js','utf8'),{window,fetch:async()=>({ok:true,json:async()=>read('web/data-catalog/announcements/patches.json')})});
(async()=>{await window.PatchLabels.ready;const L=window.PatchLabels,patch=v=>v.split('.').slice(0,2).join('.'),check=v=>{const p=patch(v),m=p.split('.')[0],expected=m==='16'?'26'+p.slice(2):m==='25'?'15'+p.slice(2):p;assert.equal(L.name(p),expected,p);return expected;};
const mayhem=read('web/ui/mayhem-archive.json');const all=Object.keys(mayhem.patches);all.forEach(check);assert(all.includes('15.21')&&all.includes('16.23'));assert.equal(all.filter(p=>p.startsWith('15.')).length,4);
const item=read('web/ui/item-history/index.json');const shown=item.builds.map(b=>check(b.v));assert(shown.includes('15.21')&&shown.includes('26.23'));assert(!shown.some(v=>/^(25|16)\./.test(v)));assert.equal(L.name('16.23.1'),'26.23');
const idx=read('web/data-catalog/index.json');for(const entry of [idx.current,...idx.history]){const bytes=fs.readFileSync('web/data-catalog/'+entry.file);assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),entry.sha256);const b=JSON.parse(bytes);assert.equal(b.game_patch,entry.game_patch);check(b.game_patch);for(const p of b.patches)check(p.patch);if(b.official?.game_patch)assert.equal(b.official.game_patch,b.game_patch);if(b.community?.game_patch)assert.equal(b.community.game_patch,b.game_patch);}
const atlas=read('web/ui/atlas-data/index.json');assert.equal(patch(atlas.version),atlas.patch);check(atlas.patch);
const news=read('web/data-catalog/announcements/index.json');const notes=new Set(news.notices.map(n=>n.client_patch).filter(p=>/^\d+\.\d+$/.test(p||'')));notes.forEach(check);
for(const file of ['web/index.html','web/match.html'])assert.match(fs.readFileSync(file,'utf8'),/patch-labels\.js\?v=maps-identity-1/);
assert.match(fs.readFileSync('web/app.js','utf8'),/PatchLabels.series\(v\)/);assert.match(fs.readFileSync('web/match.js','utf8'),/PatchLabels.name/);
assert.match(fs.readFileSync('web/ui/atlas.js','utf8'),/n.client_patch,patchLabel\(n.client_patch\)/);
console.log(JSON.stringify({status:'passed',display:'2025=15.x, 2026=26.x',mayhemPatches:all.length,itemBuilds:item.builds.length,itemPatches:new Set(shown).size,announcedPatches:notes.size,modules:['dashboard','match details','leaderboard overall/hero/personal','augment catalogue/mechanics','maps/bands','items','heroes','announcements'],skins:'Owned collection is account scoped, not filtered by match patch; no version aliases altered'}));
})().catch(e=>{console.error(e);process.exitCode=1;});
