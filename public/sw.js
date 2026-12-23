const CACHE = "etecton-offline-v5";
const STATIC_ASSETS = [
  "/brand/company-logo-v1.png",
  "/brand/company-icon-v1.png",
  "/icons/etecton-apex-16-v1.png",
  "/icons/etecton-apex-32-v1.png",
  "/icons/etecton-apex-180-v1.png",
  "/icons/etecton-apex-192-v1.png",
  "/icons/etecton-apex-512-v1.png",
  "/icons/etecton-apex-maskable-512-v1.png",
  "/favicon.ico",
  "/app-icon-192.png",
  "/app-icon-512.png",
  "/manifest.webmanifest",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const response = await fetch("/offline", { cache: "reload" });
      if (!response.ok) throw new Error("Offline screen could not be prepared");
      await cache.put("/offline", response.clone());
      const html = await response.text();
      const urls = [...html.matchAll(/(?:src|href)="([^" ]+)"/g)]
        .map((match) => match[1].replaceAll("&amp;", "&"))
        .filter((url) => url.startsWith("/_next/static/"));
      const prepareAsset = async (url) => {
        const asset = await fetch(url, { cache: "reload" });
        if (!asset.ok)
          throw new Error("An offline app file could not be prepared");
        await cache.put(url, asset);
      };
      // Do not mark a new worker ready until the offline screen can actually run.
      if (!urls.length) throw new Error("Offline app files were not found");
      await Promise.all([...new Set(urls)].map(prepareAsset));
      await Promise.allSettled(STATIC_ASSETS.map(prepareAsset));
      // An existing app keeps its worker until the user chooses to update.
    })(),
  );
});
self.addEventListener("message", (event) => {
  if (event.data?.type === "ACTIVATE_UPDATE") self.skipWaiting();
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const versions = (await caches.keys()).filter(
        (key) => key.startsWith("etecton-offline-") && key !== CACHE,
      );
      // Keep one previous static shell for another open tab; no API or signed-in HTML is cached.
      for (const key of versions.slice(0, -1)) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});
self.addEventListener("fetch", (event) => {
  const request = event.request,
    url = new URL(request.url);
  if (url.origin !== self.location.origin || request.method !== "GET") return;
  if (
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/print/") ||
    url.pathname.startsWith("/verify/")
  )
    return;
  if (
    url.pathname.startsWith("/_next/static/") ||
    STATIC_ASSETS.includes(url.pathname)
  ) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE),
          cached = await cache.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        if (response.ok) await cache.put(request, response.clone());
        return response;
      })(),
    );
    return;
  }
  if (request.mode === "navigate")
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);
          if (url.pathname === "/offline" && response.ok)
            await (await caches.open(CACHE)).put("/offline", response.clone());
          return response;
        } catch {
          if (url.pathname !== "/offline")
            return Response.redirect(
              new URL("/offline", self.location.origin).href,
              302,
            );
          return (
            (await caches.match("/offline")) ||
            new Response(
              "Reconnect once to prepare E-Tecton for offline use.",
              { status: 503, headers: { "Content-Type": "text/plain" } },
            )
          );
        }
      })(),
    );
});
