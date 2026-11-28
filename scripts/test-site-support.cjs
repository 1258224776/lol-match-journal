const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('../tmp/browser/node_modules/playwright'),root=path.resolve(__dirname,'..'),base=process.env.SUPPORT_ORIGIN||'http://localhost:5181';
(async()=>{
 const b=await chromium.launch({headless:true,executablePath:'C:/Users/admin/AppData/Local/ms-playwright/chromium-1217/chrome-win64/chrome.exe'});
 try{
  const p=await b.newPage({viewport:{width:1440,height:1000}}),errors=[],posts=[];p.on('pageerror',e=>errors.push(e.message));
  let signed=true,admin=false,fail=true,reports=[],updates=0;
  const user=()=>({id:'test-owner',username:'fixture_owner',nickname:'反馈测试员',is_admin:admin});
  await p.route(base+'/**',async r=>{
   const u=new URL(r.request().url()),n=u.pathname;
   if(n.startsWith('/api/v2/')){
    if(!signed)return r.fulfill({status:401,json:{error:'login required'}});
    if(n.endsWith('/auth/me'))return r.fulfill({json:{user:user(),csrf:'test-csrf'}});
    if(n.endsWith('/accounts'))return r.fulfill({json:{items:[]}});
    if(n.endsWith('/feedback')){
     if(r.request().method()==='POST'){
      assert.equal(r.request().headers()['x-csrf-token'],'test-csrf');const v=r.request().postDataJSON();posts.push(v);
      if(fail)return r.fulfill({status:503,json:{error:'temporary unavailable'}});
      const report={...v,id:'abcd1234',nickname:'反馈测试员',status:'open',notification:'pending',created_at:new Date().toISOString()};reports=[report];return r.fulfill({status:201,json:{report}});
     }
     const filtered=reports.filter(f=>u.searchParams.get('status')==='all'||u.searchParams.get('status')===f.status);
     return r.fulfill({json:{items:filtered,total:filtered.length,page:1,page_size:20}});
    }
    if(n.includes('/admin/feedback/')){assert(admin);assert.equal(r.request().headers()['x-csrf-token'],'test-csrf');updates++;reports[0].status='resolved';return r.fulfill({json:{updated:true}})}
    if(n.endsWith('/admin/overview'))return r.fulfill({json:{users:1,pending:0,active_seven_days:1,matches:5,database_bytes:10,tables:[],actions:[],as_of:new Date().toISOString()}});
    if(n.endsWith('/admin/usage'))return r.fulfill({json:{items:[],total:0,page:1,page_size:25}});
    return r.fulfill({status:404,json:{error:'fixture'}});
   }
   if(process.env.SUPPORT_ORIGIN)return r.continue();
   const f=path.resolve(root,'web',n==='/'?'index.html':decodeURIComponent(n).slice(1));if(!f.startsWith(path.join(root,'web')+path.sep)||!fs.existsSync(f))return r.fulfill({status:404,body:''});
   return r.fulfill({body:fs.readFileSync(f),contentType:({'.js':'text/javascript','.css':'text/css','.html':'text/html','.json':'application/json','.svg':'image/svg+xml','.woff2':'font/woff2','.ttf':'font/ttf'})[path.extname(f)]||'application/octet-stream'});
  });
  await p.goto(base+'/#/about');await p.locator('.support-hero').waitFor();assert.equal(await p.locator('.support-project a').first().getAttribute('href'),'https://github.com/1258224776/lol-match-journal');
  fs.mkdirSync(path.join(root,'output/playwright'),{recursive:true});await p.screenshot({path:'output/playwright/support-about-desktop.png',fullPage:true});
  assert.equal(await p.locator('.topbar #navToggle,.preview-strip,#connectionLabel').count(),0);
  await p.locator('.support-footer-links [data-view=feedback]').click();await p.locator('[data-feedback-open]').waitFor();
  assert.equal(await p.locator('#contentFeedbackForm').isVisible(),false);
  const left=await p.locator('.feedback-routing a.btn').boundingBox(),right=await p.locator('[data-feedback-open]').boundingBox();assert.equal(left.width,right.width);assert.equal(left.height,right.height);assert.equal(left.y,right.y,'feedback entry buttons should align');
  assert.equal(await p.locator('.feedback-email').getAttribute('href'),'mailto:1258224776@qq.com');assert.match(await p.locator('.feedback-story').innerText(),/最初.*战绩册/);
  await p.screenshot({path:'output/playwright/support-feedback-landing-desktop.png',fullPage:true});
  await p.locator('[data-feedback-open]').click();await p.locator('#contentFeedbackForm').waitFor();assert(await p.locator('#feedbackDialog').evaluate(e=>e.matches(':modal')));assert(p.url().endsWith('#/feedback'));
  assert.match(await p.locator('.feedback-routing a').first().getAttribute('href'),/issues\/new\?template=bug_report.yml/);
  await p.selectOption('[name=kind]','suggestion');await p.selectOption('[name=category]','other');await p.locator('[name=title]').fill('希望可以收藏常用装备');await p.locator('[name=body]').fill('希望在装备图鉴增加收藏按钮，这样经常查看的装备更容易找到。');await p.locator('[name=location]').fill('#/library?tab=items');
  await p.locator('#contentFeedbackForm [type=submit]').click();await p.waitForFunction(()=>document.querySelector('.feedback-result').textContent.includes('稍后'));fail=false;
  await p.locator('#contentFeedbackForm [type=submit]').click();await p.waitForFunction(()=>document.querySelector('.feedback-result').textContent.includes('已保存'));assert.equal(posts[0].request_id,posts[1].request_id);assert.equal(posts[1].kind,'suggestion');await p.locator('[data-feedback-panel=history]').click();await p.locator('.feedback-record').waitFor();assert.match(await p.locator('.feedback-record').innerText(),/优化建议/);
  await p.screenshot({path:'output/playwright/support-feedback-desktop.png',fullPage:true});
  await p.locator('[data-feedback-panel=write]').click();await p.locator('[name=title]').fill('保留草稿内容');await p.keyboard.press('Escape');assert.equal(await p.locator('#feedbackDialog').isVisible(),false);assert(await p.locator('[data-feedback-open]').evaluate(e=>document.activeElement===e));await p.locator('[data-feedback-open]').click();assert.equal(await p.locator('[name=title]').inputValue(),'保留草稿内容');
  await p.setViewportSize({width:390,height:844});assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await p.screenshot({path:'output/playwright/support-feedback-mobile.png',fullPage:true});await p.locator('[data-feedback-close]').click();await p.screenshot({path:'output/playwright/support-feedback-landing-mobile.png',fullPage:true});
  admin=true;await p.goto(base+'/#/admin');await p.reload();await p.locator('[data-admin-tab=feedback]').click();await p.locator('[data-report-action=resolve]').click();await p.waitForFunction(()=>document.querySelector('.feedback-empty')?.textContent.includes('暂时没有'));assert.equal(updates,1);await p.locator('[data-report-status=resolved]').click();await p.locator('[data-report-action=reopen]').waitFor();
  signed=false;await p.goto(base+'/#/feedback');await p.reload();await p.locator('[data-feedback-open]').click();await p.locator('.feedback-login').waitFor();assert.equal(await p.locator('#contentFeedbackForm').count(),0);assert.equal(await p.locator('.feedback-record').count(),0);await p.keyboard.press('Escape');
  await p.goto(base+'/#/about');await p.locator('.support-hero').waitFor();assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await p.screenshot({path:'output/playwright/support-about-mobile.png',fullPage:true});assert.deepEqual(errors,[]);
  console.log('PASS: public intro, correct GitHub links, suggestions, same-key retry, receipts, admin processing, guest isolation, mobile width and no browser errors');
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
