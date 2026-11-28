/* First-login gate and owner-issued website accounts. */
(() => {
 'use strict';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 window.AccountOnboarding={create({request,getUser,onPassword,onEmail,onRefresh,onLogout,isCurrent,onProvisioned=()=>{}}){
  const $=s=>document.querySelector(s);
  document.body.insertAdjacentHTML('beforeend',`<dialog id="provisionDialog" class="account-tool-dialog" aria-labelledby="provisionTitle"><div class="dialog-head"><div><span class="eyebrow">INVITE YOUR SQUAD</span><h2 id="provisionTitle">发放网站账号</h2></div><button class="close-button" data-provision-close aria-label="关闭账号管理">×</button></div><div class="dialog-body"><p class="provision-intro">由你创建账号，再交给朋友使用。初始密码与账号相同。</p><form id="provisionForm" novalidate><label class="form-field">新账号<input id="provisionUsername" autocomplete="off" maxlength="32" placeholder="3–32 位字母、数字或下划线"></label><p class="form-error" id="provisionError" role="alert"></p><button class="btn btn-lime" id="provisionSubmit" type="submit">创建账号 ↗</button></form><p id="provisionResult" class="provision-result" role="status"></p><h3 class="provision-list-title">已发放账号</h3><div id="provisionList"></div></div></dialog>`);
  const dialog=$('#provisionDialog'),form=$('#provisionForm');let busy=false,run=0;
  const messages={'administrator required':'只有站长可以发放账号。','invalid username':'账号需为 3–32 位字母、数字或下划线。','conflict':'这个账号已存在，请换一个。','account setup required':'请先完成首次账号设置。'};
  function lock(v){busy=v;dialog.querySelectorAll('input,button').forEach(e=>e.disabled=v);$('#provisionSubmit').textContent=v?'正在创建…':'创建账号 ↗';}
  function reset(){run++;lock(false);form.reset();$('#provisionError').textContent='';$('#provisionResult').textContent='';$('#provisionList').replaceChildren();if(dialog.open)dialog.close();}
  function renderUsers(items){$('#provisionList').innerHTML=items.map(u=>`<div class="provision-user"><strong>${esc(u.username)}</strong><span>${u.is_admin?'站长':u.must_change_password?'待修改初始密码':u.setup_required?'待绑定邮箱':'已启用'}</span></div>`).join('');}
  async function open(){
   const user=getUser();if(!user?.is_admin||user.setup_required)return;reset();dialog.showModal();const version=++run,scope=isCurrent();
   try{const d=await request('admin/users');if(version===run&&scope===isCurrent())renderUsers(d.items||[]);}
   catch(e){if(version===run&&scope===isCurrent())$('#provisionError').textContent=messages[e.code]||e.message;}
  }
  form.addEventListener('submit',async e=>{
   e.preventDefault();if(busy)return;$('#provisionError').textContent='';$('#provisionResult').textContent='';const name=$('#provisionUsername').value.trim().toLowerCase();
   if(!/^[a-z0-9_]{3,32}$/.test(name)){$('#provisionError').textContent=messages['invalid username'];return;}
   const version=++run,scope=isCurrent();lock(true);
   try{const d=await request('admin/users',{method:'POST',body:{username:name}});if(version!==run||scope!==isCurrent())return;
    if(d?.initial_password_same_as_username!==true||d?.user?.username!==name)throw new Error('无法确认创建结果，请重新打开账号列表核对。');
    $('#provisionResult').textContent=`已创建 ${name}。初始密码与账号相同，首次登录须改密码并验证邮箱。`;form.reset();
    onProvisioned();
    const list=await request('admin/users');if(version===run&&scope===isCurrent())renderUsers(list.items||[]);
   }catch(e){if(version===run&&scope===isCurrent())$('#provisionError').textContent=e.status===0||e.status>=500?'暂时无法确认创建结果，请重新打开列表核对后再试。':messages[e.code]||e.message;}
   finally{if(version===run&&scope===isCurrent())lock(false);}
  });
  dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});dialog.addEventListener('close',()=>{form.reset();$('#provisionResult').textContent='';});
  document.addEventListener('click',e=>{
   if(e.target.closest('[data-provision-open]'))open();if(e.target.closest('[data-provision-close]')&&!busy)reset();
   if(e.target.closest('[data-setup-password]'))onPassword();if(e.target.closest('[data-setup-email]'))onEmail();if(e.target.closest('[data-setup-refresh]'))onRefresh();if(e.target.closest('[data-setup-logout]'))onLogout(e.target.closest('button'));
  });
  function screen(user){
   const password=!!user?.must_change_password,admin=!!user?.is_admin;
   const symbol=kind=>`<svg class="setup-symbol" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true">${kind==='key'?'<path d="M36 13a15 15 0 1 1-9 27L10 57H3V45l18-18a15 15 0 0 1 15-14Z"/><path d="m16 39 8 8M38 22h7v7h-7z"/>':'<path d="M5 15h54v36H5zM5 16l27 21 27-21M5 51l17-18m37 18L42 33"/>'}</svg>`;
   return `<section class="setup-panel ${admin?'setup-admin':''}" aria-labelledby="setupTitle">
    <div class="entry-kicker"><span class="num">FIRST LOGIN <i>//</i> MAKE IT YOURS</span><b>ACCOUNT SETUP / 账号准备</b></div>
    <div class="setup-cover-shadow"><div class="setup-cover"><div class="setup-cover-inner">
     <div class="setup-banner"><span class="eyebrow">${password?'先把账号，变成你的。':'再一步，就能入场。'}</span><h1 id="setupTitle">你的账号，<br><em>现在由你接管。</em></h1><div class="setup-account"><span>网站账号</span><strong>${esc(user?.username)}</strong></div></div>
     <div class="setup-count" aria-label="当前第 ${password?'1':'2'} 步，共 ${admin?'1':'2'} 步"><span>${admin?'站长账号':'当前步骤'}</span><div class="num"><strong>${password?'01':'02'}</strong><small>/ ${admin?'01':'02'}</small></div><b>${password?'设置你的密码':'绑定你的邮箱'}</b></div>
    </div></div></div>
    <div class="setup-body"><div class="setup-steps">
     <section class="setup-step ${password?'is-current':'is-done'}"><header class="setup-step-top"><b class="num">01 /</b><span>${password?'现在完成':'已完成 ✓'}</span></header><div class="setup-step-content">${symbol('key')}<div><h2>${password?'换上你的密码':'密码，由你保管'}</h2><p>${admin?'设一个至少 12 位的新密码，完成后重新登录，即可使用站长后台。':password?'初始密码与账号相同。设一个至少 12 位的新密码，完成后重新登录。':'新密码已设置。接着绑定邮箱，为账号留好找回入口。'}</p></div></div>${password?'<button class="entry-action" data-setup-password>设置新密码<span aria-hidden="true">↗</span></button>':'<div class="setup-done">密码设置完成<b aria-hidden="true">✓</b></div>'}</section>
     ${admin?'':`<section class="setup-step ${password?'is-locked':'is-current'}"><header class="setup-step-top"><b class="num">02 /</b><span>${password?'下一步':'现在完成'}</span></header><div class="setup-step-content">${symbol('mail')}<div><h2>留好找回入口</h2><p>绑定你自己的邮箱，输入邮件验证码。以后忘记密码，可以用它找回。</p></div></div><button class="entry-action" data-setup-email ${password?'disabled':''}>${password?'改好密码后绑定':'验证并绑定邮箱'}<span aria-hidden="true">↗</span></button></section>`}
    </div><div class="setup-footer"><span>${admin?'修改密码后即可启用，邮箱绑定由你选择。':'完成两步，自动进入你的个人看板。'}</span><button class="text-link" data-setup-refresh>刷新进度 ↻</button><button class="text-link" data-setup-logout>退出账号</button></div></div>
   </section>`;
  }
  return {screen,reset,open};
 }};
})();
