const CACHE_NAME = "qabas-card-v18";
const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./styles.css?v=18",
  "./app.js?v=18",
  "./lib/card-logic.mjs",
  "./data/cards.json",
  "./assets/icons/icon-180.png",
  "./assets/icons/icon-192.png",
  "./assets/icons/icon-512.png",
  "./assets/icons/icon-maskable-512.png",
  "./assets/fonts/fonts.css",
  "./assets/fonts/amiri-400-arabic.woff2",
  "./assets/fonts/amiri-400-latin.woff2",
  "./assets/fonts/amiri-700-arabic.woff2",
  "./assets/fonts/amiri-700-latin.woff2",
  "./assets/fonts/lalezar-400-arabic.woff2",
  "./assets/fonts/lalezar-400-latin.woff2",
  "./assets/fonts/rakkas-400-arabic.woff2",
  "./assets/fonts/rakkas-400-latin.woff2",
  "./assets/fonts/reem-kufi-400-arabic.woff2",
  "./assets/fonts/reem-kufi-400-latin.woff2",
  "./assets/fonts/scheherazade-new-400-arabic.woff2",
  "./assets/fonts/scheherazade-new-400-latin.woff2",
  "./assets/fonts/scheherazade-new-700-arabic.woff2",
  "./assets/fonts/scheherazade-new-700-latin.woff2",
  "./assets/fonts/tajawal-400-arabic.woff2",
  "./assets/fonts/tajawal-400-latin.woff2",
  "./assets/fonts/tajawal-700-arabic.woff2",
  "./assets/fonts/tajawal-700-latin.woff2",
  "./manifest.webmanifest",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS)),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      ),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Network-first for cards.json so fresh cards load when online, cached offline.
  if (url.pathname.endsWith("/data/cards.json")) {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return res;
        })
        .catch(() => caches.match(request)),
    );
    return;
  }

  // Navigation requests (including ?id=...) fall back to cached index.html.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put("./index.html", copy));
          }
          return res;
        })
        .catch(() => caches.match("./index.html")),
    );
    return;
  }

  // Network-first for app shell code/styles so HTML and assets never go out of sync.
  const networkFirstPaths = ["/styles.css", "/app.js", "/lib/card-logic.mjs"];
  if (networkFirstPaths.some((path) => url.pathname.endsWith(path))) {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return res;
        })
        .catch(() => caches.match(request)),
    );
    return;
  }

  // Cache-first with background refresh for the remaining static assets.
  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || network;
    }),
  );
});
