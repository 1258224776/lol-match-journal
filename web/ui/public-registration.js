/* Verified signup and voluntary email binding. Secrets stay in the current form only. */
(() => {
 'use strict';
 window.PublicRegistration={create({api,getUser,sessionGeneration,onBound,onLogin,toast}){
  document.body.insertAdjacentHTML('beforeend',`<dialog id="registrationDialog" class="account-tool-dialog registration-dialog" aria-labelledby="registrationTitle"><div class="dialog-head"><div><span class="eyebrow">PLAYER PASS / 邮箱验证</span><h2 id="registrationTitle">注册海斗数据</h2></div><button type="button" class="close-button" data-registration-close aria-label="关闭">×</button></div><div class="dialog-body"><p id="registrationIntro"></p><form id="registrationForm"><label class="form-field" data-signup-field>网站用户名<input name="username" autocomplete="username" pattern="[A-Za-z0-9_]{3,32}" minlength="3" maxlength="32" placeholder="3–32 位字母、数字或下划线"></label><label class="form-field" data-signup-field>网站密码<input name="password" type="password" autocomplete="new-password" maxlength="128" placeholder="至少 6 个字符，不要求大小写或符号"></label><label class="form-field" data-signup-field>再次输入密码<input name="confirm" type="password" autocomplete="new-password" maxlength="128"></label><label class="form-field" data-bind-field>当前网站密码<input name="current_password" type="password" autocomplete="current-password" maxlength="128"></label><label class="form-field">邮箱地址<input name="email" type="email" autocomplete="email" maxlength="254" required placeholder="用于验证和找回密码"></label><label class="form-field">邮箱验证码<span class="email-code-row"><input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required placeholder="6 位数字"><button class="btn" type="button" id="registrationSend">发送验证码</button></span></label><p id="registrationFeedback" role="status"></p><p id="registrationError" class="form-error" role="alert"></p><button class="btn btn-lime" type="submit" id="registrationSubmit">验证并注册 →</button></form></div></dialog>`);
  const dialog=document.querySelector('#registrationDialog'),form=dialog.querySelector('form'),field=n=>form.elements[n],send=dialog.querySelector('#registrationSend'),submit=dialog.querySelector('#registrationSubmit'),error=dialog.querySelector('#registrationError'),feedback=dialog.querySelector('#registrationFeedback');
  let mode='register',run=0,busy=false,challenge='',target='',until=0,timer;
  const messages={'registration closed':'注册暂未开放，请稍后再试。','email not configured':'邮箱服务暂不可用，请稍后重试。','current password is incorrect':'当前网站密码不正确。','email code invalid or expired':'验证码不正确、已过期或已使用，请重新获取。','conflict':'用户名或邮箱已被使用，请更换后重试。','request rate exceeded':'操作频繁，请稍后再试。'};
  function tick(){const left=Math.max(0,Math.ceil((until-Date.now())/1000));send.disabled=busy||left>0;send.textContent=left?`${left}s 后重发`:'发送验证码';if(!left)clearInterval(timer);}
  function lock(v){busy=v;form.querySelectorAll('input,button').forEach(x=>x.disabled=v);tick();}
  function clear(){run++;clearInterval(timer);form.reset();challenge='';target='';feedback.textContent='';error.textContent='';lock(false);}
  dialog.addEventListener('close',clear);
  dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
  function open(next){clear();mode=next;if(next==='bind'&&!getUser()){onLogin();return;}document.querySelector('#authDialog')?.close();dialog.querySelector('#registrationTitle').textContent=mode==='register'?'注册海斗数据':'绑定 / 更换邮箱';dialog.querySelector('#registrationIntro').textContent=mode==='register'?'验证邮箱后即可创建账号，开始记录你的海斗。':'老用户自愿绑定。验证新邮箱后，可用于找回网站密码。';submit.textContent=mode==='register'?'验证并注册 →':'确认绑定邮箱 →';for(const el of form.querySelectorAll('[data-signup-field]')){el.hidden=mode!=='register';el.querySelector('input').required=mode==='register';}const bind=form.querySelector('[data-bind-field]');bind.hidden=mode!=='bind';bind.querySelector('input').required=mode==='bind';dialog.showModal();tick();if(until>Date.now())timer=setInterval(tick,1000);}
  function current(v,s){return v===run&&s===sessionGeneration()&&dialog.open;}
  field('email').addEventListener('input',()=>{challenge='';feedback.textContent='';});
  send.onclick=async()=>{
   if(busy||Date.now()<until)return;error.textContent='';if(!field('email').value||!field('email').checkValidity()){error.textContent='请填写有效的邮箱地址。';return;}if(mode==='bind'&&!field('current_password').value){error.textContent='请先输入当前网站密码。';return;}
   const v=++run,s=sessionGeneration(),email=field('email').value.trim().toLowerCase(),body={email,...(mode==='bind'?{current_password:field('current_password').value}:{})};lock(true);
   try{const result=await api(mode==='register'?'auth/register/request':'auth/email/request',{method:'POST',body,auth:mode!=='register'});if(!current(v,s))return;if(!/^[a-f0-9]{32}$/.test(result.challenge_id||''))throw Error('验证码请求未完成，请重试。');challenge=result.challenge_id;target=email;until=Date.now()+60000;timer=setInterval(tick,1000);feedback.textContent='若邮箱可用，验证码将发送到该邮箱；请同时检查垃圾邮件。';}
   catch(e){if(current(v,s))error.textContent=messages[e.code]||e.message;}
   finally{body.current_password='';if(current(v,s))lock(false);}
  };
  form.onsubmit=async e=>{
   e.preventDefault();if(busy)return;error.textContent='';const email=field('email').value.trim().toLowerCase();if(!challenge||email!==target){error.textContent='请先获取当前邮箱的验证码。';return;}
   if(mode==='register'){const message=AccountTools.newPasswordError(field('password').value);if(message){error.textContent=message;return;}if(field('password').value!==field('confirm').value){error.textContent='两次输入的密码不一致。';return;}}
   const v=++run,s=sessionGeneration(),body={email,challenge_id:challenge,code:field('code').value.trim(),...(mode==='register'?{username:field('username').value.trim(),password:field('password').value}:{current_password:field('current_password').value})};lock(true);
   try{const result=await api(mode==='register'?'auth/register':'auth/email/confirm',{method:'POST',body,auth:mode!=='register'});if(!current(v,s))return;if(!result.verified)throw Error('无法确认验证结果，请重试。');const signup=mode==='register';dialog.close();if(signup){document.querySelector('#username').value=result.username;onLogin();toast('账号已创建，请使用刚设置的密码登录。');}else{toast('邮箱绑定成功。');await onBound();}}
   catch(e){if(current(v,s))error.textContent=e.status===409?'用户名或邮箱已被使用，请更换后重试。':messages[e.code]||e.message;}
   finally{body.password='';body.current_password='';body.code='';if(current(v,s))lock(false);}
  };
  document.addEventListener('click',async e=>{
   if(e.target.closest('[data-registration-close]')&&!busy)dialog.close();
   if(e.target.closest('[data-bind-email]'))open('bind');
   const toggle=e.target.closest('[data-registration-settings]');if(toggle&&getUser()?.is_admin){
    document.querySelector('#registrationAdminDialog')?.remove();
    document.body.insertAdjacentHTML('beforeend',`<dialog id="registrationAdminDialog" class="account-tool-dialog registration-dialog"><div class="dialog-head"><h2>公开注册开关</h2><button class="close-button" type="button" data-admin-signup-close aria-label="关闭">×</button></div><form class="dialog-body"><p>关闭后停止新用户注册，已有账号仍可正常使用。</p><label class="form-field">注册状态<select name="enabled"><option value="false">关闭注册</option><option value="true">开放邮箱验证注册</option></select></label><label class="form-field">当前站长密码<input name="password" type="password" autocomplete="current-password" maxlength="128" required></label><p role="alert" class="form-error"></p><button class="btn btn-lime" type="submit">保存设置 →</button></form></dialog>`);
    const d=document.querySelector('#registrationAdminDialog'),f=d.querySelector('form'),message=d.querySelector('[role=alert]'),scope=sessionGeneration();d.querySelector('[data-admin-signup-close]').onclick=()=>d.close();d.onclose=()=>{f.reset();d.remove();};d.showModal();f.querySelector('[type=submit]').disabled=true;
    try{const status=await api('auth/registration');if(!d.open||scope!==sessionGeneration())return;f.elements.enabled.value=String(status.registration_enabled);f.querySelector('[type=submit]').disabled=false;}catch(err){message.textContent=err.message;}
    f.onsubmit=async event=>{event.preventDefault();const b=f.querySelector('[type=submit]');b.disabled=true;try{const result=await api('admin/registration',{method:'POST',body:{enabled:f.elements.enabled.value==='true',current_password:f.elements.password.value}});if(!d.open||scope!==sessionGeneration())return;d.close();toast(result.enabled?'已开放邮箱验证注册。':'已关闭公开注册。');}catch(err){if(d.open)message.textContent=messages[err.code]||err.message;}finally{if(d.isConnected){f.elements.password.value='';b.disabled=false;}}};
   }
   const signup=e.target.closest('[data-register]');if(signup){signup.disabled=true;const s=sessionGeneration();try{const status=await api('auth/registration',{auth:false});if(s!==sessionGeneration())return;if(!status.enabled){toast('注册暂未开放，请稍后再试。');return;}open('register');}catch(err){toast(err.message);}finally{signup.disabled=false;}}
  });
  function reset(){if(dialog.open)dialog.close();else clear();document.querySelector('#registrationAdminDialog')?.close();}
  return {open,reset};
 }};
})();
