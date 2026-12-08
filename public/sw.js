// Side Quest service worker: shows notifications and opens the right quest when one is tapped.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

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
