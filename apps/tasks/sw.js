const CACHE_PREFIX = 'tarefas-pwa-';
const CACHE_NAME = `${CACHE_PREFIX}v24`;
const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon.svg',
  './pwa-192x192.png',
  './pwa-512x512.png',
  './pwa-maskable-512x512.png',
  './apple-touch-icon.png',
  './src/main.js',
  './src/styles/tokens.css',
  './src/styles/base.css',
  './src/styles/layout.css',
  './src/styles/components.css',
  './src/core/conflicts.js',
  './src/core/dates.js',
  './src/core/db.js',
  './src/core/icons.js',
  './src/core/nlp.js',
  './src/core/notifications.js',
  './src/core/pwa.js',
  './src/core/search.js',
  './src/core/store.js',
  './src/core/theme.js',
  './src/core/utils.js',
  './src/components/CalendarView.js',
  './src/components/DatePicker.js',
  './src/components/MobileNav.js',
  './src/components/Modals.js',
  './src/components/PromptComposer.js',
  './src/components/SettingsView.js',
  './src/components/Sidebar.js',
  './src/components/TaskCard.js',
  './src/components/TaskDetailView.js',
  './src/components/TaskList.js',
  './src/components/Toast.js',
  './src/components/WelcomeModal.js',
];

function getScopeUrl() {
  return self.registration.scope;
}

function getIndexUrl() {
  return new URL('./index.html', getScopeUrl()).href;
}

function getStartUrl() {
  return new URL('./?app=tarefas', getScopeUrl()).href;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const scopeUrl = getScopeUrl();
      const indexUrl = getIndexUrl();
      const startUrl = getStartUrl();

      // Precache all assets in APP_SHELL, storing both relative and absolute keys
      await Promise.all(
        APP_SHELL.map(async (assetPath) => {
          try {
            const response = await fetch(assetPath, { cache: 'no-cache' });
            if (response && response.ok) {
              await cache.put(assetPath, response.clone());
              const absUrl = new URL(assetPath, scopeUrl).href;
              await cache.put(absUrl, response);
            }
          } catch (err) {
            console.warn('[SW] Falha ao precachear asset:', assetPath, err);
          }
        })
      );

      // Ensure index.html is mapped to all navigation root variants
      const indexResponse =
        (await cache.match('./index.html')) ||
        (await cache.match(indexUrl)) ||
        (await cache.match('./'));

      if (indexResponse) {
        await cache.put(indexUrl, indexResponse.clone());
        await cache.put(scopeUrl, indexResponse.clone());
        await cache.put(startUrl, indexResponse.clone());
        await cache.put('./', indexResponse.clone());
        await cache.put('./index.html', indexResponse.clone());
      }

      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const scope = getScopeUrl();
  const url = new URL(request.url);

  // Normalize scope to avoid trailing slash boundary mismatch
  const normalizedScope = scope.endsWith('/') ? scope.slice(0, -1) : scope;
  const inScope = url.href.startsWith(scope) || url.href.startsWith(normalizedScope);
  if (!inScope) return;

  // 1. Navigation requests: Network-first if online, instant cached index.html if offline
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        if (navigator.onLine) {
          try {
            const networkResponse = await fetch(request);
            if (networkResponse && networkResponse.ok) {
              const cache = await caches.open(CACHE_NAME);
              cache.put(getIndexUrl(), networkResponse.clone());
              cache.put(getScopeUrl(), networkResponse.clone());
              return networkResponse;
            }
          } catch {
            // Network fetch failed (e.g. flaky connection) -> fallback to cache
          }
        }

        const cache = await caches.open(CACHE_NAME);
        const cached =
          (await cache.match(request, { ignoreSearch: true })) ||
          (await cache.match(getIndexUrl(), { ignoreSearch: true })) ||
          (await cache.match(getScopeUrl(), { ignoreSearch: true })) ||
          (await cache.match(getStartUrl(), { ignoreSearch: true })) ||
          (await cache.match('./index.html', { ignoreSearch: true })) ||
          (await cache.match('./', { ignoreSearch: true })) ||
          (await caches.match(getIndexUrl())) ||
          (await caches.match('./index.html')) ||
          (await caches.match('./'));

        if (cached) return cached;

        const keys = await caches.keys();
        for (const key of keys) {
          if (key.startsWith(CACHE_PREFIX)) {
            const c = await caches.open(key);
            const fallback =
              (await c.match(getIndexUrl(), { ignoreSearch: true })) ||
              (await c.match('./index.html', { ignoreSearch: true })) ||
              (await c.match('./', { ignoreSearch: true }));
            if (fallback) return fallback;
          }
        }

        return new Response('Offline — aplicativo não encontrado no cache.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
      })()
    );
    return;
  }

  // 2. Static Assets (scripts, stylesheets, icons, manifest): Cache-first with background revalidation
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached =
        (await cache.match(request)) ||
        (await cache.match(request, { ignoreSearch: true })) ||
        (await cache.match(url.pathname)) ||
        (await cache.match('.' + url.pathname)) ||
        (await caches.match(request, { ignoreSearch: true }));

      if (cached) {
        // If online, update cache in background (stale-while-revalidate)
        if (navigator.onLine) {
          fetch(request)
            .then((networkResponse) => {
              if (networkResponse && networkResponse.ok) {
                cache.put(request, networkResponse.clone());
              }
            })
            .catch(() => {});
        }
        return cached;
      }

      // Not in cache: fetch from network
      try {
        const networkResponse = await fetch(request);
        if (networkResponse && networkResponse.ok) {
          cache.put(request, networkResponse.clone());
        }
        return networkResponse;
      } catch {
        // Network failed & asset not in primary cache: search across fallback cache keys
        const fallback =
          (await caches.match(url.pathname, { ignoreSearch: true })) ||
          (await caches.match('.' + url.pathname, { ignoreSearch: true })) ||
          (await caches.match(request, { ignoreSearch: true }));
        if (fallback) return fallback;
        throw new Error(`Asset not found in offline cache: ${request.url}`);
      }
    })()
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const scope = getScopeUrl();
  const data = event.notification.data || {};
  const targetUrl = new URL(data.url || './', scope).href;
  const taskId = data.taskId || null;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientsList) => {
      for (const client of clientsList) {
        if (client.url.startsWith(scope) && 'focus' in client) {
          if (taskId) {
            client.postMessage({ type: 'OPEN_TASK', taskId });
          }
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
