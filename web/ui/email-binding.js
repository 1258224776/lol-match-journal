/* Verified recovery address. Challenge IDs, codes and passwords stay in memory. */
(() => {
 'use strict';
 window.EmailBinding={create({request,isAuthenticated,sessionGeneration,onLogin,onBound=()=>{}}){
  document.body.insertAdjacentHTML('beforeend',`<dialog id="emailDialog" class="account-tool-dialog recovery-dialog" aria-labelledby="emailTitle"><div class="dialog-head"><div><span class="eyebrow">KEEP YOUR WAY BACK</span><h2 id="emailTitle">绑定找回邮箱</h2></div><button class="close-button" data-email-close type="button" aria-label="关闭邮箱绑定">×</button></div><div class="dialog-body"><div class="email-bound-status" id="emailStatus" role="status">正在读取…</div><form id="emailForm" novalidate><label class="form-field">网站当前密码<input id="emailPassword" type="password" autocomplete="current-password" maxlength="128" required></label><label class="form-field">用于找回密码的邮箱<input id="bindingEmail" type="email" autocomplete="email" maxlength="254" required placeholder="输入你能接收邮件的邮箱"></label><label class="form-field">邮箱验证码<span class="email-code-row"><input id="bindingCode" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="6 位数字"><button class="btn" id="bindingSend" type="button">发送验证码</button></span></label><p id="emailFeedback" class="email-feedback" role="status"></p><p id="emailError" class="form-error" role="alert"></p><button class="btn btn-lime" id="emailSubmit" type="submit">验证并绑定 →</button></form></div></dialog>`);
  const $=s=>document.querySelector(s),dialog=$('#emailDialog'),form=$('#emailForm'),error=$('#emailError'),status=$('#emailStatus'),send=$('#bindingSend'),submit=$('#emailSubmit');
  let busy=false,run=0,challenge='',target='',until=0,timer,available=true;
  function cooldown(){const n=Math.max(0,Math.ceil((until-Date.now())/1000));send.textContent=n?`${n}s 后重发`:'发送验证码';send.disabled=busy||!available||n>0;if(!n)clearInterval(timer);}
  function lock(value){busy=value;dialog.querySelectorAll('input,button').forEach(x=>x.disabled=value);submit.textContent=value?'正在处理…':'验证并绑定 →';cooldown();}
  function clear(){clearInterval(timer);form.reset();error.textContent='';$('#emailFeedback').textContent='';challenge='';target='';until=0;available=true;cooldown();}
  function reset(){run++;lock(false);clear();if(dialog.open)dialog.close();}
  const messages={'current password is incorrect':'当前网站密码不正确。','email not configured':'发件邮箱尚未配置，请联系站长完成配置。','email delivery failed':'邮件发送失败，请稍后重试或联系站长。','email code invalid or expired':'验证码不正确、已过期或已使用，请重新获取。','email already bound':'这个邮箱已绑定其他网站账号，请更换邮箱。','invalid email or password':'请核对邮箱和当前网站密码。'};
  function report(e){error.textContent=messages[e.code]||e.message||'操作未完成，请重试。';}
  async function open(){
   if(!isAuthenticated()){onLogin();return;}reset();status.textContent='正在读取…';dialog.showModal();lock(true);
   const version=++run,scope=sessionGeneration();
   try{const d=await request('auth/email');if(version!==run||scope!==sessionGeneration())return;available=d.mail_available===true;status.textContent=d.verified?`已验证：${d.email}`:'尚未绑定邮箱。完成验证后，可以用它找回密码。';if(!available)error.textContent=messages['email not configured'];}
   catch(e){if(version===run&&scope===sessionGeneration())report(e);}
   finally{if(version===run&&scope===sessionGeneration())lock(false);}
  }
  dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});dialog.addEventListener('close',clear);
  document.addEventListener('click',e=>{if(e.target.closest('[data-email-bind]'))open();if(e.target.closest('[data-email-close]')&&!busy)reset();});
  $('#bindingEmail').addEventListener('input',()=>{challenge='';$('#emailFeedback').textContent='';});
  send.addEventListener('click',async()=>{
   if(busy||until>Date.now())return;error.textContent='';const email=$('#bindingEmail').value.trim().toLowerCase();
   if(!email||!$('#bindingEmail').validity.valid){error.textContent='请填写正确的邮箱地址。';return;}
   if(!$('#emailPassword').value){error.textContent='请输入当前网站密码。';return;}
   const version=++run,scope=sessionGeneration(),body={email,current_password:$('#emailPassword').value};lock(true);
   try{const d=await request('auth/email/request',{method:'POST',body});if(version!==run||scope!==sessionGeneration())return;
    if(!/^[a-f0-9]{32}$/.test(d?.challenge_id||''))throw new Error('发送未完成，请重试。');challenge=d.challenge_id;target=email;until=Date.now()+60000;timer=setInterval(cooldown,1000);$('#emailFeedback').textContent='验证码已发送，10 分钟内有效。';$('#emailPassword').value='';
   }catch(e){if(version===run&&scope===sessionGeneration())report(e);}
   finally{body.current_password='';if(version===run&&scope===sessionGeneration())lock(false);}
  });
  form.addEventListener('submit',async e=>{
   e.preventDefault();if(busy)return;error.textContent='';
   if(!challenge||target!==$('#bindingEmail').value.trim().toLowerCase()){error.textContent='请先向这个邮箱发送验证码。';return;}
   if(!/^[0-9]{6}$/.test($('#bindingCode').value.trim())){error.textContent='请输入邮件中的 6 位验证码。';return;}
   const version=++run,scope=sessionGeneration(),body={challenge_id:challenge,code:$('#bindingCode').value.trim()};lock(true);
   try{const d=await request('auth/email/verify',{method:'POST',body});if(version!==run||scope!==sessionGeneration())return;if(d?.verified!==true)throw new Error('无法确认绑定结果，请关闭后重新查看。');const email=target;clear();status.textContent=`已验证：${email}`;$('#emailFeedback').textContent='邮箱绑定成功。忘记密码时，可以用这个邮箱接收验证码。';onBound();}
   catch(e){if(version===run&&scope===sessionGeneration())report(e);}
   finally{body.code='';if(version===run&&scope===sessionGeneration())lock(false);}
  });
  return {reset,open};
 }};
})();
