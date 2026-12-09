/* Website identity is separate from the currently selected League account. */
(() => {
 'use strict';
 const esc=GameUI.esc;
 const name=u=>u?.nickname||('玩家·'+String(u?.id||'NEW').slice(-4));
 const avatar=u=>`<span class="member-avatar"><b aria-hidden="true">${esc([...name(u)][0])}</b>${/^[a-f0-9]{64}$/.test(u?.avatar_version||'')?`<img class="member-avatar-image" src="/api/v2/members/${encodeURIComponent(u.id)}/avatar?v=${u.avatar_version}" alt="${esc(name(u))}的头像">`:''}</span>`;
 document.addEventListener('error',e=>{if(e.target.classList?.contains('member-avatar-image'))e.target.remove()},true);
 window.MemberUI=Object.freeze({name,avatar});
 window.MemberCenter={create({api,getUser,legacySettings,sessionGeneration,onSaved,onLogoutAll,onLogin,toast}){
  let generation=0,tab='profile',target=null,avatarData=null,clearAvatar=false;
  const shell=()=>'<section id="memberCenter" class="member-center"></section>';
  function invalidate(){generation++;target=null;avatarData=null;clearAvatar=false;}
  function mount(el,selectedTab){if(['profile','games','security'].includes(selectedTab))tab=selectedTab;target=el;render();}
  function render(){
   const el=target,u=getUser();if(!el?.isConnected)return;
   const token=++generation,session=sessionGeneration(),current=()=>token===generation&&session===sessionGeneration()&&el.isConnected;
   avatarData=null;clearAvatar=false;
   if(!u){el.innerHTML='<div class="member-empty"><span class="num">PLAYER / ?</span><h2>登录，认领你的名片。</h2><button class="btn btn-lime" data-member-login>账号登录 ↗</button></div>';el.querySelector('button').onclick=onLogin;return;}
   el.innerHTML=`<div class="member-cover"><div class="member-cover-identity">${avatar(u)}<div><span class="eyebrow">YOUR PLAYER CARD / 本站身份</span><h2>${esc(name(u))}</h2><span class="member-sticker">${u.is_admin?'OWNER / 站长':'FRIENDS ONLY / 好友成员'}</span></div></div><span class="member-cover-mark num" aria-hidden="true">P1<span>↗</span></span></div><nav class="member-tabs" aria-label="个人中心分类">${[['profile','01','个人名片'],['games','02','游戏账号'],['security','03','账号安全']].map(([id,no,label])=>`<button data-member-tab="${id}" class="${id===tab?'active':''}" aria-pressed="${id===tab}"><span class="num">${no}</span>${label}</button>`).join('')}</nav><div id="memberCenterBody"></div><nav class="support-center-links"><a class="text-link" href="#/about" data-view="about">系统介绍 ↗</a><a class="text-link" href="#/feedback" data-view="feedback">提 BUG / 反馈建议 ↗</a></nav>`;
   const body=el.querySelector('#memberCenterBody');
   el.querySelectorAll('[data-member-tab]').forEach(b=>b.onclick=()=>{tab=b.dataset.memberTab;render()});
   if(tab==='games'){
    body.innerHTML=legacySettings();body.querySelector('.sec-security-panel')?.remove();body.querySelector('.sec-context')?.remove();return;
   }
   if(tab==='security'){
    body.innerHTML=`<div class="member-security"><section class="member-security-head"><span class="eyebrow">KEEP YOUR ACCOUNT YOURS</span><h3>你的账号，<br>你说了算。</h3><div class="member-shield" aria-hidden="true">◆</div></section><div class="member-security-list"><article><div><span class="member-mini">01 / 登录身份</span><h3>${esc(u.username||'本站账号')}</h3><p>登录账号用于登录，昵称可在个人名片中修改。</p></div><span class="member-sticker">${u.is_admin?'站长':'成员'}</span></article><article><div><span class="member-mini">02 / 登录密码</span><h3>修改密码</h3><p>设置新密码后，所有设备都需要重新登录。${u.email_verified?'忘记密码时可用此前验证的邮箱找回。':u.is_admin?'':'忘记密码时请联系站长重置。'}</p></div><button class="btn" data-account-tool="password">修改密码 ↗</button></article><article><div><span class="member-mini">03 / 恢复邮箱</span><h3>${u.email_verified?'邮箱已验证':'未绑定邮箱'}</h3><p>${u.email_verified?'可用邮箱验证码找回密码，也可更换绑定邮箱。':'老用户自愿绑定，不影响已有账号和战绩。'}</p></div><button class="btn" data-bind-email>${u.email_verified?'更换邮箱':'绑定邮箱'} ↗</button></article><article><div><span class="member-mini">04 / 登录设备</span><h3>退出所有设备</h3><p>包括当前设备。保存的战绩和个人资料会保留。</p></div><button class="btn member-danger" data-member-revoke>退出全部 →</button></article>${u.is_admin?'<article><div><span class="member-mini">OWNER / 管理入口</span><h3>站长后台</h3></div><button class="btn btn-lime" data-view="admin">管理用户 ↗</button></article>':''}<div class="member-result" role="status"></div><button class="text-link" data-action="logout">仅退出当前设备 →</button></div></div>`;
    const button=body.querySelector('[data-member-revoke]');
    button.onclick=async()=>{
     if(button.dataset.confirm!=='yes'){button.dataset.confirm='yes';button.textContent='确认退出所有设备';return;}
     button.disabled=true;const status=body.querySelector('.member-result');status.textContent='正在退出…';
     try{const r=await api('auth/logout-all',{method:'POST',body:{}});if(!current())return;if(!r.logged_out||!r.all_devices)throw Error('无法确认退出结果，请重新登录查看。');onLogoutAll();}
     catch(e){if(current()){button.disabled=false;status.textContent=e.message;}}
    };return;
   }
   body.innerHTML=`<form class="member-profile-form"><section class="member-avatar-editor"><span class="member-mini">AVATAR / 你的招牌</span><div class="member-avatar-preview">${avatar(u)}</div><label class="btn btn-dark member-upload">选择头像 ↗<input type="file" accept="image/png,image/jpeg,image/webp" aria-label="选择头像图片"></label><button class="text-link" type="button" data-clear-avatar>使用默认头像</button><p>选择一张图片，自动裁成方形。<br>支持 PNG、JPG、WebP，最大 5 MB。</p></section><section class="member-profile-fields"><span class="member-mini">01 / SHOW YOUR NAME</span><h3>让大家一眼<br>认出你<span>！</span></h3><label class="form-field">本站昵称<input name="nickname" value="${esc(name(u))}" minlength="2" maxlength="48" required autocomplete="nickname" placeholder="2–24 个字，取个响亮的名字"></label><p class="member-field-note">显示在个人名片和网站右上角。</p><div class="member-result" role="status"></div><div class="member-save-row"><button class="btn btn-lime" type="submit">保存我的名片 ↗</button><button class="text-link" type="button" data-view="rankings">查看排行榜 →</button></div></section></form>`;
   const form=body.querySelector('form'),file=form.querySelector('input[type=file]'),preview=form.querySelector('.member-avatar-preview'),status=form.querySelector('.member-result'),submit=form.querySelector('[type=submit]');
   let processing=false,imageGeneration=0;
   form.querySelector('[data-clear-avatar]').onclick=()=>{imageGeneration++;processing=false;submit.disabled=false;avatarData=null;clearAvatar=true;file.value='';preview.innerHTML=avatar({...u,avatar_version:''});status.textContent='保存后将使用默认头像。';};
   file.onchange=async()=>{
    const f=file.files[0];if(!f)return;const version=++imageGeneration;
    if(f.size>5*1024*1024||!['image/png','image/jpeg','image/webp'].includes(f.type)){processing=false;submit.disabled=false;status.textContent='请选择 5 MB 以内的 PNG、JPG 或 WebP 图片。';file.value='';return;}
    processing=true;submit.disabled=true;status.textContent='正在准备头像…';
    let bitmap;
    try{
     bitmap=await createImageBitmap(f);if(!current()||version!==imageGeneration)return;
     const canvas=document.createElement('canvas'),size=Math.min(bitmap.width,bitmap.height),ctx=canvas.getContext('2d');
     const draw=n=>{canvas.width=canvas.height=n;ctx.drawImage(bitmap,(bitmap.width-size)/2,(bitmap.height-size)/2,size,size,0,0,n,n);return canvas.toDataURL('image/png');};
     let data=draw(192);if(data.length>170000)data=draw(128);
     avatarData=data.split(',')[1];clearAvatar=false;
     preview.innerHTML=`<span class="member-avatar"><img src="${data}" alt="待保存的头像"></span>`;status.textContent='头像准备好了，保存后生效。';
    }catch{if(current())status.textContent='这张图片无法读取，请换一张。';}
    finally{bitmap?.close();if(current()&&version===imageGeneration){processing=false;submit.disabled=false;}}
   };
   form.onsubmit=async e=>{
    e.preventDefault();if(processing)return;
    const nickname=form.elements.nickname.value.trim();if([...nickname].length<2||[...nickname].length>24||/[\p{Cc}\p{Cf}]/u.test(nickname)){status.textContent='昵称需要 2–24 个字，不能包含控制字符。';return;}
    const payload={nickname};if(avatarData)payload.avatar_png=avatarData;else if(clearAvatar)payload.clear_avatar=true;
    submit.disabled=true;file.disabled=true;status.textContent='正在保存…';
    try{
     const r=await api('members/me',{method:'POST',body:payload});if(!current())return;
     if(!r.user?.id||r.user.id!==u.id)throw Error('无法确认保存结果，请刷新后查看。');
     onSaved(r.user);toast('个人名片已保存。');
    }catch(e){if(current()){status.textContent=e.message;submit.disabled=false;file.disabled=false;}}
    finally{payload.avatar_png='';}
   };
  }
  return {shell,mount,invalidate,render,selectTab(next){if(['profile','games','security'].includes(next)&&tab!==next){tab=next;render();}},refreshGames(){if(tab==='games')render();}};
 }};
})();
