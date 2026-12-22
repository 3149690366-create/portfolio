const prefix = `jr-photo-pwa:${self.registration.scope}:`;
const cacheName = prefix + 'b6418127db26412e';
const paths = ["app.js","exif.js","icon-192.png","icon-512.png","library.js","manifest.webmanifest","preview-worker.js","repair.html","storage.js","index.html","desktop-ui.js"];
const index = self.registration.scope;
const urls = paths.filter(path => path !== 'repair.html')
  .map(path => path === 'index.html' ? index : new URL(path, index).href);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    // A redirected response cannot be replayed for a top-level navigation.
    await cache.addAll(urls.map(url => new Request(url, {cache: 'reload', redirect: 'error'})));
    const old = await caches.match(new URL('index.html', index).href);
    if (old?.redirected) await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(prefix) && name !== cacheName).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data === 'apply-update') event.waitUntil(self.skipWaiting());
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  const scope = new URL(self.registration.scope);
  if (url.origin !== scope.origin) return;
  const start = url.pathname === scope.pathname || url.pathname === new URL('index.html', index).pathname;
  const cachedUrl = event.request.mode === 'navigate' && start ? index : url.href;
  if (!urls.includes(cachedUrl)) return;
  event.respondWith((async () => {
    try {
      const cache = await caches.open(cacheName);
      const response = await cache.match(cachedUrl);
      if (response && !response.redirected) return response;
    } catch {
      // The browser may block storage or evict the offline copy.
    }
    return fetch(event.request);
  })());
});
