/*
 * Service worker de Drunk G.O.A.T. (app instalable).
 * - Páginas: siempre de la red (precios, inventario y pedidos al día); sin red, la última copia o /offline.html.
 * - Archivos estáticos con hash (/_next/static), íconos, frames y media: caché primero.
 * - Nunca toca /api, /admin ni /pedido: datos privados o en vivo.
 * Cambia VERSION para invalidar la caché tras cambios grandes de assets.
 */
const VERSION = "v1";
const STATIC_CACHE = `goat-static-${VERSION}`;
const PAGES_CACHE = `goat-pages-${VERSION}`;
const OFFLINE_URL = "/offline.html";
const PRECACHE = [OFFLINE_URL, "/icons/icon-192.png", "/icons/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(STATIC_CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("goat-") && ![STATIC_CACHE, PAGES_CACHE].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

const PRIVATE = /^\/(api|admin|pedido|en\/order)(\/|$)/;
const STATIC = /^\/(_next\/static|icons|frames|media|sfx)\//;

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || PRIVATE.test(url.pathname)) return;

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(PAGES_CACHE).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || caches.match(OFFLINE_URL))),
    );
    return;
  }

  if (STATIC.test(url.pathname)) {
    event.respondWith(
      caches.open(STATIC_CACHE).then((cache) =>
        cache.match(req).then(
          (hit) =>
            hit ||
            fetch(req).then((res) => {
              // Solo respuestas completas (los videos con Range devuelven 206 y no se guardan).
              if (res.status === 200) cache.put(req, res.clone());
              return res;
            }),
        ),
      ),
    );
  }
});
