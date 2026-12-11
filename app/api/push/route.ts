import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { addSubscription, pushPublicKey, removeSubscription } from "@/lib/push";
import { badInput } from "@/lib/validate";
import { track } from "@/lib/events";
import { readJson, route } from "../_util";

/** The server's public VAPID key, or null when push isn't set up. */
export const GET = () =>
  route(async () => {
    await requireUser();
    return NextResponse.json({ publicKey: pushPublicKey });
  });

/** Register this device for push: { subscription, replaces? }. */
export const POST = (req: Request) =>
  route(async () => {
    const me = await requireUser();
    if (!pushPublicKey) return NextResponse.json({ error: "Push isn't set up on this server." }, { status: 501 });
    const { subscription, replaces } = await readJson(req);
    await addSubscription(me.id, subscription, replaces);
    if (!replaces) track(me.id, "push_on");
    return new NextResponse(null, { status: 204 });
  });

/** Stop pushing to this device: { endpoint }. */
export const DELETE = (req: Request) =>
  route(async () => {
    const me = await requireUser();
    const { endpoint } = await readJson(req);
    if (typeof endpoint !== "string" || !endpoint) throw badInput("Missing endpoint.");
    await removeSubscription(me.id, endpoint);
    track(me.id, "push_off");
    return new NextResponse(null, { status: 204 });
  });
