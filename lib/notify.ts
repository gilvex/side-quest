"use client";

import { api } from "./client";

/**
 * Browser notifications, two ways:
 * - Web push: the server sends them, so they arrive even with Side Quest closed. Used whenever the
 *   server has VAPID keys and the browser supports push.
 * - In-page: the open app shows them itself (see Notifier). The fallback when push isn't available.
 */

export type NotifyState = "unsupported" | "default" | "granted" | "denied" | "muted";

const MUTE_KEY = "sq:notify-muted";
/** Set while this device is subscribed to push, so the in-page notifier stays quiet. */
const PUSH_KEY = "sq:push-endpoint";
const CHANGE = "sq:notify-change";

export function notifyState(): NotifyState {
  if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
  const p = Notification.permission;
  if (p === "granted" && localStorage.getItem(MUTE_KEY) === "1") return "muted";
  return p;
}

let worker: Promise<ServiceWorkerRegistration | null> | null = null;

export function registerWorker() {
  worker ??=
    "serviceWorker" in navigator
      ? navigator.serviceWorker
          .register("/sw.js")
          .then(() => navigator.serviceWorker.ready)
          .catch(() => null)
      : Promise.resolve(null);
  return worker;
}

/** Ask for permission (call from a click) and turn notifications on. */
export async function enableNotify(): Promise<NotifyState> {
  if (notifyState() === "unsupported") return "unsupported";
  localStorage.removeItem(MUTE_KEY);
  if (Notification.permission === "default") await Notification.requestPermission();
  if (Notification.permission === "granted") await syncPush().catch(() => false);
  window.dispatchEvent(new Event(CHANGE));
  return notifyState();
}

/** Stop showing notifications without revoking the browser permission. */
export async function muteNotify() {
  localStorage.setItem(MUTE_KEY, "1");
  window.dispatchEvent(new Event(CHANGE));
  await dropPush().catch(() => {});
}

export const hasPush = () => typeof window !== "undefined" && !!localStorage.getItem(PUSH_KEY);

function keyBytes(base64url: string) {
  const b64 = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

function sameKey(a: ArrayBuffer | null | undefined, b: Uint8Array) {
  if (!a || a.byteLength !== b.byteLength) return false;
  const x = new Uint8Array(a);
  return x.every((v, i) => v === b[i]);
}

/**
 * Make sure this device is subscribed to push for the signed-in account. Idempotent: call it on load
 * so a device that changed hands (or got a new subscription from the browser) is re-registered.
 * Returns false where push isn't available; notifications then come from the open app only.
 */
export async function syncPush(): Promise<boolean> {
  if (notifyState() !== "granted" || !("PushManager" in window)) return false;
  const reg = await registerWorker();
  if (!reg) return false;
  const { publicKey } = await api<{ publicKey: string | null }>("/api/push");
  if (!publicKey) {
    localStorage.removeItem(PUSH_KEY);
    return false;
  }
  const key = keyBytes(publicKey);
  let sub = await reg.pushManager.getSubscription();
  // A subscription made for another server key can't receive this server's pushes.
  if (sub && !sameKey(sub.options.applicationServerKey, key)) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await api("/api/push", { method: "POST", body: { subscription: sub.toJSON() } });
  localStorage.setItem(PUSH_KEY, sub.endpoint);
  return true;
}

/** Stop push to this device for the signed-in account (mute, or before signing out). */
export async function dropPush() {
  localStorage.removeItem(PUSH_KEY);
  if (!("serviceWorker" in navigator)) return;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await api("/api/push", { method: "DELETE", body: { endpoint: sub.endpoint } }).catch(() => {});
  await sub.unsubscribe();
}

export function onNotifyChange(cb: () => void) {
  window.addEventListener(CHANGE, cb);
  // The permission can also change in the browser's site settings.
  let status: PermissionStatus | null = null;
  navigator.permissions
    ?.query({ name: "notifications" })
    .then((s) => {
      status = s;
      s.addEventListener("change", cb);
    })
    .catch(() => {});
  return () => {
    window.removeEventListener(CHANGE, cb);
    status?.removeEventListener("change", cb);
  };
}

export async function notify(title: string, opts: { body?: string; url: string; tag: string }) {
  if (notifyState() !== "granted") return;
  const options: NotificationOptions = {
    body: opts.body,
    tag: opts.tag,
    icon: "/icons/icon-192.png",
    badge: "/icons/badge-96.png",
    data: { url: opts.url },
  };
  const reg = await registerWorker();
  if (reg) return reg.showNotification(title, options);
  const n = new Notification(title, options);
  n.onclick = () => {
    window.focus();
    location.assign(opts.url);
  };
}
