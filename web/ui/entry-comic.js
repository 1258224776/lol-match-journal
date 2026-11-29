/* Entry screens reuse the dashboard's real account and sync actions. */
(() => {
 'use strict';
 const arrow='<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="4" aria-hidden="true"><path d="M6 20h27M20 7l13 13-13 13"/></svg>';
 const roadmap=first=>`<ol class="entry-roadmap" aria-label="开始使用的三个步骤"><li><b class="num">01</b><div><h2>${first?'安装一次同步器':'用你的账号入场'}</h2><p>${first?'打开 Windows 安装包，完成一次安装。':'使用站长发放的账号，改密码、绑邮箱。'}</p></div></li><li><b class="num">02</b><div><h2>先登录 LOL 客户端</h2><p>进入大厅，再从网页点击同步战绩。</p></div></li><li><b class="num">03</b><div><h2>确认身份，收录战绩</h2><p>核对游戏昵称，回看高光与开黑记录。</p></div></li></ol>`;
 function screen(first=false){return `<div class="entry-screen"><div class="entry-kicker"><span class="num">HEXTECH DATA <i>//</i> YOUR MATCHROOM</span><b>${first?'READY TO SYNC / 首次同步':'FRIENDS ONLY / 朋友专属'}</b></div><div class="entry-shadow"><section class="entry-frame" aria-labelledby="entryTitle"><div class="entry-inner"><div class="entry-copy"><span class="entry-sticker num">${first?'PLAYER READY.':'YOUR GAME. YOUR RECORD.'}</span><h1 id="entryTitle">${first?'你的战绩室，<br><em>等你开场。</em>':'你的海斗，<br><em>值得留名。</em>'}</h1><p>${first?'先登录英雄联盟，停留在客户端大厅。<br>点击同步，核对游戏账号，把战绩带回来。':'留住高光，复盘每一场。<br>也记住，和你一起开黑的人。'}</p><button class="entry-action" data-action="${first?'sync':'login'}"><span>${first?'绑定账号并同步':'进入我的战绩室'}</span>${arrow}</button><div class="entry-links">${first?'<a href="/downloads/haidou-setup.exe">下载 Windows 同步器 ↓</a>':'<span>账号由站长发放</span>'}<button data-account-tool="usage">使用介绍 ↗</button></div></div><div class="entry-art" aria-hidden="true"><img src="/ui/hero.jpg" alt="" width="1215" height="717" fetchpriority="high"><span class="entry-art-mark num">H×</span><div class="entry-burst"><div><span class="num">ONE MORE</span><strong>再来一局！</strong><span class="num">PLAY / SYNC / REPEAT</span></div></div><span class="entry-art-caption num">JINX / THE LOOSE CANNON</span></div><div class="entry-ticker"><strong class="num">PLAY. SYNC. REPEAT.</strong><span>打完尽兴的一局，留下一页你的记录。</span><b aria-hidden="true">↗ ↗ ↗</b></div></div></section></div>${roadmap(first)}</div>`;}
 const fighters=[
  {name:'金克丝',caption:'JINX / THE LOOSE CANNON',src:'/ui/hero.jpg',position:'66% 40%'},
  {name:'阿狸',caption:'AHRI / THE NINE-TAILED FOX',src:'/game-assets/images/1d26939da5d5fb80763b1c5f.webp',position:'66% 40%'},
  {name:'亚索',caption:'YASUO / THE UNFORGIVEN',src:'/game-assets/images/cc28f409ca020ea57e385044.webp',position:'68% 35%'},
  {name:'奥瑞利安·索尔',caption:'AURELION SOL / THE STAR FORGER',src:'/game-assets/images/51183324b79b08f829bdd9c9.webp',position:'64% 40%'}
 ];
 let mounted=null,dispose=()=>{};
 function mount(root,{profile}={}){
  if(root===mounted)return;
  dispose();mounted=root;if(!root)return;
  const abort=new AbortController(),signal=abort.signal,art=root.querySelector('.entry-art'),img=art.querySelector('img'),caption=art.querySelector('.entry-art-caption');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)'),images=new Map();
  let index=0,elapsed=0,last=0,raf=0,swapTimer=0,endTimer=0,request=0,manual=false,hover=false,focus=false,switching=false;
  art.removeAttribute('aria-hidden');art.setAttribute('role','region');art.setAttribute('aria-label','英雄原画选人展示');art.tabIndex=0;img.alt='金克丝原画';
  art.insertAdjacentHTML('beforeend',`<div class="entry-wipe" aria-hidden="true"></div><div class="entry-select" aria-label="切换英雄原画">${fighters.map((f,i)=>`<button type="button" data-fighter="${i}" aria-label="${f.name}" aria-pressed="${i===0}"><span>0${i+1}</span><i aria-hidden="true"></i></button>`).join('')}<button type="button" class="entry-pause" aria-label="暂停原画轮播" aria-pressed="false">Ⅱ</button></div>`);
  root.querySelector('.entry-ticker').innerHTML='<div class="entry-ticker-track">'+[0,1].map(n=>`<div${n?' aria-hidden="true"':''}><strong class="num">PLAY. SYNC. REPEAT.</strong><b>///</b><span>打完尽兴的一局，留下一页你的记录。</span><b>↗</b><strong class="num">ONE MORE GAME.</strong><b>///</b></div>`).join('')+'</div>';
  const live=document.createElement('p');live.className='entry-live';live.innerHTML='<i aria-hidden="true"></i><span>登录客户端，随时开始同步</span>';root.querySelector('.entry-kicker').after(live);
  if(Number.isFinite(profile?.games))live.querySelector('span').textContent=`当前账号已收录 ${profile.games.toLocaleString('zh-CN')} 场海斗`;
  else fetch('/data-catalog/index.json',{signal,cache:'no-cache'}).then(r=>r.ok?r.json():null).then(data=>{const at=Date.parse(data?.generated_at);if(Number.isFinite(at)&&!signal.aborted)live.querySelector('span').textContent='资料更新于 '+new Date(at).toLocaleDateString('zh-CN')+' · 登录后同步战绩';}).catch(()=>{});
  const paused=()=>manual||hover||focus||reduced.matches||document.hidden||!!document.querySelector('dialog[open]');
  function preload(i){if(!images.has(i)){images.set(i,new Promise(resolve=>{const picture=new Image();picture.onload=()=>resolve(true);picture.onerror=()=>resolve(false);picture.src=fighters[i].src;}));}return images.get(i);}
  function paint(){art.dataset.paused=String(paused());art.querySelectorAll('[data-fighter]').forEach((b,i)=>{b.setAttribute('aria-pressed',String(i===index));b.querySelector('i').style.transform=`scaleX(${i===index?Math.min(1,elapsed/6500):0})`;});const p=art.querySelector('.entry-pause');p.textContent=manual?'▶':'Ⅱ';p.setAttribute('aria-label',manual?'播放原画轮播':'暂停原画轮播');p.setAttribute('aria-pressed',String(manual));}
  function tick(now){raf=0;if(signal.aborted||paused()||switching)return;if(last)elapsed+=Math.min(100,now-last);last=now;paint();if(elapsed>=6500){select((index+1)%fighters.length);return;}raf=requestAnimationFrame(tick);}
  function schedule(){cancelAnimationFrame(raf);raf=0;last=0;paint();if(!paused()&&!switching&&!signal.aborted)raf=requestAnimationFrame(tick);}
  async function select(next){if(next===index||signal.aborted)return;const token=++request;const loaded=await preload(next);if(token!==request||signal.aborted)return;if(!loaded){art.querySelector(`[data-fighter="${next}"]`).disabled=true;elapsed=0;schedule();return;}
   cancelAnimationFrame(raf);clearTimeout(swapTimer);clearTimeout(endTimer);switching=true;art.classList.remove('is-switching');void art.offsetWidth;art.classList.add('is-switching');
   const swap=()=>{index=next;elapsed=0;img.src=fighters[index].src;img.alt=fighters[index].name+'原画';img.style.objectPosition=fighters[index].position;caption.textContent=fighters[index].caption;paint();preload((index+1)%fighters.length);};
   if(reduced.matches){swap();switching=false;art.classList.remove('is-switching');schedule();return;}
   swapTimer=setTimeout(swap,140);endTimer=setTimeout(()=>{switching=false;art.classList.remove('is-switching');schedule();},420);
  }
  art.addEventListener('click',e=>{const b=e.target.closest('[data-fighter]');if(b)select(Number(b.dataset.fighter));if(e.target.closest('.entry-pause')){manual=!manual;root.dataset.motionPaused=String(manual);schedule();}},{signal});
  art.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();select((index+(e.key==='ArrowRight'?1:3))%4);}},{signal});
  art.addEventListener('pointerenter',()=>{hover=true;schedule();},{signal});art.addEventListener('pointerleave',()=>{hover=false;schedule();},{signal});
  art.addEventListener('focusin',()=>{focus=true;schedule();},{signal});art.addEventListener('focusout',e=>{focus=art.contains(e.relatedTarget);schedule();},{signal});
  document.addEventListener('visibilitychange',schedule,{signal});document.addEventListener('arcade:modal',schedule,{signal});reduced.addEventListener('change',schedule,{signal});
  img.addEventListener('error',()=>{if(index!==0){index=0;img.src='/ui/hero.jpg';img.alt='金克丝原画';caption.textContent=fighters[0].caption;paint();}},{signal});
  preload(1);schedule();dispose=()=>{abort.abort();cancelAnimationFrame(raf);clearTimeout(swapTimer);clearTimeout(endTimer);request++;mounted=null;};
 }
 window.EntryComic={screen,mount};
})();
