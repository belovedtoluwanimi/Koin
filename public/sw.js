/* KOIN service worker: shows push notifications and opens the right page when one is tapped. */

/*
 * It also keeps the member app (/m/…) usable on a poor connection: member pages are fetched from the
 * network first and kept, so a page opened before still shows when there's no signal; the app's static
 * files are served from the cache. Team pages (/w/…) are never kept.
 */
const PAGES = "koin-member-pages-v1";
const STATIC = "koin-static-v1";
const OFFLINE = "/m/offline";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(PAGES).then((c) => c.add(OFFLINE)).catch(() => undefined));
  self.skipWaiting();
});
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.open(STATIC).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      }),
    );
    return;
  }

  if (req.mode === "navigate" && url.pathname.startsWith("/m/") && url.pathname !== OFFLINE) {
    event.respondWith(
      (async () => {
        try {
          const res = await fetch(req);
          // Keep signed-in pages only (a redirect to sign in isn't worth keeping).
          if (res.ok && !res.redirected) (await caches.open(PAGES)).put(req, res.clone());
          return res;
        } catch {
          const cache = await caches.open(PAGES);
          return (await cache.match(req)) || (await cache.match(OFFLINE)) || Response.error();
        }
      })(),
    );
  }
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: event.data ? event.data.text() : "" };
  }
  const title = data.title || "KOIN";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || "",
      icon: "/brand/icon-192.png",
      badge: "/brand/icon-192.png",
      tag: data.tag || undefined,
      renotify: !!data.tag,
      data: { url: data.url || "/app" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const path = (event.notification.data && event.notification.data.url) || "/app";
  const target = new URL(path, self.location.origin);
  // Only ever open pages on KOIN itself.
  if (target.origin !== self.location.origin) return;
  event.waitUntil(
    (async () => {
      const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const c of open) {
        if (new URL(c.url).origin === target.origin && "focus" in c) {
          await c.focus();
          if ("navigate" in c) await c.navigate(target.href);
          return;
        }
      }
      await self.clients.openWindow(target.href);
    })(),
  );
});
