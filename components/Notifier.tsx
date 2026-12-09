"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { dueAlerts } from "@/lib/alerts";
import { fetchQuestLists, pageVisible } from "@/lib/client";
import { hasPush, notify, notifyState, syncPush } from "@/lib/notify";
import type { QuestLists } from "@/lib/types";

const CHECK_MS = 30_000;
/** Alerts that came due longer ago than this are dropped instead of shown late. */
const STALE_MS = 30 * 60_000;
const KEEP = 400;

/**
 * Watches the signed-in user's quests and shows a notification for new quests, completed quests and
 * timed-quest reminders, on devices without web push. Also keeps this device's push subscription
 * registered and routes notification taps. Renders nothing.
 */
export default function Notifier({ userId }: { userId: string }) {
  const router = useRouter();

  // Taps on a notification arrive from the service worker; navigate inside the app.
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    // Re-register this device for push under whoever is signed in now.
    if (notifyState() === "granted") syncPush().catch(() => {});
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type !== "sq:open") return;
      const u = new URL(e.data.url, location.origin);
      if (u.origin === location.origin) router.push(u.pathname + u.search);
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, [router]);

  useEffect(() => {
    const storeKey = `sq:alerts:${userId}`;
    let stopped = false;
    let busy = false;

    async function check() {
      if (busy) return;
      busy = true;
      try {
        const lists = await fetchQuestLists();
        if (stopped) return;
        const now = Date.now();
        const raw = localStorage.getItem(storeKey);
        const seen = new Set<string>(raw ? JSON.parse(raw) : []);
        // First run on this device: remember what's already due instead of replaying it.
        const firstRun = raw == null;
        // With push on, the server delivers these; showing them here too would double up.
        const quiet = firstRun || hasPush();
        for (const a of dueAlerts(userId, lists, now)) {
          if (seen.has(a.key)) continue;
          seen.add(a.key);
          if (!quiet && now - a.at < STALE_MS) await notify(a.title, { body: a.body, url: a.url, tag: a.key });
        }
        localStorage.setItem(storeKey, JSON.stringify([...seen].slice(-KEEP)));
      } catch {
        // Offline or signed out: try again next time.
      } finally {
        busy = false;
      }
    }

    check();
    // Only while the page is on screen: with the app in the background, push (where available) takes over.
    const t = setInterval(() => pageVisible() && check(), CHECK_MS);
    const onVisible = () => pageVisible() && check();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [userId]);

  return null;
}
