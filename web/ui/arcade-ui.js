/* Presentation only. Authentication and synchronization stay in app.js. */
(() => {
 'use strict';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const reduced=matchMedia('(prefers-reduced-motion: reduce)'),closing=new WeakMap(),seen=new Set(),activeSyncs=new Set();
 let user=null,eligible=false,notice=null,noticeLoading=null,noticeSchedule=0,syncTimer=0,syncID='',toastCleanups=new Set();
 function close(dialog){if(!dialog?.open)return Promise.resolve();if(closing.has(dialog))return closing.get(dialog);const done=new Promise(resolve=>{dialog.classList.add('is-closing');setTimeout(()=>{dialog.close();dialog.classList.remove('is-closing');closing.delete(dialog);resolve();},reduced.matches?0:110);});closing.set(dialog,done);return done;}
 function toast(message,{kind='info',action,onAction}={}){
  const box=document.createElement('div');box.className='toast arcade-toast toast-'+(['success','error'].includes(kind)?kind:'info');box.setAttribute('role',kind==='error'?'alert':'status');
  const text=document.createElement('span');text.textContent=message;box.append(text);
  if(action&&onAction){const button=document.createElement('button');button.textContent=action;button.type='button';button.onclick=()=>{remove();onAction();};box.append(button);}
  const dismiss=document.createElement('button');dismiss.type='button';dismiss.className='toast-dismiss';dismiss.setAttribute('aria-label','关闭提示');dismiss.textContent='×';dismiss.onclick=()=>remove();box.append(dismiss);
  const progress=document.createElement('i');progress.className='toast-countdown';progress.setAttribute('aria-hidden','true');box.append(progress);
  let remaining=6500,last=0,timer=0,hover=false,focus=false;
  const pause=()=>hover||focus||document.hidden;
  function stop(){if(timer){remaining=Math.max(0,remaining-(performance.now()-last));clearTimeout(timer);timer=0;}progress.style.animationPlayState='paused';}
  function start(){stop();if(pause())return;progress.style.animationPlayState='running';last=performance.now();timer=setTimeout(remove,remaining);}
  function visibility(){if(document.hidden)stop();else start();}
  function remove(){clearTimeout(timer);document.removeEventListener('visibilitychange',visibility);toastCleanups.delete(remove);box.remove();}
  box.addEventListener('pointerenter',()=>{hover=true;stop();});box.addEventListener('pointerleave',()=>{hover=false;start();});box.addEventListener('focusin',()=>{focus=true;stop();});box.addEventListener('focusout',e=>{focus=box.contains(e.relatedTarget);start();});
  document.addEventListener('visibilitychange',visibility);toastCleanups.add(remove);while(toastCleanups.size>3)[...toastCleanups][0]();document.querySelector('#toasts').append(box);start();return remove;
 }
 function auth(mode,message=''){
  const dialog=document.querySelector('#authDialog'),button=document.querySelector('#authSubmit');dialog.classList.remove('is-denied','is-verifying','is-verified');button.removeAttribute('aria-busy');
  if(mode==='busy'){dialog.classList.add('is-verifying');button.setAttribute('aria-busy','true');button.textContent='VERIFYING… / 正在核验';}
  if(mode==='error'){document.querySelector('#authError').textContent=message;void dialog.offsetWidth;dialog.classList.add('is-denied');}
  if(mode==='success'){dialog.classList.add('is-verified');button.textContent='VERIFIED ✓ / 入场成功';return new Promise(resolve=>setTimeout(resolve,reduced.matches?0:360));}
  return Promise.resolve();
 }
 const read=(storage,key)=>{try{return storage.getItem(key);}catch{return null;}};
 const write=(storage,key,value)=>{try{storage.setItem(key,value);}catch{}};
 function noticeKey(version=notice?.version){return 'haidou.notice.'+version+'.'+(user?.id||'guest');}
 function validRelease(data){return data&&typeof data==='object'&&typeof data.version==='string'&&/^[\w.-]{1,30}$/.test(data.version)&&typeof data.date==='string'&&data.date.length<=40&&typeof data.title==='string'&&data.title.length<=200&&Array.isArray(data.items)&&data.items.length<=100&&data.items.every(item=>item&&typeof item.title==='string'&&item.title.length<=200&&typeof item.text==='string'&&item.text.length<=5000);}
 function saveNoticePreference(){const d=document.querySelector('#siteNoticeDialog'),input=d.querySelector('#noticeHide');if(!input||!d.dataset.noticeKey)return;try{if(input.checked)localStorage.setItem(d.dataset.noticeKey,'hidden');else localStorage.removeItem(d.dataset.noticeKey);}catch{}}
 function loadNotice(){if(!noticeLoading)noticeLoading=fetch('/ui/site-updates.json',{cache:'no-cache',signal:AbortSignal.timeout(5000)}).then(r=>{if(!r.ok)throw Error();return r.json();}).then(data=>{
   if(!validRelease(data)||data.releases!==undefined&&(!Array.isArray(data.releases)||data.releases.length>100||!data.releases.every(validRelease)))throw Error();const versions=new Set([data.version]);const releases=[data];for(const release of data.releases||[])if(!versions.has(release.version)){versions.add(release.version);releases.push(release);}notice={...data,releases};return notice;
  }).catch(()=>{noticeLoading=null;return null;});return noticeLoading;}
 function maybeNotice(){clearTimeout(noticeSchedule);if(!eligible||!user||!notice)return;const key=noticeKey();if(seen.has(key)||read(localStorage,key)==='hidden'||read(sessionStorage,key)==='seen')return;noticeSchedule=setTimeout(()=>{if(eligible&&user&&!document.hidden&&!document.querySelector('dialog[open]'))openNotice();},700);}
 async function openNotice(version){const archive=await loadNotice();let data=archive;if(archive&&typeof version==='string')data=(archive.releases||[]).find(r=>r.version===version)||archive;if(!data){toast('公告暂时无法读取，请稍后再试。',{kind:'error'});return;}
  const dialog=document.querySelector('#siteNoticeDialog');const wasOpen=dialog.open;const restoreSelect=wasOpen&&document.activeElement?.id==='noticeRelease';clearTimeout(noticeSchedule);seen.add(noticeKey());write(sessionStorage,noticeKey(),'seen');const key=noticeKey(data.version);seen.add(key);write(sessionStorage,key,'seen');dialog.dataset.noticeKey=key;
  dialog.innerHTML=`<header class="notice-heading"><span class="eyebrow">PATCH NOTICE / 本站更新</span><h2 id="siteNoticeTitle">系统公告</h2><span class="notice-version num">网站 V${esc(data.version)}</span><button class="close-button" data-notice-close aria-label="关闭系统公告">×</button></header><div class="notice-body"><label for="noticeRelease">更新记录 · 查看过往公告</label><select id="noticeRelease" style="width:100%;min-width:0;max-width:100%;box-sizing:border-box;padding:12px;margin:10px 0 20px;border:2px solid #111;background:#fff;font:inherit">${(archive.releases||[archive]).map(r=>`<option value="${esc(r.version)}" ${r.version===data.version?'selected':''}>${esc(r.date)} · V${esc(r.version)} · ${esc(r.title)}</option>`).join('')}</select><span class="notice-date">${esc(data.date)}</span><h3>${esc(data.title)}</h3><ul class="notice-lines">${data.items.map(item=>{const kind=['NEW','FIX','TIP','HOT'].includes(item.kind)?item.kind:'TIP';return `<li><b class="notice-kind kind-${kind}">${kind}</b><div><strong>${esc(item.title)}</strong><p>${esc(item.text)}</p></div></li>`;}).join('')}</ul></div><div class="notice-actions"><label><input type="checkbox" id="noticeHide">本次更新不再弹出</label><button class="btn btn-lime" data-notice-close>收到，继续开黑 →</button></div>`;if(!wasOpen)dialog.showModal();dialog.querySelector('#noticeHide').checked=read(localStorage,key)==='hidden';if(wasOpen){dialog.scrollTop=0;dialog.querySelector('.notice-body').scrollTop=0;if(restoreSelect)dialog.querySelector('#noticeRelease').focus();}
 }
 function session(next,ready){const id=next?.id||null;if(id!==(user?.id||null)){clearTimeout(syncTimer);syncID='';activeSyncs.clear();for(const cleanup of [...toastCleanups])cleanup();const d=document.querySelector('#siteNoticeDialog');if(d.open)d.close();}
  user=next;eligible=!!ready&&!!next&&!next.setup_required;if(eligible)loadNotice().then(maybeNotice);
 }
 async function confirm({title='HOLD ON!',message,accept='确认退出'}){const dialog=document.querySelector('#arcadeConfirm');if(dialog.open)return false;dialog.innerHTML=`<div class="confirm-heading"><span class="eyebrow">ONE LAST CHECK</span><h2 id="arcadeConfirmTitle">${esc(title)}</h2></div><p>${esc(message)}</p><div class="confirm-actions"><button class="btn" data-decision="cancel" autofocus>取消，继续留在这里</button><button class="btn btn-danger" data-decision="accept">${esc(accept)} →</button></div>`;
  return new Promise(resolve=>{let answer=false;const controller=new AbortController();dialog.addEventListener('click',e=>{const b=e.target.closest('[data-decision]');if(b){answer=b.dataset.decision==='accept';close(dialog);}},{signal:controller.signal});dialog.addEventListener('close',()=>{controller.abort();resolve(answer);},{once:true});dialog.showModal();});
 }
 function sync(job,{onClose,onReopen}={}){
  const dialog=document.querySelector('#syncDialog');dialog.dataset.syncId=job?.id||'';
  const complete=job?.state==='completed'&&['empty_page','caught_up'].includes(job.stop_reason);
  dialog.classList.toggle('sync-is-complete',complete);dialog.classList.toggle('sync-is-active',job?.state==='ready');dialog.dataset.phase=job?.phase||'';
  dialog.querySelector('.sync-flavor')?.remove();
  if(job?.state==='ready'&&['reading','uploading'].includes(job.phase)&&!dialog.querySelector('.sync-waiting')){
   const lines=['打完尽兴的一局，留下一页你的记录。','战绩在路上，保持客户端登录就好。','本次同步结束后，同步器会自动退出。'];const copy=document.createElement('p');copy.className='sync-flavor';copy.textContent=lines[Math.floor(Date.now()/8000)%lines.length];dialog.querySelector('.sync-phase-note')?.after(copy);
  }
  if(job&&['started','ready','needs_binding'].includes(job.state))activeSyncs.add(job.id);
  if(!complete){if(syncID!==job?.id||['failed','expired','unavailable'].includes(job?.state)){clearTimeout(syncTimer);syncID='';}return;}
  if(!activeSyncs.has(job.id))return;activeSyncs.delete(job.id);clearTimeout(syncTimer);syncID=job.id;
  const mark=document.createElement('div');mark.className='sync-complete-stamp num';mark.textContent='SYNC COMPLETE ✓';dialog.querySelector('.dialog-body')?.prepend(mark);
  if(reduced.matches)return;
  const keep=document.createElement('button');keep.type='button';keep.className='text-link sync-keep';keep.textContent='保持显示';keep.onclick=()=>{clearTimeout(syncTimer);keep.textContent='结果已保留';};dialog.querySelector('.dialog-actions')?.append(keep);
  syncTimer=setTimeout(()=>{if(dialog.open&&dialog.dataset.syncId===syncID&&!document.hidden){onClose?.();toast('战绩已更新。',{kind:'success',action:'查看同步结果',onAction:onReopen});}},3500);
 }
 document.body.insertAdjacentHTML('beforeend','<dialog id="siteNoticeDialog" aria-labelledby="siteNoticeTitle"></dialog><dialog id="arcadeConfirm" aria-labelledby="arcadeConfirmTitle"></dialog>');
 document.addEventListener('click',e=>{if(e.target.closest('[data-site-notice]'))openNotice();if(e.target.closest('[data-notice-close]'))close(document.querySelector('#siteNoticeDialog'));});
 document.querySelector('#siteNoticeDialog').addEventListener('change',e=>{if(e.target.id==='noticeHide')saveNoticePreference();if(e.target.id==='noticeRelease'){saveNoticePreference();openNotice(e.target.value);}});
 document.querySelector('#siteNoticeDialog').addEventListener('close',saveNoticePreference);
 document.addEventListener('cancel',e=>{if(e.target.matches('#authDialog,#siteNoticeDialog,#arcadeConfirm')){e.preventDefault();close(e.target);}},{capture:true});
 document.addEventListener('close',e=>{if(e.target.id==='syncDialog')clearTimeout(syncTimer);if(e.target.id==='authDialog')auth('reset');maybeNotice();},true);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)clearTimeout(syncTimer);else maybeNotice();});
 document.querySelector('#syncDialog').addEventListener('pointerenter',()=>clearTimeout(syncTimer));document.querySelector('#syncDialog').addEventListener('focusin',()=>clearTimeout(syncTimer));
 new MutationObserver(()=>{document.dispatchEvent(new Event('arcade:modal'));}).observe(document.body,{attributes:true,subtree:true,attributeFilter:['open']});
 window.ArcadeUI={close,toast,auth,session,confirm,sync,openNotice};
})();
