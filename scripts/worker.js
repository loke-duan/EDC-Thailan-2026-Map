self.addEventListener("install", (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(version);
      await Promise.all(
        files.map(async ([url, hash]) => {
          const res = await fetch(url === "/index.html" ? "/" : url, {
            cache: "no-store",
          });
          if (!res.ok) throw Error(url);
          const bytes = await crypto.subtle.digest(
            "SHA-256",
            await res.clone().arrayBuffer(),
          );
          if (
            Array.from(new Uint8Array(bytes), (b) =>
              b.toString(16).padStart(2, "0"),
            ).join("") !== hash
          )
            throw Error(url);
          await cache.put(url, res);
        }),
      );
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      await self.clients.claim();
      for (const name of await caches.keys())
        if (name.startsWith("edc-phuket-") && name !== version)
          await caches.delete(name);
    })(),
  ),
);
self.addEventListener("fetch", (event) => {
  const u = new URL(event.request.url);
  if (u.origin !== location.origin || event.request.method !== "GET") return;
  event.respondWith(
    caches
      .open(version)
      .then(
        async (cache) =>
          (await cache.match(
            u.pathname === "/" ? "/index.html" : u.pathname,
          )) || fetch(event.request),
      ),
  );
});
