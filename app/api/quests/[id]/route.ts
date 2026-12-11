import { after, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { track } from "@/lib/events";
import { advanceQuest, questFor, removeQuest } from "@/lib/quests";
import { pushAlert } from "@/lib/reminders";
import { HttpError, badInput } from "@/lib/validate";
import { readJson, route } from "../../_util";

type Ctx = { params: Promise<{ id: string }> };

export const GET = (_req: Request, { params }: Ctx) =>
  route(async () => {
    const me = await requireUser();
    const quest = await questFor(me.id, (await params).id);
    if (!quest) throw new HttpError(404, "Quest not found.");
    return NextResponse.json(quest);
  });

/** The recipient marks a quest opened or completed. */
export const POST = (req: Request, { params }: Ctx) =>
  route(async () => {
    const me = await requireUser();
    const { action } = await readJson(req);
    if (action !== "open" && action !== "complete") throw badInput("Unknown action.");
    const id = (await params).id;
    const { quest, changed } = await advanceQuest(me.id, id, action);
    // Both actions can repeat (each look at a quest "opens" it again); log only the call that changed it.
    if (changed) {
      track(me.id, action === "open" ? "quest_opened" : "quest_completed", { quest: id, from: quest.fromId, type: quest.type });
    }
    if (action === "complete") {
      after(async () => {
        const q = await questFor(quest.fromId, id);
        if (q) await pushAlert(q, q.fromId, "done").catch((err) => console.error("push:", err));
      });
    }
    return NextResponse.json(quest);
  });

export const DELETE = (_req: Request, { params }: Ctx) =>
  route(async () => {
    const me = await requireUser();
    const id = (await params).id;
    await removeQuest(me.id, id);
    track(me.id, "quest_deleted", { quest: id });
    return new NextResponse(null, { status: 204 });
  });
