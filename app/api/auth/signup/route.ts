import { NextResponse } from "next/server";
import { startSession } from "@/lib/auth";
import { createUser } from "@/lib/users";
import { readJson, route } from "../../_util";

export const POST = (req: Request) =>
  route(async () => {
    const user = await createUser(await readJson(req));
    const res = NextResponse.json(user, { status: 201 });
    await startSession(res, user.id);
    return res;
  });
