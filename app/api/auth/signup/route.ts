import { NextResponse } from "next/server";
import { startSession } from "@/lib/auth";
import { track } from "@/lib/events";
import { rateLimit, clientIp } from "@/lib/ratelimit";
import { createUser } from "@/lib/users";
import { readJson, route } from "../../_util";

export const POST = (req: Request) =>
  route(async () => {
    await rateLimit("signup", clientIp(req), 5, 3600);
    const user = await createUser(await readJson(req));
    const res = NextResponse.json(user, { status: 201 });
    await startSession(res, user.id);
    track(user.id, "signup");
    return res;
  });
