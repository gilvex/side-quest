import type { QuestLists } from "./types";

/** Small JSON fetch wrapper that throws the API's error message. */
export async function api<T = unknown>(
  url: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  const res = await fetch(url, {
    method: init.method ?? "GET",
    headers: init.body ? { "Content-Type": "application/json" } : undefined,
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error((data as { error?: string }).error ?? "Couldn't connect. Try again.");
    Object.assign(err, { status: res.status });
    throw err;
  }
  return data as T;
}


let questLists: { at: number; p: Promise<QuestLists> } | null = null;

/**
 * The signed-in user's quests, shared by everything on the page that polls them (the dashboard, the
 * notifier): a call within `maxAgeMs` of the last one, or while it is in flight, reuses its answer.
 */
export function fetchQuestLists(maxAgeMs = 10_000): Promise<QuestLists> {
  const now = Date.now();
  if (questLists && now - questLists.at < maxAgeMs) return questLists.p;
  const p = api<QuestLists>("/api/quests");
  questLists = { at: now, p };
  p.catch(() => {
    if (questLists?.p === p) questLists = null;
  });
  return p;
}

/** True while the page is on screen; background tabs stop polling. */
export const pageVisible = () => typeof document === "undefined" || document.visibilityState === "visible";
