import { after, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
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
    const quest = await advanceQuest(me.id, id, action);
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
    await removeQuest(me.id, (await params).id);
    return new NextResponse(null, { status: 204 });
  });
