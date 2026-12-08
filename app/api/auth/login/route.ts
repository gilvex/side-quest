import { NextResponse } from "next/server";
import { startSession } from "@/lib/auth";
import { verifyLogin } from "@/lib/users";
import { readJson, route } from "../../_util";

export const POST = (req: Request) =>
  route(async () => {
    const user = await verifyLogin(await readJson(req));
    const res = NextResponse.json(user);
    await startSession(res, user.id);
    return res;
  });
