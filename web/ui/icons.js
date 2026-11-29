/* Shared line icons for the dashboard and standalone report. */
(() => {
'use strict';
  const icons = {trophy:'<path d="M7 3h10v6a5 5 0 0 1-10 0zM7 5H3v3a4 4 0 0 0 5 4M17 5h4v3a4 4 0 0 1-5 4M12 14v6M7 21h10"/>',sync:'<path d="M20 7v5h-5"/><path d="M19.1 12a7.5 7.5 0 1 1-2.2-5.3L20 10"/>',close:'<path d="m6 6 12 12M6 18 18 6"/>',arrow:'<path d="M5 12h14M13 6l6 6-6 6"/>',grid:'<path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z"/>',hex:'<path d="m12 2 9 5v10l-9 5-9-5V7z"/><path d="m12 7 4 2v6l-4 2-4-2V9z"/>',book:'<path d="M3 4h7l2 2 2-2h7v16h-7l-2 2-2-2H3zM12 6v16"/>',user:'<circle cx="12" cy="7" r="4"/><path d="M4 22v-4a8 8 0 0 1 16 0v4"/>',download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',shield:'<path d="m12 2 8 4v6c0 5-8 10-8 10S4 17 4 12V6z"/><path d="m8 12 3 3 5-6"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>'};
  Object.assign(icons,{
    chart:'<path d="M4 20V4M4 20h17M8 16v-4M13 16V8M18 16V3"/>',
    wardrobe:'<path d="m8 3-5 4 3 5 2-2v11h8V10l2 2 3-5-5-4M8 3q4 5 8 0"/>',
    map:'<path d="m3 5 6-3 6 3 6-3v17l-6 3-6-3-6 3zM9 2v17M15 5v17"/>',
    swords:'<path d="m4 3 5 2 11 13-2 2L5 9zM3 18l4 4M5 20l3-3M15 7l4-4 2 1-1 4-3 3M13 15l-5 5M15 18l4-4"/>',
    notice:'<path d="M5 3h14v18H5zM8 7h8M8 11h8M8 15h5M8 18h8"/>',
    info:'<path d="m7 3 10 0 4 4v10l-4 4H7l-4-4V7zM12 10v7M12 6v1"/>',
    feedback:'<path d="M3 3h18v14H11l-6 5v-5H3zM7 8h10M7 12h7"/>'
  });
  const icon = (name, size = 18) => `<svg class="ui-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square" aria-hidden="true">${icons[name] || icons.hex}</svg>`;
window.SiteIcons=Object.freeze({icon,paint(root=document){root.querySelectorAll('[data-icon]').forEach(el=>{el.innerHTML=icon(el.dataset.icon);});}});
})();
