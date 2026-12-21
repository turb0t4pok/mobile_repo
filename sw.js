/* KVITOK mobile PWA service worker. */
const VERSION = "kvitok-mobile-v1.2.0";
const SHELL = `${VERSION}-shell`;
const DATA = `${VERSION}-data`;
const CORE = [
  "./",
  "./index.html",
  "./offline.html",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./styles/tokens.css",
  "./styles/base.css",
  "./styles/components.css",
  "./styles/screens.css",
  "./js/app.js",
  "./js/api.js",
  "./js/data.js",
  "./js/demo.js",
  "./js/local.js",
  "./js/ai.js",
  "./js/utils.js",
  "./js/views.js",
  "./js/assistant.js",
  "./vendor/qrcode.min.js",
  "./images/hero-480.webp"
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(SHELL).then((cache) => Promise.allSettled(CORE.map((url) => cache.add(url)))));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    const stale = keys.filter((key) => key.startsWith("kvitok-mobile-") && !key.startsWith(VERSION));
    await Promise.all(stale.map((key) => caches.delete(key)));
    await self.clients.claim();
    if (stale.length) {
      const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      await Promise.all(clients.map((client) => client.navigate(client.url).catch(() => null)));
    }
  })());
});

function isApi(url) {
  return ["/trips", "/tickets", "/orders", "/users", "/health"].some((prefix) => url.pathname.startsWith(prefix));
}

async function networkFirst(request) {
  const cache = await caches.open(DATA);
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch {
    const cached = await cache.match(request);
    return cached || new Response(JSON.stringify({ detail: "Офлайн: данные недоступны" }), {
      status: 503,
      headers: { "Content-Type": "application/json; charset=utf-8" }
    });
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin && !isApi(url)) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(SHELL).then((cache) => cache.put(request, copy));
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(SHELL);
          return (await cache.match(request)) || (await cache.match("./index.html")) || (await cache.match("./offline.html"));
        })
    );
    return;
  }

  if (isApi(url)) {
    event.respondWith(networkFirst(request));
    return;
  }

  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(SHELL).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(SHELL);
          const cached = await cache.match(request);
          return cached || new Response("", { status: 503, statusText: "Offline" });
        })
    );
  }
});
