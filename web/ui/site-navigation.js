/* The rail is an ordinary landmark; only the expanded menu is a native dialog. */
(() => {
 'use strict';
 window.SiteNavigation={create(){
  const drawer=document.querySelector('#navDrawer'),toggle=document.querySelector('#navToggle');
  const fold=drawer.querySelector('[data-close-drawer]'),textButton=drawer.querySelector('#largeText'),desktop=matchMedia('(min-width:1000px)');
  const rail=document.createElement('aside');rail.id='navRail';rail.className='nav-drawer nav-rail';rail.setAttribute('aria-label','快捷导航');
  for(const child of drawer.children)rail.appendChild(child.cloneNode(true));
  rail.querySelectorAll('[id]').forEach(el=>el.removeAttribute('id'));
  rail.querySelectorAll('.nav-sections .nav-entry:not([data-nav-rail]),.nav-bottom [data-view=about],.nav-bottom [data-admin-entry],.nav-bottom-tools').forEach(el=>el.remove());
  document.body.appendChild(rail);
  // Keep the auxiliary rail below the original full-width header, including when it wraps.
  const header=document.querySelector('.topbar');
  new ResizeObserver(()=>document.documentElement.style.setProperty('--site-header-height',Math.ceil(header.getBoundingClientRect().height)+'px')).observe(header);
  const railToggle=rail.querySelector('[data-close-drawer]');
  railToggle.removeAttribute('data-close-drawer');railToggle.setAttribute('data-open-navigation','');
  let menuOpen=false,opener=null,large=false,route={view:'dashboard',tab:'',title:'个人看板'};
  try{large=localStorage.getItem('haidou.largeText')==='1'}catch{}
  function paintRoute(){
   document.querySelector('#navPageLabel').textContent=route.title;
   document.querySelectorAll('[data-view]').forEach(b=>{
    const onRail=b.closest('#navRail .nav-sections');
    const current=b.dataset.view===route.view&&(onRail?b.hasAttribute('data-nav-rail'):!b.dataset.sectionTab||b.dataset.sectionTab===route.tab);
    b.classList.toggle('active',!!current);
    if(b.closest('nav')){if(current)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');}
   });
  }
  function controls(){
   document.body.classList.toggle('nav-docked',desktop.matches);
   document.body.classList.toggle('nav-modal-open',menuOpen);
   [toggle,railToggle].forEach(b=>{b.setAttribute('aria-expanded',String(menuOpen));b.setAttribute('aria-label','展开完整导航');b.title='展开完整导航';});
   fold.setAttribute('aria-label','关闭完整导航');fold.title='关闭完整导航';fold.querySelector('span').textContent='×';railToggle.querySelector('span').textContent='»';
  }
  function closeMenu(){if(!menuOpen)return;menuOpen=false;drawer.close();controls();(opener?.getClientRects().length?opener:desktop.matches?railToggle:toggle).focus({preventScroll:true});}
  function openMenu(e){if(menuOpen)return;opener=e.currentTarget;menuOpen=true;drawer.showModal();controls();}
  toggle.addEventListener('click',openMenu);railToggle.addEventListener('click',openMenu);fold.addEventListener('click',closeMenu);
  drawer.addEventListener('click',e=>{if(!menuOpen||e.target!==drawer)return;const r=drawer.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeMenu();});
  drawer.addEventListener('cancel',e=>{e.preventDefault();closeMenu();});
  drawer.addEventListener('keydown',e=>{
   if(!menuOpen||e.key!=='Tab')return;
   const items=[...drawer.querySelectorAll('button, [href], input, select, textarea, [tabindex]')].filter(el=>el.tabIndex>=0&&!el.disabled&&el.getClientRects().length);
   if(e.shiftKey&&document.activeElement===items[0]){e.preventDefault();items.at(-1)?.focus();}
   else if(!e.shiftKey&&document.activeElement===items.at(-1)){e.preventDefault();items[0]?.focus();}
  });
  desktop.addEventListener('change',()=>{closeMenu();controls();});
  function textSize(){document.body.classList.toggle('library-large-text',large);textButton.setAttribute('aria-pressed',String(large));}
  textButton.addEventListener('click',()=>{large=!large;try{localStorage.setItem('haidou.largeText',large?'1':'0')}catch{}textSize();});
  textSize();controls();
  return {closeMenu,updateRoute(view,tab,title){route={view,tab,title};paintRoute();}};
 }};
})();
