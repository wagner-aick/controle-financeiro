/* Service worker — cache do app para uso offline. */
const VERSION = 'financas-v13';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './assets/css/app.css',
  './assets/icons/icon.svg',
  './assets/icons/icon-180.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/maskable-512.png',
  './assets/js/main.js',
  './assets/js/ui.js',
  './assets/js/db.js',
  './assets/js/store.js',
  './assets/js/model.js',
  './assets/js/format.js',
  './assets/js/crypto.js',
  './assets/js/brands.js',
  './assets/js/image-export.js',
  './assets/js/config.js',
  './assets/js/cloud.js',
  './assets/js/components.js',
  './assets/js/forms.js',
  './assets/js/views/dashboard.js',
  './assets/js/views/transactions.js',
  './assets/js/views/invoices.js',
  './assets/js/views/accounts.js',
  './assets/js/views/people.js',
  './assets/js/views/settings.js',
  './assets/js/views/login.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== VERSION).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(VERSION).then((cache) => cache.put('./index.html', copy));
          return response;
        })
        .catch(() => caches.match('./index.html')),
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(VERSION).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);
      return cached || network;
    }),
  );
});
