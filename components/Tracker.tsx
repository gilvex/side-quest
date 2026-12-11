"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/**
 * Tells the server when the app is opened and which screen is shown, for the owner's analytics.
 * Events are batched and sent a few seconds later, or right away when the app is hidden.
 */
type ClientEvent = { k: "app_open" | "page_view"; at: number; path: string; standalone?: boolean; area?: [number, number] };

const AWAY_MS = 30 * 60_000; // back after this long counts as opening the app again
const queue: ClientEvent[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;
let last = { path: "", at: 0 };

/** When this tab last showed the app; kept across reloads so a reload isn't a new open. */
const ACTIVE_KEY = "sq:active-at";
function lastActive(): number {
  try {
    return Number(sessionStorage.getItem(ACTIVE_KEY)) || 0;
  } catch {
    return 0;
  }
}
function markActive() {
  try {
    sessionStorage.setItem(ACTIVE_KEY, String(Date.now()));
  } catch {}
}
function maybeOpen() {
  if (Date.now() - lastActive() > AWAY_MS) appOpen();
  markActive();
}

/** Sends what's queued. When the page is going away, a beacon is what browsers reliably deliver. */
function flush(leaving = false) {
  clearTimeout(timer);
  while (queue.length) {
    const body = JSON.stringify({ events: queue.splice(0, 20) });
    const sent = leaving && navigator.sendBeacon?.("/api/events", new Blob([body], { type: "application/json" }));
    if (!sent) {
      fetch("/api/events", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => {});
    }
  }
}
const leave = () => flush(true);

function push(e: ClientEvent) {
  markActive();
  queue.push(e);
  clearTimeout(timer);
  timer = setTimeout(() => flush(), 4000);
}

function appOpen() {
  let area: [number, number] | undefined;
  try {
    const v = JSON.parse(localStorage.getItem("sq:map-view") ?? "null");
    if (v && Number.isFinite(v.lat) && Number.isFinite(v.lng)) area = [v.lat, v.lng];
  } catch {}
  const standalone =
    matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  push({ k: "app_open", at: Date.now(), path: location.pathname, standalone, area });
}

export default function Tracker() {
  const pathname = usePathname();

  useEffect(() => {
    maybeOpen();
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        markActive();
        leave();
      } else {
        maybeOpen();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    addEventListener("pagehide", leave);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      removeEventListener("pagehide", leave);
    };
  }, []);

  useEffect(() => {
    // Effects can run twice for one view (React's dev checks, a quick re-render): log it once.
    if (last.path === pathname && Date.now() - last.at < 2000) return;
    last = { path: pathname, at: Date.now() };
    push({ k: "page_view", at: Date.now(), path: pathname });
  }, [pathname]);

  return null;
}
