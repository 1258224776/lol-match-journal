/* First-login gate and owner-issued website accounts. */
(() => {
 'use strict';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 window.AccountOnboarding={create({request,getUser,onPassword,onRefresh,onLogout,isCurrent,onProvisioned=()=>{}}){
  const $=s=>document.querySelector(s);
  document.body.insertAdjacentHTML('beforeend',`<dialog id="provisionDialog" class="account-tool-dialog" aria-labelledby="provisionTitle"><div class="dialog-head"><div><span class="eyebrow">INVITE YOUR SQUAD</span><h2 id="provisionTitle">发放网站账号</h2></div><button class="close-button" data-provision-close aria-label="关闭账号管理">×</button></div><div class="dialog-body"><p class="provision-intro">由你创建账号，再交给朋友使用。初始密码与账号相同。</p><form id="provisionForm" novalidate><label class="form-field">新账号<input id="provisionUsername" autocomplete="off" maxlength="32" placeholder="3–32 位字母、数字或下划线"></label><p class="form-error" id="provisionError" role="alert"></p><button class="btn btn-lime" id="provisionSubmit" type="submit">创建账号 ↗</button></form><p id="provisionResult" class="provision-result" role="status"></p><h3 class="provision-list-title">已发放账号</h3><div id="provisionList"></div></div></dialog>`);
  const dialog=$('#provisionDialog'),form=$('#provisionForm');let busy=false,run=0;
  const messages={'administrator required':'只有站长可以发放账号。','invalid username':'账号需为 3–32 位字母、数字或下划线。','conflict':'这个账号已存在，请换一个。','account setup required':'请先完成首次账号设置。'};
  function lock(v){busy=v;dialog.querySelectorAll('input,button').forEach(e=>e.disabled=v);$('#provisionSubmit').textContent=v?'正在创建…':'创建账号 ↗';}
  function reset(){run++;lock(false);form.reset();$('#provisionError').textContent='';$('#provisionResult').textContent='';$('#provisionList').replaceChildren();if(dialog.open)dialog.close();}
  function renderUsers(items){$('#provisionList').innerHTML=items.map(u=>`<div class="provision-user"><strong>${esc(u.username)}</strong><span>${u.is_admin?'站长':u.must_change_password?'待修改初始密码':'已启用'}</span></div>`).join('');}
  async function open(){
   const user=getUser();if(!user?.is_admin||user.setup_required)return;reset();dialog.showModal();const version=++run,scope=isCurrent();
   try{const d=await request('admin/users');if(version===run&&scope===isCurrent())renderUsers(d.items||[]);}
   catch(e){if(version===run&&scope===isCurrent())$('#provisionError').textContent=messages[e.code]||e.message;}
  }
  form.addEventListener('submit',async e=>{
   e.preventDefault();if(busy)return;$('#provisionError').textContent='';$('#provisionResult').textContent='';const name=$('#provisionUsername').value.trim();
   if(!/^[a-zA-Z0-9_]{3,32}$/.test(name)){$('#provisionError').textContent=messages['invalid username'];return;}
   const version=++run,scope=isCurrent();lock(true);
   try{const d=await request('admin/users',{method:'POST',body:{username:name}});if(version!==run||scope!==isCurrent())return;
    if(d?.initial_password_same_as_username!==true||d?.user?.username!==name)throw new Error('无法确认创建结果，请重新打开账号列表核对。');
    $('#provisionResult').textContent=`已创建 ${name}。初始密码与账号相同，首次登录须修改密码。`;form.reset();
    onProvisioned();
    const list=await request('admin/users');if(version===run&&scope===isCurrent())renderUsers(list.items||[]);
   }catch(e){if(version===run&&scope===isCurrent())$('#provisionError').textContent=e.status===0||e.status>=500?'暂时无法确认创建结果，请重新打开列表核对后再试。':messages[e.code]||e.message;}
   finally{if(version===run&&scope===isCurrent())lock(false);}
  });
  dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});dialog.addEventListener('close',()=>{form.reset();$('#provisionResult').textContent='';});
  document.addEventListener('click',e=>{
   if(e.target.closest('[data-provision-open]'))open();if(e.target.closest('[data-provision-close]')&&!busy)reset();
   if(e.target.closest('[data-setup-password]'))onPassword();if(e.target.closest('[data-setup-refresh]'))onRefresh();if(e.target.closest('[data-setup-logout]'))onLogout(e.target.closest('button'));
  });
  function screen(user){
   const admin=!!user?.is_admin;
   const keyIcon='<svg class="setup-symbol" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true"><path d="M36 13a15 15 0 1 1-9 27L10 57H3V45l18-18a15 15 0 0 1 15-14Z"/><path d="m16 39 8 8M38 22h7v7h-7z"/></svg>';
   return `<section class="setup-panel ${admin?'setup-admin':''}" aria-labelledby="setupTitle">
    <div class="entry-kicker"><span class="num">FIRST LOGIN <i>//</i> MAKE IT YOURS</span><b>ACCOUNT SETUP / 账号准备</b></div>
    <div class="setup-cover-shadow"><div class="setup-cover"><div class="setup-cover-inner">
     <div class="setup-banner"><span class="eyebrow">首次登录</span><h1 id="setupTitle">你的账号，<br><em>现在由你接管。</em></h1><div class="setup-account"><span>网站账号</span><strong>${esc(user?.username)}</strong></div></div>
     <div class="setup-count" aria-label="当前第 1 步，共 1 步"><span>账号准备</span><div class="num"><strong>01</strong><small>/ 01</small></div><b>设置你的密码</b></div>
    </div></div></div>
    <div class="setup-body"><div class="setup-steps">
     <section class="setup-step is-current"><header class="setup-step-top"><b class="num">01 /</b><span>现在完成</span></header><div class="setup-step-content">${keyIcon}<div><h2>修改初始密码</h2><p>${admin?'新密码至少 6 个字符。改好后重新登录，即可使用站长后台。':'初始密码与账号名相同。请设置至少 6 个字符的新密码，再用新密码登录。'}</p></div></div><button class="entry-action" data-setup-password>设置新密码<span aria-hidden="true">↗</span></button></section>
    </div><div class="setup-footer"><button class="text-link" data-setup-refresh>刷新进度 ↻</button><button class="text-link" data-setup-logout>退出账号</button></div></div>
   </section>`;
  }
  return {screen,reset,open};
 }};
})();
