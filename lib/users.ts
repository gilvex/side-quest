import "server-only";
import { randomBytes, scrypt as scryptCb, timingSafeEqual, createHash, type BinaryLike } from "crypto";
import { kv } from "./store";
import type { PublicUser } from "./types";
import * as v from "./validate";

const scrypt = (pw: BinaryLike, salt: BinaryLike, len: number) =>
  new Promise<Buffer>((resolve, reject) =>
    scryptCb(pw, salt, len, { N: 16384, r: 8, p: 1 }, (err, key) => (err ? reject(err) : resolve(key))),
  );

interface User extends PublicUser {
  passHash: string; // scrypt$<salt b64>$<key b64>
  createdAt: number;
}

interface Session {
  userId: string;
  expiresAt: number;
}

export const SESSION_COOKIE = "sq_session";
export const SESSION_DAYS = 30;
const MAX_FAILED_LOGINS = 10;

const userKey = (id: string) => `user:${id}`;
const handleKey = (h: string) => `handle:${h}`;
const sessionKey = (tokenHash: string) => `session:${tokenHash}`;
const failKey = (h: string) => `login-fail:${h}`;

const newId = (bytes = 12) => randomBytes(bytes).toString("base64url");
const sha256 = (s: string) => createHash("sha256").update(s).digest("base64url");

export function toPublic(u: User | PublicUser): PublicUser {
  return { id: u.id, handle: u.handle, name: u.name, avatar: u.avatar };
}

async function hashPassword(pw: string) {
  const salt = randomBytes(16);
  const key = await scrypt(pw, salt, 64);
  return `scrypt$${salt.toString("base64")}$${key.toString("base64")}`;
}

async function checkPassword(pw: string, stored: string) {
  const [, saltB64, keyB64] = stored.split("$");
  const expected = Buffer.from(keyB64, "base64");
  const actual = await scrypt(pw, Buffer.from(saltB64, "base64"), expected.length);
  return timingSafeEqual(actual, expected);
}

// ---------- accounts ----------

export async function createUser(input: Record<string, unknown>): Promise<PublicUser> {
  const handle = v.handle(input.handle);
  const name = v.text(input.name, "Name", 40);
  const pw = v.password(input.password);

  const user: User = {
    id: newId(),
    handle,
    name,
    passHash: await hashPassword(pw),
    createdAt: Date.now(),
  };
  if (!(await kv.setIfAbsent(handleKey(handle), user.id))) {
    throw new v.HttpError(409, `@${handle} is taken. Try another handle.`);
  }
  await kv.set(userKey(user.id), user);
  return toPublic(user);
}

export async function verifyLogin(input: Record<string, unknown>): Promise<PublicUser> {
  const handle = v.normalizeHandle(input.handle);
  const pw = typeof input.password === "string" ? input.password : "";
  const wrong = new v.HttpError(401, "Wrong handle or password.");
  if (!v.HANDLE_RE.test(handle) || !pw) throw wrong;

  const fails = (await kv.get<number>(failKey(handle))) ?? 0;
  if (fails >= MAX_FAILED_LOGINS) {
    throw new v.HttpError(429, "Too many attempts. Wait 15 minutes and try again.");
  }

  const user = await getUserByHandle(handle, true);
  if (!user || !(await checkPassword(pw, user.passHash))) {
    await kv.set(failKey(handle), fails + 1, { ttlSeconds: 15 * 60 });
    throw wrong;
  }
  if (fails) await kv.del(failKey(handle));
  return toPublic(user);
}

export async function getUser(id: string): Promise<PublicUser | null> {
  const u = await kv.get<User>(userKey(id));
  return u ? toPublic(u) : null;
}

export async function getUsers(ids: string[]): Promise<Map<string, PublicUser>> {
  const unique = [...new Set(ids)];
  const users = await kv.getMany<User>(unique.map(userKey));
  return new Map(users.filter((u): u is User => !!u).map((u) => [u.id, toPublic(u)]));
}

export async function getUserByHandle(handle: string): Promise<PublicUser | null>;
export async function getUserByHandle(handle: string, withSecret: true): Promise<User | null>;
export async function getUserByHandle(handle: string, withSecret = false) {
  const h = v.normalizeHandle(handle);
  if (!v.HANDLE_RE.test(h)) return null;
  const id = await kv.get<string>(handleKey(h));
  if (!id) return null;
  const u = await kv.get<User>(userKey(id));
  return u ? (withSecret ? u : toPublic(u)) : null;
}

export async function updateProfile(id: string, input: Record<string, unknown>): Promise<PublicUser> {
  const patch: Partial<User> = {};
  if ("name" in input) patch.name = v.text(input.name, "Name", 40);
  if ("avatar" in input) patch.avatar = v.avatar(input.avatar);
  const u = await kv.update<User>(userKey(id), (cur) => (cur ? { ...cur, ...patch } : null));
  if (!u) throw new v.HttpError(404, "Account not found.");
  const pub = toPublic(u);
  // Keep this instance's cached sessions for the account in step with the new name or avatar.
  for (const e of sessionCache.values()) if (e.user.id === id) e.user = pub;
  return pub;
}

// ---------- sessions ----------

/** Returns the raw token for the cookie; only its hash is stored. */
export async function createSession(userId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  const ttl = SESSION_DAYS * 24 * 3600;
  const session: Session = { userId, expiresAt: Date.now() + ttl * 1000 };
  await kv.set(sessionKey(sha256(token)), session, { ttlSeconds: ttl });
  return token;
}

/** Recently checked sessions, per server instance: an open app polls every 30s, so most checks are repeats. */
const SESSION_CACHE_MS = 60_000;
const sessionCache = new Map<string, { user: PublicUser; until: number }>();

export async function userForSession(token: string | undefined): Promise<PublicUser | null> {
  if (!token) return null;
  const hash = sha256(token);
  const now = Date.now();
  const hit = sessionCache.get(hash);
  if (hit && hit.until > now) return hit.user;
  const s = await kv.get<Session>(sessionKey(hash));
  if (!s || s.expiresAt < now) return null;
  const user = await getUser(s.userId);
  if (user) {
    if (sessionCache.size > 5_000) sessionCache.clear();
    sessionCache.set(hash, { user, until: Math.min(now + SESSION_CACHE_MS, s.expiresAt) });
  }
  return user;
}

export async function deleteSession(token: string | undefined) {
  if (!token) return;
  sessionCache.delete(sha256(token));
  await kv.del(sessionKey(sha256(token)));
}
