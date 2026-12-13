"use strict";
const CACHE_NAME = "focal-folio-offline-v8";
const ROOT = new URL("./", self.registration.scope);
const PATHS = [
  "", "index.html", "app/", "app/index.html", "manifest.webmanifest",
  "assets/site.css", "assets/app.css", "assets/analysis.js", "assets/storage.js", "assets/app.js", "assets/register-sw.js",
  "assets/mark.svg", "assets/sample-coast.jpg", "downloads/gimp/", "downloads/gimp/index.html", "downloads/focal-folio-gimp-plugin.zip"
];
const CORE = PATHS.map((path) => new URL(path, ROOT).href);

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith("focal-folio-offline-") && key !== CACHE_NAME).map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    if (request.mode === "navigate") {
      const appPage = await cache.match(new URL("app/index.html", ROOT).href);
      const homePage = await cache.match(new URL("index.html", ROOT).href);
      return url.pathname.includes("/app") ? appPage : homePage;
    }
    return new Response("This item is not in the offline cache.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  })());
});
