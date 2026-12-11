import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { record, type AppEvent } from "@/lib/events";
import { clientIp, rateLimit } from "@/lib/ratelimit";
import { readJson, route } from "../_util";

const MAX_BATCH = 20;
const MAX_AGE_MS = 15 * 60_000;

/** Quest ids in paths are collapsed, so the log shows which screen, not which quest. */
function cleanPath(p: unknown): string | null {
  if (typeof p !== "string" || p.length > 80 || !/^\/[A-Za-z0-9/_-]*$/.test(p)) return null;
  return p.replace(/^\/q\/[^/]+/, "/q/:id");
}

/** Roughly where the map was (about 10 km), from the view the app already keeps on the device. */
function cleanArea(a: unknown): string | null {
  if (!Array.isArray(a) || a.length !== 2) return null;
  const [lat, lng] = a.map(Number);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return `${lat.toFixed(1)},${lng.toFixed(1)}`;
}

/** App opens and screen views from the browser: { events: [{ k, at, path, standalone?, area? }] }. */
export const POST = (req: Request) =>
  route(async () => {
    const me = await currentUser();
    await rateLimit("events", me?.id ?? clientIp(req), 120, 3600);
    const { events } = await readJson(req);
    const now = Date.now();
    const out: AppEvent[] = [];
    for (const e of Array.isArray(events) ? events.slice(0, MAX_BATCH) : []) {
      if (!e || typeof e !== "object") continue;
      const { k, at, path, standalone, area } = e as Record<string, unknown>;
      if (k !== "app_open" && k !== "page_view") continue;
      const t = typeof at === "number" && at <= now && now - at < MAX_AGE_MS ? Math.round(at) : now;
      const p: AppEvent["p"] = { path: cleanPath(path) };
      if (k === "app_open") Object.assign(p, { standalone: standalone === true, area: cleanArea(area) });
      out.push({ t, u: me?.id ?? null, k, p });
    }
    record(out);
    return new NextResponse(null, { status: 204 });
  });
