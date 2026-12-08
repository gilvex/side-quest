import "server-only";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { cache } from "react";
import { HttpError } from "./validate";
import { SESSION_COOKIE, SESSION_DAYS, createSession, deleteSession, userForSession } from "./users";
import type { PublicUser } from "./types";

/** The signed-in user for this request, or null. Cached per request. */
export const currentUser = cache(async (): Promise<PublicUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return userForSession(token);
});

export async function requireUser(): Promise<PublicUser> {
  const user = await currentUser();
  if (!user) throw new HttpError(401, "Log in to continue.");
  return user;
}

export async function startSession(res: NextResponse, userId: string) {
  res.cookies.set(SESSION_COOKIE, await createSession(userId), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 3600,
  });
}

export async function endSession(res: NextResponse) {
  await deleteSession((await cookies()).get(SESSION_COOKIE)?.value);
  res.cookies.delete(SESSION_COOKIE);
}

/** Only allow redirects to paths on this site. */
export function safeNext(next: unknown): string {
  return typeof next === "string" && /^\/(?![\\/])/.test(next) ? next : "/";
}
