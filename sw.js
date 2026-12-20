const CACHE_NAME = 'yayun-pavilion-v9';
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './portal/portal.css',
  './portal/portal.js',
  './gomoku/',
  './gomoku/index.html',
  './gomoku/css/style.css',
  './gomoku/js/rules.js',
  './gomoku/js/puzzles.js',
  './gomoku/js/renderer.js',
  './gomoku/js/ai-worker.js',
  './gomoku/js/audio.js',
  './gomoku/js/app.js',
  './xiangqi/',
  './xiangqi/index.html',
  './xiangqi/css/style.css',
  './xiangqi/js/rules.js',
  './xiangqi/js/puzzles.js',
  './xiangqi/js/renderer.js',
  './xiangqi/js/ai-worker.js',
  './xiangqi/js/audio.js',
  './xiangqi/js/app.js',
  './ludo/',
  './ludo/index.html',
  './ludo/css/style.css',
  './ludo/js/rules.js',
  './ludo/js/renderer.js',
  './ludo/js/audio.js',
  './ludo/js/app.js',
  './checkers/',
  './checkers/index.html',
  './checkers/css/style.css',
  './checkers/js/rules.js',
  './checkers/js/renderer.js',
  './checkers/js/audio.js',
  './checkers/js/app.js',
  './assets/icons/favicon.svg',
  './assets/icons/ludo-icon.svg',
  './assets/icons/checkers-icon.svg',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/apple-touch-icon.png',
  './assets/icons/xiangqi-512.png',
  './assets/icons/xiangqi-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.pathname.startsWith('/api/') || url.pathname === '/healthz') return;

  event.respondWith(
    caches.match(event.request).then((cached) => {
      const fetchPromise = fetch(event.request).then((networkRes) => {
        if (networkRes && networkRes.status === 200) {
          const clone = networkRes.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return networkRes;
      }).catch(() => cached);
      return cached || fetchPromise;
    })
  );
});
