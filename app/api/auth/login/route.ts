import { NextResponse } from "next/server";
import { startSession } from "@/lib/auth";
import { track } from "@/lib/events";
import { rateLimit, clientIp } from "@/lib/ratelimit";
import { verifyLogin } from "@/lib/users";
import { readJson, route } from "../../_util";

export const POST = (req: Request) =>
  route(async () => {
    const input = await readJson(req);
    await rateLimit("login-ip", clientIp(req), 30, 900);
    await rateLimit("login", String(input.handle ?? "").slice(0, 40), 10, 900);
    const user = await verifyLogin(input);
    const res = NextResponse.json(user);
    await startSession(res, user.id);
    track(user.id, "login");
    return res;
  });
