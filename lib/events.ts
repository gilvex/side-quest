import "server-only";
import { after } from "next/server";
import { kv } from "./store";

/**
 * A light activity log for the owner's analytics: one Redis list per day (`ev:YYYY-MM-DD`, UTC),
 * kept for KEEP_DAYS. Each entry says who did what and when, plus a few non-personal details.
 * No IP addresses, devices or messages are stored.
 */
export type EventKind =
  | "signup"
  | "login"
  | "logout"
  | "app_open"
  | "page_view"
  | "quest_sent"
  | "quest_opened"
  | "quest_completed"
  | "quest_deleted"
  | "friend_request"
  | "friend_accept"
  | "friend_remove"
  | "profile_update"
  | "push_on"
  | "push_off";

export type EventProps = Record<string, string | number | boolean | null>;
export interface AppEvent {
  t: number;
  u: string | null;
  k: EventKind;
  p?: EventProps;
}

const KEEP_DAYS = 400;
const dayKey = (t: number) => `ev:${new Date(t).toISOString().slice(0, 10)}`;

/** Writes events after the response is sent, so tracking never slows or breaks a request. */
export function track(userId: string | null, kind: EventKind, props?: EventProps) {
  record([{ t: Date.now(), u: userId, k: kind, ...(props ? { p: props } : {}) }]);
}

export function record(events: AppEvent[]) {
  if (!events.length) return;
  after(async () => {
    const byDay = new Map<string, AppEvent[]>();
    for (const e of events) byDay.set(dayKey(e.t), [...(byDay.get(dayKey(e.t)) ?? []), e]);
    for (const [key, list] of byDay) {
      await kv.append(key, list, KEEP_DAYS * 86_400).catch((err) => console.error("events:", err));
    }
  });
}
