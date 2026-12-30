// Filled in at build time by the `offline` plugin in vite.config.ts.
const CACHE = 'openfile-__VERSION__';
const FILES = __FILES__;

self.addEventListener('install', event => {
  // `reload` skips the browser's own cache, so a new version never mixes in old files.
  event.waitUntil(
    caches
      .open(CACHE)
      .then(cache => cache.addAll(FILES.map(file => new Request(file, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches
      .keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('openfile-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', event => {
  const { request } = event;
  // Lichess downloads always go to the network.
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  event.respondWith(
    caches
      .open(CACHE)
      .then(cache => cache.match(request.mode === 'navigate' ? './' : request))
      .then(hit => hit ?? fetch(request)),
  );
});
