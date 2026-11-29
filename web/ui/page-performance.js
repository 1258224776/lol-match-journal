/* Load optional charting only when a chart exists; warm public data on navigation intent. */
(() => {
  'use strict';
  let chartRequest=null, intentTimer;
  function charts() {
    if(window.echarts)return Promise.resolve(window.echarts);
    if(chartRequest)return chartRequest;
    chartRequest=new Promise((resolve,reject)=>{
      const script=document.createElement('script');script.src='/vendor/echarts/echarts.min.js';script.async=true;
      const timer=setTimeout(()=>finish(Error('图表加载超时，请重试')),20000);
      function finish(error){clearTimeout(timer);script.onload=script.onerror=null;if(error){script.remove();chartRequest=null;reject(error);}else resolve(window.echarts);}
      script.onload=()=>finish(window.echarts?null:Error('图表未能加载'));script.onerror=()=>finish(Error('图表未能加载'));document.head.append(script);
    });
    return chartRequest;
  }
  function warm(view,tab){
    if(navigator.connection?.saveData)return;
    let work;
    if(view==='library')work=tab==='items'?window.ItemsBook?.prefetch():window.GameAtlas?.prefetch(tab||'heroes');
    else if(view==='guides')work=window.MayhemEras?.ready();
    else if(view==='leaderboard')work=Promise.all([window.PublicData?.ready(),window.PublicData?.historyCatalog(),window.HextechAssets?.ready()]);
    // Public reference data only. Never prefetch sessions, account details, or mutations.
    Promise.resolve(work).catch(()=>{});
  }
  function intent(event){
    const link=event.target.closest?.('[data-view], [data-public-tab], a[href^="#/"]');
    clearTimeout(intentTimer);if(!link)return;
    const parts=(link.getAttribute('href')||location.hash).replace(/^#\/?/,'').split('/');
    const view=link.dataset.view||parts[0],tab=link.dataset.publicTab||link.dataset.sectionTab||link.dataset.tab||(!link.dataset.view?parts[1]:'');
    intentTimer=setTimeout(()=>warm(view,tab),100);
  }
  document.addEventListener('pointerover',intent,{passive:true});document.addEventListener('focusin',intent);
  document.addEventListener('pointerout',event=>{if(event.target.closest?.('[data-view], [data-public-tab], a[href^="#/"]')&&!event.target.contains(event.relatedTarget))clearTimeout(intentTimer);},{passive:true});
  window.PagePerformance=Object.freeze({charts});
})();
