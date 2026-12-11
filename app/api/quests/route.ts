import { after, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { track } from "@/lib/events";
import { createQuest, questLists } from "@/lib/quests";
import { rateLimit } from "@/lib/ratelimit";
import { pushAlert, scheduleReminders, tickReminders } from "@/lib/reminders";
import { readJson, route } from "../_util";

export const GET = () =>
  route(async () => {
    const me = await requireUser();
    // Open apps poll this, so it doubles as a reminder tick between cron runs.
    after(() => tickReminders().catch((err) => console.error("reminders:", err)));
    return NextResponse.json(await questLists(me.id));
  });

export const POST = (req: Request) =>
  route(async () => {
    const me = await requireUser();
    await rateLimit("quest", me.id, 60, 3600);
    const quest = await createQuest(me, await readJson(req));
    // Queue reminders before answering so they survive; a failure here must not lose the quest.
    await scheduleReminders(quest).catch((err) => console.error("schedule reminders:", err));
    track(me.id, "quest_sent", { quest: quest.id, to: quest.toId, type: quest.type, reward: quest.reward, timed: !!quest.startsAt });
    after(() => pushAlert(quest, quest.toId, "new").catch((err) => console.error("push:", err)));
    return NextResponse.json(quest, { status: 201 });
  });
