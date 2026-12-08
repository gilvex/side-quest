import "server-only";
import { createHash } from "crypto";
import { sendNotification, setVapidDetails, WebPushError } from "web-push";
import { kv } from "./store";
import * as v from "./validate";

/** A browser's push subscription, as PushSubscription.toJSON() gives it. */
export interface PushSub {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  addedAt: number;
}

export interface PushPayload {
  title: string;
  body?: string;
  /** Opened when the notification is tapped. */
  url: string;
  /** Same tag replaces an earlier notification instead of stacking (and dedupes with the in-page notifier). */
  tag: string;
}

const MAX_DEVICES = 10;
const subsKey = (userId: string) => `push:${userId}`;
/** Which account a device currently belongs to, so a device that signs in as someone else stops getting the old account's pushes. */
const ownerKey = (endpoint: string) => `pushowner:${createHash("sha256").update(endpoint).digest("base64url")}`;

const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";
const privateKey = process.env.VAPID_PRIVATE_KEY ?? "";
export const pushPublicKey = publicKey && privateKey ? publicKey : null;

let configured = false;
function ready() {
  if (!pushPublicKey) return false;
  if (!configured) {
    setVapidDetails(process.env.VAPID_SUBJECT || "mailto:push@example.com", publicKey, privateKey);
    configured = true;
  }
  return true;
}

const B64URL = /^[A-Za-z0-9_-]+={0,2}$/;

function parseSub(input: unknown): Omit<PushSub, "addedAt"> {
  const s = input as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | null;
  const endpoint = typeof s?.endpoint === "string" ? s.endpoint : "";
  let url: URL | null = null;
  try {
    url = new URL(endpoint);
  } catch {}
  if (!url || url.protocol !== "https:" || endpoint.length > 1000) throw v.badInput("That push subscription isn't valid.");
  const { p256dh, auth } = s?.keys ?? {};
  for (const k of [p256dh, auth]) {
    if (typeof k !== "string" || k.length > 200 || !B64URL.test(k)) throw v.badInput("That push subscription isn't valid.");
  }
  return { endpoint, keys: { p256dh: p256dh as string, auth: auth as string } };
}

const without = (endpoint: string) => (list: PushSub[] | null) => {
  const next = (list ?? []).filter((s) => s.endpoint !== endpoint);
  return next.length ? next : null;
};

export async function addSubscription(userId: string, input: unknown, replaces?: unknown) {
  const sub = { ...parseSub(input), addedAt: Date.now() };
  if (typeof replaces === "string" && replaces !== sub.endpoint) await removeSubscription(userId, replaces);

  const owner = await kv.get<string>(ownerKey(sub.endpoint));
  if (owner && owner !== userId) await kv.update(subsKey(owner), without(sub.endpoint));
  await kv.set(ownerKey(sub.endpoint), userId);
  await kv.update<PushSub[]>(subsKey(userId), (list) =>
    [...(list ?? []).filter((s) => s.endpoint !== sub.endpoint), sub].slice(-MAX_DEVICES),
  );
}

export async function removeSubscription(userId: string, endpoint: string) {
  await kv.update(subsKey(userId), without(endpoint));
  if ((await kv.get<string>(ownerKey(endpoint))) === userId) await kv.del(ownerKey(endpoint));
}

/** Push to every device the person has turned notifications on for. Never throws. */
export async function sendPush(userId: string, payload: PushPayload) {
  if (!ready()) return { sent: 0, failed: 0 };
  const subs = (await kv.get<PushSub[]>(subsKey(userId))) ?? [];
  let sent = 0;
  let failed = 0;
  await Promise.all(
    subs.map(async (s) => {
      try {
        await sendNotification(s, JSON.stringify(payload), { TTL: 30 * 60, urgency: "high" });
        sent++;
      } catch (err) {
        failed++;
        // The browser dropped this subscription (uninstalled, cleared data, revoked permission).
        if (err instanceof WebPushError && (err.statusCode === 404 || err.statusCode === 410)) {
          await removeSubscription(userId, s.endpoint).catch(() => {});
        } else {
          console.warn(`push to ${new URL(s.endpoint).host} failed:`, (err as Error).message);
        }
      }
    }),
  );
  return { sent, failed };
}
