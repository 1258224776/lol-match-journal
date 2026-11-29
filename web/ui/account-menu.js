/* Shared account disclosure. All mutations remain in the authenticated page client. */
(() => {
 'use strict';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const name=u=>u?.nickname||('玩家·'+String(u?.id||'NEW').slice(-4));
 window.AccountMenu={create({button,onAction}){
  const wrapper=document.createElement('div');wrapper.className='account-menu';button.before(wrapper);wrapper.append(button);
  const menu=document.createElement('div');menu.id='accountMenu';menu.className='account-menu-panel';menu.hidden=true;
  menu.innerHTML='<div class="account-menu-card"><div class="account-menu-heading"><small>PLAYER / 我的账号</small><strong></strong><p class="account-menu-username"></p></div><div role="menu" aria-label="账号菜单">'+[['profile','个人中心','01'],['security','安全设置','02'],['admin','站长管理','★'],['logout','退出登录','↗']].map(([action,label,mark])=>'<button type="button" role="menuitem" tabindex="-1" data-account-menu-action="'+action+'"><span aria-hidden="true">'+mark+'</span><b>'+label+'</b><i aria-hidden="true">↗</i></button>').join('')+'</div></div>';
  wrapper.append(menu);button.setAttribute('aria-controls',menu.id);
  let user=null,opened=false,mode='',leaveTimer=0;
  const items=()=>[...menu.querySelectorAll('[role="menuitem"]')].filter(item=>!item.hidden&&!item.disabled);
  function close(restore=false){clearTimeout(leaveTimer);if(!opened)return;opened=false;mode='';menu.hidden=true;button.setAttribute('aria-expanded','false');if(restore)button.focus({preventScroll:true});}
  function open(reason,focusIndex){if(!user)return;clearTimeout(leaveTimer);opened=true;mode=reason;menu.hidden=false;menu.style.transform='';const bounds=menu.getBoundingClientRect(),width=document.documentElement.clientWidth;menu.style.transform='translateX('+(bounds.left<12?12-bounds.left:bounds.right>width-12?width-12-bounds.right:0)+'px)';button.setAttribute('aria-expanded','true');if(focusIndex!==undefined){const list=items();list[focusIndex<0?list.length-1:focusIndex]?.focus();}}
  wrapper.addEventListener('pointerenter',event=>{clearTimeout(leaveTimer);if(event.pointerType==='mouse'&&matchMedia('(hover:hover)').matches&&!opened)open('hover');});
  wrapper.addEventListener('pointerleave',event=>{if(event.pointerType==='mouse'&&mode!=='keyboard')leaveTimer=setTimeout(()=>close(),140);});
  wrapper.addEventListener('focusout',event=>{if(!wrapper.contains(event.relatedTarget))close();});
  button.addEventListener('click',event=>{if(!user)return;if(opened&&mode!=='hover')close();else open(event.detail===0?'keyboard':'click',event.detail===0?0:undefined);});
  button.addEventListener('keydown',event=>{if(!user||!['ArrowDown','ArrowUp'].includes(event.key))return;event.preventDefault();open('keyboard',event.key==='ArrowUp'?-1:0);});
  wrapper.addEventListener('keydown',event=>{
   if(!opened)return;
   if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close(true);return;}
   if(event.key==='Tab'){close(true);return;}
   if(!menu.contains(event.target)||!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
   event.preventDefault();mode='keyboard';const list=items(),index=list.indexOf(document.activeElement);
   list[event.key==='Home'?0:event.key==='End'?list.length-1:(index+(event.key==='ArrowDown'?1:list.length-1))%list.length]?.focus();
  });
  document.addEventListener('pointerdown',event=>{if(!wrapper.contains(event.target))close();});
  window.addEventListener('resize',()=>close());
  menu.addEventListener('click',event=>{const item=event.target.closest('[data-account-menu-action]');if(!user||!item||item.hidden||item.disabled)return;const action=item.dataset.accountMenuAction;if(action==='admin'&&(!user.is_admin||user.setup_required))return;close(true);onAction(action,item);});
  return {close,update(next){
   const changed=user?.id!==next?.id;user=next;if(changed||!user)close();
   button.classList.toggle('member-session',!!user);button.classList.toggle('account-menu-trigger',!!user);
   button.dataset.action=user?'account-menu':'login';
   button.setAttribute('aria-label',user?'账号菜单，'+name(user):'账号登录');
   if(!user){button.textContent='账号登录';button.removeAttribute('aria-haspopup');button.removeAttribute('aria-expanded');return;}
   button.setAttribute('aria-haspopup','menu');button.setAttribute('aria-expanded',String(opened));
   const avatar=window.MemberUI?.avatar(user)||'<span class="member-avatar"><b aria-hidden="true">'+esc([...name(user)][0])+'</b>'+(/^[a-f0-9]{64}$/.test(user.avatar_version||'')?'<img class="member-avatar-image" src="/api/v2/members/'+encodeURIComponent(user.id)+'/avatar?v='+user.avatar_version+'" alt="">':'')+'</span>';
   button.innerHTML=avatar+'<span><strong>'+esc(name(user))+'</strong><small>我的账号 ▾</small></span><i class="account-menu-chevron" aria-hidden="true">▾</i>';
   menu.querySelector('.account-menu-heading strong').textContent=name(user);
   const username=menu.querySelector('.account-menu-username');username.textContent=user.username?'网站账号：'+user.username:'';username.hidden=!user.username;
   menu.querySelector('[data-account-menu-action="admin"]').hidden=!user.is_admin||!!user.setup_required;
   if(changed)menu.querySelectorAll('button').forEach(item=>item.disabled=false);
  }};
 }};
})();
