const CACHE_PREFIX = "financas-monokai-pwa-";
const CACHE_NAME = `${CACHE_PREFIX}v127`;
const APP_ASSETS = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./js/actions.js",
  "./js/charts.js",
  "./js/constants.js",
  "./js/credit.js",
  "./js/db.js",
  "./js/dom.js",
  "./js/marquee.js",
  "./js/modals.js",
  "./js/pdf.js",
  "./js/pickers.js",
  "./js/pwa.js",
  "./js/retrospective.js",
  "./js/similar.js",
  "./js/state.js",
  "./js/storage.js",
  "./js/subscriptions.js",
  "./js/transactions.js",
  "./js/trash.js",
  "./js/ui.js",
  "./js/utils.js",
  "./js/xlsx.js",
  "./manifest.webmanifest",
  "./icon.svg"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        cache.addAll(APP_ASSETS.map((asset) => new Request(asset, { cache: "reload" })))
      )
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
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

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (response && response.ok && response.type === "basic") {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put("./index.html", copy));
          }
          return response;
        })
        .catch(() =>
          caches.open(CACHE_NAME).then((cache) =>
            cache.match(event.request).then((res) => res || cache.match("./index.html"))
          )
        )
    );
    return;
  }

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response && response.ok && response.type === "basic") {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(() =>
        caches.open(CACHE_NAME).then((cache) =>
          cache.match(event.request)
        )
      )
  );
});
