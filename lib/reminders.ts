import "server-only";
import { alertsFor, isTimedKind, kindOf } from "./alerts";
import { sendPush } from "./push";
import { questFor } from "./quests";
import { kv } from "./store";
import type { QuestWithPeople } from "./types";

/**
 * Timed-quest reminders ("starts in 15 minutes", "is starting", "10 minutes left") sent by push.
 * They wait in one bucket per minute; processReminders() sends the due ones. It runs from the
 * cron route on Vercel, and opportunistically after quest-list requests from open apps.
 */
interface Reminder {
  at: number;
  userId: string;
  questId: string;
  key: string;
}

const MIN = 60_000;
/** Reminders that couldn't go out within this long are dropped: a late "starting now" is worse than none. */
const STALE_MS = 30 * MIN;
const bucketKey = (minute: number) => `rem:${minute}`;
const CURSOR = "rem:cursor";
const LOCK = "rem:lock";

export async function scheduleReminders(q: QuestWithPeople) {
  const now = Date.now();
  const byMinute = new Map<number, Reminder[]>();
  for (const userId of [q.fromId, q.toId]) {
    for (const a of alertsFor(q, userId, now)) {
      if (!isTimedKind(kindOf(a)) || a.at <= now) continue;
      const m = Math.floor(a.at / MIN);
      byMinute.set(m, [...(byMinute.get(m) ?? []), { at: a.at, userId, questId: q.id, key: a.key }]);
    }
  }
  for (const [m, items] of byMinute) {
    await kv.update<Reminder[]>(bucketKey(m), (list) => [...(list ?? []), ...items]);
  }
}

/**
 * Sends the reminders that are due. Safe to call often and from several places at once:
 * a short lock skips overlapping runs, and each reminder is claimed before it is sent.
 */
let lastTick = 0;

/**
 * Open apps poll the quest list; each poll may nudge the reminder queue, but a server instance does so at
 * most once a minute (reminders are kept per minute), which keeps Redis use flat however many people are on.
 */
export async function tickReminders(now = Date.now()) {
  if (now - lastTick < MIN) return;
  lastTick = now;
  await processReminders(now);
}

export async function processReminders(now = Date.now()) {
  if (!(await kv.setIfAbsent(LOCK, now, { ttlSeconds: 20 }))) return { skipped: true, sent: 0 };
  let sent = 0;
  let dropped = 0;
  try {
    const current = Math.floor(now / MIN);
    const cursor = (await kv.get<number>(CURSOR)) ?? current - 1;
    // Never look further back than the stale limit, however long nothing ran.
    const from = Math.max(cursor + 1, current - STALE_MS / MIN);

    for (let m = from; m <= current; m++) {
      const list = await kv.get<Reminder[]>(bucketKey(m));
      if (!list?.length) continue;
      const due = list.filter((r) => r.at <= now);
      // The current minute can still hold reminders due later in it; keep those.
      await kv.update<Reminder[]>(bucketKey(m), (cur) => {
        const rest = (cur ?? []).filter((r) => r.at > now);
        return rest.length ? rest : null;
      });
      for (const r of due) {
        if (now - r.at > STALE_MS) {
          dropped++;
          continue;
        }
        if (await deliver(r, now)) sent++;
      }
    }
    // Re-scan the current minute next time.
    await kv.set(CURSOR, current - 1);
  } finally {
    await kv.del(LOCK);
  }
  return { skipped: false, sent, dropped };
}

async function deliver(r: Reminder, now: number) {
  // Check the quest as it is now: it may have been completed, deleted or changed since this was queued.
  const q = await questFor(r.userId, r.questId);
  const alert = q && alertsFor(q, r.userId, now).find((a) => a.key === r.key);
  if (!alert) return false;
  if (!(await kv.setIfAbsent(`remsent:${r.userId}:${r.key}`, now, { ttlSeconds: 2 * 86_400 }))) return false;
  const res = await sendPush(r.userId, { title: alert.title, body: alert.body, url: alert.url, tag: alert.key });
  return res.sent > 0;
}

/** Push an alert caused by something someone did (a new quest, a completion). Sent at most once. */
export async function pushAlert(q: QuestWithPeople, userId: string, kind: "new" | "done") {
  const alert = alertsFor(q, userId, Date.now()).find((a) => kindOf(a) === kind);
  if (!alert) return;
  if (!(await kv.setIfAbsent(`remsent:${userId}:${alert.key}`, Date.now(), { ttlSeconds: 2 * 86_400 }))) return;
  await sendPush(userId, { title: alert.title, body: alert.body, url: alert.url, tag: alert.key });
}
