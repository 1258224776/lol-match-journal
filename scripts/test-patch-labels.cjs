const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const code=fs.readFileSync('web/ui/patch-labels.js','utf8');
(async()=>{
 for(const offline of [false,true]){
  const window={};vm.runInNewContext(code,{window,fetch:async()=>{if(offline)throw Error('offline');return {ok:true,json:async()=>({'15.1':'15.1','15.10':'25.10','15.21':'15.21','16.23':'26.23','14.24':'14.24'})};}});
  const p=window.PatchLabels;await p.ready;
  assert.equal(p.major('15'),'15');assert.equal(p.major('16'),'26');
  for(const v of ['15.1','15.10','15.21','16.4','16.23'])assert.equal(p.name(v),(v.startsWith('15.')?'15':'26')+'.'+v.split('.')[1]);
  assert.equal(p.name('25.21'),'15.21');assert.equal(p.name('26.23'),'26.23');assert.equal(p.name('14.24'),'14.24');
  assert.equal(p.series('15'),'2025 · 15 系列');assert.equal(p.series('16'),'2026 · 26 系列');
  assert.equal(p.name('all'),'全部版本');assert.equal(p.name('16.*'),'26 系列');
 }
 console.log('PASS consistent release labels, client aliases and offline fallback');
})().catch(e=>{console.error(e);process.exitCode=1;});
