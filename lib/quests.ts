import "server-only";
import { randomBytes } from "crypto";
import { kv } from "./store";
import { areFriends } from "./friends";
import { getUserByHandle, getUsers } from "./users";
import {
  QUEST_TYPES,
  type PublicUser,
  type Quest,
  type QuestLists,
  type QuestType,
  type QuestWithPeople,
  type Reward,
} from "./types";
import * as v from "./validate";
import { GRACE_MS, MAX_DURATION, MAX_LEAD_DAYS, MIN_DURATION } from "./timing";

const MAX_LIST = 200;
const questKey = (id: string) => `quest:${id}`;
const inboxKey = (userId: string) => `inbox:${userId}`;
const sentKey = (userId: string) => `sent:${userId}`;

const prepend = (id: string) => (list: string[] | null) => [id, ...(list ?? [])].slice(0, MAX_LIST);
const drop = (id: string) => (list: string[] | null) => (list ?? []).filter((x) => x !== id);

async function withPeople(quests: Quest[]): Promise<QuestWithPeople[]> {
  const users = await getUsers(quests.flatMap((q) => [q.fromId, q.toId]));
  const gone: PublicUser = { id: "", handle: "deleted", name: "Deleted account" };
  return quests.map((q) => ({ ...q, from: users.get(q.fromId) ?? gone, to: users.get(q.toId) ?? gone }));
}

async function load(ids: string[]): Promise<Quest[]> {
  const quests = await kv.getMany<Quest>(ids.map(questKey));
  return quests.filter((q): q is Quest => !!q);
}

/** Three Redis commands however many quests there are: the two id lists, the quests, the people. */
export async function questLists(userId: string): Promise<QuestLists> {
  const [inboxIds, sentIds] = await kv.getMany<string[]>([inboxKey(userId), sentKey(userId)]);
  const inboxList = inboxIds ?? [];
  const all = await load([...inboxList, ...(sentIds ?? [])]);
  const withP = await withPeople(all);
  const inInbox = new Set(inboxList);
  return { inbox: withP.filter((q) => inInbox.has(q.id)), sent: withP.filter((q) => !inInbox.has(q.id)) };
}

/** Optional time window: a duration, starting now or at a chosen time. */
function questWindow(input: Record<string, unknown>, now: number): Pick<Quest, "startsAt" | "endsAt"> {
  if (input.durationMin == null || input.durationMin === "") return {};
  const minutes = Number(input.durationMin);
  if (!Number.isInteger(minutes) || minutes < MIN_DURATION || minutes > MAX_DURATION) {
    throw v.badInput(`Pick a duration between ${MIN_DURATION} minutes and ${MAX_DURATION / 60} hours.`);
  }
  let start = input.startsAt == null || input.startsAt === "" ? now : Number(input.startsAt);
  if (!Number.isFinite(start)) throw v.badInput("Pick a start time.");
  // Allow a little slack for a form that sat open for a few minutes.
  if (start < now - GRACE_MS) throw v.badInput("Pick a start time that hasn't passed yet.");
  if (start > now + MAX_LEAD_DAYS * 86_400_000) throw v.badInput(`Pick a start time within ${MAX_LEAD_DAYS} days.`);
  start = Math.max(start, now);
  return { startsAt: start, endsAt: start + minutes * 60_000 };
}

export async function createQuest(me: PublicUser, input: Record<string, unknown>): Promise<QuestWithPeople> {
  const to = await getUserByHandle(String(input.to ?? ""));
  if (!to) throw v.badInput("Pick a friend to send this to.");
  if (!(await areFriends(me.id, to.id))) throw new v.HttpError(403, `You and @${to.handle} aren't friends yet.`);

  const type = input.type as QuestType;
  if (!QUEST_TYPES.includes(type)) throw v.badInput("Pick a quest type.");
  const reward = Number(input.reward);
  if (![1, 2, 3].includes(reward)) throw v.badInput("Pick a reward.");

  const now = Date.now();
  const window = questWindow(input, now);

  const quest: Quest = {
    id: randomBytes(10).toString("base64url"),
    fromId: me.id,
    toId: to.id,
    title: v.text(input.title, "Quest", 60),
    details: v.text(input.details, "Quest details", 280, false),
    type,
    reward: reward as Reward,
    lat: v.coord(input.lat, "Latitude", 90),
    lng: v.coord(input.lng, "Longitude", 180),
    place: v.text(input.place, "Location", 160, false) || undefined,
    status: "sent",
    createdAt: now,
    ...window,
  };

  await kv.set(questKey(quest.id), quest);
  await kv.update(sentKey(me.id), prepend(quest.id));
  await kv.update(inboxKey(to.id), prepend(quest.id));
  return { ...quest, from: me, to };
}

/** A quest the user sent or received; anyone else gets "not found". */
export async function questFor(userId: string, id: string): Promise<QuestWithPeople | null> {
  if (!/^[A-Za-z0-9_-]{6,40}$/.test(id)) return null;
  const q = await kv.get<Quest>(questKey(id));
  if (!q || (q.fromId !== userId && q.toId !== userId)) return null;
  return (await withPeople([q]))[0];
}

/** Only the recipient can open or complete a quest. */
/** `changed` is false when the quest was already opened or completed (repeat calls are harmless). */
export async function advanceQuest(
  userId: string,
  id: string,
  action: "open" | "complete",
): Promise<{ quest: Quest; changed: boolean }> {
  const now = Date.now();
  let changed = false;
  const q = await kv.update<Quest>(questKey(id), (cur) => {
    changed = false; // the update may be retried
    if (!cur || cur.toId !== userId) return cur;
    if (action === "open" && cur.status === "sent") {
      changed = true;
      return { ...cur, status: "opened", openedAt: now };
    }
    if (action === "complete" && cur.status !== "completed") {
      if (cur.endsAt != null && now > cur.endsAt + GRACE_MS) return cur; // time's up
      changed = true;
      return { ...cur, status: "completed", openedAt: cur.openedAt ?? now, completedAt: now };
    }
    return cur;
  });
  if (!q || q.toId !== userId) throw new v.HttpError(404, "Quest not found.");
  if (action === "complete" && q.status !== "completed") throw new v.HttpError(409, "Time's up: this quest has ended.");
  return { quest: q, changed };
}

/** The sender deletes the quest for both sides; the recipient only hides it from their inbox. */
export async function removeQuest(userId: string, id: string) {
  const q = await kv.get<Quest>(questKey(id));
  if (!q || (q.fromId !== userId && q.toId !== userId)) throw new v.HttpError(404, "Quest not found.");
  if (q.fromId === userId) {
    await kv.update(sentKey(q.fromId), drop(id));
    await kv.update(inboxKey(q.toId), drop(id));
    await kv.del(questKey(id));
  } else {
    await kv.update(inboxKey(userId), drop(id));
  }
}
