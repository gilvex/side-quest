import "server-only";
import { kv } from "./store";
import { getUserByHandle, getUsers } from "./users";
import type { FriendsView, PublicUser } from "./types";
import { HttpError, badInput } from "./validate";

/** Per-user friend graph. Both sides of every link are kept in sync. */
interface Graph {
  friends: string[];
  incoming: string[];
  outgoing: string[];
}

const graphKey = (userId: string) => `friends:${userId}`;
const empty = (): Graph => ({ friends: [], incoming: [], outgoing: [] });
const without = (list: string[], id: string) => list.filter((x) => x !== id);
const withId = (list: string[], id: string) => (list.includes(id) ? list : [id, ...list]);

async function graph(userId: string): Promise<Graph> {
  return (await kv.get<Graph>(graphKey(userId))) ?? empty();
}

function edit(userId: string, fn: (g: Graph) => Graph) {
  return kv.update<Graph>(graphKey(userId), (cur) => fn(cur ?? empty()));
}

export async function areFriends(a: string, b: string) {
  return (await graph(a)).friends.includes(b);
}

export async function friendsView(userId: string): Promise<FriendsView> {
  const g = await graph(userId);
  const users = await getUsers([...g.friends, ...g.incoming, ...g.outgoing]);
  const pick = (ids: string[]) => ids.map((id) => users.get(id)).filter((u): u is PublicUser => !!u);
  const byName = (a: PublicUser, b: PublicUser) => a.name.localeCompare(b.name);
  return { friends: pick(g.friends).sort(byName), incoming: pick(g.incoming), outgoing: pick(g.outgoing) };
}

async function target(me: PublicUser, handle: unknown): Promise<PublicUser> {
  const other = await getUserByHandle(String(handle ?? ""));
  if (!other) throw new HttpError(404, `No one goes by @${String(handle ?? "").replace(/^@/, "")}.`);
  if (other.id === me.id) throw badInput("That's you.");
  return other;
}

async function link(a: string, b: string) {
  await edit(a, (g) => ({
    friends: withId(g.friends, b),
    incoming: without(g.incoming, b),
    outgoing: without(g.outgoing, b),
  }));
  await edit(b, (g) => ({
    friends: withId(g.friends, a),
    incoming: without(g.incoming, a),
    outgoing: without(g.outgoing, a),
  }));
}

async function unlink(a: string, b: string) {
  const strip = (id: string) => (g: Graph) => ({
    friends: without(g.friends, id),
    incoming: without(g.incoming, id),
    outgoing: without(g.outgoing, id),
  });
  await edit(a, strip(b));
  await edit(b, strip(a));
}

/** Sends a request, or accepts theirs if they already asked you. */
export async function addFriend(me: PublicUser, handle: unknown): Promise<"requested" | "friends"> {
  const other = await target(me, handle);
  const mine = await graph(me.id);
  if (mine.friends.includes(other.id)) return "friends";
  if (mine.incoming.includes(other.id)) {
    await link(me.id, other.id);
    return "friends";
  }
  await edit(me.id, (g) => ({ ...g, outgoing: withId(g.outgoing, other.id) }));
  await edit(other.id, (g) => ({ ...g, incoming: withId(g.incoming, me.id) }));
  return "requested";
}

export async function acceptFriend(me: PublicUser, handle: unknown) {
  const other = await target(me, handle);
  if (!(await graph(me.id)).incoming.includes(other.id)) {
    throw new HttpError(404, `@${other.handle} hasn't sent you a request.`);
  }
  await link(me.id, other.id);
}

/** Unfriends, declines their request, or cancels yours. */
export async function removeFriend(me: PublicUser, handle: unknown) {
  const other = await target(me, handle);
  await unlink(me.id, other.id);
}
