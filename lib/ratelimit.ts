import "server-only";
import { kv } from "./store";
import { HttpError } from "./validate";

/** The caller's address as Vercel's proxy reports it. */
export function clientIp(req: Request): string {
  return (req.headers.get("x-forwarded-for")?.split(",")[0] || req.headers.get("x-real-ip") || "local").trim();
}

/**
 * Allows `max` hits per `windowSec` for one key (an address, a handle, a user), then answers 429 until
 * the window ends. Keeps bots from filling the database or guessing passwords.
 */
export async function rateLimit(bucket: string, id: string, max: number, windowSec: number) {
  const n = await kv.incr(`rl:${bucket}:${id.toLowerCase()}`, windowSec);
  if (n > max) {
    const mins = Math.ceil(windowSec / 60);
    throw new HttpError(429, `Too many tries. Wait ${mins} minute${mins === 1 ? "" : "s"} and try again.`);
  }
}
