import { NextResponse } from "next/server";
import { processReminders } from "@/lib/reminders";

/**
 * Sends due timed-quest reminders. Vercel Cron calls this once a day (see vercel.json; open apps also nudge the queue) with
 * "Authorization: Bearer $CRON_SECRET". Without CRON_SECRET it only answers in development.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const allowed = secret
    ? req.headers.get("authorization") === `Bearer ${secret}`
    : process.env.NODE_ENV === "development";
  if (!allowed) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  return NextResponse.json(await processReminders());
}
