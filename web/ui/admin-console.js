/* Owner-only console. Passwords are used once and never stored in the page state. */
(() => {
 'use strict';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const number=v=>Number(v||0).toLocaleString('zh-CN');
 const date=v=>v?new Date(v).toLocaleString('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):'暂无记录';
 const bytes=v=>{const n=Number(v||0);return n>=1073741824?(n/1073741824).toFixed(2)+' GB':n>=1048576?(n/1048576).toFixed(1)+' MB':(n/1024).toFixed(1)+' KB';};
 const tableNames={users:'网站账号',user_game_accounts:'游戏账号绑定',matches:'对局',match_participants:'玩家结算',match_augments:'海克斯选择',account_collections:'英雄与皮肤收藏',account_friend_relationships:'好友关系',patch_versions:'版本字典',guides:'攻略资料',sync_tasks:'调度任务',admin_actions:'管理操作记录',content_reports:'反馈与建议'};
 window.AdminConsole={create({request,getUser,isCurrent,onProvision,feedback}){
  let root=null,version=0,page=1,search='',tab='users',overview=null,users=null,target=null,busy=false,notice='';
  document.body.insertAdjacentHTML('beforeend',`<dialog id="adminResetDialog" class="account-tool-dialog admin-reset-dialog" aria-labelledby="adminResetTitle"><div class="dialog-head"><div><span class="eyebrow">ACCOUNT RECOVERY / 站长操作</span><h2 id="adminResetTitle">重置朋友的密码</h2></div><button class="close-button" data-admin-reset-close aria-label="关闭重置窗口">×</button></div><div class="dialog-body"><p class="admin-reset-target">目标账号<strong id="adminResetTarget"></strong></p><p class="admin-reset-note">初始密码恢复为对方的账号名，下一次登录必须改密。游戏绑定、战绩、皮肤和已验证邮箱都会保留。</p><form id="adminResetForm"><label class="form-field">你的站长密码<input id="adminResetPassword" type="password" autocomplete="current-password" maxlength="128" required></label><p class="form-error" id="adminResetError" role="alert"></p><button class="btn btn-lime" id="adminResetSubmit" type="submit">确认重置此账号 ↗</button></form></div></dialog>`);
  const dialog=document.querySelector('#adminResetDialog'),form=document.querySelector('#adminResetForm'),pass=document.querySelector('#adminResetPassword'),error=document.querySelector('#adminResetError');
  function lock(v){busy=v;dialog.querySelectorAll('input,button').forEach(e=>e.disabled=v);document.querySelector('#adminResetSubmit').textContent=v?'正在重置…':'确认重置此账号 ↗';}
  function close(){target=null;form.reset();error.textContent='';lock(false);if(dialog.open)dialog.close();}
  function invalidate(){version++;root=null;overview=null;users=null;notice='';close();}
  const current=(v,s)=>root?.isConnected&&v===version&&s===isCurrent()&&getUser()?.is_admin&&!getUser()?.setup_required;
  function shell(){return '<section id="adminConsole" class="admin-console" aria-label="站长后台"><div class="loading-state">正在读取站点概况…</div></section>';}
  async function load(){
   if(!root?.isConnected)return;const v=++version,s=isCurrent();root.setAttribute('aria-busy','true');
   if(!overview)root.innerHTML='<div class="panel loading-state">正在读取用户与数据库概况…</div>';
   try{const [a,b]=await Promise.all([request('admin/overview'),request('admin/usage?'+new URLSearchParams({search,page:String(page)}))]);if(!current(v,s))return;overview=a;users=b;render();}
   catch(e){if(current(v,s))root.innerHTML=`<div class="panel admin-error"><h2>后台暂时无法读取</h2><p>${esc(e.message)}</p><button class="btn btn-lime" data-admin-refresh>重新读取 ↻</button></div>`;}
   finally{if(current(v,s))root.setAttribute('aria-busy','false');}
  }
  function status(u){return u.must_change_password?'待修改密码':u.is_admin?'站长':u.setup_required?'待绑定邮箱':'已启用';}
  function userTable(){const pages=Math.max(1,Math.ceil(users.total/users.page_size));return `<div class="admin-users-tools"><form id="adminSearchForm"><label for="adminSearch">查找账号</label><div><input id="adminSearch" type="search" maxlength="32" value="${esc(search)}" placeholder="输入用户名"><button class="btn btn-dark" type="submit">搜索 →</button></div></form><button class="btn btn-lime" data-admin-create>发放新账号 ＋</button></div><div class="admin-table-scroll" tabindex="0" role="region" aria-label="用户列表，可横向滚动"><table class="admin-table"><thead><tr><th>账号 / 创建时间</th><th>状态</th><th>邮箱</th><th>游戏账号 / 对局</th><th>最近登录</th><th>最近同步完成</th><th>管理</th></tr></thead><tbody>${users.items.map(u=>`<tr><td><strong>${esc(u.username)}</strong><small>${date(u.created_at)}</small></td><td><span class="admin-status ${u.setup_required?'pending':''}">${status(u)}</span></td><td>${u.email_verified?'已验证':'未绑定'}</td><td><b class="num">${number(u.accounts)}</b> 个 / <b class="num">${number(u.matches)}</b> 场</td><td>${date(u.last_login_at)}</td><td>${date(u.last_sync_at)}</td><td>${u.is_admin?'<span class="admin-self">站长账号</span>':`<button class="btn small" data-admin-reset="${esc(u.id)}">重置密码 ↗</button>`}</td></tr>`).join('')||'<tr><td colspan="7" class="admin-table-empty">没有匹配的账号。</td></tr>'}</tbody></table></div><div class="admin-pagination"><span>共 ${number(users.total)} 个账号 · 第 ${number(page)} / ${number(pages)} 页</span><div><button class="btn small" data-admin-page="${page-1}" ${page<=1?'disabled':''}>← 上一页</button><button class="btn small" data-admin-page="${page+1}" ${page>=pages?'disabled':''}>下一页 →</button></div></div><p class="admin-caption">登录与同步时间从后台上线后开始记录。</p>`;}
  function database(){return `<div class="admin-database-intro"><h2>数据库概况</h2><span>PostgreSQL · ${bytes(overview.database_bytes)}</span></div><div class="admin-database-grid">${overview.tables.map(t=>`<article><span>${esc(tableNames[t.name]||t.name)}</span><strong class="num">${number(t.rows)}<small> 条</small></strong><p><code>${esc(t.name)}</code><b>${bytes(t.bytes)}</b></p></article>`).join('')}</div><p class="admin-caption">表体积包含索引；数据库总量还包含系统目录。共同对局全站只保存一份。</p>`;}
  function actions(){return `<div class="admin-database-intro"><h2>最近管理操作</h2><span>最近 30 次</span></div><ol class="admin-audit">${overview.actions.map(a=>`<li><span class="admin-audit-icon" aria-hidden="true">↻</span><div><b>${esc(a.actor)}</b> 重置了 <strong>${esc(a.target)}</strong> 的密码<small>${date(a.created_at)}</small></div><span class="admin-status">数据保留</span></li>`).join('')||'<li>暂时没有密码重置操作。</li>'}</ol>`;}
  function render(){if(!root?.isConnected||!overview||!users)return;root.innerHTML=`<div class="admin-banner"><div><span class="eyebrow">OWNER CONTROL / 站长专用</span><h2>你的战绩室，<em>你来掌管。</em></h2><p>管理朋友账号，掌握站点收录情况。</p></div><button class="btn btn-lime" data-admin-refresh>刷新概况 ↻</button></div><div class="admin-metrics">${[['网站账号',overview.users,'人'],['近 7 日登录',overview.active_seven_days,'人'],['已收录对局',overview.matches,'场'],['数据库体积',bytes(overview.database_bytes),'']].map(([a,b,c])=>`<article><span>${a}</span><strong class="num">${typeof b==='number'?number(b):b}<small>${c}</small></strong></article>`).join('')}</div>${notice?`<p class="admin-result" role="status">${esc(notice)}</p>`:''}<section class="panel admin-panel"><div class="admin-tabs" role="tablist" aria-label="后台模块">${[['users','用户管理'],['database','数据库'],['actions','操作记录'],['feedback','反馈与建议']].map(([key,label])=>`<button role="tab" aria-selected="${tab===key}" class="${tab===key?'active':''}" data-admin-tab="${key}">${label}</button>`).join('')}<span>${number(overview.pending)} 个账号待设置</span></div><div class="admin-tab-content" role="tabpanel">${tab==='users'?userTable():tab==='database'?database():tab==='feedback'?'<div id="adminFeedback"></div>':actions()}</div></section><p class="admin-updated">更新于 ${date(overview.as_of)}</p>`;if(tab==='feedback')feedback?.mountAdmin(root.querySelector('#adminFeedback'));}
  function mount(el){invalidate();root=el;page=1;search='';tab='users';load();}
  function refresh(){if(root?.isConnected)load();}
  document.addEventListener('submit',e=>{if(e.target.id==='adminSearchForm'){e.preventDefault();search=root.querySelector('#adminSearch').value.trim();page=1;load();}});
  document.addEventListener('click',e=>{
   if(e.target.closest('[data-admin-reset-close]')&&!busy){close();return;}
   if(!root?.contains(e.target)||!getUser()?.is_admin)return;
   const t=e.target.closest('[data-admin-tab]');if(t){tab=t.dataset.adminTab;render();}
   if(e.target.closest('[data-admin-refresh]'))load();if(e.target.closest('[data-admin-create]'))onProvision();
   const p=e.target.closest('[data-admin-page]');if(p&&!p.disabled){page=Number(p.dataset.adminPage);load();}
   const reset=e.target.closest('[data-admin-reset]');if(reset){const u=users?.items.find(x=>x.id===reset.dataset.adminReset);if(!u||u.is_admin)return;close();target=u;document.querySelector('#adminResetTarget').textContent=u.username;dialog.showModal();pass.focus();}
  });
  dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});dialog.addEventListener('close',()=>{form.reset();target=null;});
  form.addEventListener('submit',async e=>{
   e.preventDefault();if(busy||!target)return;error.textContent='';if(!pass.value){error.textContent='请输入你的站长密码。';return;}
   const selected=target,v=version,s=isCurrent(),body={username:selected.username,current_password:pass.value};lock(true);
   try{const d=await request('admin/users/'+encodeURIComponent(selected.id)+'/reset-password',{method:'POST',body});if(!current(v,s))return;if(d?.reset!==true||d?.username!==selected.username)throw new Error('无法确认重置结果，请刷新后核对。');notice=`已重置 ${selected.username}，初始密码与账号名相同；对方下次登录必须修改密码，原数据保留。`;close();await load();}
   catch(e){if(current(v,s))error.textContent=e.code==='current password is incorrect'?'你的站长密码不正确，请重新输入。':e.status===0||e.status>=500?'暂时无法确认重置结果，请关闭窗口后刷新操作记录再核对。':e.message;}
   finally{body.current_password='';pass.value='';if(v===version&&s===isCurrent())lock(false);}
  });
  return {shell,mount,invalidate,refresh};
 }};
})();
