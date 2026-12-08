import type { QuestLists, QuestWithPeople } from "./types";
import { formatSpan } from "./timing";

/**
 * What a person gets notified about, shared by the in-page notifier and server push so both say the same thing.
 * Texts avoid clock times: the server doesn't know the reader's time zone.
 */
export interface Alert {
  /** Unique per quest and kind ("new:<id>"), so each alert fires once and replaces its twin on the same device. */
  key: string;
  /** When it becomes due. */
  at: number;
  title: string;
  body: string;
  url: string;
}

export type AlertKind = "new" | "done" | "soon" | "start" | "ending";

const MIN = 60_000;
/** Heads-up before a timed quest starts. */
export const SOON_MIN = 15;
/** Warning before a timed quest you still have to do ends. */
export const ENDING_MIN = 10;

export const kindOf = (a: Alert) => a.key.slice(0, a.key.indexOf(":")) as AlertKind;
/** Reminders that depend on the clock rather than on something someone did. */
export const isTimedKind = (k: AlertKind) => k === "soon" || k === "start" || k === "ending";

/** Every alert this quest can produce for one of its two people, due or not. */
export function alertsFor(q: QuestWithPeople, viewerId: string, now: number): Alert[] {
  const incoming = q.toId === viewerId;
  const other = incoming ? q.from.name : q.to.name;
  const url = incoming ? `/q/${q.id}` : `/?tab=sent&q=${q.id}`;
  const where = q.place ? ` · ${q.place}` : "";
  const out: Alert[] = [];

  if (incoming) {
    const when = q.startsAt != null && q.startsAt > now ? ` · starts in ${formatSpan(q.startsAt - now)}` : "";
    out.push({ key: `new:${q.id}`, at: q.createdAt, title: `New quest from ${other}`, body: q.title + when, url });
  } else if (q.status === "completed" && q.completedAt) {
    out.push({ key: `done:${q.id}`, at: q.completedAt, title: `${other} completed your quest`, body: q.title, url });
  }

  if (q.startsAt == null || q.endsAt == null || q.status === "completed") return out;
  // Skip heads-ups that would land right when the quest was sent.
  if (q.startsAt - q.createdAt > SOON_MIN * MIN) {
    out.push({
      key: `soon:${q.id}`,
      at: q.startsAt - SOON_MIN * MIN,
      title: `${q.title} starts in ${SOON_MIN} minutes`,
      body: `With ${other}${where}`,
      url,
    });
  }
  if (q.startsAt - q.createdAt > MIN) {
    out.push({ key: `start:${q.id}`, at: q.startsAt, title: `${q.title} is starting`, body: `With ${other}${where}`, url });
  }
  // Only the person doing the quest needs the last call.
  if (incoming && q.endsAt - q.startsAt > 2 * ENDING_MIN * MIN) {
    out.push({
      key: `ending:${q.id}`,
      at: q.endsAt - ENDING_MIN * MIN,
      title: `${ENDING_MIN} minutes left: ${q.title}`,
      body: `Finish it for ${other} before time runs out.`,
      url,
    });
  }
  return out;
}

/** Every alert for this person's quests that is due at `now`. */
export function dueAlerts(viewerId: string, lists: QuestLists, now: number): Alert[] {
  return [...lists.inbox, ...lists.sent].flatMap((q) => alertsFor(q, viewerId, now)).filter((a) => a.at <= now);
}
