/* Haidou Data Service Worker — Cache-First for immutable hashed assets, SWR for shell/public JSON, zero /api caching. */
'use strict';
const STATIC_CACHE = 'haidou-static-v1';
const SHELL_CACHE = 'haidou-shell-v1';

const IMMUTABLE_RE = /^\/(?:bundles\/site(?:-extra)?\.[a-f0-9]+\.(?:css|js)|game-assets\/(?:snapshots\/[a-f0-9]+\.json|images\/[a-f0-9]+\.(?:webp|png|jpg))|skin-art\/[a-f0-9]+\/[a-f0-9]+\.webp|vendor\/echarts\/echarts\.min\.js|annual\/(?:(?:annual|entry)-2026\.[a-f0-9]+\.(?:css|js)|fonts\/[^/]+\.woff2)|ui\/(?:barlow-[^/]+\.woff2|boot-prefetch\.[a-f0-9]+\.js|item-history\/(?:modes\/)?[0-9a-z-]+-[a-f0-9]+\.json)|data-catalog\/(?:history\/)?(?:snapshots|browser-v1)\/[a-f0-9]+\.json)$/;
const SWR_RE = /^\/(?:$|index\.html$|match\.html$|ui\/(?:hero-rotation\.json|hero\.webp|favicon\.svg|comic-filters\.svg|site-updates\.json)$|data-catalog\/index\.json$)/;

self.addEventListener('install', () => { self.skipWaiting(); });

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== STATIC_CACHE && k !== SHELL_CACHE).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const p = url.pathname;
  // Never intercept APIs, health checks, downloads, or SW itself.
  if (p.startsWith('/api/') || p === '/sw.js' || p === '/readyz' || p === '/healthz' || p.startsWith('/downloads/')) return;

  if (IMMUTABLE_RE.test(p) || (p === '/app.js' && /^\?v=[a-f0-9]{12,}$/.test(url.search))) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(cache =>
        cache.match(req).then(hit => hit || fetch(req).then(res => {
          if (res.ok && res.type === 'basic') cache.put(req, res.clone());
          return res;
        }))
      )
    );
    return;
  }

  if (SWR_RE.test(p)) {
    event.respondWith(
      caches.open(SHELL_CACHE).then(cache =>
        cache.match(req).then(cached => {
          const fresh = fetch(req).then(res => {
            if (res.ok && res.type === 'basic') cache.put(req, res.clone());
            return res;
          }).catch(() => cached);
          if (cached) {
            event.waitUntil(fresh);
            return cached;
          }
          return fresh;
        })
      )
    );
  }
});
