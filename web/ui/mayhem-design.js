/* Shared presentation helpers. Input remains plain text; only generated markup is trusted. */
(() => {
  'use strict';
  const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const regex=value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  function rich(text,items=[],keywords=[]) {
    const names=[...new Set(items)].filter(Boolean).sort((a,b)=>b.length-a.length);
    const words=[...new Set(keywords)].filter(Boolean).sort((a,b)=>b.length-a.length);
    const pattern=new RegExp('【[^【】\\n]+】'+(names.length?'|'+names.map(regex).join('|'):'')+'|[+−-]?\\d+(?:\\.\\d+)?(?:%|秒|金币|代币|级|点|次)?'+(words.length?'|'+words.map(regex).join('|'):''),'g');
    let out='',last=0;
    for(const match of String(text??'').matchAll(pattern)){
      out+=escape(text.slice(last,match.index));
      const value=match[0],kind=value.startsWith('【')||names.includes(value)?'item':words.includes(value)?'keyword':'number';
      out+='<strong class="md-'+kind+'">'+escape(value)+'</strong>';last=match.index+value.length;
    }
    return out+escape(String(text??'').slice(last));
  }
  function effect(text,items=[]) {
    const input=String(text??''),labels=[...input.matchAll(/(即刻|即时|任务|奖励|被动|主动)[：:]/g)];
    if(input.includes('\n\n'))return input.split(/\n\n+/).filter(Boolean).map(p=>effect(p,items)).join('');
    if(!labels.length)return '<p>'+rich(input,items)+'</p>';
    let out=labels[0].index?'<p>'+rich(input.slice(0,labels[0].index),items)+'</p>':'';
    labels.forEach((m,i)=>{const body=input.slice(m.index+m[0].length,labels[i+1]?.index??input.length).trim();out+='<p><span class="md-effect-label">'+escape(m[1])+'</span>'+rich(body,items)+'</p>';});
    return out;
  }
  window.MayhemDesign=Object.freeze({escape,rich,effect});
})();
