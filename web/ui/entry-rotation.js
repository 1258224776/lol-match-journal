/* Shared, deterministic rotation logic; local calendar is explicitly Asia/Shanghai. */
((root,factory)=>{const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.EntryRotation=api;})(globalThis,()=>{
 'use strict';
 const DAY=86400000,ZONE=8*3600000;
 function hash(text){let n=2166136261;for(const c of text)n=Math.imul(n^c.charCodeAt(0),16777619);return n>>>0;}
 function rng(seed){let n=seed||1;return ()=>{n^=n<<13;n^=n>>>17;n^=n<<5;return (n>>>0)/4294967296;};}
 function plan(pool,now=Date.now()){
  const date=new Date(now+ZONE).toISOString().slice(0,10),dayStart=Math.floor((now+ZONE)/DAY)*DAY-ZONE;
  const random=rng(hash(date+'/hero-cuts-v1'));
  const cuts=[0,180+Math.floor(random()*180),540+Math.floor(random()*120),840+Math.floor(random()*120),1140+Math.floor(random()*180)].map(m=>dayStart+m*60000);
  const slot=cuts.reduce((n,t,i)=>now>=t?i:n,0),nextAt=cuts[slot+1]||dayStart+DAY;
  const unique=[...new Map(pool.map(h=>[h.id,h])).values()].sort((a,b)=>a.id-b.id),shuffle=rng(hash(date+'/hero-deck-v1'));
  for(let i=unique.length-1;i>0;i--){const j=Math.floor(shuffle()*(i+1));[unique[i],unique[j]]=[unique[j],unique[i]];}
  const size=Math.min(4,unique.length),heroes=Array.from({length:size},(_,i)=>unique[(slot*size+i)%unique.length]);
  return {key:date+'/'+slot+'/'+heroes.map(h=>h.id).join(','),date,slot,nextAt,heroes};
 }
 return Object.freeze({plan});
});
