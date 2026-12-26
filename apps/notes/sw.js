const CACHE_NAME = 'anotacoes-monokai-v20';
const CACHE_PREFIX = 'anotacoes-monokai-';
const ASSETS = [
  './',
  './?app=anotacoes',
  './index.html',
  './manifest.webmanifest',
  './assets/styles.css',
  './assets/icon.svg',
  './assets/apple-touch-icon.png',
  './assets/pwa-192x192.png',
  './assets/pwa-512x512.png',
  './assets/pwa-maskable-512x512.png',
  './assets/js/backup.js',
  './assets/js/constants.js',
  './assets/js/db.js',
  './assets/js/dnd.js',
  './assets/js/dom.js',
  './assets/js/editor.js',
  './assets/js/main.js',
  './assets/js/markdown.js',
  './assets/js/modals.js',
  './assets/js/pwa.js',
  './assets/js/sidebar.js',
  './assets/js/state.js',
  './assets/js/syntax.js',
  './assets/js/tags.js',
  './assets/js/theme.js',
  './assets/js/utils.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      cache.addAll(ASSETS.map((url) => new Request(url, { cache: 'reload' })))
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  // Não intercepta requisições fora do escopo deste Service Worker
  // evitando conflito com outros PWAs no mesmo domínio
  if (!event.request.url.startsWith(self.registration.scope)) {
    return;
  }

  const url = new URL(event.request.url);
  const isSameOrigin = url.origin === self.location.origin;
  const isAppShellAsset =
    event.request.mode === 'navigate' ||
    (event.request.headers.get('accept') || '').includes('text/html') ||
    (isSameOrigin && /\.(css|js)$/i.test(url.pathname));

  // HTML, CSS e JS usam network-first para evitar versões dessincronizadas em cache
  if (isAppShellAsset) {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return response;
        })
        .catch(() =>
          caches.match(event.request, { ignoreSearch: true }).then(
            (cached) => cached || (event.request.mode === 'navigate' ? caches.match('./index.html') : undefined)
          )
        )
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cached) => {
      const networkFetch = fetch(event.request)
        .then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return response;
        })
        .catch(() => cached);

      return cached || networkFetch;
    })
  );
});
