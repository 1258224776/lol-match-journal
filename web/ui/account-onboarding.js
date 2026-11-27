/* First-login gate and owner-issued website accounts. */
(() => {
 'use strict';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 window.AccountOnboarding={create({request,getUser,onPassword,onEmail,onRefresh,onLogout,isCurrent}){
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
    const list=await request('admin/users');if(version===run&&scope===isCurrent())renderUsers(list.items||[]);
   }catch(e){if(version===run&&scope===isCurrent())$('#provisionError').textContent=e.status===0||e.status>=500?'暂时无法确认创建结果，请重新打开列表核对后再试。':messages[e.code]||e.message;}
   finally{if(version===run&&scope===isCurrent())lock(false);}
  });
  dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});dialog.addEventListener('close',()=>{form.reset();$('#provisionResult').textContent='';});
  document.addEventListener('click',e=>{
   if(e.target.closest('[data-provision-open]'))open();if(e.target.closest('[data-provision-close]')&&!busy)reset();
   if(e.target.closest('[data-setup-password]'))onPassword();if(e.target.closest('[data-setup-email]'))onEmail();if(e.target.closest('[data-setup-refresh]'))onRefresh();if(e.target.closest('[data-setup-logout]'))onLogout(e.target.closest('button'));
  });
  function screen(user){const password=!!user?.must_change_password;return `<section class="setup-panel panel"><div class="setup-banner"><span class="eyebrow">FIRST LOGIN / MAKE IT YOURS</span><h2>先设置好账号，<br>再开始你的战绩室<span>。</span></h2><span class="setup-account">网站账号 · ${esc(user?.username)}</span></div><div class="setup-body"><div class="setup-step ${password?'is-current':'is-done'}"><b class="num">01</b><div><h3>${password?'修改初始密码':'密码已设置'}</h3><p>初始密码与账号相同。请换成至少 12 位、只由你保管的新密码。</p></div>${password?'<button class="btn btn-lime" data-setup-password>设置新密码 ↗</button>':'<span class="setup-done">已完成 ✓</span>'}</div><div class="setup-step ${password?'is-locked':'is-current'}"><b class="num">02</b><div><h3>验证找回邮箱</h3><p>绑定自己的邮箱，忘记密码时可以收验证码找回。</p></div><button class="btn ${password?'':'btn-lime'}" data-setup-email ${password?'disabled':''}>绑定邮箱 ↗</button></div><div class="setup-footer"><span>两步完成后，自动进入个人看板。</span><button class="text-link" data-setup-refresh>刷新进度 ↻</button><button class="text-link" data-setup-logout>退出账号</button></div></div></section>`;}
  return {screen,reset};
 }};
})();
