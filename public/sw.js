// Side Quest service worker: shows notifications, opens the right quest when one is tapped,
// and shows an offline page instead of the browser's error when there's no connection.
const CACHE = "sq-offline-v1";
const OFFLINE = "/offline.html";
const ICON = "/icons/icon-192.png";
const BADGE = "/icons/badge-96.png";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll([OFFLINE, ICON, BADGE]))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // Drop caches from older versions of this worker.
      for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
      // Start page loads in parallel with the worker booting, so it adds no delay.
      if (self.registration.navigationPreload) await self.registration.navigationPreload.enable();
      await self.clients.claim();
    })(),
  );
});

// Pages always come from the network (quests are live data); only a failed page load gets the offline page.
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          return (await event.preloadResponse) || (await fetch(request));
        } catch {
          return (await caches.match(OFFLINE)) || Response.error();
        }
      })(),
    );
    return;
  }
  // The offline page's own icon, while offline.
  if (request.method === "GET" && new URL(request.url).pathname === ICON) {
    event.respondWith(fetch(request).catch(async () => (await caches.match(ICON)) || Response.error()));
  }
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const open = windows.find((c) => new URL(c.url).origin === self.location.origin);
      if (open) {
        await open.focus();
        // The page navigates itself, keeping the app's client-side transitions.
        open.postMessage({ type: "sq:open", url });
        return;
      }
      await self.clients.openWindow(url);
    })(),
  );
});

// Web push from the server: shows even when no Side Quest tab is open.
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "Side Quest", {
      body: data.body,
      // Same tag as the in-page notifier, so one alert never shows twice on a device.
      tag: data.tag,
      icon: ICON,
      badge: BADGE,
      data: { url: data.url || "/" },
    }),
  );
});

// The browser rotated the subscription: register the new one in place of the old.
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      const old = event.oldSubscription;
      const key = old && old.options && old.options.applicationServerKey;
      const sub =
        event.newSubscription ||
        (key && (await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })));
      if (!sub) return;
      await fetch("/api/push", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ subscription: sub.toJSON(), replaces: old && old.endpoint }),
      });
    })(),
  );
});
