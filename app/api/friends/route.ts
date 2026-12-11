import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { acceptFriend, addFriend, friendsView, removeFriend } from "@/lib/friends";
import { track } from "@/lib/events";
import { rateLimit } from "@/lib/ratelimit";
import { badInput } from "@/lib/validate";
import { readJson, route } from "../_util";

export const GET = () =>
  route(async () => {
    const me = await requireUser();
    return NextResponse.json(await friendsView(me.id));
  });

/** { handle, action: "add" | "accept" | "remove" } — remove also declines or cancels a request. */
export const POST = (req: Request) =>
  route(async () => {
    const me = await requireUser();
    const { handle, action } = await readJson(req);
    let result: string = action as string;
    if (action === "add") {
      await rateLimit("friend", me.id, 40, 3600);
      result = await addFriend(me, handle);
    }
    else if (action === "accept") await acceptFriend(me, handle);
    else if (action === "remove") await removeFriend(me, handle);
    else throw badInput("Unknown action.");
    const other = String(handle ?? "").trim().replace(/^@/, "").toLowerCase().slice(0, 40);
    // "add" that finds a waiting request from them makes you friends straight away.
    const kind = action === "remove" ? "friend_remove" : action === "accept" || result === "friends" ? "friend_accept" : "friend_request";
    track(me.id, kind, { handle: other });
    return NextResponse.json({ result, ...(await friendsView(me.id)) });
  });
