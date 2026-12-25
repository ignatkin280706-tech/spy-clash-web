const CACHE_NAME = "spy-clash-v27";

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (
    event.request.method !== "GET" ||
    url.hostname.includes("firebaseio.com") ||
    url.hostname.includes("firebasedatabase.app")
  ) {
    return;
  }

  // Для картинок карт, бойцов, способностей и вариантов — Cache-First (мгновенная загрузка)
  if (
    url.pathname.includes("/assets/cards/") ||
    url.pathname.includes("/assets/brawlers/") ||
    url.pathname.includes("/assets/brawl_abilities/") ||
    url.pathname.includes("/assets/hs_heropowers/") ||
    url.pathname.includes("/assets/variants/") ||
    url.pathname.endsWith("/spy.jpg")
  ) {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        if (cached) return cached;
        return fetch(event.request).then((resp) => {
          if (resp.ok) {
            const clone = resp.clone();
            caches.open(CACHE_NAME).then((c) => c.put(event.request, clone));
          }
          return resp;
        });
      })
    );
    return;
  }

  // Для HTML/JS/CSS — Network-First (обновления видны сразу с первого обновления страницы!)
  event.respondWith(
    fetch(event.request)
      .then((resp) => {
        if (resp.ok) {
          const clone = resp.clone();
          caches.open(CACHE_NAME).then((c) => c.put(event.request, clone));
        }
        return resp;
      })
      .catch(() => caches.match(event.request))
  );
});
