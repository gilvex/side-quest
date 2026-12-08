"use client";

import Link from "next/link";
import { Fragment, useState } from "react";
import { Check, Send, UserPlus, X } from "lucide-react";
import { api } from "@/lib/client";
import type { FriendsView, PublicUser, QuestWithPeople } from "@/lib/types";
import Avatar from "./Avatar";

interface Props {
  friends: FriendsView;
  onChange: (f: FriendsView) => void;
  /** The friend whose quests the map is showing. */
  activeId: string | null;
  onPick: (u: PublicUser) => void;
  questsWith: (id: string) => QuestWithPeople[];
  renderQuest: (q: QuestWithPeople, i: number) => React.ReactNode;
}

interface PersonProps {
  user: PublicUser;
  children: React.ReactNode;
  sub?: string;
  active?: boolean;
  onPick?: () => void;
}

function Person({ user, children, sub, active, onPick }: PersonProps) {
  const who = (
    <>
      <Avatar user={user} size={34} />
      <span className="row__body">
        <strong>{user.name}</strong>
        <span className="row__sub">{sub ?? `@${user.handle}`}</span>
      </span>
    </>
  );
  return (
    <li
      className={`row${onPick ? " row--pick" : ""}${active ? " row--on" : ""}`}
    >
      {onPick ? (
        <button
          type="button"
          className="row__main"
          onClick={onPick}
          aria-expanded={active}
        >
          {who}
        </button>
      ) : (
        who
      )}
      <span className="row__actions">{children}</span>
    </li>
  );
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export default function FriendsPanel({
  friends,
  onChange,
  activeId,
  onPick,
  questsWith,
  renderQuest,
}: Props) {
  const [handle, setHandle] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function act(action: "add" | "accept" | "remove", h: string) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await api<FriendsView & { result: string }>("/api/friends", {
        method: "POST",
        body: { action, handle: h },
      });
      onChange({
        friends: res.friends,
        incoming: res.incoming,
        outgoing: res.outgoing,
      });
      if (action === "add") {
        setHandle("");
        setMsg({
          ok: true,
          text:
            res.result === "friends"
              ? `You and @${h.replace(/^@/, "")} are now friends.`
              : `Request sent to @${h.replace(/^@/, "")}.`,
        });
      }
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  function add(e: React.FormEvent) {
    e.preventDefault();
    if (handle.trim()) act("add", handle.trim());
  }

  function remove(u: PublicUser) {
    if (confirm(`Remove ${u.name} (@${u.handle}) from your friends?`))
      act("remove", u.handle);
  }

  return (
    <div className="panel-body">
      <form className="add-friend" onSubmit={add}>
        <label className="label" htmlFor="add-handle">
          Add a friend
        </label>
        <div className="add-friend__row">
          <div className="handle-input">
            <span aria-hidden>@</span>
            <input
              id="add-handle"
              value={handle}
              onChange={(e) => setHandle(e.target.value.replace(/\s/g, ""))}
              placeholder="their handle"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={21}
            />
          </div>
          <button
            className="btn btn--primary"
            disabled={busy || !handle.trim()}
          >
            <UserPlus size={16} aria-hidden /> Add
          </button>
        </div>
        {msg && (
          <p className={msg.ok ? "note note--ok" : "send__error"}>{msg.text}</p>
        )}
      </form>

      {friends.incoming.length > 0 && (
        <section>
          <h2 className="section-title">Requests</h2>
          <ul className="rows">
            {friends.incoming.map((u) => (
              <Person key={u.id} user={u}>
                <button
                  className="icon-btn icon-btn--ok"
                  disabled={busy}
                  onClick={() => act("accept", u.handle)}
                  aria-label={`Accept @${u.handle}`}
                  title="Accept"
                >
                  <Check size={17} />
                </button>
                <button
                  className="icon-btn"
                  disabled={busy}
                  onClick={() => act("remove", u.handle)}
                  aria-label={`Decline @${u.handle}`}
                  title="Decline"
                >
                  <X size={17} />
                </button>
              </Person>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2 className="section-title">Friends</h2>
        {friends.friends.length ? (
          <ul className="rows">
            {friends.friends.map((u) => {
              const shared = questsWith(u.id);
              const active = u.id === activeId;
              return (
                <Fragment key={u.id}>
                  <Person
                    user={u}
                    sub={`@${u.handle} · ${plural(shared.length, "quest")}`}
                    active={active}
                    onPick={() => onPick(u)}
                  >
                    <Link
                      className="icon-btn"
                      href={`/new?to=${u.handle}`}
                      transitionTypes={["nav-forward"]}
                      aria-label={`Send a quest to @${u.handle}`}
                      title="Send a quest"
                    >
                      <Send size={16} />
                    </Link>
                    <button
                      className="icon-btn"
                      disabled={busy}
                      onClick={() => remove(u)}
                      aria-label={`Remove @${u.handle}`}
                      title="Remove"
                    >
                      <X size={17} />
                    </button>
                  </Person>
                  {active && (
                    <li
                      className="friend-quests"
                      aria-label={`Quests with ${u.name}`}
                    >
                      {shared.length ? (
                        <ul className="rows">{shared.map(renderQuest)}</ul>
                      ) : (
                        <p className="muted">
                          No quests with {u.name} yet.{" "}
                          <Link
                            className="link"
                            href={`/new?to=${u.handle}`}
                            transitionTypes={["nav-forward"]}
                          >
                            Send one
                          </Link>
                        </p>
                      )}
                    </li>
                  )}
                </Fragment>
              );
            })}
          </ul>
        ) : (
          <p className="muted">
            No friends yet. Add someone by their handle; once they accept, you
            can send each other quests.
          </p>
        )}
      </section>

      {friends.outgoing.length > 0 && (
        <section>
          <h2 className="section-title">Waiting on</h2>
          <ul className="rows">
            {friends.outgoing.map((u) => (
              <Person key={u.id} user={u}>
                <button
                  className="link"
                  disabled={busy}
                  onClick={() => act("remove", u.handle)}
                >
                  Cancel
                </button>
              </Person>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
