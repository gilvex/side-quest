"use client";

import { Clock } from "lucide-react";
import type { PublicUser, QuestStatus, Reward } from "@/lib/types";
import { countdown, formatWindow, phase } from "@/lib/timing";
import { useNow } from "@/lib/useNow";
import Avatar from "./Avatar";
import { Hearts } from "./icons";

interface Props {
  title: string;
  details: string;
  reward: Reward;
  from: Pick<PublicUser, "name" | "avatar">;
  /** Time window of a time-limited quest. */
  startsAt?: number;
  endsAt?: number;
  status?: QuestStatus;
  /** Extra content under the details, e.g. actions. */
  children?: React.ReactNode;
}

export default function QuestCard({ title, details, reward, from, startsAt, endsAt, status, children }: Props) {
  const now = useNow();
  const timed = startsAt != null && endsAt != null;
  const p = timed && now ? phase({ startsAt, endsAt }, now) : null;
  const done = status === "completed";

  return (
    <div className="card">
      <div className="card__head">
        <Avatar user={from} size={36} />
        <h2 className="card__title">{title || "Quest title"}</h2>
      </div>
      <p className="card__reward">
        <span className="card__plus">+</span>
        <Hearts count={reward} />
        <span>{from.name ? `${from.name} will appreciate this` : "will appreciate this"}</span>
      </p>
      {timed && now && (
        <p className="card__time">
          <Clock size={14} aria-hidden />
          <span>{formatWindow({ startsAt, endsAt }, now)}</span>
          {!done && p && <span className={`timer timer--${p}`}>{countdown({ startsAt, endsAt }, now)}</span>}
        </p>
      )}
      {details && <p className="card__details">{details}</p>}
      {children}
    </div>
  );
}
