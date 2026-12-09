import type { Quest } from "./types";

/** Where a timed quest is in its window. Quests without a window have no phase. */
export type Phase = "upcoming" | "live" | "ended";

type Timed = Pick<Quest, "startsAt" | "endsAt">;

const MIN = 60_000;

/** Durations offered when composing, in minutes. */
export const DURATIONS = [15, 30, 60, 120, 180, 360] as const;
export const MIN_DURATION = 5;
export const MAX_DURATION = 24 * 60;
/** How far ahead a quest may be scheduled. */
export const MAX_LEAD_DAYS = 90;
/** A recipient may still finish a quest this long after it ends (clock drift, last-second taps). */
export const GRACE_MS = 5 * MIN;

/** Screens read the clock in 15 s steps (useNow); a quest starting within one step counts as started. */
const CLOCK_SLACK_MS = 15_000;

export function phase(q: Timed, now: number): Phase | null {
  if (q.startsAt == null || q.endsAt == null) return null;
  if (now < q.startsAt - CLOCK_SLACK_MS) return "upcoming";
  if (now < q.endsAt) return "live";
  return "ended";
}

/** Ended without being completed. */
export function isExpired(q: Timed & Pick<Quest, "status">, now: number) {
  return q.status !== "completed" && phase(q, now) === "ended";
}

/** "45 min", "1 h", "1 h 30 min" */
export function formatDuration(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** A coarse span for countdowns: "3d 4h", "2h 10m", "45m", "under a minute". */
export function formatSpan(ms: number) {
  const mins = Math.round(ms / MIN);
  if (mins < 1) return "under a minute";
  const d = Math.floor(mins / 1440);
  const h = Math.floor((mins % 1440) / 60);
  const m = mins % 60;
  if (d) return h ? `${d}d ${h}h` : `${d}d`;
  if (h) return m ? `${h}h ${m}m` : `${h}h`;
  return `${m}m`;
}

/** "Today 7:00 PM", "Tomorrow 9:30 AM", "Sat 12 Dec, 7:00 PM" in the viewer's time zone. */
export function formatWhen(ts: number, now: number) {
  const d = new Date(ts);
  const time = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const day = (t: number) => new Date(t).toDateString();
  if (day(ts) === day(now)) return `Today ${time}`;
  if (day(ts) === day(now + 86_400_000)) return `Tomorrow ${time}`;
  const date = d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
  return `${date}, ${time}`;
}

/** The window as one line: "Today 7:00 PM · 1 h". */
export function formatWindow(q: Required<Timed>, now: number) {
  return `${formatWhen(q.startsAt, now)} · ${formatDuration((q.endsAt - q.startsAt) / MIN)}`;
}

/** Short live status: "Starts in 2h", "45m left", "Ended". */
export function countdown(q: Timed, now: number) {
  const p = phase(q, now);
  if (p === "upcoming") return `Starts in ${formatSpan(q.startsAt! - now)}`;
  if (p === "live") return `${formatSpan(q.endsAt! - now)} left`;
  if (p === "ended") return "Ended";
  return null;
}
