const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const window={};vm.runInNewContext(fs.readFileSync('web/ui/mayhem-design.js','utf8'),{window});
const d=window.MayhemDesign;
const result=d.effect('即刻：获得1个【班比的熔渣】。任务：持有日炎圣盾和璀璨回响。奖励：伤害提高25%，持续4秒。<img src=x onerror=alert(1)>',['日炎圣盾','璀璨回响']);
assert.equal((result.match(/class="md-effect-label"/g)||[]).length,3);
assert(result.includes('md-number'));assert(result.includes('md-item'));assert(!result.includes('<img'));
assert(result.includes('&lt;img'));assert(d.effect('普通效果，没有任务。').includes('普通效果'));
assert.equal((d.effect('获得20护甲。\n\n额外护甲提升25%。').match(/<p>/g)||[]).length,2);
console.log('PASS safe labelled effect paragraphs, numeric and equipment emphasis, escaped markup');
