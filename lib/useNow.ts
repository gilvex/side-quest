"use client";

import { useSyncExternalStore } from "react";

const STEP = 15_000;

function subscribe(onChange: () => void) {
  const t = setInterval(onChange, STEP);
  const onVisible = () => document.visibilityState === "visible" && onChange();
  document.addEventListener("visibilitychange", onVisible);
  return () => {
    clearInterval(t);
    document.removeEventListener("visibilitychange", onVisible);
  };
}

// Rounded so the snapshot is stable between ticks.
const getSnapshot = () => Math.floor(Date.now() / STEP) * STEP;
const getServerSnapshot = () => null;

/**
 * The current time, refreshed every 15 s. Null during server rendering and hydration,
 * so time-of-day text (which depends on the viewer's clock and time zone) renders only in the browser.
 */
export function useNow(): number | null {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
