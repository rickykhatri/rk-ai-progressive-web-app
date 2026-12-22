import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from "workbox-precaching";
import { clientsClaim } from "workbox-core";
import { NavigationRoute, registerRoute } from "workbox-routing";
import { CacheFirst } from "workbox-strategies";
import { CacheableResponsePlugin } from "workbox-cacheable-response";
import { ExpirationPlugin } from "workbox-expiration";

const SHARE_CACHE_NAME = "rk-ai-share-target-v1";

self.skipWaiting();
clientsClaim();
cleanupOutdatedCaches();

// Precache Vite build assets
precacheAndRoute(self.__WB_MANIFEST || []);

// Production SPA navigation fallback (excluding API and share-target routes)
if (import.meta.env.PROD) {
  registerRoute(
    new NavigationRoute(createHandlerBoundToURL("/index.html"), {
      denylist: [/^\/api\//, /^\/share-target/],
    })
  );
}

// Runtime caching for Google Fonts
registerRoute(
  /^https:\/\/fonts\.googleapis\.com\/.*/i,
  new CacheFirst({
    cacheName: "google-fonts-cache",
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 }),
    ],
  })
);

registerRoute(
  /^https:\/\/fonts\.gstatic\.com\/.*/i,
  new CacheFirst({
    cacheName: "gstatic-fonts-cache",
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 }),
    ],
  })
);

// Intercept OS Share App Tray POST payloads (/share-target)
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (
    url.origin === self.location.origin &&
    (url.pathname === "/share-target" || url.pathname === "/share-target/")
  ) {
    if (event.request.method === "POST") {
      event.respondWith(
        (async () => {
          try {
            const formData = await event.request.formData();
            const title = String(formData.get("title") || "").trim();
            const text = String(formData.get("text") || "").trim();
            const sharedUrl = String(formData.get("url") || "").trim();

            const namedFiles = formData
              .getAll("files")
              .filter((f) => f instanceof File && f.size > 0);
            const files =
              namedFiles.length > 0
                ? namedFiles
                : Array.from(formData.values()).filter(
                    (f) => f instanceof File && f.size > 0
                  );

            const cache = await caches.open(SHARE_CACHE_NAME);
            const existingKeys = await cache.keys();
            await Promise.all(existingKeys.map((req) => cache.delete(req)));

            const fileEntries = [];
            for (let i = 0; i < files.length; i++) {
              const file = files[i];
              const cachePath = `/_rk_shared_file_${i}`;
              await cache.put(
                cachePath,
                new Response(file, {
                  headers: {
                    "Content-Type": file.type || "application/octet-stream",
                    "X-File-Name": encodeURIComponent(file.name || `shared-file-${i}`),
                  },
                })
              );
              fileEntries.push({
                cachePath,
                name: file.name || `shared-file-${i}`,
                type: file.type || "application/octet-stream",
              });
            }

            await cache.put(
              "/_rk_shared_meta",
              new Response(
                JSON.stringify({
                  title,
                  text,
                  url: sharedUrl,
                  files: fileEntries,
                  receivedAt: Date.now(),
                }),
                { headers: { "Content-Type": "application/json" } }
              )
            );
          } catch (err) {
            console.error("Rk Ai Share Target error:", err);
          }
          return Response.redirect("/?shared=1", 303);
        })()
      );
      return;
    }

    if (event.request.method === "GET") {
      const target = new URL("/", self.location.origin);
      target.search = url.search || "?shared=1";
      event.respondWith(Response.redirect(target.toString(), 303));
    }
  }
});
