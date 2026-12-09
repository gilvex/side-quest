"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ArrowRight, Plus, Trash2 } from "lucide-react";
import { api, fetchQuestLists, pageVisible } from "@/lib/client";
import type {
  FriendsView,
  PublicUser,
  QuestLists,
  QuestStatus,
  QuestWithPeople,
} from "@/lib/types";
import { countdown, isExpired, phase } from "@/lib/timing";
import { useNow } from "@/lib/useNow";
import Avatar from "./Avatar";
import Notifier from "./Notifier";
import NotifyButton from "./NotifyButton";
import InstallButton from "./InstallButton";
import FriendsPanel from "./FriendsPanel";
import QuestCard from "./QuestCard";
import Sheet, { type SheetHandle } from "./Sheet";
import { TypeIcon } from "./icons";

const QuestMap = dynamic(() => import("./QuestMap"), {
  ssr: false,
  loading: () => <div className="questmap__loading">Loading your map…</div>,
});

export type Tab = "inbox" | "sent" | "friends";

/** How often an open dashboard refreshes quests, and friends (which change less). */
const QUESTS_POLL_MS = 30_000;
const FRIENDS_POLL_MS = 60_000;

const INBOX_STATUS: Record<QuestStatus, string> = {
  sent: "New",
  opened: "Opened",
  completed: "Completed",
};
const SENT_STATUS: Record<QuestStatus, string> = {
  sent: "Sent",
  opened: "Opened",
  completed: "Completed",
};

interface Props {
  user: PublicUser;
  initialQuests: QuestLists;
  initialFriends: FriendsView;
  initialTab: Tab;
  focusId?: string;
}

export default function Dashboard({
  user,
  initialQuests,
  initialFriends,
  initialTab,
  focusId,
}: Props) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [quests, setQuests] = useState(initialQuests);
  const [friends, setFriends] = useState(initialFriends);
  const [selectedId, setSelectedId] = useState<string | null>(focusId ?? null);
  const [flyKey, setFlyKey] = useState(focusId ? 1 : 0);
  const [fitKey, setFitKey] = useState(0);
  const sheetRef = useRef<SheetHandle>(null);
  const tabsRef = useRef<HTMLElement>(null);
  const [ink, setInk] = useState<{ x: number; w: number } | null>(null);

  const [friendId, setFriendId] = useState<string | null>(null);

  // A picked friend who has since been removed no longer filters anything.
  const friend = friends.friends.find((f) => f.id === friendId) ?? null;

  /** Every quest between you and a friend, whichever way it went, newest first. */
  const questsWith = useCallback(
    (id: string) =>
      [
        ...quests.inbox.filter((q) => q.fromId === id),
        ...quests.sent.filter((q) => q.toId === id),
      ].sort((a, b) => b.createdAt - a.createdAt),
    [quests],
  );

  // What the map shows: the inbox, the sent list, or everything with the picked friend.
  // The friends tab keeps the inbox on screen until a friend is picked.
  const view =
    tab === "friends" && friend
      ? `friend:${friend.id}`
      : tab === "sent"
        ? "sent"
        : "inbox";
  const list = useMemo(
    () =>
      tab === "friends" && friend
        ? questsWith(friend.id)
        : quests[tab === "sent" ? "sent" : "inbox"],
    [tab, friend, quests, questsWith],
  );
  const selected = list.find((q) => q.id === selectedId) ?? null;
  const now = useNow();
  // Completed and timed-out quests both draw faded.
  /** The status shown for a quest: live or ended for a running or timed-out quest, else its delivery status. */
  const badgeFor = useCallback(
    (q: QuestWithPeople) => {
      const incoming = q.toId === user.id;
      const p = now != null && q.status !== "completed" ? phase(q, now) : null;
      if (p === "live") return { cls: "badge--live", text: "Live" };
      if (p === "ended") return { cls: "badge--ended", text: "Ended" };
      return {
        cls: `badge--${q.status}${incoming && q.status === "sent" ? " badge--new" : ""}`,
        text: (incoming ? INBOX_STATUS : SENT_STATUS)[q.status],
      };
    },
    [now, user.id],
  );

  const pins = useMemo(
    () =>
      list.map((q) => ({
        id: q.id,
        lat: q.lat,
        lng: q.lng,
        type: q.type,
        done: q.status === "completed" || (now != null && isExpired(q, now)),
        title: q.title,
        sub: q.toId === user.id ? `from ${q.from.name}` : `to ${q.to.name}`,
        badge: badgeFor(q),
      })),
    [list, now, user.id, badgeFor],
  );

  /** `poll`: a background refresh. It may reuse a fetch the notifier just made, and loads friends at most once a minute. */
  const friendsAt = useRef(0);
  const refresh = useCallback(async (poll = false) => {
    try {
      const wantFriends = !poll || Date.now() - friendsAt.current >= FRIENDS_POLL_MS;
      const [q, f] = await Promise.all([
        fetchQuestLists(poll ? 10_000 : 0),
        wantFriends ? api<FriendsView>("/api/friends") : null,
      ]);
      setQuests(q);
      if (f) {
        friendsAt.current = Date.now();
        setFriends(f);
      }
    } catch {}
  }, []);

  // Refresh while the page is on screen, and right away when it comes back; hidden tabs don't poll.
  useEffect(() => {
    const tick = () => pageVisible() && refresh(true);
    document.addEventListener("visibilitychange", tick);
    const t = setInterval(tick, QUESTS_POLL_MS);
    return () => {
      document.removeEventListener("visibilitychange", tick);
      clearInterval(t);
    };
  }, [refresh]);

  // Keep the URL in step so reloads and back/forward land on the same tab.
  useEffect(() => {
    const url = new URL(location.href);
    url.searchParams.set("tab", tab);
    if (selectedId) url.searchParams.set("q", selectedId);
    else url.searchParams.delete("q");
    history.replaceState(null, "", url);
  }, [tab, selectedId]);

  /** Clear the selection and frame the new set of pins when the map's contents change. */
  function showView(next: string) {
    if (next === view) return;
    setSelectedId(null);
    setFitKey((k) => k + 1);
  }

  function switchTab(t: Tab) {
    if (t === tab) return;
    setFriendId(null);
    showView(t === "sent" ? "sent" : "inbox");
    setTab(t);
  }

  /** On phones, lower a fully open sheet so the map is visible; returns true if it had to move. */
  function revealMap() {
    const sheet = sheetRef.current;
    if (sheet?.isPhone && sheet.snap > 1) {
      sheet.snapTo(1);
      return true;
    }
    return false;
  }

  function select(id: string) {
    // Tapping the quest that's already showing hides it again.
    if (id === selectedId) {
      setSelectedId(null);
      return;
    }
    setSelectedId(id);
    // Fly once a lowered sheet has settled, so the camera accounts for its final height.
    if (revealMap()) setTimeout(() => setFlyKey((k) => k + 1), 320);
    else setFlyKey((k) => k + 1);
  }

  /** Show only the quests shared with this friend; tap them again to go back. The drawer stays where the user put it. */
  function pickFriend(u: PublicUser) {
    const next = u.id === friend?.id ? null : u.id;
    setFriendId(next);
    showView(next ? `friend:${next}` : "inbox");
  }

  // Slide the tab underline to the active tab.
  useLayoutEffect(() => {
    const measure = () => {
      const el = tabsRef.current?.querySelector<HTMLElement>(
        '[aria-selected="true"]',
      );
      if (el) setInk({ x: el.offsetLeft, w: el.offsetWidth });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
    // Counts change tab widths, so re-measure when they change.
  }, [tab, quests.inbox, friends.incoming]);

  async function deleteQuest(q: QuestWithPeople) {
    const mine = q.fromId === user.id;
    if (
      !confirm(
        mine
          ? `Delete "${q.title}" for you and ${q.to.name}?`
          : `Remove "${q.title}" from your inbox?`,
      )
    )
      return;
    setQuests((cur) => ({
      inbox: cur.inbox.filter((x) => x.id !== q.id),
      sent: cur.sent.filter((x) => x.id !== q.id),
    }));
    setSelectedId(null);
    try {
      await api(`/api/quests/${q.id}`, { method: "DELETE" });
    } catch {
      refresh();
    }
  }

  const activeInbox = quests.inbox.filter(
    (q) => q.status !== "completed",
  ).length;

  /** One quest in a list; direction comes from the quest itself, since a friend's list mixes both. */
  function questRow(q: QuestWithPeople, i: number) {
    const incoming = q.toId === user.id;
    const on = q.id === selectedId;
    const p = now != null && q.status !== "completed" ? phase(q, now) : null;
    const timer = p && now != null ? countdown(q, now) : null;
    const badge = badgeFor(q);
    return (
      <li key={q.id} style={{ "--i": Math.min(i, 8) } as React.CSSProperties}>
        <button
          className={`row row--btn${on ? " row--on" : ""}${q.status === "completed" ? " row--done" : ""}`}
          onClick={() => select(q.id)}
          aria-pressed={on}
        >
          <span className="sent__icon">
            <TypeIcon type={q.type} size={16} />
          </span>
          <span className="row__body">
            <strong>{q.title}</strong>
            <span className="row__sub">
              {incoming ? `from ${q.from.name}` : `to ${q.to.name}`}
              {timer && p !== "ended" && <span className={`row__timer timer--${p}`}> · {timer}</span>}
            </span>
          </span>
          <span className={`badge ${badge.cls}`}>{badge.text}</span>
        </button>
      </li>
    );
  }

  const selectedIncoming = selected?.toId === user.id;
  const card = selected && (
    <QuestCard
      title={selected.title}
      details={selected.details}
      reward={selected.reward}
      from={selected.from}
      startsAt={selected.startsAt}
      endsAt={selected.endsAt}
      status={selected.status}
    >
      <div className="card__actions">
        <Link
          className="btn btn--primary btn--sm"
          href={`/q/${selected.id}`}
          transitionTypes={["nav-forward"]}
        >
          {selectedIncoming && selected.status !== "completed" && !(now != null && isExpired(selected, now))
            ? "Start quest"
            : "View"}{" "}
          <ArrowRight size={15} aria-hidden />
        </Link>
        <button
          className="icon-btn"
          onClick={() => deleteQuest(selected)}
          aria-label={selectedIncoming ? "Remove from inbox" : "Delete quest"}
          title={selectedIncoming ? "Remove from inbox" : "Delete"}
        >
          <Trash2 size={16} />
        </button>
      </div>
    </QuestCard>
  );

  return (
    <main className="send">
      <Sheet
        ref={sheetRef}
        className="send__panel"
        label="Your quests"
        snaps={[156, 0.52, 0.92]}
        initialSnap={1}
        header={
          <>
            <header className="dash__header">
              <Link
                href="/profile"
                className="me"
                title="Profile"
                transitionTypes={["nav-forward"]}
              >
                <Avatar user={user} size={40} />
                <span className="me__text">
                  <strong>{user.name}</strong>
                  <span>@{user.handle}</span>
                </span>
              </Link>
              <InstallButton />
              <NotifyButton />
              <Link
                href="/new"
                className="btn btn--primary btn--sm"
                transitionTypes={["nav-forward"]}
              >
                <Plus size={16} aria-hidden /> New quest
              </Link>
            </header>

            <nav className="tabs" role="tablist" ref={tabsRef}>
              {(
                [
                  ["inbox", "Inbox", activeInbox],
                  ["sent", "Sent", 0],
                  ["friends", "Friends", friends.incoming.length],
                ] as const
              ).map(([id, label, count]) => (
                <button
                  key={id}
                  role="tab"
                  aria-selected={tab === id}
                  className={`tab${tab === id ? " tab--on" : ""}`}
                  onClick={() => switchTab(id)}
                >
                  {label}
                  {count > 0 && <span className="tab__count">{count}</span>}
                </button>
              ))}
              {ink && (
                <span
                  className="tabs__ink"
                  style={{ transform: `translateX(${ink.x}px)`, width: ink.w }}
                  aria-hidden
                />
              )}
            </nav>
          </>
        }
      >
        <div key={tab} className="tab-pane">
          {tab === "friends" ? (
            <FriendsPanel
              friends={friends}
              onChange={setFriends}
              activeId={friend?.id ?? null}
              onPick={pickFriend}
              questsWith={questsWith}
              renderQuest={questRow}
            />
          ) : (
            <div className="panel-body">
              {list.length === 0 ? (
                <div className="empty">
                  {tab === "inbox" ? (
                    <>
                      <p className="subtitle">No quests yet</p>
                      <p className="muted">
                        When friends send you quests they land here.{" "}
                        {friends.friends.length === 0 && (
                          <button
                            className="link"
                            onClick={() => switchTab("friends")}
                          >
                            Add a friend
                          </button>
                        )}
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="subtitle">Nothing sent yet</p>
                      <Link
                        href="/new"
                        className="btn btn--ghost"
                        transitionTypes={["nav-forward"]}
                      >
                        Send a quest
                      </Link>
                    </>
                  )}
                </div>
              ) : (
                <ul className="rows">{list.map(questRow)}</ul>
              )}
            </div>
          )}
        </div>
      </Sheet>

      <div className="send__map">
        <QuestMap
          pins={pins}
          selectedId={selectedId}
          card={card}
          onPinClick={select}
          onClear={() => setSelectedId(null)}
          flyKey={flyKey}
          fitKey={fitKey}
        />
      </div>
      <Notifier userId={user.id} />
    </main>
  );
}
