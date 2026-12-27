/* Offline application shell only. Business records and session traffic are never cached here.
   Dexie and the existing shop-scoped sync queue own offline operational data. */
const CACHE_NAME = 'localmarket-shell-v2';
const STATIC_ASSETS = ['/','/index.html','/manifest.json','/brand/localmarket-mark.svg','/brand/pos-overview.svg','/brand/400.woff','/brand/700.woff','/icon-192.png','/icon-512.png'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(STATIC_ASSETS)));
  self.skipWaiting();
});
self.addEventListener('activate', event => {
  event.waitUntil(Promise.all([
    caches.keys().then(keys => Promise.all(keys.filter(key => key === 'localmarket-v1' || (key.startsWith('localmarket-shell-') && key !== CACHE_NAME)).map(key => caches.delete(key)))),
    self.clients.claim(),
  ]));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || request.headers.has('Authorization') || url.search || url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/')) return;
  const isNavigation = request.mode === 'navigate' && (url.pathname === '/' || url.pathname === '/index.html');
  const isStatic = STATIC_ASSETS.includes(url.pathname) || /^\/assets\/[\w.-]+\.(js|css|woff2?|png|webp|svg)$/.test(url.pathname);
  if (!isNavigation && !isStatic) return;
  // Network-first document avoids stale deployments. Fingerprinted assets can be cache-first.
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request);
    if (!isNavigation && cached) return cached;
    try {
      const response = await fetch(request);
      if (response.ok && response.type !== 'opaque' && !/no-store|private/i.test(response.headers.get('Cache-Control') || '')) {
        await cache.put(request, response.clone());
      }
      return response;
    } catch (error) {
      return cached || (isNavigation && await cache.match('/index.html')) || Response.error();
    }
  })());
});
