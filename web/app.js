/* Production browser client. All account and match data comes from same-origin v2 APIs. */
(() => {
  'use strict';
  const $ = s => document.querySelector(s);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt = (v, digits = 1) => v === null || v === undefined || !Number.isFinite(Number(v)) ? '—' : Number(v).toLocaleString('zh-CN', {maximumFractionDigits:digits});
  const date = (v, full = false) => !v || Number.isNaN(Date.parse(v)) ? '—' : new Date(v).toLocaleString('zh-CN', full ? {year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'} : {month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
  const short = v => String(v || '').length > 16 ? String(v).slice(0,8)+'…'+String(v).slice(-6) : String(v || '—');
  const patchName = PatchLabels.name;
  const patchOrder=(a,b)=>{const x=a.split('.').map(Number),y=b.split('.').map(Number);return y[0]-x[0]||y[1]-x[1];};
  const numericPatches=()=>state.patches.filter(v=>/^\d+\.\d+$/.test(v)).sort(patchOrder);
  const majorOf=v=>v==='all'||v==='unknown'?v:v.split('.')[0];
  PatchLabels.ready.then(()=>{if(state.auth!=='checking')render();});
  function renderVersions(){
    const major=majorOf(state.version),majors=[...new Set(numericPatches().map(majorOf))];
    const option=(value,label,selected)=>'<option value="'+esc(value)+'"'+(selected?' selected':'')+'>'+esc(label)+'</option>';
    $('#majorVersionSelect').innerHTML=option('all','全部大版本',major==='all')+majors.map(v=>option(v,PatchLabels.series(v),major===v)).join('')+(state.patches.includes('unknown')?option('unknown','版本未知',major==='unknown'):'');
    const patches=numericPatches().filter(v=>major==='all'||majorOf(v)===major),whole=major==='all'?'all':major==='unknown'?'unknown':major+'.*';
    $('#versionSelect').innerHTML=option(whole,major==='all'?'全部小版本':patchName(whole),state.version===whole)+patches.map(v=>option(v,patchName(v),state.version===v)).join('');
    $('#majorVersionSelect').disabled=state.loading;
    $('#versionSelect').disabled=state.loading||major==='unknown';
  }
  const icon = window.SiteIcons.icon;
  const state = {view:'dashboard', auth:'checking', user:null, csrf:'', accounts:[], account:'', version:'all', patches:[], matches:[], profile:null, insights:null, insightError:'', cursor:'', loading:false, moreBusy:false, allLoading:false, moreError:'', history:'all', error:'', profileError:'', matchError:'', authBusy:false, sync:null, syncError:'', syncCreating:false};
  const expandedMatches=new Set();
  const historyScroll=new Map();
  let historyLoadRun=0;
  const historyScope=()=>JSON.stringify([state.account,state.version,state.history]);
  function rememberHistoryScroll(){const el=$('#matchList');if(el)historyScroll.set(el.dataset.scrollScope,el.scrollTop);}
  let restoreSnapshot=null;
  function saveNavigation(){if(!state.user?.id)return;if(state.view==='champions'){try{sessionStorage.setItem('haidou.champion-navigation.'+state.user.id,JSON.stringify({at:Date.now(),account:state.account,version:state.version,tab:state.tab}));}catch{}return;}if(state.view!=='dashboard')return;try{sessionStorage.setItem('haidou.navigation.'+state.user.id,JSON.stringify({at:Date.now(),account:state.account,version:state.version,history:state.history,count:state.matches.length,scroll:scrollY,listScroll:$('#matchList')?.scrollTop||historyScroll.get(historyScope())||0,insightTab:InsightsUI.getTab(),expanded:[...expandedMatches]}));}catch{}}
  function readNavigation(){try{const x=JSON.parse(sessionStorage.getItem('haidou.navigation.'+state.user.id)||'null');return x&&Date.now()-x.at<3600000&&typeof x.account==='string'&&typeof x.version==='string'?x:null;}catch{return null;}}
  function restoreChampionScope(){if(state.view!=='champions')return;try{const key='haidou.champion-navigation.'+state.user.id,x=JSON.parse(sessionStorage.getItem(key)||'null');sessionStorage.removeItem(key);if(x&&Date.now()-x.at<3600000&&x.tab===state.tab&&typeof x.account==='string'&&typeof x.version==='string'){state.account=x.account;state.version=x.version;}}catch{}}
  async function restoreHistory(){const x=restoreSnapshot;restoreSnapshot=null;if(!x||state.account!==x.account||state.version!==x.version)return;const scope=epoch;const count=Math.min(1000,Math.max(20,Number(x.count)||20));while(state.cursor&&state.matches.length<count){const before=state.matches.length;await loadMore();if(epoch!==scope||before===state.matches.length)return;}if(epoch!==scope)return;requestAnimationFrame(()=>{const el=$('#matchList');historyScroll.set(historyScope(),Math.max(0,Number(x.listScroll)||0));routeScroll.set('dashboard/',Math.max(0,Number(x.scroll)||0));if(el)el.scrollTop=historyScroll.get(historyScope());if(state.view==='dashboard')window.scrollTo(0,Math.max(0,Number(x.scroll)||0));});}
  const matchBrief=MatchBriefUI.create({
    // GET still sends same-origin session credentials; handle 401 only for the current brief scope.
    request:id=>api('matches/'+encodeURIComponent(id),{auth:false}),onUnauthorized:()=>expireSession()
  });
  function syncBriefScope(){if(matchBrief.setScope(state.auth==='signed-in'?state.user?.id:null,account()))expandedMatches.clear();}
  function mountBriefs(){matchBrief.mount($('#viewContent'),state.matches);}
  const brief=m=>matchBrief.content(m);
  if(location.hash.startsWith('#invite=')) {
    history.replaceState(null, '', location.pathname + location.search);
  }
  let epoch = 0, detailEpoch = 0, syncTimer = 0, syncEpoch = 0, syncStart = 0, syncDeadline = 0, syncFresh = false, confirmBusy = false;
  let accountSessionVersion=0,companionUpdateBusy=false,honorRun=0;
  let syncRequest={mode:'incremental',accountID:''},fullConfirmBusy=false;
  let launchTicket = null, launchExpiryTimer = 0;
  const account = () => state.accounts.find(a => a.id === state.account);
  const accountName = a => a?.game_name ? a.game_name + (a.tag_line ? '#'+a.tag_line : '') : a ? '游戏账号 '+short(a.puuid) : '未绑定游戏账号';
  const storedSync = () => { try { return sessionStorage.getItem('haidou.sync_id') || ''; } catch { return ''; } };
  const saveSync = id => { try { if(id){sessionStorage.setItem('haidou.sync_id',id);sessionStorage.setItem('haidou.sync_request',JSON.stringify({id,userID:state.user?.id,...syncRequest}));}else{sessionStorage.removeItem('haidou.sync_id');sessionStorage.removeItem('haidou.sync_request');} } catch { /* Recovery is optional when storage is blocked. */ } };
  function restoreSyncRequest(id){try{const saved=JSON.parse(sessionStorage.getItem('haidou.sync_request')||'null');if(saved?.id===id&&saved.userID===state.user?.id&&saved.mode==='full'&&typeof saved.accountID==='string'&&saved.accountID)syncRequest={mode:'full',accountID:saved.accountID};else syncRequest={mode:'incremental',accountID:state.account};}catch{syncRequest={mode:'incremental',accountID:state.account};}}
  class APIError extends Error { constructor(message, status, code) { super(message); this.status = status; this.code = code; } }
  const statusMessages = {400:'请求信息不符合要求，请检查输入后重试。',401:'登录已失效，请重新登录。',403:'请求校验未通过，请刷新页面后重试。',404:'记录不存在、已过期或不属于当前账号。',409:'身份或数据状态冲突，请刷新后核对账号。',410:'本次请求已过期，请重新发起。',413:'提交内容过大，请缩小范围。',429:'请求较频繁，请稍后再试。',503:'服务暂时不可用，请稍后重试。'};
  async function api(path, {method='GET', body, auth=true} = {}) {
    const requestSessionVersion=accountSessionVersion;
    const controller = new AbortController(), timeout = setTimeout(() => controller.abort(), 20000);
    try {
      const headers = {Accept:'application/json'};
      if(body !== undefined) headers['Content-Type'] = 'application/json';
      if(method !== 'GET' && auth) headers['X-CSRF-Token'] = state.csrf;
      const pre=(method==='GET'&&path==='auth/me'&&window.__haidouBoot?.takeMe)?window.__haidouBoot.takeMe():null;
      const response = pre ? await pre : await fetch('/api/v2/'+path, {method, headers, credentials:'same-origin', cache:'no-store', body:body === undefined ? undefined : JSON.stringify(body), signal:controller.signal});
      const data = await response.json().catch(() => null);
      if(!response.ok) {
        if(response.status===428&&data?.user&&requestSessionVersion===accountSessionVersion){state.user=data.user;state.accounts=[];state.matches=[];state.profile=null;stopPolling();render();}
        if(response.status === 401 && auth && state.auth === 'signed-in' && requestSessionVersion===accountSessionVersion) expireSession();
        throw new APIError(statusMessages[response.status] || '请求未完成，请稍后重试。', response.status, data?.error);
      }
      if(data === null) throw new APIError('服务返回了无法读取的数据，请稍后重试。', 502);
      return data;
    } catch(error) {
      if(error instanceof APIError) throw error;
      throw new APIError(location.hostname === '127.0.0.1' ? '测试连接已断开，请双击桌面“打开海斗测试站”后刷新。' : error.name === 'AbortError' ? '请求超时，请检查网络后重试。' : '网络连接失败，请检查网络后重试。', 0);
    } finally { clearTimeout(timeout); }
  }
  function expireSession() {
    accountTools.reset();authAssist.reset();publicRegistration.reset();onboarding.reset();adminConsole.invalidate();memberCenter.invalidate();memberRanks.invalidate();siteSupport.invalidate();siteSupport.closeQuick?.();
    state.insights=null;
    stopHistoryLoading();stopPolling(); epoch++; detailEpoch++; state.csrf=''; state.user=null; state.auth='guest'; state.accounts=[]; state.account=''; state.matches=[]; state.profile=null; state.sync=null;state.patches=[];state.version='all';state.cursor='';state.error='';state.profileError='';state.matchError='';state.loading=false;
    $('#syncModeDialog')?.close('cancel'); $('#syncDialog').close(); $('#detailDialog').close(); render(); toast('登录已失效，请重新登录。',{kind:'error'});
  }
  function toast(message,options) { return ArcadeUI.toast(message,options); }
  function imageFailure(event) { if(event.target instanceof HTMLImageElement && event.target.classList.contains('data-image')) event.target.remove(); }
  document.addEventListener('error', imageFailure, true);
  const champion=(id,patch)=>GameUI.asset('champion',id,patch);
  const portrait=(id,patch,extra='')=>GameUI.tile('champion',id,patch,{className:extra});
  const items=(values,patch)=>GameUI.itemRow(values,patch);
  const augments=(values,patch)=>GameUI.augmentRow(values,patch);
  let profileChart=null;
  const resizeProfile=()=>profileChart?.resize();
  window.addEventListener('resize',resizeProfile);
  function radarPanel(p){
    const radar=p?.radar, dimensions=Array.isArray(radar?.dimensions)?radar.dimensions:[];
    const axes=[['damage','输出'],['taken','承伤'],['participation','参团'],['gold','经济'],['healing_shielding','治疗护盾'],['control','控制']];
    const valid=dimensions.some(d=>typeof d.score==='number');
    return `<section class="panel radar-panel v4-radar"><div class="panel-head"><h2><span class="section-no">01 /</span> 六维表现</h2><span class="tag tag-lime">同局表现分位</span></div><div id="profileRadar" class="profile-radar" role="img" aria-label="六项同局表现分位图">${valid?'':'<div class="radar-empty"><span>⬡</span><strong>等待完整结算</strong><p>十人对应指标齐全后，才计入这一维度。</p></div>'}</div><div class="radar-score-grid">${axes.map(([key,label])=>{const d=dimensions.find(x=>x.key===key);return `<div><span>${esc(d?.label||label)}</span><strong class="num">${fmt(d?.score,1)}<small> / 100</small></strong><small>${fmt(d?.samples,0)} 场有效 · 均值 ${fmt(d?.raw_mean,1)} ${esc(d?.raw_unit||'')}</small></div>`;}).join('')}</div><details class="radar-method"><summary>这张图如何计算？</summary><p>每项取你在同局十人中的百分位，再对有效场次求平均。</p></details></section>`;
  }
  function drawRadar(){
    profileChart?.dispose();profileChart=null;
    const el=$('#profileRadar'),radar=state.profile?.radar;if(!el||!Array.isArray(radar?.dimensions))return;
    if(!window.echarts){if(!el.dataset.chartLoading){el.dataset.chartLoading='true';window.PagePerformance?.charts().then(()=>{if(el.isConnected)drawRadar();}).catch(()=>{if(el.isConnected){el.innerHTML='<button class="text-link" type="button">重新加载六维图 →</button>';el.firstElementChild.onclick=()=>{delete el.dataset.chartLoading;drawRadar();};}});}return;}
    const axes=[['damage','输出'],['taken','承伤'],['participation','参团'],['gold','经济'],['healing_shielding','治疗护盾'],['control','控制']];
    const dimensions=axes.map(([key,label])=>radar.dimensions.find(d=>d.key===key)||{key,label,score:null,samples:0});
    if(dimensions.some(d=>typeof d.score!=='number')){el.innerHTML='<div class="radar-empty"><span>⬡</span><strong>部分维度待补齐</strong><p>可先查看下方各项均分。</p></div>';return;}
    profileChart=echarts.init(el);profileChart.setOption({animation:false,textStyle:{fontFamily:'Microsoft YaHei'},radar:{radius:'64%',center:['50%','51%'],indicator:dimensions.map(d=>({name:d.label,max:100})),axisName:{color:'#111',fontSize:11,fontWeight:700},splitNumber:4,splitArea:{areaStyle:{color:['#fff','#f3f3eb']}},splitLine:{lineStyle:{color:'#aaa99e'}},axisLine:{lineStyle:{color:'#bbb'}},axisNameGap:10},series:[{type:'radar',symbol:'rect',symbolSize:6,lineStyle:{color:'#111',width:2},itemStyle:{color:'#111'},areaStyle:{color:'#00c2ff',opacity:.65},data:[{value:dimensions.map(d=>d.score),name:'同局表现分位'}]}]});
  }
  const infoBox = (title, message, action='refresh') => `<div class="empty-state"><span class="empty-symbol" aria-hidden="true">${icon('hex',38)}</span><h3>${esc(title)}</h3><p>${esc(message)}</p>${action ? `<button class="btn btn-lime" data-action="${action}">${action==='login'?'账号登录':action==='sync'?'同步我的战绩':'重试读取'} ${icon('arrow',15)}</button>` : ''}</div>`;
  const headings = {
    about:['ABOUT HEXTECH DATA','系统介绍','为一起开黑的朋友，留下一本战绩册。'],
    feedback:['MAKE IT BETTER','问题反馈','程序问题去 GitHub，纠错与建议在这里。'],
    admin:['OWNER CONTROL','站长后台','管理账号、查看使用情况与数据库概况。'],
    champions:['CHAMPION RECORDS','我的英雄战绩','一位英雄，一本自己的战绩簿。'],
    dashboard:['PLAYER DASHBOARD','个人看板','把每一场海斗，变成下一场的底气。'],
    leaderboard:['AUGMENT LAB','海克斯胜率榜','按英雄与版本比较强化胜率。'],
    guides:['ARAM MAYHEM','海斗资料库','海克斯强化、活动阶段与地图规则。'],
    library:['GAME LIBRARY','游戏资料库','按分路选英雄，按版本查装备。'],
    skins:['COLLECTION','我的皮肤','当前游戏账号的皮肤与炫彩藏品。'],
    settings:['PLAYER CENTER','个人中心','你的名片、游戏账号与安全设置。'],
    rankings:['LEADERBOARDS','排行榜','按绑定的游戏账号，比较每一局打出的成绩。']
  };
  const tabsByView={guides:['catalog','rules','notes'],library:['heroes','items','notices'],leaderboard:['overall','hero','personal']};
  const routeScroll=new Map();
  let lastRouteHash=location.hash;
  const routeKey=()=>state.view+'/'+(state.tab||'');
  const routeTab=(view,tab)=>view==='champions'?(/^(0|[1-9]\d{0,5}|1000000)$/.test(tab||'')?tab:'0'):view==='settings'?(['profile','games','security'].includes(tab)?tab:''):tabsByView[view]?.includes(tab)?tab:'';
  function restoreRouteScroll(){const key=routeKey();requestAnimationFrame(()=>{if(routeKey()===key)window.scrollTo(0,routeScroll.get(key)||0);});}
  function readRoute(){
    const [view,tab]=location.hash.replace(/^#\/?/,'').split('?')[0].split('/');
    const dest=Object.hasOwn(headings,view)?view:'dashboard';
    return {view:dest,tab:routeTab(dest,tab)};
  }
  function navigate(view,tab=''){
    if(!Object.hasOwn(headings,view))return;
    if(view==='feedback'&&state.view!=='feedback')siteSupport.capture(location.hash);
    routeScroll.set(routeKey(),scrollY);rememberHistoryScroll();
    state.view=view;state.tab=routeTab(view,tab);
    const hash='#/'+view+(state.tab?'/'+state.tab:'');
    if(location.hash!==hash)history.pushState(null,'',hash);
    lastRouteHash=location.hash;
    navigation.closeMenu();
    render();restoreRouteScroll();
  }
  Object.assign(state,readRoute());
  function routeChanged(){if(location.hash===lastRouteHash)return;lastRouteHash=location.hash;const next=readRoute();routeScroll.set(routeKey(),scrollY);rememberHistoryScroll();Object.assign(state,next);render();restoreRouteScroll();}
  window.addEventListener('popstate',routeChanged);
  window.addEventListener('hashchange',routeChanged);
  const navigation=SiteNavigation.create();
  const accountMenu=AccountMenu.create({button:$('#sessionButton'),onAction(action,button){if(action==='logout')logout(button);else if(action==='admin'){if(state.user?.is_admin&&!state.user?.setup_required)navigate('admin');}else{navigate('settings',action);memberCenter.selectTab(action);}}});
  let mountedPublicScope='', publicTab='';
  function render() {
    ArcadeUI.session(state.auth==='signed-in'?state.user:null,!state.loading&&!state.user?.setup_required);
    queueMicrotask(()=>EntryComic.mount($('#viewContent .entry-screen'),{profile:state.profile}));
    if(!['about','feedback','admin'].includes(state.view)||state.user?.setup_required)siteSupport.invalidate();
    if(state.view!=='settings'||state.user?.setup_required)memberCenter.invalidate();
    if(state.view!=='rankings'||state.user?.setup_required)memberRanks.invalidate();
    if(state.view!=='admin'||state.auth!=='signed-in'||state.user?.setup_required||!state.user?.is_admin)adminConsole.invalidate();
    document.querySelectorAll('[data-admin-entry]').forEach(el=>el.hidden=state.auth!=='signed-in'||!state.user?.is_admin||state.user?.setup_required);
    document.body.classList.toggle('setup-required',!!state.user?.setup_required);
    document.querySelectorAll('.sync-button').forEach(e=>e.disabled=!!state.user?.setup_required);
    document.body.classList.toggle('entry-scene',state.view==='dashboard'&&!state.user?.setup_required&&(state.auth==='guest'||(state.auth==='signed-in'&&!state.accounts.length&&!state.loading&&!state.error)));
    document.body.classList.toggle('item-workspace',state.view==='library'&&state.tab==='items');
    document.body.classList.toggle('augment-workspace',state.view==='guides'&&(!state.tab||state.tab==='catalog'));
    document.body.classList.toggle('mayhem-workspace',state.view==='guides'&&['','catalog','rules'].includes(state.tab));
    syncBriefScope();
    rememberHistoryScroll();
    profileChart?.dispose();profileChart=null;GameUI.hideTooltip();
    const h=headings[state.view],publicView=Object.hasOwn(tabsByView,state.view), wardrobe=state.view==='skins',championView=state.view==='champions';
    const membersView=state.view==='rankings',personalCenter=state.view==='settings';
    navigation.updateRoute(state.view,state.tab||tabsByView[state.view]?.[0]||'',h[1]);
    $('#pageHeading').innerHTML=`<div><div class="eyebrow">${h[0]} / ${membersView?'GAME ACCOUNTS':personalCenter?'MY ACCOUNT':state.view==='admin'?'SITE MANAGEMENT':publicView?'GAME REFERENCE':wardrobe?'ACCOUNT COLLECTION':esc(patchName(state.version))}</div><h1>${h[1]}<span>↗</span></h1><p class="heading-note">${h[2]}</p></div><div class="heading-right"><span class="tag">${membersView?'游戏账号 / 海斗':publicView?'GAME DATA / 游戏资料':'PRIVATE / 个人资料'}</span><span>${membersView?'按绑定游戏账号统计':personalCenter?'名片与账号管理':publicView?'按版本查阅':state.auth==='signed-in'?'仅展示你绑定账号的数据':'好友专用 · 按需同步'}</span></div>`;
    accountMenu.update(state.auth==='signed-in'?state.user:null);
    document.querySelectorAll('.password-shortcut').forEach(el=>el.hidden=state.auth!=='signed-in');
    $('#filterBar').hidden=(publicView&&publicTab!=='personal')||state.auth!=='signed-in'||!state.accounts.length;
    $('#filterBar').classList.toggle('collection-filter',wardrobe);
    $('#accountSelect').innerHTML=state.accounts.map(a=>`<option value="${esc(a.id)}"${a.id===state.account?' selected':''}>${esc(accountName(a))} · ${esc(a.platform_id)}</option>`).join('');
    renderVersions();
    $('#viewContent').setAttribute('aria-busy',String(state.loading||state.auth==='checking'));
    if(state.auth==='signed-in'&&state.user?.setup_required){mountedPublicScope='';InsightsUI.invalidate();PublicDataViews.invalidate();ChampionHistory.invalidate();$('#filterBar').hidden=true;$('#pageHeading').innerHTML='<div><div class="eyebrow">FIRST LOGIN / ACCOUNT SETUP</div><h1>启用你的账号<span>↗</span></h1></div>';$('#viewContent').innerHTML=onboarding.screen(state.user);$('#viewContent').setAttribute('aria-busy','false');return;}
    if(state.view==='about'||state.view==='feedback'){
      mountedPublicScope='';InsightsUI.invalidate();PublicDataViews.invalidate();ChampionHistory.invalidate();$('#filterBar').hidden=true;
      $('#pageHeading .eyebrow').textContent=state.view==='about'?'ABOUT HEXTECH DATA / FRIENDS ONLY':'MAKE IT BETTER / REPORT CENTER';
      $('#pageHeading .heading-right').innerHTML='<span class="tag">'+(state.view==='about'?'PLAY. SYNC. REPEAT.':'一起把它变好')+'</span>';
      const scope=state.view+':'+state.auth+':'+(state.user?.id||'');
      if(!$('#siteSupport')||$('#siteSupport').dataset.scope!==scope){$('#viewContent').innerHTML=siteSupport.shell();const el=$('#siteSupport');el.dataset.scope=scope;siteSupport.mount(el,state.view);}
      $('#viewContent').setAttribute('aria-busy','false');return;
    }
    if(state.view==='admin'){
      mountedPublicScope='';InsightsUI.invalidate();PublicDataViews.invalidate();ChampionHistory.invalidate();$('#filterBar').hidden=true;
      $('#pageHeading .heading-right').innerHTML='<span class="tag">OWNER / 站长专用</span>';
      if(state.auth==='checking')$('#viewContent').innerHTML='<div class="panel loading-state">正在检查登录状态…</div>';
      else if(state.auth!=='signed-in')$('#viewContent').innerHTML=infoBox('登录站长账号','站长后台需要管理员权限。','login');
      else if(!state.user?.is_admin)$('#viewContent').innerHTML=infoBox('仅站长可进入','请使用个人看板查看你的战绩。','');
      else if(!$('#adminConsole')){$('#viewContent').innerHTML=adminConsole.shell();adminConsole.mount($('#adminConsole'));}
      return;
    }
    if(state.view==='settings'||state.view==='rankings'){
      mountedPublicScope='';InsightsUI.invalidate();PublicDataViews.invalidate();ChampionHistory.invalidate();$('#filterBar').hidden=true;
      const isRank=state.view==='rankings',module=isRank?memberRanks:memberCenter,id=isRank?'memberRanks':'memberCenter';
      $('#pageHeading .heading-right').innerHTML=isRank?'<span class="tag">游戏账号 / 海斗</span>':'<span class="tag">MY ACCOUNT / 我的账号</span>';
      if(state.auth==='checking')$('#viewContent').innerHTML='<div class="panel loading-state">正在检查登录状态…</div>';
      else if(!$('#'+id)||$('#'+id).dataset.user!==(state.user?.id||'')||(!isRank&&$('#'+id).dataset.tab!==(state.tab||''))){
        $('#viewContent').innerHTML=module.shell();const el=$('#'+id);el.dataset.user=state.user?.id||'';el.dataset.tab=state.tab||'';module.mount(el,isRank?undefined:state.tab);
      }
      if(!isRank)memberCenter.refreshGames();
      $('#viewContent').setAttribute('aria-busy','false');return;
    }
    const scope=championView?JSON.stringify([state.view,state.tab,state.user?.id,state.auth,state.account,state.version,epoch,state.loading,state.profileError,state.error]):publicView||wardrobe?JSON.stringify([state.view,state.tab,location.hash.split('?')[1]||'',state.user?.id||'',wardrobe?state.auth:'',state.account,state.version,state.patches]):'';
    if(!scope||scope!==mountedPublicScope){
      mountedPublicScope=scope;publicTab='';
      InsightsUI.invalidate();PublicDataViews.invalidate();ChampionHistory.invalidate();
      $('#viewContent').innerHTML=state.view==='dashboard'?dashboard():state.view==='settings'?settings():championView?championPage():wardrobe?'<section id="wardrobePanel"></section>':PublicDataViews.shell();
      if(championView&&$('#championHistoryPanel'))ChampionHistory.mount($('#championHistoryPanel'),{api,profile:state.profile,account:account(),patch:state.version,championId:Number(state.tab)||0,onUnauthorized:()=>expireSession()});
      if(wardrobe)Wardrobe.mount($('#wardrobePanel'),{account:state.account,accountName:accountName(state.accounts.find(a=>a.id===state.account)),user:state.user,auth:state.auth,api});
      if(publicView)PublicDataViews.mount({section:state.view,tab:state.tab,api,account:state.account,patch:state.version,patches:state.patches,navigate,onTab(tab){publicTab=tab;$('#filterBar').hidden=tab!=='personal'||state.auth!=='signed-in'||!state.accounts.length;}});
    }
    setCompanionBusy(companionUpdateBusy);ComicUI.frame($('#viewContent'));const list=$('#matchList');if(list)list.scrollTop=historyScroll.get(historyScope())||0;if(state.view==='dashboard')drawRadar();mountBriefs();
  }
  function guestPanel() { return EntryComic.screen(); }
  function dashboard() {
    if(state.auth==='checking') return '<div class="panel loading-state"><span class="loader"></span> 正在检查登录状态…</div>';
    if(state.auth==='error') return `<section class="panel">${infoBox('暂时无法连接服务',state.error,'reconnect')}</section>`;
    if(state.auth!=='signed-in') return guestPanel();
    if(state.error) return `<section class="panel">${infoBox('暂时无法读取游戏账号',state.error)}</section>`;
    if(state.loading && !state.account) return '<div class="panel loading-state"><span class="loader"></span> 正在读取游戏账号…</div>';
    if(!state.accounts.length) return EntryComic.screen(true);
    const p=state.profile,a=account(),games=p?.games,wins=p?.wins,rate=games>0?(wins/games*100):null;
    const favorite=p?.favorite_champion,hero=favorite?champion(favorite.champion_id,state.version):null;
    const heroArt=hero?.splash?`<img src="${esc(GameUI.local(hero.splash))}" alt="${esc(hero.name)}原画" class="profile-art">`:'';
    return `<div class="dashboard-grid v4-dashboard"><section class="panel overview-panel" aria-label="个人数据概览"><div class="profile-cover favorite-cover">${heroArt}<div class="favorite-cover-content">${favorite?portrait(favorite.champion_id,state.version,'asset-portrait-large'):`<span class="profile-avatar generic-avatar">${icon('user',34)}</span>`}<div class="profile-text"><div class="eyebrow">PLAYER ONE / LET'S GO</div><h2>${esc(accountName(a))}</h2><div class="profile-meta">${esc(a?.platform_id)} <span>/</span> 海克斯大乱斗 <span>/</span> ${esc(patchName(state.version))}</div></div></div><div class="favorite-hero-note"><span class="num">YOUR MOST PLAYED</span><strong>${esc(hero?.name||'等待第一位拿手英雄')}</strong><span>${favorite?fmt(favorite.games,0)+' 场 · 当前筛选范围':'同步后自动选择最常用英雄'}</span></div></div><div class="profile-body"><div class="kpis"><div class="kpi"><div class="kpi-label">已收录对局 <span class="muted num">MATCHES</span></div><div class="kpi-number">${fmt(games,0)}<small>场</small></div><div class="kpi-foot">${p?fmt(wins,0)+' 胜 · '+fmt(games-wins,0)+' 负':'等待统计'}</div></div><div class="kpi"><div class="kpi-label">当前胜率 <span class="num">WIN RATE</span></div><div class="kpi-number">${fmt(rate)}<small>%</small></div><div class="kpi-foot">所选账号与版本范围</div></div><div class="kpi"><div class="kpi-label">完整结算 <span class="num">COMPLETE</span></div><div class="kpi-number">${fmt(p?.complete_games,0)}<small>场</small></div><div class="kpi-foot">10 人及必要字段完整</div></div></div><div class="range-note"><div><span>收录时间范围</span><strong class="num">${date(p?.earliest_match,true)} → ${date(p?.latest_match,true)}</strong></div><div><span>场均击杀 / 死亡 / 助攻</span><strong class="num">${fmt(p?.kills)} / ${fmt(p?.deaths)} / ${fmt(p?.assists)}</strong></div></div>${state.profileError?`<p class="inline-error">${esc(state.profileError)} <button class="text-link" data-action="refresh">重试</button></p>`:''}</div></section>${radarPanel(p)}${InsightsUI.dashboard(state.insights,state.insightError,state.account,p)}<div class="dashboard-history-layout"><section class="panel history-panel v4-history"><div class="panel-head"><h2><span class="section-no">02 /</span> 近期海斗战绩 <span class="tag">${esc(patchName(state.version))}</span></h2><div class="history-tools">${[['all','全部'],['win','胜利'],['loss','失败']].map(([id,name])=>`<button data-history="${id}" class="filter-chip ${state.history===id?'active':''}" aria-pressed="${state.history===id}">${name}</button>`).join('')}</div></div><div class="history-toolbar" id="historyControls">${historyControls()}</div><div id="matchList" class="history-scroll" role="region" aria-label="历史战绩，可在此区域内滚动" tabindex="0" data-scroll-scope="${esc(historyScope())}" data-rendered-count="${state.matches.length}">${historyContent()}</div><div class="history-footer"><span>在列表内滚动，接近底部自动加载下一批 · 点击对局查看完整结算</span></div></section>${ChampionHistory.sidebar(p,state.version,{loading:state.loading,error:state.profileError})}</div></div>`;
  }

  function championPage(){
    if(state.auth==='checking'||state.loading)return '<div class="panel loading-state">正在读取英雄战绩…</div>';
    if(state.auth!=='signed-in')return guestPanel();
    if(state.error||state.profileError)return `<section class="panel">${infoBox('英雄统计暂时无法读取',state.error||state.profileError)}</section>`;
    if(!account())return dashboard();
    return '<section id="championHistoryPanel"></section>';
  }

  function historyControls() {
    const total=Number(state.profile?.games),known=Number.isFinite(total)&&state.profile!==null;
    const count=state.matches.length,complete=!state.cursor&&!state.loading&&!state.matchError&&(!known||count>=total);
    const progress=known?'已加载 '+count+' / '+total+' 场':'已加载 '+count+' 场';
    return '<div class="history-progress" role="status"><strong class="num">'+progress+'</strong><small>'+(state.moreBusy?'正在读取下一批…':state.loading?'正在读取战绩…':complete?'当前版本范围已全部加载':state.history==='all'?'向下滚动自动续载，也可以直接加载全部':'胜负筛选仅显示已加载记录；加载全部可查看完整筛选结果')+'</small></div><div class="history-page-actions">'+(state.cursor?'<button class="btn btn-lime small" data-action="more"'+(state.moreBusy||state.allLoading?' disabled':'')+'>'+(state.moreBusy?'正在加载…':'加载更多 ↓')+'</button><button class="btn small" data-action="load-all"'+(state.moreBusy&&!state.allLoading?' disabled':'')+'>'+(state.allLoading?'停止连续加载':'加载全部')+'</button>':complete?'<span class="history-end">全部已加载 ✓</span>':!state.loading&&!state.matchError?'<button class="btn small" data-action="refresh">重新读取剩余记录 ↻</button>':'')+'</div>'+(state.moreError?'<p class="history-page-error" role="alert">'+esc(state.moreError)+' 点击“加载更多”重试。</p>':'');
  }
  function renderHistory() {
    const list=$('#matchList'),controls=$('#historyControls');if(!list||!controls)return;
    rememberHistoryScroll();const y=historyScroll.get(historyScope())||0;
    const previous=Number(list.dataset.renderedCount)||0;
    if(previous<state.matches.length){
      const html=historyContent(previous);if(html){list.querySelector('.empty-state')?.remove();list.insertAdjacentHTML('beforeend',html);}
      list.dataset.renderedCount=String(state.matches.length);
      const max=Math.max(1,...state.matches.map(m=>Number(m.damage_to_champions)||0));
      for(const meter of list.querySelectorAll('.comic-meter[data-damage]'))meter.firstElementChild.style.width=Math.min(100,Number(meter.dataset.damage)/max*100)+'%';
    }
    list.scrollTop=y;list.setAttribute('aria-busy',String(state.moreBusy));controls.innerHTML=historyControls();mountBriefs();
  }
  function stopHistoryLoading(){historyLoadRun++;state.allLoading=false;state.moreBusy=false;state.moreError='';}
  function historyContent(offset=0) {
    if(state.loading) return '<div class="loading-state"><span class="loader"></span> 正在读取战绩…</div>';
    if(state.matchError) return infoBox('战绩暂时读取失败',state.matchError);
    const matches=state.matches.slice(offset).filter(m=>state.history==='all'||(state.history==='win'?m.is_win:!m.is_win));
    if(offset&&!matches.length)return '';
    if(!matches.length) return infoBox(state.matches.length?'已加载记录中没有符合筛选的对局':'这个范围还没有战绩',state.matches.length?'切换到全部，或加载更多对局。':'尝试切换版本，或登录游戏后同步最近的结算。',state.matches.length?'':'sync');
    const damageMax=Math.max(1,...state.matches.map(m=>Number(m.damage_to_champions)||0));
    return matches.map(m=>{const c=champion(m.champion_id,m.patch),payload=m.payload||m,href='/match.html?'+new URLSearchParams({id:m.game_id,account_id:state.account});return `<article class="match v4-match"><a class="match-open" href="${esc(href)}" aria-label="查看${m.is_win?'胜利':'失败'}对局 ${esc(m.game_id)}"><span class="result-band${m.is_win?'':' loss'}"><span class="result-word">${m.is_win?'WIN':'LOSS'}</span><span class="result-cn">${m.is_win?'胜利':'失败'}</span><span class="result-patch">${esc(patchName(m.patch))}</span></span><span class="match-main"><span class="match-champion">${portrait(m.champion_id,m.patch)}<span><b>${esc(c.name)}</b><small>${date(m.game_created_at)}</small><small>${Math.floor((m.duration_seconds||0)/60)} 分 ${Math.floor((m.duration_seconds||0)%60)} 秒</small></span></span><span class="match-kda"><strong>${fmt(m.kills,0)}<i>/</i>${fmt(m.deaths,0)}<i>/</i>${fmt(m.assists,0)}</strong><small>${m.data_complete?'完整结算':'基础结算待补齐'}</small></span><span class="match-damage"><strong class="damage-value">${fmt(m.damage_to_champions,0)}</strong><span class="damage-label">英雄伤害</span><span class="comic-meter" data-damage="${Math.max(0,Number(m.damage_to_champions)||0)}" title="相对当前已加载对局的最高伤害" aria-hidden="true"><i style="width:${Math.min(100,Math.max(0,Number(m.damage_to_champions)||0)/damageMax*100)}%"></i></span></span><span class="match-open-label">完整结算 <b>→</b></span></span></a><button class="match-brief-toggle" data-brief="${esc(m.game_id)}" aria-expanded="${expandedMatches.has(m.game_id)}" aria-controls="brief-${esc(m.game_id)}">${expandedMatches.has(m.game_id)?'收起简报 ▴':'简报 ▾'}</button><div class="match-brief" data-match-brief="${esc(m.game_id)}" id="brief-${esc(m.game_id)}"${expandedMatches.has(m.game_id)?'':' hidden'}>${brief(m)}</div><div class="match-build-strip"><div><span class="build-label num">ITEMS / 装备</span>${items(m.items??payload.items,m.patch)}</div><div><span class="build-label num">AUGMENTS / 海克斯</span>${augments(payload.augments,m.patch)}</div></div></article>`;}).join('');
  }

  function settings() {
    if(state.auth==='checking') return '<div class="panel loading-state">正在检查登录状态…</div>';
    if(state.auth!=='signed-in') return `<section class="panel">${infoBox('先登录，管理你的战绩室','网站账号与游戏账号独立管理。登录后可查看绑定账号和同步状态。','login')}</section>`;
    const job=state.sync, saved=storedSync();
    return `<div class="sec-context"><span class="tag">YOUR ACCOUNT. YOUR DATA.</span><span>每个游戏账号独立记录，只有你决定何时同步。</span></div><div class="sec-settings-layout"><div class="sec-settings-main"><section class="panel sec-bound-panel"><div class="panel-head"><div><span class="sec-index num">01 /</span><h2>已绑定游戏账号</h2></div><span class="tag">${state.accounts.length} 个账号</span></div><div class="sec-account-list">${state.error?infoBox('账号暂时无法读取',state.error):state.loading&&!state.accounts.length?'<div class="loading-state">正在读取账号…</div>':state.accounts.length?state.accounts.map(a=>`<article class="sec-account-card${a.id===state.account?' is-selected':''}"><span class="generic-avatar sec-account-portrait">${icon('user',28)}</span><div class="sec-account-info"><div><h3>${esc(accountName(a))}</h3>${a.id===state.account?'<span class="sec-current-tag">当前账号</span>':''}</div><p>${esc(a.platform_id)} <span class="sec-confirmed">${icon('shield',12)} ${a.binding_method==='manual_confirmation'?'人工确认绑定':'已绑定'}</span></p><code title="${esc(a.puuid)}">PUUID ${esc(short(a.puuid))}</code><small class="muted">确认时间 ${date(a.confirmed_at,true)}</small></div><div class="sec-account-actions"><button class="text-link" data-account="${esc(a.id)}"${a.id===state.account?' disabled':''}>${a.id===state.account?'已选中':'切换账号 →'}</button>${a.id===state.account?`<button class="btn sec-full-sync" data-action="full-sync" data-sync-account="${esc(a.id)}">重新核对全部历史 ↻</button>`:''}<span class="muted tiny">解绑尚未开放</span></div></article>`).join(''):infoBox('还没有绑定游戏账号','登录游戏客户端，启动同步后确认当前身份。','sync')}</div><button class="sec-add-account" data-action="bind">${icon('user',17)} 绑定另一个游戏账号<span>先登录目标游戏账号，再进行身份确认 ${icon('arrow',15)}</span></button><div class="sec-shield-note">${icon('shield',23)}<div><strong>同步前核对账号</strong><p>确认网页所选账号与客户端登录账号一致。</p></div></div></section><section class="panel sec-receipts"><div class="panel-head"><div><span class="sec-index num">02 /</span><h2>${job?.mode==='full'?'本次全量核对状态':'本次同步状态'}</h2></div><span class="eyebrow">CURRENT SYNC</span></div><div class="receipt-content">${job?`<span class="tag ${job.state==='completed'?'tag-lime':''}">${esc(syncStateLabel(job))}</span><p>${esc(accountName(job.identity))}</p><div class="sync-counters"><span>已扫描<strong class="num">${fmt(job.scanned,0)}</strong></span><span>已上传<strong class="num">${fmt(job.uploaded,0)}</strong></span><span>已跳过<strong class="num">${fmt(job.skipped,0)}</strong></span></div><p class="muted">${esc(job.state==='completed'?stopText(job.stop_reason):job.state==='failed'?failureText(job):'这里只展示当前会话读取到的任务回执。')}</p><button class="text-link" data-action="resume-sync">查看本次状态 →</button>`:saved?'<p>检测到尚未读取的同步任务。</p><button class="btn" data-action="resume-sync">恢复查看同步状态</button>':'<p class="muted">本次会话尚未发起同步。同步后，这里会显示实际任务进度与结果。</p>'}</div></section></div><aside class="sec-settings-side"><section class="panel sec-download-panel"><span class="eyebrow">ONE SHOT. ZERO STAY.</span><h2>同步完，就下班。</h2><div class="sync-download-symbol">${icon('download',58)}<span class="num">WINDOWS<br>SYNC TOOL</span></div><p>按需启动，完成即退出。<br>让游戏拿回全部注意力。</p><ol class="sec-install-steps"><li><b class="num">01</b><span><strong>安装一次同步器</strong><small>注册网页唤起协议</small></span></li><li><b class="num">02</b><span><strong>登录游戏，点击同步</strong><small>首次使用需核对当前游戏身份</small></span></li><li><b class="num">03</b><span><strong>同步完成，自动退出</strong><small>仅保存客户端当前可返回的结算</small></span></li></ol><a href="/downloads/haidou-setup.exe" class="btn btn-dark">${icon('download',18)} 下载 Windows 同步器 <span class="num">.EXE</span></a><button class="usage-settings-link" data-account-tool="usage">查看使用介绍与常见问题 ↗</button></section><section class="panel sec-security-panel"><span class="eyebrow">KEEP IT PERSONAL</span><h2>网站账号</h2><div class="sec-security-row"><span>当前会话</span><strong>${esc(state.user?.username || '已登录')}</strong></div><div class="sec-security-row"><span>登录方式</span><strong>站长提供账号 · 密码登录</strong></div><div class="sec-security-row"><span>访问范围</span><strong>本人绑定账号</strong></div><div class="sec-security-actions">${state.user?.is_admin?'<button class="btn btn-lime" data-view="admin">进入站长后台 ↗</button><button class="btn btn-dark" data-provision-open>发放账号 ↗</button>':''}<button class="btn" data-bind-email>绑定 / 更换邮箱 ↗</button><button class="btn btn-lime" data-account-tool="password">修改密码 ${icon('shield',17)}</button><button class="btn" data-action="logout">退出登录 ${icon('arrow',17)}</button></div><p class="muted">${state.user?.is_admin?"站长可选择绑定邮箱，用于忘记密码时自助找回。":"绑定邮箱后，忘记密码时即可收验证码找回。"}修改密码后需要重新登录，战绩会保留。</p></section></aside></div>`;
  }
  function query(cursor='',limit=20) { const q=new URLSearchParams({account_id:state.account,queue_id:'2400',limit:String(limit)});if(state.version!=='all')q.set('patch',state.version);if(cursor)q.set('cursor',cursor);return q.toString(); }
  async function loadAccounts(preferred='') {
    if(state.view==='skins')mountedPublicScope='';
    matchBrief.invalidate();
    state.insights=null;
    stopHistoryLoading();
    const version=++epoch; state.loading=true;state.error='';state.matches=[];state.profile=null;state.cursor='';render();
    try {
      const data=await api('accounts'); if(version!==epoch)return;
      state.accounts=Array.isArray(data.items)?data.items:[];
      state.account=state.accounts.some(a=>a.id===(preferred||state.account))?(preferred||state.account):(state.accounts[0]?.id||'');
      if(!state.account){state.patches=[];state.version='all';state.loading=false;render();return;}
      Promise.resolve(window.HextechAssets?.ready()).then(()=>{if(state.auth==='signed-in'&&state.view==='dashboard')render();}).catch(()=>{});
      await loadScope(true);
    } catch(error){if(version!==epoch)return;state.loading=false;state.error=error.message;render();}
  }
  async function loadScope(loadPatches=false) {
    stopHistoryLoading();
    const version=++epoch;state.loading=true;state.matches=[];state.profile=null;state.insights=null;state.insightError='';state.cursor='';state.error='';state.matchError='';state.profileError='';render();
    try {
      if(loadPatches) {
        // Version choices must not hold up profile/matches on a high-latency connection.
        api('patches?'+new URLSearchParams({account_id:state.account,queue_id:'2400'})).then(data=>{
          if(version!==epoch)return;
          state.patches=(Array.isArray(data.items)?data.items:[]).filter(v=>typeof v==='string');
          if(state.version!=='all'&&!state.patches.includes(state.version)&&!(state.version.endsWith('.*')&&numericPatches().some(p=>majorOf(p)===majorOf(state.version)))){state.version='all';loadScope();return;}
          renderVersions();
        }).catch(()=>{});
      }
      const q=query();
      // Historical honours may be slower; current matches and the profile remain usable.
      api('insights?'+q).then(data=>{if(version===epoch){state.insights=data;render();}}).catch(error=>{if(version===epoch){state.insightError=error.message;render();}});
      const results=await Promise.allSettled([api('profile?'+q),api('matches?'+q)]);if(version!==epoch)return;
      if(results[0].status==='fulfilled') state.profile=results[0].value;else state.profileError=results[0].reason.message;
      if(results[1].status==='fulfilled'){state.matches=results[1].value.items||[];state.cursor=results[1].value.next_cursor||'';}else state.matchError=results[1].reason.message;
    } catch(error){if(version!==epoch)return;state.matchError=error.message;state.profileError=error.message;state.insightError=error.message;}
    if(version===epoch){state.loading=false;render();}
  }
  async function loadMore() {
    if(!state.cursor||state.moreBusy||state.loading)return false;
    const version=epoch,cursor=state.cursor;state.moreBusy=true;state.moreError='';renderHistory();
    try {
      const data=await api('matches?'+query(cursor,50));if(version!==epoch)return false;
      if(!Array.isArray(data.items)||data.next_cursor===cursor)throw new Error('分页没有继续前进，请稍后重试。');
      const ids=new Set(state.matches.map(m=>m.game_id)),added=data.items.filter(m=>!ids.has(m.game_id));
      if(!added.length&&data.next_cursor)throw new Error('暂时没有读到下一批记录，请稍后重试。');
      state.matches.push(...added);state.cursor=data.next_cursor||'';return true;
    } catch(error){if(version===epoch)state.moreError=error.message;return false;}
    finally{if(version===epoch){state.moreBusy=false;renderHistory();}}
  }
  async function loadAllHistory(){
    if(state.allLoading){historyLoadRun++;state.allLoading=false;renderHistory();return;}
    if(!state.cursor||state.moreBusy||state.loading)return;
    const run=++historyLoadRun,scope=epoch;state.allLoading=true;renderHistory();
    try{while(run===historyLoadRun&&scope===epoch&&state.cursor){if(!await loadMore())break;await new Promise(resolve=>setTimeout(resolve,30));}}
    finally{if(run===historyLoadRun&&scope===epoch){state.allLoading=false;renderHistory();}}
  }
  async function selectAccount(id) { if(!state.accounts.some(a=>a.id===id))return;state.account=id;state.version='all';state.history='all';await loadScope(true); }
  async function initSession() {
    state.auth='checking';state.error='';render();
    try {const d=await api('auth/me',{auth:false});accountSessionVersion++;state.csrf=d.csrf;state.user=d.user||{id:d.user_id,username:d.username};state.auth='signed-in';if(state.user.setup_required){state.loading=false;render();return;}restoreSnapshot=readNavigation();if(restoreSnapshot){InsightsUI.setTab(restoreSnapshot.insightTab);state.account=restoreSnapshot.account;state.version=restoreSnapshot.version;state.history=['all','win','loss'].includes(restoreSnapshot.history)?restoreSnapshot.history:'all';for(const id of restoreSnapshot.expanded||[])if(typeof id==='string')expandedMatches.add(id);}restoreChampionScope();await loadAccounts();await restoreHistory();}
    catch(error){state.auth=error.status===401?'guest':'error';state.error=error.message;render();}
  }
  const loginButton=()=>'<span>登录并查看战绩</span>'+icon('arrow',16);
  function openAuth() {
    if(state.auth==='signed-in'){navigate('settings');return;}
    if(!state.authBusy){ArcadeUI.auth('reset');$('#authError').textContent='';$('#authSubmit').innerHTML=loginButton();}
    $('#authHelp').textContent='使用网站账号登录，或通过邮箱验证注册新账号。';
    $('#authDialog').showModal();
  }
  async function submitAuth(event) {
    event.preventDefault();if(state.authBusy)return;
    $('#username').value=$('#username').value.trim();
    if(!$('#authForm').checkValidity()){const invalid=$('#authForm :invalid');ArcadeUI.auth('error',invalid?.id==='username'?'请输入 3–32 位字母、数字或下划线组成的网站账号。':'请输入网站密码。');invalid?.focus();return;}
    const body={username:$('#username').value.trim(),password:$('#password').value,remember:$('#rememberPassword').checked};
    state.authBusy=true;$('#authSubmit').disabled=true;$('#authError').textContent='';ArcadeUI.auth('busy');
    try {const d=await api('auth/login',{method:'POST',body,auth:false});accountSessionVersion++;state.csrf=d.csrf;state.user=d.user;state.auth='signed-in';if(!state.user.setup_required)authAssist.loginSucceeded(body.username,body.password,body.remember);$('#password').value='';await ArcadeUI.auth('success');await ArcadeUI.close($('#authDialog'));if(state.user.setup_required){state.loading=false;render();if(state.user.must_change_password)accountTools.openPassword();return;}await loadAccounts();offerFirstSync();}
    catch(error){ArcadeUI.auth('error',error.status===401?'用户名或密码不正确，请重新输入。':error.message);}
    finally{body.password='';state.authBusy=false;$('#authSubmit').disabled=false;$('#authSubmit').innerHTML=loginButton();}
  }
  const firstSyncHints=new Set();
  function offerFirstSync(){
    if(state.auth!=='signed-in'||state.user?.setup_required||!state.user?.id||state.loading||state.error||state.view!=='dashboard')return;
    const key='haidou.sync-introduction.'+state.user.id;
    if(firstSyncHints.has(key))return;
    try{if(localStorage.getItem(key)==='seen'||sessionStorage.getItem(key)==='seen')return;}catch{}
    firstSyncHints.add(key);
    try{localStorage.setItem(key,'seen');}catch{try{sessionStorage.setItem(key,'seen');}catch{}}
    // Existing players already know how to sync. Only a new, unbound account
    // gets the guide, after an explicit login; refresh never opens a sync dialog.
    if(!state.accounts.length&&!document.querySelector('dialog[open]'))accountTools.openUsage();
  }
  async function logout(button) {
    const session=accountSessionVersion;
    if(!await ArcadeUI.confirm({message:'退出后需要重新登录，已保存的账号和战绩都会保留。',accept:'退出登录'})||session!==accountSessionVersion)return;
    button.disabled=true;
    try{await api('auth/logout',{method:'POST',body:{}});accountSessionVersion++;saveSync('');state.sync=null;expireSession();$('#toasts').replaceChildren();toast('已退出网站登录。');}
    catch(error){toast(error.message,{kind:'error'});}
    finally{button.disabled=false;}
  }
  const failures={account_bound_elsewhere:'当前游戏账号已绑定其他网站账号，本次同步已停止。请使用对应的网站账号登录，或联系站长处理绑定。',game_unavailable:'未读取到可用的游戏客户端。请先登录英雄联盟，停留在客户端首页后重试。',identity_changed:'客户端游戏身份发生变化。请核对网页选中账号，并重新发起同步。',game_in_progress:'检测到正在进行的对局。请结束对局、回到客户端首页后重试。',binding_timeout:'等待绑定确认超时。请重新发起同步，并在网页确认游戏身份。',network_error:'同步器未能完成网络请求。已入库的数据会保留，请检查网络后重试。',unsupported_platform:'当前客户端区服暂不支持，请联系管理员检查适配。',invalid_data:'客户端返回的数据未通过校验。已保存记录会保留，请联系管理员检查。',conflict:'检测到身份或结算数据冲突，本次同步已停止。请核对账号后重试。',cancelled:'同步器已结束本次任务。可以重新发起同步。',internal_error:'同步器出现内部错误，请重新发起；若重复出现请联系管理员。'};
  Object.assign(failures,{
    syncer_update_required:'检测到旧版同步器，请先完成覆盖更新。已有绑定、战绩和续传进度会保留，更新后重新点击同步即可。',
    invalid_data:'游戏数据未通过校验，本次同步未完成。已保存的战绩会保留；请更新 Windows 同步器后继续，失败位置会自动反馈给站长。',
    server_busy:'网站暂时无法处理这批记录，自动重试仍未成功。已保存的战绩会保留，请稍后重新发起同步，系统会识别已保存记录。',
    rate_limited:'网站限制了本次请求频率，自动重试仍未成功。请稍后重新发起同步，避免连续点击；已保存的战绩会保留。',
    auth_expired:'同步授权已失效。请重新登录网站，再发起同步；已保存的战绩会保留。'
  });
  function supportedSyncerReceipt(job){
    const valid=v=>typeof v==='string'&&/^\d{1,9}\.\d{1,9}\.\d{1,9}$/.test(v);
    if(!valid(job.client_version)||!valid(job.required_version))return false;
    const current=job.client_version.split('.').map(Number),required=job.required_version.split('.').map(Number);
    for(let i=0;i<3;i++)if(current[i]!==required[i])return current[i]>required[i];
    return true;
  }
  function failureText(job){
    if(job.message==='invalid_data'&&supportedSyncerReceipt(job))return '同步器版本已通过检查，但有历史记录暂时无法解析。已保存的战绩会保留，失败位置已反馈给站长排查，无需反复下载安装包。';
    return failures[job.message]||failures[job.reason]||failures[job.failure_reason]||'本次同步未完成。已保存数据会保留，请核对客户端状态后重试。';
  }
  function syncDuration(ms){const seconds=Math.max(0,Math.floor(ms/1000)),minutes=Math.floor(seconds/60);return minutes>=60?`${Math.floor(minutes/60)} 小时 ${minutes%60} 分`:minutes?`${minutes} 分 ${seconds%60} 秒`:`${seconds} 秒`;}
  function syncComplete(job){return effectiveSyncState(job)==='completed'&&['empty_page','caught_up'].includes(job.stop_reason);}
  function syncWork(job,active=false){
    // Render only this receipt. A changed account/task or a corrected boundary
    // must never inherit a previous estimate, rate, or highest percentage.
    const count=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0?value:0;
    const work=job.work||{},total=count(work.estimated_total),covered=count(work.covered),pageTotal=count(work.page_total),pageDone=Math.min(pageTotal,count(work.page_done));
    const known=work.estimate_kind==='source_boundary'&&total>0,complete=syncComplete(job);
    const percent=complete?100:Math.min(99,Math.floor((known?covered/total:pageTotal?pageDone/pageTotal:0)*100));
    const label=complete?'本次可读取范围已处理':known?'本次客户端读取进度':'本批进度';
    const value=complete||known?`${percent}%`:pageTotal?`${fmt(pageDone,0)} / ${fmt(pageTotal,0)}`:'等待读取';
    const scope=complete?'已确认本次读取终点，历史范围仍以客户端可返回的记录为准。':known?`已处理 ${fmt(covered,0)} / 本次可读取范围约 ${fmt(total,0)} 场 · 不等于网站累计收录场数`:
      active?'持续扫描 · 正在确认总量，尚无法估算剩余时间。':'本次已结束，尚未确认全部可读取范围。';
    const bar=`<div class="sync-work"><div class="sync-work-heading"><strong>${label}</strong><b class="num">${value}</b></div><div class="sync-work-track" role="progressbar" aria-label="${label}" aria-valuemin="0" aria-valuemax="100"${complete||known||pageTotal?` aria-valuenow="${percent}"`:''} aria-valuetext="${esc(value+'；'+scope)}"><span style="width:${percent}%"></span></div><p class="sync-work-scope">${scope}</p></div>`;
    if(!active)return `<section class="sync-feedback sync-terminal" aria-label="本次同步处理范围">${bar}</section>`;
    const now=Date.now(),start=count(job.started_at_ms)||syncStart,progress=count(job.progress_at_ms),workAt=count(job.work_at_ms);
    const idle=now-(progress||start)>=45000,stale=!workAt||now-workAt>30000||workAt>now+5000,retrying=String(job.phase||'').startsWith('retry_');
    const waiting=retrying||stale||idle||!!state.syncError,rate=count(work.rate),eta=count(work.eta_seconds);
    let remaining='尚无法估算';
    if(waiting&&known)remaining=retrying?'重试后重新估算':'等待新进度后重估';
    else if(known&&covered>=total)remaining='等待读取终点确认';
    else if(known&&rate>0&&eta>0){const low=Math.max(1,Math.floor(eta*.8/60)),high=Math.max(low,Math.ceil(eta*1.3/60));remaining=high===1?'约 1 分内':low===high?`约 ${low} 分`:`约 ${low}–${high} 分`;}
    else if(known)remaining='积累进度后估算';
    const speed=!waiting&&rate>0?`${rate<.1?'小于 0.1':fmt(rate)} 场/秒`:'待更新';
    return `${bar}<div class="sync-timing"><span>预计剩余<strong class="sync-eta">${remaining}</strong></span><span>处理速率<strong>${speed}</strong></span><span>${job.started_at_ms?'已用时':'本次查看'}<strong>${syncDuration(now-start)}</strong></span></div>`;
  }
  function syncFeedback(job){
    const phases={
      estimating:['正在估算历史范围','正在确认客户端可读取的历史总量。确认前先展示本批进度，预计时间会随实际进度更新。'],
      reading:['正在读取游戏数据','请保持英雄联盟客户端登录，等待本批战绩读取完成。'],
      uploading:['正在上传，等待网站处理','本批请求尚在处理中。已确认保存的数量会在网站接收后更新，请保持同步器运行。'],
      retry_busy:['网站暂时繁忙，正在自动重试','同步器收到网站暂不可用的响应，正在等待后重试。请勿重复发起，已保存的战绩会保留。'],
      retry_rate:['网站限制请求频率，正在等待重试','同步器会自动降低请求频率后继续，请勿连续点击同步。'],
      retry_network:['网络请求未完成，正在自动重试','请检查网络连接并保持同步器运行。已保存的战绩会保留。'],
      finalizing:['正在确认同步结果','等待网站确认本次同步结果，已保存的战绩会保留。']
    };
    const phase=phases[job.phase]||['等待同步器进度回执','保持游戏客户端登录并让同步器继续运行。网页收到新的回执后会更新。'];
    const start=Number(job.started_at_ms)||syncStart,progress=Number(job.progress_at_ms)||0,heartbeat=Number(job.phase_at_ms)||0;
    const idle=Date.now()-(progress||start)>=45000,stale=heartbeat&&Date.now()-heartbeat>=45000;
    return `<section class="sync-feedback${idle?' sync-waiting':''}" aria-label="同步进度反馈"><div class="sync-phase-label"><span class="sync-pulse" aria-hidden="true"></span>${stale?'最近一次同步器回执':'同步器进度'}</div><h3>${esc(phase[0])}</h3>${syncWork(job,true)}<p class="sync-phase-note">${esc(phase[1])}</p><p class="sync-receipt-age">最近确认进度：${progress?syncDuration(Date.now()-progress)+'前':'尚无时间回执'}</p>${idle?'<p class="sync-idle"><strong>暂未收到新的保存进度</strong>请检查同步器是否仍在运行、游戏客户端是否已登录。网页会继续查询；若同步器已退出，可关闭窗口后重新同步以续传。</p>':''}${stale?'<p class="sync-subnote">同步器最近没有新的阶段回执，当前阶段可能已经变化。</p>':''}</section>`;
  }
  function stopText(reason){return ({caught_up:'已核对到上次同步的位置。',empty_page:'已读取到客户端本次返回的末页，客户端可访问的历史范围可能有限。',page_limit:'本次已达到分页上限。已读取的战绩已保存，不代表完整历史。',time_budget:'本次已达到运行时间上限。已读取的战绩已保存，可再次同步补齐。',repeated_page:'客户端返回了重复页面，本次读取已结束，已接收的战绩已保存。',partial:'本次只完成了部分记录。可重新同步，系统会识别已保存的对局。'})[reason]||'本次可读取的战绩已处理。可查看已入库记录，历史范围受客户端返回结果限制。';}
  function effectiveSyncState(job){if(!job)return 'loading';if(['completed','failed','expired','paused','unavailable'].includes(job.state))return job.state;if(job.expires_at&&Date.parse(job.expires_at)<=Date.now())return 'expired';return job.state;}
  function syncStateLabel(job){const status=effectiveSyncState(job);return ({loading:'读取同步状态',started:Number(job?.version)===0?'等待同步器启动':'同步器已启动',needs_binding:job?.binding_status==='bound_here'?'确认切换同步账号':'请确认游戏身份',ready:'正在同步战绩',completed:syncComplete(job)?'本次同步完成':'尚未全部完成',failed:job?.message==='syncer_update_required'?'请更新同步器':'本次同步失败',expired:'任务已过期',paused:'已暂停网页查询',unavailable:'任务已无法读取'})[status]||'等待同步器状态';}
  function stopPolling(){clearTimeout(syncTimer);syncTimer=0;syncEpoch++;}
  function clearLaunchTicket(){
    clearTimeout(launchExpiryTimer);launchExpiryTimer=0;launchTicket=null;
    document.querySelectorAll('[data-sync-launch]').forEach(el=>el.remove());
  }
  function hasLaunchTicket(){return launchTicket&&launchTicket.id===state.sync?.id&&Date.now()<launchTicket.expiresAt&&state.sync?.state==='started'&&Number(state.sync.version)===0;}
  function bindingReceipt(job){
    if((job?.mode||syncRequest.mode)==='full'&&job?.identity&&(job.account_mismatch||job.message==='identity_changed')){
      const expected=job.expected_identity||state.accounts.find(a=>a.id===(job.expected_account_id||syncRequest.accountID));
      return `<div class="sync-identity-receipt sync-full-mismatch"><strong>游戏账号与全量核对目标不一致</strong><div class="sync-account-change"><span>网页目标：${esc(accountName(expected))} · ${esc(expected?.platform_id||'')}</span><span>当前 LOL 客户端：${esc(accountName(job.identity))} · ${esc(job.identity.platform_id||'')}</span></div><p>本次不会切换账号。请在游戏客户端登录网页目标账号，再重新核对。</p></div>`;
    }
    if(!job?.identity||!job.binding_status)return '';
    const label=({unbound:'此游戏账号尚未绑定',bound_here:'已绑定当前网站账号',bound_elsewhere:'已绑定其他网站账号'})[job.binding_status]||'';
    return `<div class="sync-identity-receipt" data-binding-status="${esc(job.binding_status)}">${job.account_mismatch?`<div class="sync-account-change"><strong>${job.account_change_confirmed?'已确认切换同步账号':'检测到账号不一致'}</strong><span>网页原选择：${esc(accountName(job.expected_identity))} · ${esc(job.expected_identity?.platform_id||'')}</span></div>`:''}<div class="binding-identity"><span class="generic-avatar">${icon('user',32)}</span><div><small>当前 LOL 客户端</small><strong>${esc(accountName(job.identity))}</strong><span>区服：${esc(job.identity.platform_id)}</span></div></div><b class="sync-binding-status">${esc(label)}</b></div>`;
  }
  function drawSync(){
    const job=state.sync, full=(job?.mode||syncRequest.mode)==='full', status=effectiveSyncState(job), noReceipt=job&&Number(job.version)===0&&Date.now()-syncStart>=10000&&status==='started';
    if(launchTicket&&(!hasLaunchTicket()||status!=='started'))clearLaunchTicket();
    const launchAction=hasLaunchTicket()?`<div class="launch-notice" data-sync-launch><a class="btn btn-lime" data-action="launch-sync" href="${esc(launchTicket.url)}">打开同步器 ↗</a><p>若自动启动未弹出提示，请直接点击上方按钮，再允许浏览器打开同步器。此启动票据 60 秒内有效。</p></div>`:'';
    const focusAction=document.activeElement?.closest('#syncDialog [data-action]')?.dataset.action;
    let main='';
    if(state.syncCreating)main='<div class="loading-state"><div class="arcade-loading" role="progressbar" aria-label="正在建立同步任务"></div>正在建立本次同步任务…</div>';
    else if(!job)main=`<p>${esc(state.syncError||'正在读取同步任务…')}</p>`;
    else if(status==='needs_binding'&&full)main=`${bindingReceipt(job)}<h3 class="sync-status-title">请先切回要核对的游戏账号。</h3><p>全量核对固定用于原先选中的账号，不能切换到客户端的另一个账号。请核对游戏客户端后重新发起。</p><button class="btn btn-lime" data-action="retry-sync">重新核对全部历史 ↻</button>`;
    else if(status==='needs_binding')main=`${bindingReceipt(job)||'<span class="tag tag-lime">首次绑定 · 需要你确认</span>'}<h3 class="sync-status-title">${job.binding_status==='bound_here'?'同步这个已绑定账号？':'绑定当前游戏账号并同步？'}</h3>${job.binding_status?'':`<div class="binding-identity"><strong>${esc(accountName(job.identity))}</strong><span>${esc(job.identity?.platform_id||'')}</span></div>`}<p>${job.binding_status==='bound_here'?'当前客户端登录的是你绑定的另一个游戏账号。确认后，本次战绩会保存到这个账号。':'确认后将新增此游戏账号的绑定，并把本次战绩保存到它名下。已有绑定和战绩会保留。'}</p><button class="btn btn-lime confirm-binding" data-action="confirm-binding"${confirmBusy?' disabled':''}>${confirmBusy?'正在确认…':job.binding_status==='bound_here'?'确认切换到此账号并同步':'确认绑定此账号并同步'}</button>`;
    else if(status==='completed'){
      const complete=syncComplete(job),title=complete?(job.stop_reason==='caught_up'&&job.uploaded===0?'战绩已经是最新的':job.uploaded>0?`本次新增 ${fmt(job.uploaded,0)} 场战绩`:'本次同步已完成'):`本次已保存 ${fmt(job.uploaded,0)} 场战绩`;
      main=`<span class="tag ${complete?'tag-lime':''}">${complete?'SYNC COMPLETE':'SYNC PARTIAL'}</span><h3 class="sync-status-title">${esc(title)}</h3><p>${esc(stopText(job.stop_reason))}</p>${syncWork(job)}${syncCounters(job)}<div class="sync-result">前往个人看板查看已保存的战绩。</div>`;
    }
    else if(status==='ready')main=`<p class="sync-ready-note">已收到启动回执 · ${esc(accountName(job.identity))}</p>${syncFeedback(job)}${syncCounters(job)}`;
    else if(status==='failed'&&job.message==='syncer_update_required')main=`<span class="tag tag-lime">UPDATE REQUIRED</span><h3 class="sync-status-title">先更新，再继续同步。</h3><p>${esc(failureText(job))}</p><div class="launch-notice"><strong>当前版本：${esc(job.client_version||'旧版（未上报）')} · 最低版本：${esc(job.required_version||'0.10.4')}</strong><p>如果同步器已弹出更新确认，请在窗口中允许更新。首次升级旧版：下载后双击安装，会覆盖原来的同步器，无需手动卸载。</p><a class="btn btn-lime" href="/downloads/haidou-setup.exe?v=0.10.4">下载并安装新版 ↗</a></div>`;
    else if(status==='failed')main=`<span class="tag sync-failed-tag">SYNC STOPPED</span><h3 class="sync-status-title">${full?'本次全量核对未完成。':'本次同步未完成。'}</h3><p>${esc(failureText(job))}</p>${job.message==='invalid_data'&&!supportedSyncerReceipt(job)?'<p><a class="btn" href="/downloads/haidou-setup.exe?v=0.10.4">下载新版同步器 ↗</a></p>':''}${syncWork(job)}${syncCounters(job)}`;
    else if(status==='expired')main=`<span class="tag">SESSION EXPIRED</span><h3 class="sync-status-title">本次同步任务已过期。</h3><p>已保存的战绩会保留。核对游戏客户端后，重新发起同步即可。</p>${syncWork(job)}${syncCounters(job)}`;
    else if(status==='paused')main='<span class="tag">CHECK PAUSED</span><h3 class="sync-status-title">已达到本次网页查询时限。</h3><p>网页已停止轮询。你可以重新查看任务状态；关闭此窗口不会取消同步器正在执行的工作。</p>';
    else if(status==='unavailable')main='<span class="tag">SESSION UNAVAILABLE</span><h3 class="sync-status-title">这条同步任务已无法读取。</h3><p>任务可能已过期或不属于当前登录账号。可以重新发起同步。</p>';
    else main=`<div class="sync-step ${Number(job.version)>0?'done':'running'}"><span class="step-number num">01</span><div><h3>${Number(job.version)>0?'已收到同步器启动回执':'等待同步器启动回执'}</h3><small>浏览器可能会询问是否打开海斗同步器</small></div></div><div class="sync-step ${job.identity?'done':Number(job.version)>0?'running':''}"><span class="step-number num">02</span><div><h3>${job.identity?'已识别 '+esc(accountName(job.identity)):'读取当前游戏身份'}</h3><small>${job.identity?esc(job.identity.platform_id):'先在英雄联盟客户端登录目标游戏账号'}</small></div></div><div class="sync-step ${status==='ready'?'running':''}"><span class="step-number num">03</span><div><h3>${status==='ready'?'正在读取并保存战绩':'等待同步结算'}</h3><small>补齐缺失记录，保留已保存的对局</small></div></div>${status==='ready'?syncFeedback(job)+syncCounters(job):''}${launchAction}${noReceipt?`<div class="launch-notice"><strong>尚未收到启动回执</strong><p>${hasLaunchTicket()?'可以直接点击“打开同步器”再次尝试，无需新建任务。':'启动票据已过期或无法恢复，请重新发起同步。'} 也请检查浏览器的外部应用提示及游戏客户端。</p><a class="text-link" href="/downloads/haidou-setup.exe">下载 Windows 同步器 ↗</a><button class="text-link" data-action="retry-sync">重新发起 →</button></div>`:''}`;
    $('#syncContent').innerHTML=`<div class="dialog-head"><div><span class="eyebrow">ONE SHOT. ZERO STAY.</span><h2 id="syncTitle">${state.syncCreating?'准备同步':esc(syncStateLabel(job))}</h2></div><button class="close-button" data-action="close-sync" aria-label="关闭同步状态">×</button></div><div class="dialog-body"><div class="sync-live" role="status" aria-live="polite">${state.syncCreating?'正在申请一次性启动票据':esc(syncStateLabel(job))}</div>${full?`<div class="sync-full-note"><strong>全量核对 · 从第一页补漏</strong><p>${esc(accountName(state.accounts.find(a=>a.id===(job?.expected_account_id||syncRequest.accountID))))} · 扫描客户端当前可查的历史，不删除已有旧战绩。${['failed','expired','unavailable'].includes(status)?'本次核对尚未完成；重新发起会继续使用全量模式，已保存记录会保留。':''}</p></div>`:''}${status!=='needs_binding'?bindingReceipt(job):''}${main}${state.syncError&&job?`<p class="inline-error" role="alert">${esc(state.syncError)}</p>`:''}<div class="dialog-actions"><button class="btn" data-action="close-sync">${status==='completed'?'查看战绩':'关闭状态窗口'}</button>${['failed','expired','unavailable'].includes(status)||(full&&status==='completed'&&!syncComplete(job))||(!job&&!state.syncCreating)?`<button class="btn btn-lime" data-action="retry-sync">${full?'重新核对全部历史':'重新发起同步'} ↻</button>`:status==='paused'?'<button class="btn btn-lime" data-action="resume-sync">重新查看状态 ↻</button>':''}</div><p class="sync-subnote">关闭窗口只停止网页查询，不会向同步器发送取消。${job?.expires_at?'任务有效期至 '+date(job.expires_at,true)+'。':''}</p></div>`;
    if(focusAction){const same=[...$('#syncDialog').querySelectorAll('[data-action]')].find(b=>b.dataset.action===focusAction);same?.focus({preventScroll:true});}
    ArcadeUI.sync(job,{onClose:()=>$('#syncDialog').close(),onReopen:resumeSync});
  }
  function syncCounters(job){return `<div class="sync-counters"><span>已扫描<strong class="num">${fmt(job.scanned,0)}</strong></span><span>已读页数<strong class="num">${fmt(job.pages,0)}</strong></span><span>已确认保存<strong class="num">${fmt(job.uploaded,0)}</strong></span><span>已存在 / 跳过<strong class="num">${fmt(job.skipped,0)}</strong></span></div><p class="sync-subnote">本次任务已确认的数量，不代表全部历史。已保存的战绩会保留，重新同步会识别已有记录。</p>`;}
  function chooseSyncMode(){
    if(state.auth!=='signed-in'){openAuth();return;}
    const dialog=$('#syncModeDialog');
    if(!dialog){toast('网页已更新，请刷新后选择同步方式。');return;}
    if(dialog.open||state.syncCreating||state.user?.setup_required)return;
    const accountID=state.account, target=state.accounts.find(a=>a.id===accountID);
    if(!target&&(state.loading||state.error)){
      toast(state.error?'暂时无法读取绑定账号，正在重试。':'正在读取绑定账号，请稍后再点同步。');
      if(state.error&&!state.loading)loadAccounts();
      return;
    }
    const session=accountSessionVersion;
    $('#syncModeTarget').textContent=target?'当前游戏账号 · '+accountName(target)+' · '+target.platform_id:'请先在这台电脑上登录 LOL，首次导入时会请你确认游戏账号。';
    $('#syncRecentLabel').textContent=target?'同步新增战绩':'首次导入战绩';
    $('#syncRecentHint').textContent=target?'优先读取最近对局，补上新战绩。':'绑定后，补齐客户端当前可查的海斗战绩。';
    dialog.querySelector('[value="full"]').hidden=!target;
    dialog.returnValue='';
    dialog.addEventListener('close',()=>{
      const mode=dialog.returnValue;
      if(!['incremental','full'].includes(mode)||session!==accountSessionVersion||state.auth!=='signed-in'||state.user?.setup_required)return;
      if(state.account!==accountID||(mode==='full'&&!target)){toast('游戏账号已变化，请重新选择同步方式。');return;}
      createSync(false,mode,accountID);
    },{once:true});
    dialog.showModal();
  }
  async function confirmFullSync(accountID){
    if(state.auth!=='signed-in'){openAuth();return;}if(fullConfirmBusy||state.syncCreating)return;
    const target=state.accounts.find(a=>a.id===accountID);if(!target||accountID!==state.account)return;
    const session=accountSessionVersion;fullConfirmBusy=true;
    try{
      const confirmed=await ArcadeUI.confirm({title:'重新核对全部历史？',message:`将核对 ${accountName(target)}（${target.platform_id}）。请先在游戏客户端登录这个账号。同步器会从第一页扫描客户端当前可查的历史，补齐遗漏，不删除已有旧战绩。已保存的对局会识别并保留，核对可能需要几分钟。`,accept:'开始全量核对'});
      if(!confirmed||session!==accountSessionVersion||state.auth!=='signed-in')return;
      if(state.account!==accountID||!state.accounts.some(a=>a.id===accountID)){toast('所选游戏账号已变化，请重新核对后发起。');return;}
      await createSync(false,'full',accountID);
    }finally{fullConfirmBusy=false;}
  }
  function retrySync(){const job=state.sync,mode=job?.mode||syncRequest.mode,target=mode==='full'?(job?.expected_account_id||syncRequest.accountID):state.account;createSync(syncFresh,mode,target);}
  async function createSync(fresh=false,mode='incremental',accountID=state.account) {
    if(state.auth!=='signed-in'){openAuth();return;}if(state.syncCreating)return;
    if(mode==='full'&&(fresh||!accountID||!state.accounts.some(a=>a.id===accountID))){toast('请在个人中心选择要核对的已绑定游戏账号。');return;}
    const requestSession=accountSessionVersion,requestUser=state.user.id;
    syncRequest={mode:mode==='full'?'full':'incremental',accountID:fresh?'':accountID};
    stopPolling();clearLaunchTicket();const current=syncEpoch;syncFresh=fresh;state.sync=null;state.syncError='';state.syncCreating=true;drawSync();if(!$('#syncDialog').open)$('#syncDialog').showModal();
    try {
      const body={queue_id:2400};if(!fresh&&accountID)body.account_id=accountID;if(syncRequest.mode==='full')body.mode='full';
      const requestedAt=Date.now(),ticket=await api('sync/tickets',{method:'POST',body});
      if(requestSession!==accountSessionVersion||requestUser!==state.user?.id||state.auth!=='signed-in')return;
      if(typeof ticket.sync_id!=='string'||typeof ticket.ticket!=='string')throw new Error('服务返回的启动票据不完整，请重新发起。');
      saveSync(ticket.sync_id);if(current!==syncEpoch||!$('#syncDialog').open)return;
      syncStart=Date.now();syncDeadline=syncStart+10*60*1000;
      launchTicket={id:ticket.sync_id,url:'haidou://sync?ticket='+encodeURIComponent(ticket.ticket),expiresAt:requestedAt+Math.min(60,Math.max(0,Number(ticket.expires_in)||60))*1000};
      state.sync={id:ticket.sync_id,state:'started',version:0,mode:syncRequest.mode,expected_account_id:syncRequest.accountID,expires_at:new Date(launchTicket.expiresAt).toISOString()};
      launchExpiryTimer=setTimeout(()=>{clearLaunchTicket();if($('#syncDialog').open)drawSync();},Math.max(0,launchTicket.expiresAt-Date.now()));
      state.syncCreating=false;drawSync();
      // This path runs only in response to the user's Sync / Retry click. Never on page load or polling.
      try{if(hasLaunchTicket())window.location.assign('haidou://sync?ticket='+encodeURIComponent(ticket.ticket));}catch{state.syncError='浏览器未能自动打开外部应用。请直接点击“打开同步器”；需要时先安装同步器。';drawSync();}
      pollSync(ticket.sync_id,current);
    }catch(error){if(current!==syncEpoch)return;state.syncCreating=false;state.syncError=error.message;drawSync();}
    finally{state.syncCreating=false;}
  }
  async function resumeSync(){
    if(state.auth!=='signed-in'){openAuth();return;}const id=state.sync?.id||storedSync();if(!id){toast('本次会话没有可恢复的同步任务。');return;}
    if(!state.sync)restoreSyncRequest(id);
    stopPolling();clearLaunchTicket();const current=syncEpoch;syncStart=Date.now();syncDeadline=syncStart+10*60*1000;state.syncError='';if(state.sync?.state==='paused')state.sync=null;drawSync();if(!$('#syncDialog').open)$('#syncDialog').showModal();await pollSync(id,current);
  }
  function syncPollingEnded(id){
    if(Date.now()<syncDeadline)return false;
    const job=state.sync||{id};state.sync={...job,state:effectiveSyncState(job)==='expired'?'expired':'paused'};drawSync();return true;
  }
  async function pollSync(id,current){
    if(current!==syncEpoch||!$('#syncDialog').open)return;
    if(syncPollingEnded(id))return;
    try {
      const job=await api('sync/'+encodeURIComponent(id));if(current!==syncEpoch||!$('#syncDialog').open)return;
      // A polling response can arrive after a newer confirmation response.
      if(state.sync?.id===job.id&&Number.isFinite(state.sync.version)&&job.version<state.sync.version){syncTimer=setTimeout(()=>pollSync(id,current),3000);return;}
      const wasTerminal=state.sync?.id===job.id&&state.sync?.state===job.state&&['completed','failed'].includes(job.state);state.sync=job;state.syncError='';
      if(job.mode==='full'){syncRequest={mode:'full',accountID:job.expected_account_id||syncRequest.accountID};syncFresh=false;saveSync(job.id);}else if(job.mode==='incremental'){syncRequest={mode:'incremental',accountID:job.expected_account_id||job.account_id||state.account};saveSync(job.id);}
      // Follow the claimed task's fixed server deadline, including long backfills.
      // Reopening the dialog only resumes observation; it never renews the job.
      const expires=Date.parse(job.expires_at);if(Number(job.version)>0&&Number.isFinite(expires))syncDeadline=expires;
      const status=effectiveSyncState(job);if(status==='expired')state.sync={...job,state:'expired'};drawSync();if(state.view==='settings')render();
      if(['completed','failed','expired'].includes(status)){
        if(!wasTerminal&&(status==='completed'||status==='failed'&&job.account_id)){
          await loadAccounts(job.account_id||state.account);
          const result=status==='failed'?'本次同步未完成，已保存的战绩会保留':syncComplete(job)?'同步完成':'本次同步已结束，尚未全部完成';
          toast(state.error||state.profileError||state.matchError?result+'，网页数据暂未刷新，请稍后重试。':result+'，已刷新当前账号的数据。');
        }
        return;
      }
    }catch(error){
      if(current!==syncEpoch||!$('#syncDialog').open)return;
      if(error.status===401)return;
      if(error.status===404||error.status===410){state.sync={...state.sync,id,state:'unavailable'};state.syncError='';drawSync();return;}
      state.syncError='网页暂时无法读取任务回执。'+error.message+' 正在自动重新查询；同步器可能仍在继续，已确认保存的数量暂时保留。';drawSync();
    }
    if(syncPollingEnded(id))return;
    syncTimer=setTimeout(()=>pollSync(id,current),3000);
  }
  async function confirmBinding(){
    if(confirmBusy||!state.sync?.id||effectiveSyncState(state.sync)!=='needs_binding')return;
    if(state.sync.mode==='full'||syncRequest.mode==='full'){toast('全量核对只用于原先选中的账号，请核对游戏客户端后重新发起。');return;}
    const id=state.sync.id,current=syncEpoch;
    confirmBusy=true;state.syncError='';drawSync();
    try{const job=await api('sync/'+encodeURIComponent(id)+'/confirm',{method:'POST',body:{}});if(current!==syncEpoch||state.sync?.id!==id)return;if(!Number.isFinite(state.sync.version)||job.version>=state.sync.version)state.sync=job;state.syncError='';if($('#syncDialog').open)drawSync();}
    catch(error){if(current!==syncEpoch)return;state.syncError=error.message;if($('#syncDialog').open)drawSync();}
    finally{confirmBusy=false;if($('#syncDialog').open)drawSync();}
  }
  document.addEventListener('click',event=>{
    const supportLink=event.target.closest('a[data-view]');
    if(supportLink&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey&&event.button===0){event.preventDefault();navigate(supportLink.dataset.view);return;}
    const heroLink=event.target.closest('a[data-champion-history],a[data-champion-back]');
    if(heroLink&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey&&event.button===0){event.preventDefault();saveNavigation();navigate(heroLink.hasAttribute('data-champion-back')?'dashboard':'champions',heroLink.dataset.championHistory||'');return;}
    const destination=event.target.closest('a.match-open,a[data-record-link]');if(destination)saveNavigation();
    const briefButton=event.target.closest('[data-brief]');if(briefButton){const id=briefButton.dataset.brief,open=!expandedMatches.has(id);if(open)expandedMatches.add(id);else expandedMatches.delete(id);briefButton.setAttribute('aria-expanded',String(open));briefButton.textContent=open?'收起简报 ▴':'简报 ▾';const box=document.getElementById('brief-'+id);if(box)box.hidden=!open;if(open)mountBriefs();return;}
    const briefRetry=event.target.closest('[data-brief-retry]');if(briefRetry){matchBrief.retry(state.matches.find(m=>m.game_id===briefRetry.dataset.briefRetry));return;}
    const insightTab=event.target.closest('[data-insight-tab]');if(insightTab){const y=scrollY;InsightsUI.setTab(insightTab.dataset.insightTab);render();requestAnimationFrame(()=>scrollTo(0,y));return;}
    const peer=event.target.closest('[data-peer]');if(peer){markFriend(peer);return;}
    const honorButton=event.target.closest('[data-stranger-honor]');if(honorButton){detectStrangerHonor(honorButton);return;}
    const launch=event.target.closest('a[data-action="launch-sync"]');
    if(launch){if(!hasLaunchTicket()){event.preventDefault();clearLaunchTicket();drawSync();toast('启动票据已过期，请重新发起同步。');}return;}
    const button=event.target.closest('button');if(!button||button.disabled)return;
    if(button.dataset.championOrder){ChampionHistory.changeOrder(button,state.profile,state.version,{loading:state.loading,error:state.profileError});return;}
    if(button.dataset.view){historyLoadRun++;state.allLoading=false;navigate(button.dataset.view,button.dataset.sectionTab);return;}
    if(button.dataset.history){state.history=button.dataset.history;render();return;}
    if(button.dataset.account){selectAccount(button.dataset.account);return;}
    switch(button.dataset.action){
      case 'quick-feedback':navigation.closeMenu();siteSupport.openQuick(location.hash,button);break;
      case 'login':openAuth();break;
      case 'account-settings':navigate('settings');break;
      case 'change-password':navigation.closeMenu();accountTools.openPassword();break;
      case 'close-auth':ArcadeUI.close($('#authDialog'));break;
      case 'close-detail':detailEpoch++;$('#detailDialog').close();break;
      case 'close-sync':stopPolling();clearLaunchTicket();$('#syncDialog').close();if(state.sync?.state==='completed')navigate('dashboard');break;
      case 'sync':chooseSyncMode();break;
      case 'full-sync':confirmFullSync(button.dataset.syncAccount);break;
      case 'bind':createSync(true);break;
      case 'retry-sync':retrySync();break;
      case 'resume-sync':resumeSync();break;
      case 'confirm-binding':confirmBinding();break;
      case 'more':loadMore();break;
      case 'load-all':loadAllHistory();break;
      case 'refresh':if(state.auth==='signed-in')loadAccounts();else initSession();break;
      case 'reconnect':initSession();break;
      case 'logout':logout(button);break;
    }
  });
  function setCompanionBusy(busy){
    document.querySelectorAll('[data-peer]').forEach(b=>b.disabled=busy);
    const status=$('.friend-update-status');if(status)status.hidden=!busy;
    const stamp=$('.stranger-stamp');
    if(stamp)stamp.disabled=busy||state.loading||stamp.parentElement.getAttribute('aria-busy')==='true';
  }
  async function detectStrangerHonor(button){
    const data=state.insights;
    if(button.disabled||companionUpdateBusy||state.loading||state.auth!=='signed-in'||!data)return;
    const generation=++honorRun,scope=epoch,session=accountSessionVersion;
    const current=()=>generation===honorRun&&scope===epoch&&session===accountSessionVersion&&state.auth==='signed-in'&&data===state.insights;
    FriendsUI.setHonor(data,{reason:'loading'});
    try{
      const result=await api('stranger-honor?'+query(),{auth:false});
      if(!current())return;
      const validRank=result?.reason==='ranked'&&Array.isArray(result.items)&&result.items.length>0&&result.items.every(p=>p&&Number.isInteger(p.games)&&p.games>=2);
      if(!validRank&&!['no_matches','friends_unavailable'].includes(result?.reason))throw Error('检测结果不完整，请重试。');
      FriendsUI.setHonor(data,result);
    }catch(error){
      if(!current())return;
      if(error.status===401){expireSession();return;}
      FriendsUI.setHonor(data,{reason:'error',message:error.message});
    }
  }
  async function markFriend(button){
    if(companionUpdateBusy||button.disabled)return;
    honorRun++;FriendsUI.setHonor(state.insights,null);
    companionUpdateBusy=true;setCompanionBusy(true);
    const accountID=state.account,version=epoch,q=query(),wasOpen=$('.companion-list')?.open;
    const current=()=>version===epoch&&accountID===state.account;
    try{
      await api('companions',{method:'POST',body:{account_id:accountID,puuid:button.dataset.peer,is_friend:button.dataset.friend==='true'}});
      if(!current())return;
      const d=await api('insights?'+q);if(!current())return;
      state.insights=d;const y=scrollY;companionUpdateBusy=false;render();if(wasOpen&&$('.companion-list'))$('.companion-list').open=true;requestAnimationFrame(()=>scrollTo(0,y));
    }catch(e){if(current())toast(e.message);}
    finally{companionUpdateBusy=false;setCompanionBusy(false);}
  }
  document.addEventListener('scroll',event=>{
    const list=event.target;if(list?.id!=='matchList'||!event.isTrusted||state.loading||state.moreBusy||state.allLoading||state.moreError||!state.cursor)return;
    // Ignore scroll events produced by restoring the remembered position after a render.
    const last=historyScroll.get(historyScope())||0,y=list.scrollTop;historyScroll.set(historyScope(),y);
    if(y>last+1&&list.scrollHeight-y-list.clientHeight<120)loadMore();
  },true);
  window.addEventListener('pagehide',saveNavigation);
  $('#authForm').addEventListener('submit',submitAuth);
  $('#accountSelect').addEventListener('change',event=>selectAccount(event.target.value));
  $('#majorVersionSelect').addEventListener('change',event=>{const v=event.target.value;state.version=v==='all'||v==='unknown'?v:v+'.*';state.history='all';loadScope();});
  $('#versionSelect').addEventListener('change',event=>{state.version=event.target.value;state.history='all';loadScope();});
  $('#syncDialog').addEventListener('close',()=>{stopPolling();clearLaunchTicket();});
  $('#detailDialog').addEventListener('close',()=>{detailEpoch++;});
  $('#authDialog').addEventListener('close',()=>{$('#password').value='';});
  const authAssist=AuthAssist.create({requestReset:body=>api('auth/recovery/confirm',{method:'POST',body,auth:false}),requestCode:body=>api('auth/recovery/request',{method:'POST',body,auth:false}),sessionGeneration:()=>accountSessionVersion,onReset:()=>passwordReauthenticate('密码已重置，请使用新密码登录。'),onUncertain:message=>passwordReauthenticate(message)});
  const onboarding=AccountOnboarding.create({request:api,getUser:()=>state.user,onPassword:()=>accountTools.openPassword(),onRefresh:initSession,onLogout:logout,isCurrent:()=>accountSessionVersion,onProvisioned:()=>adminConsole.refresh()});
  const siteSupport=SiteSupport.create({api,getUser:()=>state.auth==='signed-in'?state.user:null,sessionGeneration:()=>accountSessionVersion,onLogin:openAuth});
  const adminConsole=AdminConsole.create({request:api,getUser:()=>state.user,isCurrent:()=>accountSessionVersion,onProvision:()=>onboarding.open(),feedback:siteSupport});
  const accountTools=AccountTools.create({
    request:body=>api('auth/password',{method:'POST',body}),
    isAuthenticated:()=>state.auth==='signed-in',
    sessionGeneration:()=>accountSessionVersion,
    onLogin:openAuth,
    onChanged(){passwordReauthenticate('密码已修改，请使用新密码重新登录。');},
    onReauthenticate:passwordReauthenticate
  });
  const memberCenter=MemberCenter.create({api,getUser:()=>state.auth==='signed-in'?state.user:null,legacySettings:settings,sessionGeneration:()=>accountSessionVersion,onLogin:openAuth,toast,
    onSaved(user){state.user=user;render();memberCenter.render();},
    onLogoutAll(){accountSessionVersion++;saveSync('');expireSession();$('#toasts').replaceChildren();toast('所有设备已退出，请重新登录。');openAuth();}
  });
  const publicRegistration=PublicRegistration.create({api,getUser:()=>state.auth==='signed-in'?state.user:null,sessionGeneration:()=>accountSessionVersion,onBound:initSession,onLogin:openAuth,toast});
  const memberRanks=MemberRanks.create({api,getUser:()=>state.auth==='signed-in'?state.user:null,sessionGeneration:()=>accountSessionVersion,onLogin:openAuth});
  function passwordReauthenticate(message){const username=state.user?.username||$('#username').value;saveSync('');state.sync=null;expireSession();$('#username').value=username;$('#toasts').replaceChildren();toast(message);openAuth();$('#authHelp').textContent=message;}
  document.querySelectorAll('[data-icon]').forEach(el=>{el.innerHTML=icon(el.dataset.icon);});
  // A report-menu link requests the existing confirmation; only accepting it logs out.
  const accountNavigation=new URL(location.href),requestLogout=accountNavigation.searchParams.get('logout')==='1';
  if(requestLogout){accountNavigation.searchParams.delete('logout');history.replaceState(null,'',accountNavigation.pathname+accountNavigation.search+accountNavigation.hash);}
  initSession().then(()=>{if(requestLogout&&state.auth==='signed-in')logout(document.querySelector('[data-account-menu-action="logout"]'));});
})();
