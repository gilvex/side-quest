import type { PublicUser } from "@/lib/types";

/** Square avatar; falls back to the first letter of the name. */
export default function Avatar({ user, size = 36 }: { user: Pick<PublicUser, "name" | "avatar">; size?: number }) {
  const style = { width: size, height: size, fontSize: Math.round(size * 0.48) };
  return user.avatar ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="avatar" src={user.avatar} alt="" style={style} />
  ) : (
    <span className="avatar avatar--empty" style={style} aria-hidden>
      {user.name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}
