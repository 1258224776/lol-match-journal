/* Password manager handoff and one-time-code recovery. Never persist secrets. */
(() => {
  'use strict';
  window.AuthAssist={create({requestReset,requestCode,sessionGeneration,onReset,onUncertain}){
    const $=s=>document.querySelector(s),key='haidou.login-preference';
    const username=$('#username'),password=$('#password'),remember=$('#rememberPassword');
    remember.checked=true;
    try{const saved=JSON.parse(localStorage.getItem(key)||'null');if(saved?.remember===false)remember.checked=false;else if(saved?.remember===true&&/^[a-zA-Z0-9_]{3,32}$/.test(saved.username||''))username.value=saved.username;}catch{}
    function clearPreference(){try{localStorage.setItem(key,JSON.stringify({remember:false}));}catch{}}
    remember.addEventListener('change',()=>{if(!remember.checked)clearPreference();});
    function loginSucceeded(name,secret,keep){
      if(!keep){clearPreference();return;}
      try{localStorage.setItem(key,JSON.stringify({username:name,remember:true}));}catch{}
      if(window.isSecureContext&&window.PasswordCredential&&navigator.credentials?.store){
        try{Promise.resolve(navigator.credentials.store(new PasswordCredential({id:name,password:secret}))).catch(()=>{});}catch{}
      }
    }
    function resetLoginFields(){password.type='password';const b=$('[data-password-reveal="password"]');b.textContent='显示';b.setAttribute('aria-pressed','false');}
    $('#authDialog').addEventListener('close',resetLoginFields);
    document.body.insertAdjacentHTML('beforeend',`<dialog id="recoveryDialog" class="account-tool-dialog recovery-dialog" aria-labelledby="recoveryTitle"><div class="dialog-head"><div><span class="eyebrow">BACK IN THE GAME</span><h2 id="recoveryTitle">找回网站密码</h2></div><button type="button" class="close-button" data-recovery-close aria-label="关闭找回密码">×</button></div><div class="dialog-body"><p class="recovery-intro">已验证邮箱的账号可通过验证码找回密码；未绑定邮箱的老用户请联系站长重置。</p><details id="legacyEmailRecovery" open><summary>用邮箱验证码找回密码</summary><p class="recovery-intro">验证码 10 分钟内有效，只能使用一次。</p><form id="recoveryForm" novalidate><label class="form-field">网站用户名<input id="recoveryUsername" name="username" autocomplete="username" maxlength="32" required placeholder="输入网站用户名"></label><label class="form-field">已绑定邮箱<input id="recoveryEmail" type="email" name="email" autocomplete="email" maxlength="254" required placeholder="输入你绑定过的邮箱"></label><label class="form-field">邮箱验证码<span class="email-code-row"><input id="recoveryCode" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required placeholder="6 位数字"><button class="btn" type="button" id="recoverySend">发送验证码</button></span></label><p class="email-feedback" id="recoveryFeedback" role="status"></p><label class="form-field">新密码<input id="recoveryPassword" name="new_password" type="password" autocomplete="new-password" maxlength="128" required placeholder="${window.AccountTools.passwordHint}"></label><label class="form-field">再次输入新密码<input id="recoveryConfirm" name="confirm_password" type="password" autocomplete="new-password" maxlength="128" required></label><p class="form-error" id="recoveryError" role="alert"></p><button class="btn btn-lime" id="recoverySubmit" type="submit">重置密码 →</button></form></details><button class="text-link recovery-back" data-recovery-back type="button">← 返回登录</button></div></dialog>`);
    const dialog=$('#recoveryDialog'),form=$('#recoveryForm'),error=$('#recoveryError'),submit=$('#recoverySubmit');
    let busy=false,run=0,challenge='',sentTo='',until=0,timer;
    const send=$('#recoverySend'),feedback=$('#recoveryFeedback');
    function cooldown(){const remaining=Math.max(0,Math.ceil((until-Date.now())/1000));send.textContent=remaining?`${remaining}s 后重发`:'发送验证码';send.disabled=busy||remaining>0;if(!remaining)clearInterval(timer);}
    function lock(value){busy=value;for(const el of dialog.querySelectorAll('input,button'))el.disabled=value;submit.textContent=value?'正在处理…':'重置密码 →';cooldown();}
    function clear(){clearInterval(timer);$('#legacyEmailRecovery').open=true;challenge='';sentTo='';until=0;form.reset();feedback.textContent='';error.textContent='';cooldown();}
    function reset(){run++;lock(false);clear();if(dialog.open)dialog.close();}
    const back=()=>{const name=$('#recoveryUsername').value;reset();username.value=name;$('#authDialog').showModal();};
    dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
    dialog.addEventListener('close',clear);
    const destination=()=>`${$('#recoveryUsername').value.trim().toLowerCase()}\n${$('#recoveryEmail').value.trim().toLowerCase()}`;
    for(const field of ['#recoveryUsername','#recoveryEmail'])$(field).addEventListener('input',()=>{challenge='';feedback.textContent='';});
    const mailErrors={'email not configured':'邮件找回暂不可用，请联系站长重置密码。','email delivery failed':'邮件发送失败，请稍后重试或联系站长。','email service busy':'邮件服务繁忙，请稍后重试。','email code invalid or expired':'验证码不正确、已过期或已使用，请核对或重新获取。','invalid username or email':'请核对网站用户名和邮箱格式。'};
    send.addEventListener('click',async()=>{
      if(busy||until>Date.now())return;error.textContent='';
      if(!/^[a-zA-Z0-9_]{3,32}$/.test($('#recoveryUsername').value.trim())||!$('#recoveryEmail').validity.valid||!$('#recoveryEmail').value.trim()){error.textContent='先填写正确的网站用户名和已绑定邮箱。';return;}
      const version=++run,scope=sessionGeneration(),target=destination();lock(true);
      try{const result=await requestCode({username:$('#recoveryUsername').value.trim().toLowerCase(),email:$('#recoveryEmail').value.trim().toLowerCase()});if(version!==run||scope!==sessionGeneration())return;
        if(!/^[a-f0-9]{32}$/.test(result?.challenge_id||''))throw new Error('发送未完成，请重试。');
        challenge=result.challenge_id;sentTo=target;until=Date.now()+60000;feedback.textContent='若用户名与绑定邮箱一致，验证码将发到该邮箱；也请查看垃圾邮件。';timer=setInterval(cooldown,1000);
      }catch(e){if(version===run&&scope===sessionGeneration())error.textContent=mailErrors[e.code]||e.message||'发送失败，请重试。';}
      finally{if(version===run&&scope===sessionGeneration())lock(false);}
    });
    document.addEventListener('click',e=>{
      const reveal=e.target.closest('[data-password-reveal]');if(reveal){const input=document.getElementById(reveal.dataset.passwordReveal);if(input){const visible=input.type==='password';input.type=visible?'text':'password';reveal.textContent=visible?'隐藏':'显示';reveal.setAttribute('aria-pressed',String(visible));}return;}
      if(e.target.closest('[data-forgot-password]')){const name=username.value;$('#authDialog').close();reset();$('#recoveryUsername').value=name;dialog.showModal();$('#legacyEmailRecovery summary').focus();}
      if(e.target.closest('[data-recovery-close]')&&!busy)reset();
      if(e.target.closest('[data-recovery-back]')&&!busy)back();
    });
    form.addEventListener('submit',async e=>{
      e.preventDefault();if(busy)return;error.textContent='';
      const name=$('#recoveryUsername').value.trim().toLowerCase(),code=$('#recoveryCode').value.trim(),secret=$('#recoveryPassword').value;
      if(!/^[a-z0-9_]{3,32}$/.test(name)){error.textContent='请填写正确的网站用户名。';return;}
      if(!challenge||destination()!==sentTo){error.textContent='请先向已绑定邮箱发送验证码。';return;}
      if(!/^[0-9]{6}$/.test(code)){error.textContent='请输入邮件中的 6 位验证码。';return;}
      const policyError=window.AccountTools.newPasswordError(secret);
      if(policyError){error.textContent=policyError;return;}
      if(secret!==$('#recoveryConfirm').value){error.textContent='两次输入的新密码不一致。';return;}
      const version=++run,scope=sessionGeneration(),body={username:name,challenge_id:challenge,code,new_password:secret};lock(true);
      const current=()=>version===run&&scope===sessionGeneration();
      try{
        const result=await requestReset(body);if(!current())return;
        if(result?.changed!==true||result?.reauthenticate!==true)throw Object.assign(new Error('无法确认重置结果。'),{status:502});
        reset();username.value=name;onReset();
      }catch(err){
        if(!current())return;
        if(err.status===0||err.status>=500){reset();username.value=name;onUncertain('无法确认重置结果，请先尝试用新密码登录；若失败，请重新获取邮箱验证码。');return;}
        error.textContent=mailErrors[err.code]||window.AccountTools.passwordErrors[err.code]||err.message||'重置未完成，请重试。';
      }finally{body.code='';body.new_password='';if(current())lock(false);}
    });
    return {loginSucceeded,reset};
  }};
})();
