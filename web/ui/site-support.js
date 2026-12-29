(() => {
 'use strict';
 const esc=GameUI.esc,repo='https://github.com/1258224776/lol-match-journal',issue=repo+'/issues/new?template=bug_report.yml';
 const categories={augment:'海克斯强化',item:'装备与合成',champion:'英雄与皮肤',map:'地图与城邦',patch:'版本公告',experience:'界面与使用体验',feature:'功能建议',other:'其他'};
 const mailStates={pending:'邮件排队中',sending:'邮件发送中',sent:'邮件已提交',failed:'邮件待重试'};
 const link=(url,text,cls='btn btn-dark')=>`<a class="${cls}" href="${url}" target="_blank" rel="noopener noreferrer">${text} ↗</a>`;
 const date=v=>new Date(v).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
 function about(){return `<section class="support-about"><div class="support-hero"><div><span class="eyebrow">MADE FOR FRIENDS / 海斗数据</span><h2>打得尽兴。<br>记得<span>漂亮。</span></h2><p>把一起打过的海斗，变成随时能翻的战绩册。</p><div class="support-actions">${link(repo,'去 GitHub 点个 Star ☆','btn btn-lime')}<a class="text-link" href="#/feedback">一起把它变好 →</a></div></div><div class="support-hero-art" aria-hidden="true"><b class="num">H×</b><span>PLAY. SYNC.<br>REPEAT.</span><i>FRIENDS<br>ONLY!</i></div></div><div class="support-features">${[['01','你的战绩，有迹可循。','完整结算、英雄场数、伙伴记录与个人能力图。'],['02','资料有版本，选择有依据。','海克斯胜率、装备合成、英雄图鉴与版本公告。'],['03','朋友的高光，一起上榜。','场数、伤害和承伤排行，以及自己的昵称与头像。']].map(([n,t,p])=>`<article><span class="num">${n}/</span><h3>${t}</h3><p>${p}</p></article>`).join('')}</div><section class="support-start"><div><span class="eyebrow">THREE STEPS / 开始使用</span><h2>打完了？<br>把战绩带回来。</h2></div><ol><li><b class="num">01</b><div><h3>登录 LOL 客户端</h3><p>在 Windows 登录目标游戏账号，停留在大厅。</p></div></li><li><b class="num">02</b><div><h3>安装同步器，点「同步战绩」</h3><p>允许浏览器打开同步器，首次使用确认游戏账号绑定。</p></div></li><li><b class="num">03</b><div><h3>补齐新对局，随时复盘</h3><p>同步完成后程序退出。下次打完，再点一次即可。</p></div></li></ol></section><div class="support-project"><div><span class="eyebrow">BUILT IN THE OPEN</span><h2>你的一个 Star，<br>也是继续迭代的动力。</h2><p>代码、更新和程序问题都在 GitHub。发现资料写错了，就在站内告诉我。</p></div><div class="support-actions">${link(repo,'项目主页 / Star ☆','btn btn-lime')}${link(issue,'提交程序 BUG')}<a class="btn" href="#/feedback">纠错与建议 →</a></div></div></section>`;}
 window.SiteSupport={repo,issue,create({api,getUser,sessionGeneration,onLogin}){
  let generation=0,root=null,kind='',context='',page=1,status='all',admin=false,busy=false,draft=null,retryKey='',retryBody='';
  let quickDialog=null,quickOpener=null,quickMode='bug',quickDraft=null,quickBusy=false,quickRetryKey='',quickRetryBody='',quickPage=1,quickGen=0;
  const quickModes={
   bug:{label:'程序 BUG',sub:'报错 / 卡顿 / 同步异常',titlePh:'例如：点某个英雄战绩没反应，或页面显示错位',bodyPh:'写下你在哪一步遇到异常、实际看到了什么，方便我快速定位修复。',submit:'提交 BUG 报告 ↗'},
   correction:{label:'数据纠错',sub:'装备 / 海克斯 / 统计有误',titlePh:'例如：某海克斯效果描述或装备归属有误',bodyPh:'现在显示什么、你核对后正确的应该是什么？',submit:'提交数据纠错 ↗'},
   suggestion:{label:'功能建议',sub:'想要的新功能 / 体验优化',titlePh:'例如：希望增加某个筛选或快捷入口',bodyPh:'现在哪里不顺手，或者希望加上什么功能？',submit:'发送优化建议 ↗'}
  };
  function parseRoute(hash){
   const [view,tab]=String(hash||'').replace(/^#\/?/,'').split('?')[0].split('/');
   if(!/^(dashboard|leaderboard|guides|library|skins|rankings|settings|champions|about|feedback)$/.test(view))return {loc:'#/dashboard',view:'dashboard',tab:''};
   let loc='#/'+view;
   if(/^[a-z0-9_-]{1,40}$/i.test(tab||''))loc+='?tab='+encodeURIComponent(tab);
   return {loc,view,tab:tab||''};
  }
  function inferCategory(view,tab,mode){
   if(mode==='bug')return 'experience';
   if(mode==='suggestion')return 'feature';
   if(view==='skins'||view==='champions')return 'champion';
   if(view==='leaderboard')return 'augment';
   if(view==='guides')return tab==='rules'?'map':'augment';
   if(view==='library')return tab==='items'?'item':tab==='notices'?'patch':'champion';
   return 'experience';
  }
  function envTag(){return (innerWidth<768?'手机端 ':'桌面端 ')+innerWidth+'×'+innerHeight;}
  function closeQuick(){
   if(quickDialog?.open)quickDialog.close();
   quickGen++;quickBusy=false;quickRetryKey='';quickRetryBody='';
  }
  function ensureQuickDialog(){
   if(quickDialog&&quickDialog.isConnected)return quickDialog;
   const d=document.createElement('dialog');
   d.id='quickFeedbackDialog';
   d.className='feedback-dialog quick-feedback-dialog';
   d.setAttribute('aria-labelledby','quickFeedbackTitle');
   document.body.appendChild(d);
   d.addEventListener('click',e=>{const r=d.getBoundingClientRect();if(e.target===d&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))d.close();});
   d.addEventListener('close',()=>{if(quickOpener?.isConnected)quickOpener.focus({preventScroll:true});});
   quickDialog=d;
   return d;
  }
  function renderQuick(routeInfo){
   const d=ensureQuickDialog(),gen=++quickGen,sess=sessionGeneration(),current=()=>quickGen===gen&&sess===sessionGeneration()&&d.isConnected;
   const modeCfg=quickModes[quickMode]||quickModes.bug;
   const v=quickDraft||{};
   const cat=v.category||inferCategory(routeInfo.view,routeInfo.tab,quickMode);
   const loc=v.location??routeInfo.loc;
   const user=getUser();
   const modeButtons=Object.entries(quickModes).map(([m,c])=>`<button type="button" class="qf-mode-btn${quickMode===m?' is-active':''}" data-qf-mode="${m}" aria-pressed="${quickMode===m}"><strong>${c.label}</strong><small>${c.sub}</small></button>`).join('');
   const writeBody=user?`<form id="quickFeedbackForm" class="feedback-form"><div class="qf-mode-row" role="group" aria-label="反馈类型">${modeButtons}</div><div class="qf-context-strip"><div><span>当前位置</span> <code>${esc(loc)}</code></div><span>自动附带：${esc(envTag())}</span></div><div class="feedback-field-grid"><label class="form-field feedback-wide">涉及模块<select name="category">${Object.entries(categories).map(([k,n])=>`<option value="${k}"${cat===k?' selected':''}>${n}</option>`).join('')}</select></label><label class="form-field feedback-wide">一句话概括<input name="title" minlength="4" maxlength="92" value="${esc(v.title||'')}" placeholder="${esc(modeCfg.titlePh)}" required></label><label class="form-field feedback-wide">具体说明<textarea name="body" minlength="10" maxlength="3900" rows="4" required placeholder="${esc(modeCfg.bodyPh)}">${esc(v.body||'')}</textarea></label><details class="qf-optional"${v.patch||v.entry?' open':''}><summary>补充信息（版本号 / 条目名，选填）</summary><div class="qf-optional-grid"><label class="form-field">游戏版本<input name="patch" maxlength="24" value="${esc(v.patch||'')}" placeholder="例如 26.23"></label><label class="form-field">涉及条目<input name="entry" maxlength="100" value="${esc(v.entry||'')}" placeholder="英雄 / 装备 / 海克斯名"></label></div></details></div><input type="hidden" name="location" value="${esc(loc)}"><div class="feedback-result" role="status" aria-live="polite"></div><div class="qf-footer"><button class="btn btn-lime" type="submit">${esc(modeCfg.submit)}</button><a class="qf-gh-link" href="${issue}" target="_blank" rel="noopener noreferrer">开发者？去 GitHub 提 Issue ↗</a></div></form>`:`<section class="feedback-login"><span class="num">PLAYER PASS / 快速反馈</span><h2>登录后，10 秒站内直提 BUG</h2><p>无需 GitHub 账号，提交后会生成编号并立即邮件通知站长，也能随时查看处理进度。</p><div class="feedback-login-actions"><button class="btn btn-lime" type="button" data-qf-login>登录并提交反馈 ↗</button><a class="qf-gh-link" href="${issue}" target="_blank" rel="noopener noreferrer">或直接去 GitHub 提 Issue ↗</a></div></section>`;
   d.innerHTML=`<header class="feedback-dialog-heading"><div><span class="eyebrow">BUG REPORT &amp; IDEAS / 快速反馈</span><h2 id="quickFeedbackTitle">遇到问题？直接告诉我</h2></div><button type="button" class="close-button" data-qf-close aria-label="关闭快速反馈">×</button></header><nav class="feedback-dialog-tabs" aria-label="反馈标签"><button type="button" class="active" data-qf-tab="write" aria-pressed="true" aria-controls="qfWrite">快速提交</button><button type="button" data-qf-tab="history" aria-pressed="false" aria-controls="qfHistory">我的反馈</button></nav><div id="qfWrite">${writeBody}</div><section id="qfHistory" class="feedback-history" hidden><header><span class="eyebrow">YOUR REPORTS</span><h2>我的反馈</h2><button type="button" class="text-link" data-qf-refresh>刷新 ↻</button></header><div class="feedback-records" aria-live="polite"></div></section>`;
   d.querySelector('[data-qf-close]')?.addEventListener('click',()=>d.close());
   d.querySelector('[data-qf-login]')?.addEventListener('click',()=>{d.close();onLogin();});
   d.querySelectorAll('[data-qf-tab]').forEach(btn=>btn.addEventListener('click',()=>{
    const writing=btn.dataset.qfTab==='write';
    d.querySelector('#qfWrite').hidden=!writing;d.querySelector('#qfHistory').hidden=writing;
    d.querySelectorAll('[data-qf-tab]').forEach(b=>{const act=b===btn;b.setAttribute('aria-pressed',String(act));b.classList.toggle('active',act);});
    if(!writing)loadQuickHistory();
   }));
   d.querySelectorAll('[data-qf-mode]').forEach(btn=>btn.addEventListener('click',()=>{
    const next=btn.dataset.qfMode;if(!quickModes[next]||next===quickMode)return;
    const f=d.querySelector('#quickFeedbackForm');
    if(f){quickDraft=Object.fromEntries(new FormData(f));delete quickDraft.category;}
    quickMode=next;renderQuick(routeInfo);
   }));
   const list=d.querySelector('#qfHistory .feedback-records');
   let qReadVer=0;
   async function loadQuickHistory(){
    const ver=++qReadVer,live=()=>current()&&ver===qReadVer;
    if(!getUser()){list.innerHTML='<p class="feedback-empty">登录后查看提交记录。</p>';return;}
    list.innerHTML='<p class="feedback-empty">正在读取反馈…</p>';
    try{
     const r=await api('feedback?'+new URLSearchParams({status:'all',page:quickPage}));
     if(!live())return;
     list.innerHTML=(r.items||[]).map(f=>`<article class="feedback-record"><div class="feedback-record-meta"><span class="report-state ${f.status==='resolved'?'resolved':''}">${f.status==='resolved'?'已处理':'待处理'}</span><time>${date(f.created_at)}</time></div><h3>${esc(f.title)}</h3><p>${f.title?.startsWith('[BUG]')?'程序 BUG':f.kind==='suggestion'?'优化建议':'内容纠错'} · ${esc(categories[f.category]||f.category)}${f.entry?' · '+esc(f.entry):''}${f.patch?' · '+esc(f.patch):''}</p><details><summary>查看内容与编号</summary><p class="feedback-body">${esc(f.body)}</p><p class="feedback-context">${esc(f.location||'未指定页面')}</p><code>#${esc(f.id)}</code></details><small>${esc(mailStates[f.notification]||'邮件状态待确认')}</small></article>`).join('')||'<p class="feedback-empty">还没有提交记录。发现异常或有想法，随时在这里告诉我。</p>';
     list.insertAdjacentHTML('beforeend',`<div class="feedback-pagination"><button type="button" class="btn small" data-qf-prev${quickPage<=1?' disabled':''}>←</button><span>${quickPage} / ${Math.max(1,Math.ceil(r.total/r.page_size))}</span><button type="button" class="btn small" data-qf-next${quickPage*r.page_size>=r.total?' disabled':''}>→</button></div>`);
     list.querySelector('[data-qf-prev]').onclick=()=>{quickPage--;loadQuickHistory();};
     list.querySelector('[data-qf-next]').onclick=()=>{quickPage++;loadQuickHistory();};
    }catch(e){if(live())list.innerHTML='<p class="feedback-empty">'+esc(e.message)+'</p>';}
   }
   d.querySelector('[data-qf-refresh]')?.addEventListener('click',loadQuickHistory);
   const form=d.querySelector('#quickFeedbackForm');
   if(!form)return;
   form.addEventListener('input',()=>{quickDraft=Object.fromEntries(new FormData(form));});
   form.onsubmit=async e=>{
    e.preventDefault();if(quickBusy)return;
    const raw=Object.fromEntries(new FormData(form));
    Object.keys(raw).forEach(k=>{raw[k]=String(raw[k]||'').trim();});
    const isBug=quickMode==='bug';
    let title=raw.title;
    if(isBug&&!/^\[BUG\]/i.test(title))title=('[BUG] '+title).slice(0,100);
    let body=raw.body;
    if(isBug&&!body.includes('[环境:'))body=(body+'\n\n[环境: '+envTag()+']').slice(0,4000);
    const payload={kind:quickMode==='suggestion'?'suggestion':'correction',category:raw.category||'experience',patch:raw.patch||'',entry:raw.entry||'',title,body,location:raw.location||routeInfo.loc};
    const keyText=JSON.stringify(payload);
    if(quickRetryBody!==keyText){quickRetryBody=keyText;quickRetryKey=crypto.randomUUID();}
    const result=form.querySelector('.feedback-result');
    quickBusy=true;form.querySelectorAll('input,select,textarea,button').forEach(el=>el.disabled=true);
    result.textContent='正在提交反馈…';
    try{
     const r=await api('feedback',{method:'POST',body:{...payload,request_id:quickRetryKey}});
     if(!current())return;
     if(!r.report?.id)throw Error('无法确认提交结果，请切到「我的反馈」查看。');
     result.textContent='已收到！编号 #'+r.report.id+'，站长将收到邮件提醒。';
     form.reset();quickDraft=null;quickRetryKey='';quickRetryBody='';quickPage=1;
    }catch(err){if(current())result.textContent=err.message;}
    finally{if(current()){quickBusy=false;form.querySelectorAll('input,select,textarea,button').forEach(el=>el.disabled=false);}}
   };
  }
  function openQuick(hash,opener){
   quickOpener=opener||document.activeElement;
   const info=parseRoute(hash||location.hash);
   if(!quickDraft)quickMode='bug';
   const d=ensureQuickDialog();
   renderQuick(info);
   if(!d.open)d.showModal();
  }
  const shell=()=>'<section id="siteSupport" class="site-support"></section>';
  function invalidate(){root?.querySelector('.feedback-dialog')?.close();generation++;root=null;busy=false;draft=null;retryKey='';retryBody='';}
  function capture(hash){const [view,tab]=String(hash||'').replace(/^#\/?/,'').split('?')[0].split('/');if(/^(dashboard|leaderboard|guides|library|skins|rankings|settings|champions)$/.test(view)){context='#/'+view;if(/^[a-z0-9_-]{1,40}$/i.test(tab||''))context+='?tab='+encodeURIComponent(tab);}}
  function mount(el,type){invalidate();root=el;kind=type;admin=false;page=1;status='all';render();}
  function mountAdmin(el){invalidate();root=el;kind='feedback';admin=true;page=1;status='open';render();}
  function formHTML(){const v=draft||{};return `<form id="contentFeedbackForm" class="feedback-form"><header><span class="eyebrow">CONTENT CHECK / 反馈与建议</span><h2>哪里能更好，<br>直接<span>告诉我。</span></h2><p>选「内容纠错」或「优化建议」，写下你的发现和想法。</p></header><div class="feedback-field-grid"><label class="form-field feedback-wide">反馈类型<select name="kind"><option value="correction"${v.kind!=='suggestion'?' selected':''}>内容纠错</option><option value="suggestion"${v.kind==='suggestion'?' selected':''}>优化建议</option></select></label><label class="form-field">涉及模块<select name="category">${Object.entries(categories).map(([k,n])=>`<option value="${k}"${v.category===k?' selected':''}>${n}</option>`).join('')}</select></label><label class="form-field">游戏版本<input name="patch" maxlength="24" value="${esc(v.patch||'')}" placeholder="例如 26.23，可不填"></label><label class="form-field feedback-wide">涉及条目<input name="entry" maxlength="100" value="${esc(v.entry||'')}" placeholder="例如装备或海克斯名称，可不填"></label><label class="form-field feedback-wide">一句话概括<input name="title" minlength="4" maxlength="100" value="${esc(v.title||'')}" placeholder="例如：升级装备归属有误，或希望增加收藏功能" required></label><label class="form-field feedback-wide">详细说明与建议<textarea name="body" minlength="10" maxlength="4000" rows="6" required placeholder="纠错：现在显示什么、正确的应该是什么。建议：哪里不方便、你希望怎样改进。">${esc(v.body||'')}</textarea></label><label class="form-field feedback-wide">发现问题的页面<input name="location" maxlength="500" value="${esc(v.location??context)}" placeholder="#/library?tab=items"></label></div><p class="feedback-form-note">提交后生成反馈编号，并邮件通知站长。</p><div class="feedback-result" role="status"></div><button class="btn btn-lime" type="submit">发送反馈与建议 ↗</button></form>`;}
  function landingHTML(){return `<div class="feedback-routing"><article><span class="feedback-route-no num">01 / BUG</span><h2>程序问题，一起解决。</h2><p>程序异常、内存占用、同步失败，到 GitHub 留下问题。</p>${link(issue,'去 GitHub 提 BUG','btn btn-dark')}</article><article class="is-content"><span class="feedback-route-no num">02 / IDEAS</span><h2>有错误？有想法？</h2><p>资料纠错、功能建议、布局优化，都可以直接告诉我。</p><button class="btn btn-dark" type="button" data-feedback-open aria-haspopup="dialog" aria-controls="feedbackDialog">填写反馈与建议 ↗</button></article></div><section class="feedback-story" aria-label="项目来历与联系"><article><span class="eyebrow">OUR STORY / 从这里开始</span><h2>从朋友的战绩册开始。</h2><p>海斗数据最初是给自己和朋友做的一本战绩册：留下打过的对局，记住一起开黑的人，也把英雄、装备和海克斯资料放到一起，方便随时翻看。</p><p>现在，项目已经开源。我会继续打磨它，也欢迎你在使用时留下发现，让这本战绩册越用越顺手。</p><a class="text-link" href="${repo}" target="_blank" rel="noopener noreferrer">看看项目，点个 Star ☆ ↗</a></article><article><span class="eyebrow">NEXT CHAPTER / 一起往前</span><h2>下一步，听听你的想法。</h2><p>哪里不方便，想加什么功能，或者觉得怎样会更好看，都欢迎提建议。小小的改进，也能让下一次使用更舒服。</p><p>如果你希望这个网站走得更远，想参与开发、交流合作，或有想和我聊的计划，可以直接发邮件给我。</p><a class="feedback-email" href="mailto:1258224776@qq.com">1258224776@qq.com <span aria-hidden="true">↗</span></a></article></section><dialog id="feedbackDialog" class="feedback-dialog" aria-labelledby="feedbackDialogTitle"><header class="feedback-dialog-heading"><div><span class="eyebrow">MAKE IT BETTER / 一起改进</span><h2 id="feedbackDialogTitle">反馈与建议</h2></div><button type="button" class="close-button" data-feedback-close aria-label="关闭反馈窗口">×</button></header><nav class="feedback-dialog-tabs" aria-label="反馈选项"><button type="button" class="active" data-feedback-panel="write" aria-pressed="true" aria-controls="feedbackWrite">填写反馈</button><button type="button" data-feedback-panel="history" aria-pressed="false" aria-controls="feedbackHistory">我的反馈</button></nav><div id="feedbackWrite">${getUser()?formHTML():`<section class="feedback-login"><span class="num">PLAYER / ?</span><h2>登录后，把发现<br>和想法告诉我。</h2><button class="btn btn-lime" data-feedback-login>登录并反馈 ↗</button></section>`}</div><section id="feedbackHistory" class="feedback-history" hidden><header><span class="eyebrow">YOUR REPORTS</span><h2>我的反馈</h2><button class="text-link" data-reports-refresh>刷新 ↻</button></header><div class="feedback-records" aria-live="polite"></div></section></dialog>`;}

  function render(){
   const el=root;if(!el?.isConnected)return;const gen=++generation,session=sessionGeneration(),current=()=>generation===gen&&session===sessionGeneration()&&el.isConnected;
   if(kind==='about'){el.innerHTML=about();return;}
   if(admin&&!getUser()?.is_admin){el.innerHTML='';return;}
   el.innerHTML=admin?'<div class="feedback-admin"><h2>反馈与建议收件箱</h2><p>这里保留站内反馈和邮件通知状态。</p><div class="feedback-status-tabs">'+[['open','待处理'],['resolved','已处理'],['all','全部']].map(([k,n])=>`<button class="btn ${status===k?'btn-dark':''}" data-report-status="${k}">${n}</button>`).join('')+'</div><div class="feedback-records" aria-live="polite"></div></div>':landingHTML();
   const dialog=el.querySelector('.feedback-dialog'),launch=el.querySelector('[data-feedback-open]');
   launch?.addEventListener('click',()=>dialog.showModal());
   el.querySelector('[data-feedback-close]')?.addEventListener('click',()=>dialog.close());
   dialog?.addEventListener('click',e=>{const r=dialog.getBoundingClientRect();if(e.target===dialog&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))dialog.close();});
   el.querySelectorAll('[data-feedback-panel]').forEach(button=>button.addEventListener('click',()=>{
    const writing=button.dataset.feedbackPanel==='write';el.querySelector('#feedbackWrite').hidden=!writing;el.querySelector('#feedbackHistory').hidden=writing;
    el.querySelectorAll('[data-feedback-panel]').forEach(b=>{const active=b===button;b.setAttribute('aria-pressed',String(active));b.classList.toggle('active',active);});
   }));
   el.querySelector('[data-feedback-login]')?.addEventListener('click',()=>{dialog?.close();onLogin();});
   el.querySelectorAll('[data-report-status]').forEach(b=>b.onclick=()=>{status=b.dataset.reportStatus;page=1;render()});
   const list=el.querySelector('.feedback-records');
   let readVersion=0;
   async function load(){
    const reading=++readVersion,live=()=>current()&&reading===readVersion;
    if(!getUser()){list.innerHTML='<p class="feedback-empty">登录后查看提交记录。</p>';return;}
    list.innerHTML='<p class="feedback-empty">正在读取反馈…</p>';
    try{const r=await api((admin?'admin/':'')+'feedback?'+new URLSearchParams({status,page}));if(!live())return;
     list.innerHTML=(r.items||[]).map(f=>`<article class="feedback-record"><div class="feedback-record-meta"><span class="report-state ${f.status==='resolved'?'resolved':''}">${f.status==='resolved'?'已处理':'待处理'}</span><time>${date(f.created_at)}</time></div><h3>${esc(f.title)}</h3><p>${f.kind==='suggestion'?'优化建议':'内容纠错'} · ${esc(categories[f.category]||f.category)}${f.entry?' · '+esc(f.entry):''}${f.patch?' · '+esc(f.patch):''}</p><details><summary>查看内容与编号</summary><p class="feedback-body">${esc(f.body)}</p><p class="feedback-context">${esc(f.location||'未指定页面')}</p><code>#${esc(f.id)}</code>${admin?'<p>提交者：'+esc(f.nickname)+'</p>':''}</details><small>${esc(mailStates[f.notification]||'邮件状态待确认')}</small>${admin?`<div class="feedback-record-actions"><button class="btn small" data-report-id="${esc(f.id)}" data-report-action="${f.status==='resolved'?'reopen':'resolve'}">${f.status==='resolved'?'重新打开':'标记已处理'} →</button>${f.notification==='failed'?`<button class="btn small" data-report-id="${esc(f.id)}" data-report-action="retry">重试邮件 ↻</button>`:''}</div>`:''}</article>`).join('')||'<p class="feedback-empty">'+(admin?'暂时没有这类反馈。':'还没有提交记录。有发现、有想法，随时来这里。')+'</p>';
     list.insertAdjacentHTML('beforeend',`<div class="feedback-pagination"><button class="btn small" data-report-prev${page<=1?' disabled':''}>←</button><span>${page} / ${Math.max(1,Math.ceil(r.total/r.page_size))}</span><button class="btn small" data-report-next${page*r.page_size>=r.total?' disabled':''}>→</button></div>`);
     list.querySelector('[data-report-prev]').onclick=()=>{page--;load()};list.querySelector('[data-report-next]').onclick=()=>{page++;load()};
     list.querySelectorAll('[data-report-action]').forEach(b=>b.onclick=async()=>{b.disabled=true;try{const r=await api('admin/feedback/'+encodeURIComponent(b.dataset.reportId),{method:'POST',body:{action:b.dataset.reportAction}});if(current()){if(!r.updated)throw Error('未确认操作结果，请刷新核对。');load()}}catch(e){if(current()){b.disabled=false;const p=document.createElement('p');p.className='feedback-result';p.textContent=e.message;b.after(p)}}});
    }catch(e){if(live())list.innerHTML='<p class="feedback-empty">'+esc(e.message)+'</p><button class="btn" data-report-retry>重新读取</button>';list.querySelector('[data-report-retry]')?.addEventListener('click',load);}
   }
   el.querySelector('[data-reports-refresh]')?.addEventListener('click',load);load();
   const form=el.querySelector('form');if(!form)return;
   form.addEventListener('input',()=>{draft=Object.fromEntries(new FormData(form))});
   form.onsubmit=async e=>{
    e.preventDefault();if(busy)return;const value=Object.fromEntries(new FormData(form));Object.keys(value).forEach(k=>value[k]=value[k].trim());const text=JSON.stringify(value);
    if(retryBody!==text){retryBody=text;retryKey=crypto.randomUUID()}
    const result=form.querySelector('.feedback-result'),button=form.querySelector('[type=submit]');busy=true;form.querySelectorAll('input,select,textarea,button').forEach(e=>e.disabled=true);result.textContent='正在保存反馈…';
    try{const r=await api('feedback',{method:'POST',body:{...value,request_id:retryKey}});if(!current())return;if(!r.report?.id)throw Error('无法确认提交结果，请查看「我的反馈」。');result.textContent='已保存，编号 #'+r.report.id+'。邮件通知已进入队列。';form.reset();draft=null;retryKey='';retryBody='';page=1;load();}
    catch(e){if(current())result.textContent=e.message;}
    finally{if(current()){busy=false;form.querySelectorAll('input,select,textarea,button').forEach(e=>e.disabled=false)}}
   };
  }
  return {shell,mount,mountAdmin,invalidate,capture,openQuick,closeQuick};
 }};
})();
