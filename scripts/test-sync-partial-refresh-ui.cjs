// Synthetic browser regression: partial failure refreshes stored data without claiming success.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..'), web = path.join(root, 'web');
const {chromium} = require(path.join(root, 'tmp/browser/node_modules/playwright'));
const updateRequired = process.env.TEST_SYNC_UPDATE === '1';
(async () => {
  const browser = await chromium.launch({headless:true, executablePath:process.env.LOCALAPPDATA+'/ms-playwright/chromium-1217/chrome-win64/chrome.exe'});
  try {
    const page = await browser.newPage(), origin = 'http://partial-sync.test', errors = [];
    const start = Date.parse('2026-11-29T00:00:00Z');
    const account = {id:'account1',platform_id:'LOAD',puuid:'synthetic-player',game_name:'测试玩家',tag_line:'TEST'};
    let status = 'ready', saved = 0, polls = 0, profiles = 0, tickets = 0;
    page.on('pageerror', error => errors.push(error.message));
    await page.clock.install({time:new Date(start)});
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if(url.origin!==origin)return route.abort();
      if(url.pathname.startsWith('/api/')){
        const name=url.pathname;let data;
        if(name.endsWith('/auth/me'))data={user_id:'user1',username:'Fixture',csrf:'test'};
        else if(name.endsWith('/accounts'))data={items:[account]};
        else if(name.endsWith('/patches'))data={items:['16.23']};
        else if(name.endsWith('/matches'))data={items:[]};
        else if(name.endsWith('/profile')){profiles++;data={games:saved,wins:0};}
        else if(name.endsWith('/insights'))data={games:saved,companions:[],highlights:{},records:{longest:[],damage:[],taken:[]},heroes:[],unknown_team_games:0};
        else if(name.endsWith('/sync/tickets')){tickets++;data={sync_id:'job1',ticket:'synthetic-ticket',expires_in:60};}
        else if(name.endsWith('/sync/job1')){
          polls++;data={id:'job1',version:polls+2,state:status,message:status==='failed'?(updateRequired?'syncer_update_required':'invalid_data'):'',client_version:updateRequired?'0.10.2':'0.10.4',required_version:'0.10.4',account_id:account.id,identity:account,binding_status:'bound_here',
            started_at_ms:start,progress_at_ms:start,expires_at:new Date(start+4*60*60*1000).toISOString(),scanned:600,uploaded:saved,skipped:258,pages:3,
            work:{estimated_total:987,covered:600,page_total:200,page_done:200,estimate_kind:'source_boundary'}};
        }else return route.fulfill({status:404,json:{error:'fixture'}});
        return route.fulfill({json:data});
      }
      const file=path.resolve(web,url.pathname==='/'?'index.html':url.pathname.slice(1));
      if(!file.startsWith(web+path.sep)||!fs.existsSync(file))return route.fulfill({status:404,body:''});
      let body=fs.readFileSync(file);
      if(url.pathname==='/app.js'){
        const launch="window.location.assign('haidou://sync?ticket='+encodeURIComponent(ticket.ticket));";
        assert(body.toString().includes(launch));
        body=Buffer.from(body.toString().replace(launch,'window.__syntheticLaunch=true;'));
      }
      return route.fulfill({body,contentType:({'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.ttf':'font/ttf'})[path.extname(file)]||'application/octet-stream'});
    });
    await page.goto(origin+'/');
    await page.waitForFunction(()=>document.querySelector('.kpi-number')?.textContent==='0场');
    await page.locator('.topbar [data-action="sync"],#syncButton').first().click();
    await page.waitForFunction(()=>document.querySelector('#syncTitle')?.textContent==='正在同步战绩');
    const before=profiles;
    saved=342;status='failed';
    const receipt=page.waitForResponse(r=>r.url().endsWith('/sync/job1'));
    await page.clock.fastForward(3100);await (await receipt).finished();
    await page.waitForTimeout(150);
    assert(profiles>before,'a failed sync with saved records must refresh dashboard data');
    await page.waitForFunction(()=>document.querySelector('.kpi-number')?.textContent==='342场');
    const content=await page.locator('#syncContent').innerText();
    if(updateRequired){
      assert.equal(await page.locator('#syncTitle').innerText(),'请更新同步器');
      assert.match(content,/UPDATE REQUIRED/);
      assert.match(content,/当前版本：0.10.2 · 最低版本：0.10.4/);
      assert.match(content,/双击安装，会覆盖原来的同步器/);
      assert.doesNotMatch(content,/游戏数据未通过校验|等待读取|SYNC COMPLETE/);
      assert.equal(await page.locator('#syncDialog [role="progressbar"]').count(),0);
      assert.match(await page.locator('#syncDialog a').first().getAttribute('href'),/^\/downloads\/haidou-setup\.exe\?v=0\.10\.4$/);
    }else{
      assert.equal(await page.locator('#syncTitle').innerText(),'本次同步失败');
      assert.match(content,/本次同步未完成/);
      assert.match(content,/同步器版本已通过检查/);
      assert.doesNotMatch(content,/请更新 Windows|下载新版同步器/);
      assert.match(content,/已确认保存\s*342/);
      assert.match(content,/已存在 \/ 跳过\s*258/);
      assert.doesNotMatch(content,/SYNC COMPLETE|本次同步完成|100%/);
      assert(await page.locator('#syncDialog [role="progressbar"]').getAttribute('aria-valuenow')!=='100');
    }
    const ended=polls,loaded=profiles;
    await page.clock.fastForward(6000);await page.waitForTimeout(50);
    assert.equal(polls,ended,'failure must remain terminal');
    assert.equal(profiles,loaded,'terminal observation must not repeatedly reload data');
    assert.equal(tickets,1,'failure observation must not start another sync');
    assert.deepEqual(errors,[]);
    console.log(updateRequired?'PASS: outdated syncer shows installed/minimum version and in-place update instructions without false data failure or progress.':'PASS: failed sync refreshes saved data and retains failed status, partial counts and terminal polling.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
