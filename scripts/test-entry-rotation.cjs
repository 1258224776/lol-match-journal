const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {plan}=require('../web/ui/entry-rotation.js'),pool=require('../web/ui/hero-rotation.json').heroes;
assert.equal(new Set(pool.map(h=>h.id)).size,pool.length);assert(pool.length>=170);
const selected=new Set(),cuts=new Set();
for(let day=0;day<365;day++){
 const start=Date.UTC(2026,0,1+day)-8*3600000,today=new Set();let now=start,slots=0;
 while(now<start+86400000){const p=plan(pool,now);assert.equal(p.heroes.length,4);assert.equal(new Set(p.heroes.map(h=>h.id)).size,4);assert.deepEqual(p,plan([...pool].reverse(),now));assert(p.nextAt>now);
  for(const h of p.heroes){assert(!today.has(h.id),'same-day groups should not repeat');today.add(h.id);selected.add(h.id);assert(fs.existsSync(path.join(__dirname,'../web',h.src)));}
  cuts.add(p.nextAt-start);now=p.nextAt;slots++;
 }assert.equal(slots,5);assert.equal(today.size,20);
}
assert.equal(selected.size,pool.length,'full pool must participate over time');assert(cuts.size>50,'rotation times should vary by day');
const midnight=Date.parse('2026-11-29T16:00:00Z');assert.equal(plan(pool,midnight-1).date,'2026-11-29');assert.equal(plan(pool,midnight).date,'2026-11-30');
assert.equal(plan([],midnight).heroes.length,0);assert.equal(plan([pool[0],pool[0]],midnight).heroes.length,1);
console.log('PASS: '+pool.length+' verified heroes; 365 days, five irregular groups/day, unique selections, full-pool coverage, stable refresh, Shanghai midnight and small-pool fallback.');
