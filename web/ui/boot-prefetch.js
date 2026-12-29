/* Early boot prefetcher: starts auth/me + site-config in parallel with CSS/JS, defers subpage CSS, registers SW. */
(() => {
  'use strict';
  let mePromise = null;
  let cfgPromise = null;
  try {
    mePromise = fetch('/api/v2/auth/me', {
      headers: { Accept: 'application/json' },
      credentials: 'same-origin',
      cache: 'no-store'
    });
    cfgPromise = fetch('/api/v2/site-config', {
      credentials: 'same-origin',
      cache: 'no-store'
    });
  } catch {}

  const extraMeta = document.querySelector('meta[name="haidou-extra-css"]');
  const extraHref = extraMeta ? extraMeta.content : '';
  let extraLoaded = false;
  function loadExtraCss() {
    if (extraLoaded || !extraHref) return;
    extraLoaded = true;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = extraHref;
    document.head.appendChild(link);
  }
  if (extraHref) {
    const h = (location.hash || '').replace(/^#\/?/, '').split(/[/?]/)[0];
    if (h && h !== 'dashboard') {
      loadExtraCss();
    } else if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => requestAnimationFrame(loadExtraCss), { once: true });
    } else {
      requestAnimationFrame(loadExtraCss);
    }
  }

  window.__haidouBoot = {
    takeMe() { const p = mePromise; mePromise = null; return p; },
    takeSiteConfig() { const p = cfgPromise; cfgPromise = null; return p; },
    loadExtraCss
  };

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
    }, { once: true });
  }
})();
