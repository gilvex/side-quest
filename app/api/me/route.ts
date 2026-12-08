import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { updateProfile } from "@/lib/users";
import { readJson, route } from "../_util";

export const GET = () => route(async () => NextResponse.json(await requireUser()));

export const PATCH = (req: Request) =>
  route(async () => {
    const me = await requireUser();
    return NextResponse.json(await updateProfile(me.id, await readJson(req)));
  });
