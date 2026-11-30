/* Website account controls and local-sync instructions. No credentials are persisted. */
(() => {
  'use strict';
  const passwordHint='至少 6 个字符，可以只用数字或字母。';
  const passwordErrors={
    'new password must be at least 6 characters and at most 128 bytes':'新密码至少 6 个字符，最多 128 个 UTF-8 字节。',
    'new password must differ from current password':'新密码不能与当前密码相同。'
  };
  function newPasswordError(value) {
    if (Array.from(value).length < 6) return '新密码' + passwordHint;
    if (new TextEncoder().encode(value).length > 128) return '新密码最多 128 个 UTF-8 字节，请缩短一些。';
    return '';
  }
  const closeIcon='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M5 5l14 14M5 19l14-14"/></svg>';
  const dialogs=`
  <dialog id="passwordDialog" class="account-tool-dialog" aria-labelledby="passwordTitle">
    <div class="dialog-head"><div><span class="eyebrow">YOUR ACCOUNT. YOUR RULES.</span><h2 id="passwordTitle">修改网站密码</h2></div><button type="button" class="close-button" data-account-close="password" aria-label="关闭修改密码">${closeIcon}</button></div>
    <div class="dialog-body"><p class="password-intro">只修改海斗数据的网站密码，不影响你的 LOL 账号。</p>
      <form id="passwordForm" novalidate>
        <label class="form-field">当前密码<input id="currentPassword" name="current_password" type="password" autocomplete="current-password" maxlength="128" required aria-describedby="passwordError"></label>
        <label class="form-field">新密码<input id="newPassword" name="new_password" type="password" autocomplete="new-password" maxlength="128" required aria-describedby="passwordPolicy passwordError"></label>
        <p class="password-policy" id="passwordPolicy">${passwordHint}</p>
        <label class="form-field">再次输入新密码<input id="confirmPassword" name="confirm_password" type="password" autocomplete="new-password" maxlength="128" required aria-describedby="passwordError"></label>
        <p id="passwordError" class="form-error" role="alert"></p>
        <div class="password-session-note"><b>修改后需要重新登录</b><span>当前设备与其他设备的旧登录会失效。游戏账号绑定和已保存的战绩会保留。</span></div>
        <button id="passwordSubmit" type="submit" class="btn btn-lime">保存新密码 <span aria-hidden="true">↗</span></button>
      </form>
    </div>
  </dialog>
  <dialog id="usageDialog" class="account-tool-dialog usage-dialog" aria-labelledby="usageTitle">
    <div class="dialog-head"><div><span class="eyebrow">READY. SET. SYNC.</span><h2 id="usageTitle">开黑之后，战绩归档。</h2></div><button type="button" class="close-button" data-account-close="usage" aria-label="关闭使用介绍">${closeIcon}</button></div>
    <div class="dialog-body usage-body">
      <div class="usage-prerequisite"><span class="usage-stamp num" aria-hidden="true">!</span><div><b>同步前，先登录 LOL 客户端。</b><p>在这台 Windows 电脑上启动《英雄联盟》，登录要同步的游戏账号，停留在客户端大厅。结束对局后再同步。</p></div></div>
      <ol class="usage-steps">
        <li><span class="num">01</span><div><h3>登录海斗数据</h3><p>使用站长提供的网站账号。网站登录和 LOL 登录是两回事，网站不会要求你的 QQ 或游戏密码。</p></div></li>
        <li><span class="num">02</span><div><h3>安装一次同步器</h3><p>下载并运行 Windows 安装包。浏览器需要通过它读取本机客户端，单独打开网页还不能同步。</p></div></li>
        <li><span class="num">03</span><div><h3>点击「同步战绩」</h3><p>确认 LOL 已登录并回到大厅。在网页点击同步；浏览器询问是否打开同步器时，选择「打开」。</p></div></li>
        <li><span class="num">04</span><div><h3>核对身份，确认绑定</h3><p>首次使用，在网页核对检测到的区服、昵称和账号，再确认绑定。若 Windows 弹出读取客户端的权限提示，请确认程序是海斗同步器后允许。</p></div></li>
        <li><span class="num">05</span><div><h3>等进度完成，再看战绩</h3><p>同步期间保持客户端登录，同时读取当前好友标识与昵称，不读取聊天内容。网页会显示战绩进度；完成后同步器自动退出，平时不在后台常驻。</p></div></li>
        <li><span class="num">06</span><div><h3>下次一键，补齐新对局</h3><p>以后打完再点同步即可。已保存的对局会自动去重，好友关系保留历史；查看这些战绩时，无需启动 LOL 客户端。</p></div></li>
      </ol>
      <div class="usage-faq"><h3>卡住了？先看这里。</h3>
        <details><summary>LOL 安装在 D 盘或其他盘，需要设置路径吗？</summary><p>不需要手动选择盘符。同步器会查找正在运行的 LOL 客户端。先启动并登录完整客户端；只有启动器或登录窗口时，还读不到完整游戏身份。遇到权限提示时按页面说明处理。</p></details>
        <details><summary>点击同步没有反应，或提示票据过期？</summary><p>确认安装包已运行安装，再检查浏览器的“打开外部应用”提示。允许打开后若票据已过期，回网页重新发起同步。不要重复打开旧链接。</p></details>
        <details><summary>换了 LOL 账号，怎么同步？</summary><p>网页会显示原选择和当前游戏账号。未绑定时确认新增绑定；已绑定本站账号时确认切换；已绑定其他网站账号时停止同步。若不是你要同步的游戏账号，切换客户端账号后重新发起。</p></details>
        <details><summary>为什么看不到更早的历史战绩？</summary><p>只能同步客户端目前可返回的历史记录，不能保证无限回溯。已入库的战绩会保留；重新同步可以补录当前还能查询到的对局。</p></details>
        <details><summary>换一台电脑，还能查看或同步吗？</summary><p>能访问本站的设备，登录同一网站账号即可查看已保存的战绩。要新增同步，仍需在当前 Windows 电脑安装同步器并登录 LOL 客户端。</p></details>
      </div>
      <div class="usage-actions"><a class="btn btn-dark" href="/downloads/haidou-setup.exe">下载 Windows 同步器 <span aria-hidden="true">↓</span></a><button type="button" class="btn btn-lime" data-account-close="usage">知道了，开始使用 ↗</button></div>
    </div>
  </dialog>`;
  window.AccountTools={passwordHint,passwordErrors,newPasswordError,create({request,isAuthenticated,sessionGeneration,onChanged,onReauthenticate,onLogin}) {
    document.body.insertAdjacentHTML('beforeend',dialogs);
    const password=document.querySelector('#passwordDialog'),usage=document.querySelector('#usageDialog'),form=document.querySelector('#passwordForm');
    const current=document.querySelector('#currentPassword'),next=document.querySelector('#newPassword'),confirm=document.querySelector('#confirmPassword');
    const submit=document.querySelector('#passwordSubmit'),error=document.querySelector('#passwordError'),closer=password.querySelector('.close-button');
    let busy=false,generation=0;
    function lock(value){busy=value;for(const input of form.querySelectorAll('input'))input.disabled=value;submit.disabled=value;closer.disabled=value;submit.textContent=value?'正在修改…':'保存新密码 ↗';}
    function clear(){form.reset();error.textContent='';form.querySelectorAll('[aria-invalid]').forEach(input=>input.removeAttribute('aria-invalid'));}
    function reset(){generation++;lock(false);clear();if(password.open)password.close();}
    function report(message,input){error.textContent=message;if(input){input.setAttribute('aria-invalid','true');input.focus();}}
    function openPassword(){if(!isAuthenticated()){onLogin();return;}if(busy)return;clear();if(!password.open)password.showModal();current.focus();}
    function openUsage(){if(!usage.open)usage.showModal();}
    password.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
    password.addEventListener('close',clear);
    document.addEventListener('click',event=>{
      const button=event.target.closest('[data-account-tool], [data-account-close]');if(!button||button.disabled)return;
      if(button.dataset.accountClose==='password'){if(!busy)password.close();return;}
      if(button.dataset.accountClose==='usage'){usage.close();return;}
      if(button.dataset.accountTool==='usage'){openUsage();return;}
      if(button.dataset.accountTool==='password'){
        openPassword();
      }
    });
    form.addEventListener('submit',async event=>{
      event.preventDefault();if(busy)return;error.textContent='';form.querySelectorAll('[aria-invalid]').forEach(input=>input.removeAttribute('aria-invalid'));
      if(!isAuthenticated()){reset();onLogin();return;}
      if(!current.value)return report('请先输入当前密码。',current);
      if(new TextEncoder().encode(current.value).length>128)return report('当前密码超过 128 字节，请核对。',current);
      const policyError=newPasswordError(next.value);
      if(policyError)return report(policyError,next);
      if(next.value===current.value)return report('新密码不能与当前密码相同。',next);
      if(next.value!==confirm.value)return report('两次输入的新密码不一致，请重新核对。',confirm);
      const version=++generation,scope=sessionGeneration();
      // A background 401 can close this dialog after the password committed.
      // Keep that confirmed result, but never apply it to a newer website login.
      const currentAttempt=()=>scope===sessionGeneration()&&(version===generation||!isAuthenticated());
      const body={current_password:current.value,new_password:next.value};lock(true);
      try{
        const result=await request(body);
        if(!currentAttempt())return;
        if(result?.changed!==true||result?.reauthenticate!==true)throw Object.assign(new Error('无法确认修改结果。'),{status:502});
        reset();onChanged();
      }catch(e){
        if(!currentAttempt())return;
        if(e.status===0||e.status>=500||e.status===409||e.status===401){
          const message=e.status===409?'密码已被另一处修改，请重新登录。':e.status===401?'登录已失效，请重新登录。':'无法确认密码是否已修改。请先用新密码登录；若不成功，再尝试原密码。';
          reset();onReauthenticate(message);return;
        }
        if(version!==generation)return;
        lock(false);
        const messages={...passwordErrors,'current password is incorrect':'当前密码不正确，请重新输入。'};
        report(messages[e.code]||(e.status===409?'密码已被另一处修改，请重新登录。':e.message)||'修改未完成，请稍后重试。',e.code==='current password is incorrect'?current:null);
      }finally{body.current_password='';body.new_password='';if(version===generation)lock(false);}
    });
    return {reset,openPassword,openUsage};
  }};
})();
