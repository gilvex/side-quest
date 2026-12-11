import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { track } from "@/lib/events";
import { updateProfile } from "@/lib/users";
import { readJson, route } from "../_util";

export const GET = () => route(async () => NextResponse.json(await requireUser()));

export const PATCH = (req: Request) =>
  route(async () => {
    const me = await requireUser();
    const input = await readJson(req);
    const updated = await updateProfile(me.id, input);
    track(me.id, "profile_update", { name: "name" in input, avatar: "avatar" in input });
    return NextResponse.json(updated);
  });
