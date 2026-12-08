"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { ArrowLeft, Check, Clock, Navigation } from "lucide-react";
import { api } from "@/lib/client";
import type { Quest, QuestWithPeople } from "@/lib/types";
import { countdown, formatWindow, isExpired, phase } from "@/lib/timing";
import { useNow } from "@/lib/useNow";
import Notifier from "./Notifier";
import QuestCard from "./QuestCard";
import { Hearts } from "./icons";

const QuestMap = dynamic(() => import("./QuestMap"), {
  ssr: false,
  loading: () => <div className="questmap__loading">Loading your map…</div>,
});

export default function QuestView({ initial, viewerId }: { initial: QuestWithPeople; viewerId: string }) {
  const [quest, setQuest] = useState(initial);
  const [celebrate, setCelebrate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const isRecipient = initial.toId === viewerId;
  const now = useNow();

  // Let the sender know the quest was opened.
  useEffect(() => {
    if (isRecipient && initial.status === "sent") {
      api<Quest>(`/api/quests/${initial.id}`, { method: "POST", body: { action: "open" } })
        .then((q) => setQuest((cur) => ({ ...cur, ...q })))
        .catch(() => {});
    }
  }, [isRecipient, initial.id, initial.status]);

  async function complete() {
    setBusy(true);
    setError("");
    try {
      const q = await api<Quest>(`/api/quests/${quest.id}`, { method: "POST", body: { action: "complete" } });
      setQuest((cur) => ({ ...cur, ...q }));
      setCelebrate(true);
    } catch (err) {
      setError((err as { status?: number }).status === 409 ? (err as Error).message : "Couldn't save that. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const done = quest.status === "completed";
  const timed = quest.startsAt != null && quest.endsAt != null;
  const expired = now != null && isExpired(quest, now);
  const p = timed && now != null && !done ? phase(quest, now) : null;
  const directions = `https://www.google.com/maps/dir/?api=1&destination=${quest.lat},${quest.lng}`;
  const senderStatus = done
    ? `${quest.to.name} completed it`
    : quest.status === "opened"
      ? `${quest.to.name} has seen it`
      : `Waiting for ${quest.to.name}`;

  return (
    <main className="game">
      <QuestMap
        pins={[{ id: quest.id, lat: quest.lat, lng: quest.lng, type: quest.type, done: done || expired }]}
        selectedId={quest.id}
        intro
        card={
          <QuestCard
            title={quest.title}
            details={quest.details}
            reward={quest.reward}
            from={quest.from}
            startsAt={quest.startsAt}
            endsAt={quest.endsAt}
            status={quest.status}
          />
        }
      />

      <header className="hud">
        <Link
          href={`/?tab=${isRecipient ? "inbox" : "sent"}&q=${quest.id}`}
          className="hud__back"
          aria-label="Back to your quests"
          transitionTypes={["nav-back"]}
        >
          <ArrowLeft size={18} />
        </Link>
        <div>
          <p className="kicker">
            {done ? "Quest complete" : expired ? "Time's up" : isRecipient ? "New quest" : "Sent quest"}
          </p>
          <p className="hud__from">
            {isRecipient ? (
              <>
                from <strong>{quest.from.name}</strong>
              </>
            ) : (
              <>
                to <strong>{quest.to.name}</strong>
              </>
            )}
          </p>
          {!isRecipient && <p className="hud__place">{senderStatus}</p>}
          {quest.place && <p className="hud__place">{quest.place}</p>}
          {timed && now != null && (
            <p className="hud__time">
              <Clock size={13} aria-hidden />
              {formatWindow({ startsAt: quest.startsAt!, endsAt: quest.endsAt! }, now)}
              {p && <span className={`timer timer--${p}`}>{countdown(quest, now)}</span>}
            </p>
          )}
        </div>
      </header>

      <div className="game__bar">
        {error && <p className="send__error">{error}</p>}
        <a className="btn btn--ghost" href={directions} target="_blank" rel="noreferrer">
          <Navigation size={16} aria-hidden /> Directions
        </a>
        {isRecipient && (
          <button className="btn btn--primary" onClick={complete} disabled={busy || done || expired}>
            {done ? (
              <>
                <Check size={16} aria-hidden /> Completed
              </>
            ) : expired ? (
              "Time's up"
            ) : busy ? (
              "Saving…"
            ) : (
              "Complete quest"
            )}
          </button>
        )}
      </div>

      <Notifier userId={viewerId} />

      {celebrate && (
        <div className="passed" onClick={() => setCelebrate(false)} role="status">
          <div className="passed__inner">
            <p className="passed__title">Quest complete</p>
            <p className="passed__reward">
              + <Hearts count={quest.reward} size={26} />
            </p>
            <p className="passed__sub">{quest.from.name} will appreciate this</p>
          </div>
        </div>
      )}
    </main>
  );
}
