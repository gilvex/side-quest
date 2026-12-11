import { NextResponse } from "next/server";
import { currentUser, endSession } from "@/lib/auth";
import { track } from "@/lib/events";
import { route } from "../../_util";

export const POST = () =>
  route(async () => {
    const me = await currentUser();
    const res = new NextResponse(null, { status: 204 });
    await endSession(res);
    if (me) track(me.id, "logout");
    return res;
  });
