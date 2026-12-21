/* LoliSer — офлайн-оболочка: сеть в приоритете, кэш как запасной вариант */
const CACHE = 'loliser-v1';
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './assets/css/base.css',
  './assets/css/splash.css',
  './assets/css/ui.css',
  './assets/css/home.css',
  './assets/css/screens.css',
  './assets/css/settings.css',
  './assets/css/overlays.css',
  './assets/css/browser.css',
  './assets/css/pages.css',
  './assets/css/pages-chat.css',
  './assets/css/reader.css',
  './assets/js/data.js',
  './assets/js/pages.js',
  './assets/js/pages-apps.js',
  './assets/js/search.js',
  './assets/js/reader.js',
  './assets/js/ai.js',
  './assets/js/app.js',
  './assets/fonts/manrope-cyrillic.woff2',
  './assets/fonts/manrope-latin.woff2',
  './assets/fonts/unbounded-cyrillic.woff2',
  './assets/fonts/unbounded-latin.woff2',
  './assets/img/avatar.jpg',
  './assets/img/avatar-192.jpg',
  './assets/img/avatar-512.jpg',
  './assets/img/logo.png',
  './assets/img/favicon.png',
  './assets/img/favicon.ico',
  './assets/img/icon-192.png',
  './assets/img/icon-512.png',
  './assets/img/icon-maskable-512.png',
  './assets/img/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const reqUrl = new URL(req.url);
  if (req.method !== 'GET' || reqUrl.origin !== location.origin || reqUrl.pathname.indexOf('/api/') === 0) return;
  event.respondWith(
    fetch(req).then((resp) => {
      if (resp && resp.ok) {
        const copy = resp.clone();
        caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
      }
      return resp;
    }).catch(() => caches.match(req).then((cached) => cached || (req.mode === 'navigate' ? caches.match('./index.html') : Response.error())))
  );
});
