// Macht das Spiel offline spielbar: immer zuerst das Netz, sonst die gespeicherte Kopie.
"use strict";
const CACHE = "backgammon-1";
const FILES = [
  "./", "css/style.css", "js/engine.js", "js/weights.js", "js/worker.js", "js/game.js",
  "favicon.svg", "manifest.webmanifest", "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  // Andere Seiten unter derselben Adresse haben eigene Speicher: nur die eigenen aufräumen.
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith("backgammon-") && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await fetch(e.request);
      if (res.ok) e.waitUntil(cache.put(e.request, res.clone()));
      return res;
    } catch (err) {
      const hit = await cache.match(e.request, { ignoreSearch: true })
        ?? (e.request.mode === "navigate" ? await cache.match("./") : undefined);
      if (hit) return hit;
      throw err;
    }
  })());
});
