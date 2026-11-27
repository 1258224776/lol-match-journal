/* Shared presentation helpers. Assets and descriptions are always treated as data. */
(() => {
 'use strict';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const number=v=>typeof v==='number'&&Number.isFinite(v);
 const fmt=(v,d=0)=>v===null||v===undefined||v===''?'—':number(Number(v))?Number(v).toLocaleString('zh-CN',{maximumFractionDigits:d}):String(v);
 const seconds=v=>number(v)?`${Math.floor(v/60)}:${String(Math.floor(v%60)).padStart(2,'0')}`:'—';
 const text=html=>new DOMParser().parseFromString(String(html||''),'text/html').body.textContent.replace(/\s+/g,' ').trim();
 const local=url=>typeof url==='string'&&url.startsWith('/')&&!url.startsWith('//')?url:'/game-assets/unknown.svg';
 const asset=(kind,id,patch)=>window.HextechAssets?.[kind]?.(id,patch)||{id,name:({champion:'英雄',item:'装备',augment:'强化',spell:'技能',rune:'符文'}[kind]||'素材')+' #'+id,icon:'/game-assets/unknown.svg',fallback:true};
 const description=a=>String(a?.description||a?.tooltip||'').replace(/%i:[^%\s]+%/gi,'').replace(/@[^@\n]+@|\{\{[^}\n]+\}\}|〔动态数值〕/g,'（动态数值）').trim()||'暂无说明。';
 function tile(kind,id,patch,{className='',label=false,empty=false}={}){
  const rule=kind==='augment'&&window.MayhemEras?.ruleSlot(id,patch);
  if(rule) return '<span class="era-skill-rule" title="'+esc(rule.name)+'">'+esc(rule.name)+'</span>';
  if(id===null||id===undefined)return '<span class="asset-uncollected">—</span>';
  if(Number(id)===0)return `<span class="asset-tile asset-${esc(kind)} asset-empty ${esc(className)}" aria-label="空槽位"><span>·</span></span>`;
  const a=asset(kind,id,patch),rarity=['silver','gold','prism'].includes(a.rarity)?a.rarity:'unknown';
  return `<span class="asset-wrap${label?' asset-with-label':''} ${esc(className)}"><span class="asset-tile asset-${esc(kind)} rarity-${rarity}" tabindex="0" role="img" aria-label="${esc(a.name)}" data-asset-kind="${esc(kind)}" data-asset-id="${esc(id)}" data-asset-patch="${esc(patch)}"><img src="${esc(local(a.icon))}" alt="" loading="lazy" decoding="async"><span class="asset-id-fallback">${esc(id)}</span></span>${label?`<span class="asset-label">${esc(a.name)}</span>`:''}</span>`;
 }
 const itemRow=(list,patch)=>!Array.isArray(list)?'<span class="asset-uncollected">装备尚未采集</span>':`<span class="equipment-row">${list.map(id=>tile('item',id,patch)).join('')}</span>`;
 const augmentRow=(list,patch,label=false)=>!Array.isArray(list)?'<span class="asset-uncollected">强化尚未采集</span>':!list.length?'<span class="asset-uncollected">本局未选择强化</span>':`<span class="augment-row">${list.map(a=>tile('augment',a.augment_id??a,patch,{label})).join('')}</span>`;
 function details(p){const d=p?.details||{};return {...(d.stats||{}),...d};}
 const get=(p,key,fallback)=>{const d=details(p);return d[key]??(fallback?p?.[fallback]:null)??null;};
 function name(p){const d=details(p);return d.riotIdGameName?(d.riotIdGameName+(d.riotIdTagline?'#'+d.riotIdTagline:'')):d.summonerName||d.gameName||'玩家 '+String(p?.puuid||'未知').slice(0,7);}
 function flatten(value,prefix='',result={}){if(value===null||typeof value!=='object'){result[prefix]=value;return result;}const entries=Array.isArray(value)?value.map((v,i)=>[String(i),v]):Object.entries(value);if(!entries.length)result[prefix]=Array.isArray(value)?'无记录':'无字段';for(const [key,v]of entries)flatten(v,prefix?prefix+'.'+key:key,result);return result;}
 let tooltip,active;
 function hide(){if(tooltip)tooltip.hidden=true;active?.removeAttribute('aria-describedby');active=null;}
 function show(el){
  if(active===el&&!tooltip?.hidden)return;
  hide();active=el;const a=asset(el.dataset.assetKind,Number(el.dataset.assetId),el.dataset.assetPatch);
  if(!tooltip){tooltip=document.createElement('div');tooltip.id='gameAssetTooltip';tooltip.className='game-asset-tooltip';tooltip.role='tooltip';document.body.append(tooltip);}
  tooltip.innerHTML=`<div class="asset-tooltip-heading"><img src="${esc(local(a.icon))}" alt=""><div><strong>${esc(a.name)}</strong>${el.dataset.assetKind==='augment'&&a.rarityLabel?`<small>${esc(a.rarityLabel)}</small>`:''}</div></div><p>${esc(description(a))}</p><span class="asset-tooltip-id">${esc(el.dataset.assetKind.toUpperCase())} / ${esc(a.id??el.dataset.assetId)}</span>`;
  tooltip.hidden=false;el.setAttribute('aria-describedby',tooltip.id);
  const r=el.getBoundingClientRect(),width=Math.min(330,innerWidth-24);tooltip.style.width=width+'px';tooltip.style.left=Math.min(innerWidth-width-12,Math.max(12,r.left))+'px';tooltip.style.top=Math.max(12,Math.min(innerHeight-tooltip.offsetHeight-12,r.bottom+9))+'px';
 }
 document.addEventListener('pointerover',e=>{const el=e.target.closest('[data-asset-kind]');if(el)show(el);});
 document.addEventListener('pointerout',e=>{if(e.target.closest('[data-asset-kind]')&&!e.relatedTarget?.closest('[data-asset-kind]'))hide();});
 document.addEventListener('focusin',e=>{const el=e.target.closest('[data-asset-kind]');if(el)show(el);});
 document.addEventListener('focusout',hide);document.addEventListener('keydown',e=>{if(e.key==='Escape')hide();});window.addEventListener('scroll',hide,true);window.addEventListener('resize',hide);
 document.addEventListener('error',e=>{if(e.target instanceof HTMLImageElement&&e.target.closest('.asset-tile'))e.target.remove();},true);
 window.GameUI={esc,fmt,seconds,text,description,local,asset,tile,itemRow,augmentRow,details,get,name,flatten,number,hideTooltip:hide};
})();
