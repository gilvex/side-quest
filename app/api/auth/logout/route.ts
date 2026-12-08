import { NextResponse } from "next/server";
import { endSession } from "@/lib/auth";
import { route } from "../../_util";

export const POST = () =>
  route(async () => {
    const res = new NextResponse(null, { status: 204 });
    await endSession(res);
    return res;
  });
