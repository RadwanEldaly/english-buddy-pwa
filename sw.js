/* English Buddy PWA Service Worker */
const CACHE = 'eb-v10';
const PRECACHE = [
  '/',
  '/index.html',
  '/styles.css',
  '/history-styles.css',
  '/app.js',
  '/heic-bridge.js',
  '/history-app.js',
  '/history-boot.js',
  '/manifest.webmanifest',
  '/icons/icon.svg',
  '/shared/models.js',
  '/shared/storage.js',
  '/shared/speech.js',
  '/shared/ocr.js',
  '/shared/session.js',
  '/shared/sync.js',
  '/shared/images.js',
  '/shared/history/curriculum.js',
  '/shared/history/progress.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then(async (cache) => {
        await Promise.all(PRECACHE.map(async (url) => {
          try {
            await cache.add(url);
          } catch (err) {
            console.warn('Precache failed for ' + url, err);
          }
        }));
        await self.skipWaiting();
      })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (
    url.hostname.includes('jsdelivr') ||
    url.hostname.includes('tessdata') ||
    url.hostname.includes('unpkg') ||
    url.hostname.includes('cdnjs')
  ) {
    event.respondWith(
      fetch(event.request)
        .then((res) => {
          const clone = res.clone();
          caches.open(CACHE).then((c) => c.put(event.request, clone));
          return res;
        })
        .catch(() => caches.match(event.request))
    );
    return;
  }
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request)
        .then((res) => {
          if (event.request.method === 'GET' && res.ok && url.origin === self.location.origin) {
            const clone = res.clone();
            caches.open(CACHE).then((c) => c.put(event.request, clone));
          }
          return res;
        })
        .catch(() => {
          if (event.request.mode === 'navigate') return caches.match('/index.html');
          return new Response('Offline', { status: 503, statusText: 'Offline' });
        });
    })
  );
});
