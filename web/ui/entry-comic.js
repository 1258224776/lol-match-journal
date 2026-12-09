/* Entry screens reuse the dashboard's real account and sync actions. */
(() => {
 'use strict';
 const arrow='<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="4" aria-hidden="true"><path d="M6 20h27M20 7l13 13-13 13"/></svg>';
 const roadmap=first=>`<ol class="entry-roadmap" aria-label="开始使用的三个步骤"><li><b class="num">01</b><div><h2>${first?'安装一次同步器':'用你的账号入场'}</h2><p>${first?'打开 Windows 安装包，完成一次安装。':'邮箱验证注册，或使用已有账号登录。'}</p></div></li><li><b class="num">02</b><div><h2>先登录 LOL 客户端</h2><p>进入大厅，再从网页点击同步战绩。</p></div></li><li><b class="num">03</b><div><h2>确认身份，收录战绩</h2><p>核对游戏昵称，回看高光与开黑记录。</p></div></li></ol>`;
 function screen(first=false){return `<div class="entry-screen"><div class="entry-kicker"><span class="num">HEXTECH DATA <i>//</i> YOUR MATCHROOM</span><b>${first?'READY TO SYNC / 首次同步':'FRIENDS ONLY / 朋友专属'}</b></div><div class="entry-shadow"><section class="entry-frame" aria-labelledby="entryTitle"><div class="entry-inner"><div class="entry-copy"><span class="entry-sticker num">${first?'PLAYER READY.':'YOUR GAME. YOUR RECORD.'}</span><h1 id="entryTitle">${first?'你的战绩室，<br><em>等你开场。</em>':'你的海斗，<br><em>值得留名。</em>'}</h1><p>${first?'先登录英雄联盟，停留在客户端大厅。<br>点击同步，核对游戏账号，把战绩带回来。':'留住高光，复盘每一场。<br>也记住，和你一起开黑的人。'}</p><button class="entry-action" data-action="${first?'sync':'login'}"><span>${first?'绑定账号并同步':'进入我的战绩室'}</span>${arrow}</button><div class="entry-links">${first?'<a href="/downloads/haidou-setup.exe">下载 Windows 同步器 ↓</a>':'<button data-register>邮箱注册 →</button>'}<button data-account-tool="usage">使用介绍 ↗</button></div></div><div class="entry-art" aria-hidden="true"><img src="/ui/hero.webp" alt="" width="1215" height="717" fetchpriority="high"><span class="entry-art-mark num">H×</span><div class="entry-burst"><div><span class="num">ONE MORE</span><strong>再来一局！</strong><span class="num">PLAY / SYNC / REPEAT</span></div></div><span class="entry-art-caption num">JINX / THE LOOSE CANNON</span></div><div class="entry-ticker"><strong class="num">PLAY. SYNC. REPEAT.</strong><span>打完尽兴的一局，留下一页你的记录。</span><b aria-hidden="true">↗ ↗ ↗</b></div></div></section></div>${roadmap(first)}</div>`;}

 const fallback={id:222,name:'金克丝',title:'暴走萝莉',alias:'JINX',src:'/ui/hero.webp'};
 let mounted=null,dispose=()=>{},catalogPromise=null;
 function catalog(){
  return catalogPromise||(catalogPromise=fetch('/ui/hero-rotation.json',{cache:'no-cache',signal:AbortSignal.timeout(8000)}).then(r=>{if(!r.ok)throw Error();return r.json();}).then(data=>{
   if(data.schema!==1||!Array.isArray(data.heroes))throw Error();
   return data.heroes.filter(h=>Number.isInteger(h.id)&&h.id>0&&typeof h.name==='string'&&h.name.length<60&&/^\/game-assets\/images\/[a-f0-9]+\.webp$/.test(h.src));
  }).catch(()=>{catalogPromise=null;return [];}));
 }
 function mount(root,{profile}={}){
  if(root===mounted)return;dispose();mounted=root;if(!root)return;
  const abort=new AbortController(),signal=abort.signal,art=root.querySelector('.entry-art'),img=art.querySelector('img'),caption=art.querySelector('.entry-art-caption');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)'),images=new Map(),pendingImages=new Set();
  let fighters=[fallback],pool=[],key='',failedKey='',index=0,elapsed=0,last=0,raf=0,swapTimer=0,endTimer=0,rosterTimer=0,request=0,manual=false,hover=false,focus=false,switching=false,refreshing=false;
  art.removeAttribute('aria-hidden');art.setAttribute('role','region');art.setAttribute('aria-label','英雄原画展示，左右方向键切换');art.tabIndex=0;img.alt='金克丝原画';
  art.insertAdjacentHTML('beforeend','<div class="entry-wipe" aria-hidden="true"></div><div class="entry-select" aria-label="切换英雄原画"><div class="entry-dots"></div><button type="button" class="entry-pause" aria-label="暂停首页动效" aria-pressed="false">Ⅱ</button></div>');
  function controls(){
   const dots=art.querySelector('.entry-dots');dots.replaceChildren();
   fighters.forEach((f,i)=>{const b=document.createElement('button');b.type='button';b.dataset.fighter=String(i);b.setAttribute('aria-label',f.name+'原画');b.title=f.name;b.setAttribute('aria-pressed',String(i===index));b.innerHTML='<i aria-hidden="true"></i>';dots.append(b);});
  }
  controls();
  root.querySelector('.entry-ticker').innerHTML='<div class="entry-ticker-track">'+[0,1].map(n=>`<div${n?' aria-hidden="true"':''}><strong class="num">PLAY. SYNC. REPEAT.</strong><b>///</b><span>打完尽兴的一局，留下一页你的记录。</span><b>↗</b><strong class="num">ONE MORE GAME.</strong><b>///</b></div>`).join('')+'</div>';
  const live=document.createElement('p');live.className='entry-live';live.innerHTML='<i aria-hidden="true"></i><span>登录客户端，随时开始同步</span>';root.querySelector('.entry-kicker').after(live);
  if(Number.isFinite(profile?.games))live.querySelector('span').textContent=`当前账号已收录 ${profile.games.toLocaleString('zh-CN')} 场海斗`;
  else fetch('/data-catalog/index.json',{signal,cache:'no-cache'}).then(r=>r.ok?r.json():null).then(data=>{const at=Date.parse(data?.generated_at);if(Number.isFinite(at)&&!signal.aborted)live.querySelector('span').textContent='资料更新于 '+new Date(at).toLocaleDateString('zh-CN')+' · 登录后同步战绩';}).catch(()=>{});
  const paused=()=>manual||hover||focus||reduced.matches||document.hidden||!!document.querySelector('dialog[open]');
  function preload(hero){
   if(!images.has(hero.src)){images.set(hero.src,new Promise(resolve=>{const picture=new Image();let timer;
    const finish=ok=>{clearTimeout(timer);picture.onload=picture.onerror=null;pendingImages.delete(cancel);resolve(ok);};
    const cancel=()=>{finish(false);picture.src='';};pendingImages.add(cancel);picture.onload=()=>finish(true);picture.onerror=()=>finish(false);timer=setTimeout(cancel,8000);picture.src=hero.src;
   }));}return images.get(hero.src);
  }
  function paint(){art.dataset.paused=String(paused());art.querySelectorAll('[data-fighter]').forEach((b,i)=>{b.setAttribute('aria-pressed',String(i===index));b.querySelector('i').style.setProperty('--progress',Math.min(1,elapsed/6500));});const p=art.querySelector('.entry-pause');p.textContent=manual?'▶':'Ⅱ';p.setAttribute('aria-label',manual?'播放首页动效':'暂停首页动效');p.setAttribute('aria-pressed',String(manual));}
  function show(){const hero=fighters[index];img.src=hero.src;img.alt=hero.name+'原画';img.style.objectPosition='65% 40%';caption.textContent=hero.name+' / '+(hero.title||hero.alias||'');elapsed=0;paint();}
  function step(direction=1){for(let n=1;n<=fighters.length;n++){const next=(index+direction*n+fighters.length)%fighters.length;if(!art.querySelector(`[data-fighter="${next}"]`)?.disabled)return next;}return index;}
  function tick(now){raf=0;if(signal.aborted||paused()||switching||refreshing)return;if(last)elapsed+=Math.min(100,now-last);last=now;paint();if(elapsed>=6500){select(step());return;}raf=requestAnimationFrame(tick);}
  function schedule(){
   cancelAnimationFrame(raf);clearTimeout(rosterTimer);raf=0;last=0;paint();if(signal.aborted||paused()||switching||refreshing)return;
   if(pool.length){const next=EntryRotation.plan(pool);if(next.key!==key&&next.key!==failedKey){refreshRoster();return;}rosterTimer=setTimeout(schedule,Math.max(50,next.nextAt-Date.now()+50));}
   if(fighters.length>1)raf=requestAnimationFrame(tick);
  }
  async function refreshRoster(initial=false){
   if(refreshing||signal.aborted||!pool.length||(!initial&&paused()))return;
   const next=EntryRotation.plan(pool);if(next.key===key||next.key===failedKey)return;
   refreshing=true;cancelAnimationFrame(raf);clearTimeout(rosterTimer);
   const loaded=await Promise.all(next.heroes.map(async hero=>await preload(hero)?hero:null));
   refreshing=false;if(signal.aborted)return;
   if(!initial&&paused()){schedule();return;}
   const valid=loaded.filter(Boolean);if(!valid.length){failedKey=next.key;root.dataset.rotationReady='fallback';schedule();return;}
   request++;clearTimeout(swapTimer);clearTimeout(endTimer);switching=false;art.classList.remove('is-switching');fighters=valid;key=next.key;index=0;controls();show();root.dataset.rotationKey=key;root.dataset.rotationReady='true';schedule();
  }
  async function select(next){
   if(next===index||signal.aborted||refreshing){elapsed=0;schedule();return;}const token=++request,hero=fighters[next];if(!hero)return;
   const loaded=await preload(hero);if(token!==request||signal.aborted)return;if(!loaded){art.querySelector(`[data-fighter="${next}"]`).disabled=true;elapsed=0;schedule();return;}
   cancelAnimationFrame(raf);clearTimeout(swapTimer);clearTimeout(endTimer);switching=true;art.classList.remove('is-switching');void art.offsetWidth;art.classList.add('is-switching');
   const swap=()=>{index=next;show();};
   if(reduced.matches){swap();switching=false;art.classList.remove('is-switching');schedule();return;}
   swapTimer=setTimeout(swap,140);endTimer=setTimeout(()=>{switching=false;art.classList.remove('is-switching');schedule();},420);
  }
  art.addEventListener('click',e=>{const b=e.target.closest('[data-fighter]');if(b)select(Number(b.dataset.fighter));if(e.target.closest('.entry-pause')){manual=!manual;root.dataset.motionPaused=String(manual);schedule();}},{signal});
  art.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();select(step(e.key==='ArrowRight'?1:-1));}},{signal});
  art.addEventListener('pointerenter',()=>{hover=true;schedule();},{signal});art.addEventListener('pointerleave',()=>{hover=false;schedule();},{signal});
  art.addEventListener('focusin',()=>{focus=true;schedule();},{signal});art.addEventListener('focusout',e=>{focus=art.contains(e.relatedTarget);schedule();},{signal});
  document.addEventListener('visibilitychange',schedule,{signal});document.addEventListener('arcade:modal',schedule,{signal});reduced.addEventListener('change',schedule,{signal});
  img.addEventListener('error',()=>{if(img.getAttribute('src')!==fallback.src){fighters=[fallback];index=0;controls();show();schedule();}},{signal});
  schedule();catalog().then(data=>{if(signal.aborted||!window.EntryRotation)return;pool=data;if(pool.length)refreshRoster(true);});
  dispose=()=>{abort.abort();cancelAnimationFrame(raf);clearTimeout(swapTimer);clearTimeout(endTimer);clearTimeout(rosterTimer);for(const cancel of [...pendingImages])cancel();request++;mounted=null;};
 }
 window.EntryComic={screen,mount};
})();
