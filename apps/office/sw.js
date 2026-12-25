const CACHE_PREFIX = 'escritorio-suite-';
const CACHE_NAME = `${CACHE_PREFIX}v1.4.0`;

const PRECACHE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon.svg',
  './pwa-192x192.png',
  './pwa-512x512.png',
  './pwa-maskable-512x512.png',
  './apple-touch-icon.png',
  './src/styles/tokens.css',
  './src/styles/base.css',
  './src/styles/layout.css',
  './src/styles/components.css',
  './src/main.js',
  './src/core/icons.js',
  './src/core/utils.js',
  './src/core/idb.js',
  './src/core/theme.js',
  './src/core/pwa.js',
  './src/core/fonts.js',
  './src/core/store.js',
  './src/core/mathSymbols.js',
  './src/core/formulas.js',
  './src/core/csv.js',
  './src/core/chartSvg.js',
  './src/core/references.js',
  './src/core/pdfExport.js',
  './src/core/shortcuts.js',
  './src/core/svgModel.js',
  './src/core/seed.js',
  './src/components/Toast.js',
  './src/components/UIControls.js',
  './src/components/ContextMenu.js',
  './src/components/Modals.js',
  './src/components/FileHeader.js',
  './src/components/ExplorerView.js',
  './src/components/DocEditor.js',
  './src/components/SheetEditor.js',
  './src/components/SlideEditor.js',
  './src/components/SvgEditor.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.allSettled(
        PRECACHE_ASSETS.map((url) =>
          cache.add(new Request(url, { cache: 'reload' })).catch(() => {})
        )
      );
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const scopePath = new URL(self.registration.scope).pathname;
  if (!url.pathname.startsWith(scopePath)) return;

  event.respondWith(
    caches.match(request).then((cached) => {
      const fetchPromise = fetch(request)
        .then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return response;
        })
        .catch(() => cached || caches.match('./index.html'));

      return cached || fetchPromise;
    })
  );
});
