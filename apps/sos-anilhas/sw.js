const CACHE_PREFIX = "sos-anilhas-";
const CACHE_NAME = `${CACHE_PREFIX}monokai-v3`;
const CORE_ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icon.svg",
  "./css/styles.css",
  "./js/viewport.js",
  "./js/app.js",
  "./js/constants.js",
  "./js/storage.js",
  "./js/calculator.js",
  "./js/pwa.js",
  "./js/components/barbellSvg.js",
  "./js/components/weightSelector.js",
  "./js/components/barSelector.js",
  "./js/components/stagePanel.js",
  "./js/components/infoPanels.js",
  "./js/components/weightsList.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          // Remove APENAS caches antigos deste app, nunca de outros PWAs no mesmo domínio
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  const isWithinScope = url.href.startsWith(self.registration.scope);

  // Intercepta e serve cache apenas para requisições dentro do escopo deste app
  if (url.origin === self.location.origin && isWithinScope) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) => {
        // Usa busca isolada neste cache específico (evita puxar arquivos de outros PWAs)
        return cache.match(request, { ignoreSearch: true }).then((cached) => {
          const networkFetch = fetch(request)
            .then((response) => {
              if (response && response.ok) {
                cache.put(request, response.clone());
              }
              return response;
            })
            .catch(() => {
              if (request.mode === "navigate") {
                return cache.match("./index.html");
              }
              return cached;
            });

          return cached || networkFetch;
        });
      })
    );
    return;
  }

  // Cache para fontes do Google Fonts requisitadas por este app
  if (
    url.origin === "https://fonts.googleapis.com" ||
    url.origin === "https://fonts.gstatic.com"
  ) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) => {
        return cache.match(request).then((cached) => {
          if (cached) return cached;
          return fetch(request)
            .then((response) => {
              if (response && response.ok) {
                cache.put(request, response.clone());
              }
              return response;
            })
            .catch(() => cached);
        });
      })
    );
  }
});
