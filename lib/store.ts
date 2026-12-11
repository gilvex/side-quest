import "server-only";
import { promises as fs } from "fs";
import path from "path";

/**
 * Minimal key-value store.
 * - With UPSTASH_REDIS_REST_URL/TOKEN (or Vercel KV's KV_REST_API_URL/TOKEN) set, uses Redis over REST.
 * - Otherwise writes a JSON file in .data/ — fine for local dev, not for serverless hosting.
 */
export interface KV {
  get<T>(key: string): Promise<T | null>;
  /** Several keys in one round trip (one Redis command), in order. */
  getMany<T>(keys: string[]): Promise<(T | null)[]>;
  set(key: string, value: unknown, opts?: { ttlSeconds?: number }): Promise<void>;
  /** Sets only if the key doesn't exist. Returns true if it was set. */
  setIfAbsent(key: string, value: unknown, opts?: { ttlSeconds?: number }): Promise<boolean>;
  del(key: string): Promise<void>;
  /** Adds one and returns the new count; a new key expires after `ttlSeconds`. */
  incr(key: string, ttlSeconds: number): Promise<number>;
  /** Read-modify-write. Returning null deletes the key. Atomic in the file store; best-effort in Redis. */
  update<T>(key: string, fn: (current: T | null) => T | null): Promise<T | null>;
  /** Adds values to the end of a list (one command); a new list expires after `ttlSeconds`. */
  append(key: string, values: unknown[], ttlSeconds: number): Promise<void>;
}

function redisStore(url: string, token: string): KV {
  async function cmd(args: (string | number)[]): Promise<unknown> {
    const res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(args),
      cache: "no-store",
    });
    const body = (await res.json()) as { result?: unknown; error?: string };
    if (!res.ok || body.error) throw new Error(`Redis ${args[0]} failed: ${body.error ?? res.status}`);
    return body.result;
  }
  const store: KV = {
    async get<T>(key: string) {
      const raw = await cmd(["GET", key]);
      return typeof raw === "string" ? (JSON.parse(raw) as T) : null;
    },
    async getMany<T>(keys: string[]) {
      if (!keys.length) return [];
      const raw = (await cmd(["MGET", ...keys])) as (string | null)[];
      return raw.map((r) => (typeof r === "string" ? (JSON.parse(r) as T) : null));
    },
    async set(key, value, opts) {
      const args: (string | number)[] = ["SET", key, JSON.stringify(value)];
      if (opts?.ttlSeconds) args.push("EX", opts.ttlSeconds);
      await cmd(args);
    },
    async setIfAbsent(key, value, opts) {
      const args: (string | number)[] = ["SET", key, JSON.stringify(value), "NX"];
      if (opts?.ttlSeconds) args.push("EX", opts.ttlSeconds);
      return (await cmd(args)) === "OK";
    },
    async del(key) {
      await cmd(["DEL", key]);
    },
    async incr(key, ttlSeconds) {
      const n = Number(await cmd(["INCR", key]));
      if (n === 1) await cmd(["EXPIRE", key, ttlSeconds]);
      return n;
    },
    async append(key, values, ttlSeconds) {
      if (!values.length) return;
      const n = Number(await cmd(["RPUSH", key, ...values.map((v) => JSON.stringify(v))]));
      if (n === values.length) await cmd(["EXPIRE", key, ttlSeconds]);
    },
    async update<T>(key: string, fn: (current: T | null) => T | null) {
      const next = fn(await store.get<T>(key));
      if (next === null) await store.del(key);
      else await store.set(key, next);
      return next;
    },
  };
  return store;
}

interface Entry {
  v: unknown;
  exp?: number;
}

function fileStore(): KV {
  const file = path.join(process.cwd(), ".data", "db.json");
  let queue: Promise<unknown> = Promise.resolve();

  // Serialize access so concurrent requests don't clobber each other's writes.
  function locked<T>(fn: () => Promise<T>): Promise<T> {
    const run = queue.then(fn, fn);
    queue = run.catch(() => undefined);
    return run;
  }
  async function load(): Promise<Record<string, Entry>> {
    try {
      return JSON.parse(await fs.readFile(file, "utf8"));
    } catch {
      return {};
    }
  }
  async function save(db: Record<string, Entry>) {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, JSON.stringify(db));
  }
  function read<T>(db: Record<string, Entry>, key: string): T | null {
    const e = db[key];
    if (!e) return null;
    if (e.exp && e.exp < Date.now()) {
      delete db[key];
      return null;
    }
    return e.v as T;
  }

  return {
    get: <T,>(key: string) => locked(async () => read<T>(await load(), key)),
    getMany: <T,>(keys: string[]) =>
      locked(async () => {
        const db = await load();
        return keys.map((k) => read<T>(db, k));
      }),
    set: (key, value, opts) =>
      locked(async () => {
        const db = await load();
        db[key] = { v: value, exp: opts?.ttlSeconds ? Date.now() + opts.ttlSeconds * 1000 : undefined };
        await save(db);
      }),
    setIfAbsent: (key, value, opts) =>
      locked(async () => {
        const db = await load();
        if (read(db, key) !== null) return false;
        db[key] = { v: value, exp: opts?.ttlSeconds ? Date.now() + opts.ttlSeconds * 1000 : undefined };
        await save(db);
        return true;
      }),
    del: (key) =>
      locked(async () => {
        const db = await load();
        delete db[key];
        await save(db);
      }),
    append: (key, values, ttlSeconds) =>
      locked(async () => {
        const db = await load();
        const list = read<unknown[]>(db, key);
        if (list) db[key].v = [...list, ...values];
        else db[key] = { v: [...values], exp: Date.now() + ttlSeconds * 1000 };
        await save(db);
      }),
    incr: (key, ttlSeconds) =>
      locked(async () => {
        const db = await load();
        const cur = read<number>(db, key);
        const n = (cur ?? 0) + 1;
        db[key] = { v: n, exp: cur == null ? Date.now() + ttlSeconds * 1000 : db[key].exp };
        await save(db);
        return n;
      }),
    update: <T,>(key: string, fn: (current: T | null) => T | null) =>
      locked(async () => {
        const db = await load();
        const next = fn(read<T>(db, key));
        if (next === null) delete db[key];
        else db[key] = { v: next };
        await save(db);
        return next;
      }),
  };
}

const redisUrl = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;

export const kv: KV = redisUrl && redisToken ? redisStore(redisUrl, redisToken) : fileStore();
