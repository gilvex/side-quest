"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Clock, MapPin, Search } from "lucide-react";
import { PRESETS, TYPE_LABELS } from "@/lib/presets";
import {
  QUEST_TYPES,
  type LatLng,
  type PublicUser,
  type QuestType,
  type QuestWithPeople,
  type Reward,
} from "@/lib/types";
import { api } from "@/lib/client";
import { enableNotify, notifyState } from "@/lib/notify";
import { DURATIONS, formatDuration, formatWhen, formatWindow } from "@/lib/timing";
import { useNow } from "@/lib/useNow";
import Notifier from "./Notifier";
import Avatar from "./Avatar";
import QuestCard from "./QuestCard";
import Sheet from "./Sheet";
import { Hearts, TypeIcon } from "./icons";

const QuestMap = dynamic(() => import("./QuestMap"), {
  ssr: false,
  loading: () => <div className="questmap__loading">Loading your map…</div>,
});

interface Place {
  label: string;
  lat: number;
  lng: number;
}

interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: Record<string, string | undefined>;
}

type When = "anytime" | "now" | "later";

const WHEN_OPTIONS: [When, string][] = [
  ["anytime", "No limit"],
  ["now", "Starts now"],
  ["later", "Pick a time"],
];

const pad = (n: number) => String(n).padStart(2, "0");

/** A timestamp as a datetime-local value, in local time. */
function toLocalInput(ts: number) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** The next full hour, at least 15 minutes away. */
function nextHour(now: number) {
  const d = new Date(now + 15 * 60_000);
  d.setMinutes(60, 0, 0);
  return d.getTime();
}

const COORDS = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/;

function placeLabel(p: PhotonFeature["properties"]) {
  const first = p.name ?? [p.housenumber, p.street].filter(Boolean).join(" ");
  return [...new Set([first, p.city, p.state, p.country].filter(Boolean))].join(", ");
}

interface Props {
  me: PublicUser;
  friends: PublicUser[];
  initialTo?: string;
}

export default function Compose({ me, friends, initialTo }: Props) {
  const router = useRouter();
  const [to, setTo] = useState<string>(
    friends.find((f) => f.handle === initialTo)?.handle ?? (friends.length === 1 ? friends[0].handle : ""),
  );
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [type, setType] = useState<QuestType>("errands");
  const [reward, setReward] = useState<Reward>(1);
  const [pin, setPin] = useState<LatLng | null>(null);
  const [place, setPlace] = useState("");
  const [flyKey, setFlyKey] = useState(0);

  const now = useNow();
  const [when, setWhen] = useState<When>("anytime");
  const [startInput, setStartInput] = useState("");
  const [duration, setDuration] = useState<number>(60);

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Place[]>([]);
  const [searchNote, setSearchNote] = useState("");

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // ----- location search -----
  useEffect(() => {
    const q = query.trim();
    setResults([]);
    if (!q || q === place) return setSearchNote("");
    const m = q.match(COORDS);
    if (m) {
      const lat = Number(m[1]);
      const lng = Number(m[2]);
      if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
        setSearchNote("");
        setResults([{ label: `${lat.toFixed(5)}, ${lng.toFixed(5)}`, lat, lng }]);
        return;
      }
    }
    if (q.length < 3) return setSearchNote("");

    setSearchNote("Searching for places…");
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const bias = pin ? `&lat=${pin.lat}&lon=${pin.lng}` : "";
        const res = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=5&lang=en${bias}`, {
          signal: ctrl.signal,
        });
        if (!res.ok) throw new Error();
        const data = (await res.json()) as { features: PhotonFeature[] };
        const places = data.features.map((f) => ({
          label: placeLabel(f.properties),
          lng: f.geometry.coordinates[0],
          lat: f.geometry.coordinates[1],
        }));
        setResults(places);
        setSearchNote(places.length ? "" : "No places found. Try a nearby city or paste coordinates.");
      } catch {
        if (!ctrl.signal.aborted) setSearchNote("Address search is unavailable. Tap the map or paste coordinates.");
      }
    }, 350);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
    // pin only biases results; don't re-search when it moves
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, place]);

  function choosePlace(p: Place) {
    setPin({ lat: p.lat, lng: p.lng });
    setPlace(p.label);
    setQuery(p.label);
    setResults([]);
    setFlyKey((k) => k + 1);
  }

  function dropPin(p: LatLng) {
    setPin(p);
    setPlace("");
    setQuery("");
    setResults([]);
  }

  function applyPreset(i: number) {
    const p = PRESETS[i];
    setTitle(p.title);
    setDetails(p.details);
    setType(p.type);
    setReward(p.reward);
    if (p.duration) {
      chooseWhen("later");
      setDuration(p.duration);
    }
  }

  function chooseWhen(w: When) {
    setWhen(w);
    if (w === "later" && !startInput) setStartInput(toLocalInput(nextHour(Date.now())));
  }

  // The draft's time window, for the summary line and the preview card.
  const startMs = when === "later" ? (startInput ? new Date(startInput).getTime() : NaN) : (now ?? NaN);
  const draftWindow =
    when !== "anytime" && Number.isFinite(startMs) ? { startsAt: startMs, endsAt: startMs + duration * 60_000 } : null;

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!to) return setError("Pick who this quest is for.");
    if (!title.trim()) return setError("Give the quest a title.");
    if (!pin) return setError("Pick a location first: search for a place or tap the map.");
    let startsAt: number | undefined;
    if (when === "later") {
      startsAt = new Date(startInput).getTime();
      if (!Number.isFinite(startsAt)) return setError("Pick when the quest starts.");
      if (startsAt < Date.now()) return setError("That start time has already passed.");
    }
    // A timed quest is the moment reminders matter; ask while we still have the click.
    if (when !== "anytime" && notifyState() === "default") void enableNotify();

    setSaving(true);
    try {
      const quest = await api<QuestWithPeople>("/api/quests", {
        method: "POST",
        body: {
          to,
          title,
          details,
          type,
          reward,
          lat: pin.lat,
          lng: pin.lng,
          place,
          ...(when !== "anytime" && { durationMin: duration, startsAt }),
        },
      });
      router.push(`/?tab=sent&q=${quest.id}`, { transitionTypes: ["nav-back"] });
    } catch (err) {
      setError((err as Error).message || "The quest didn't save. Try again.");
      setSaving(false);
    }
  }

  const sendLabel = saving ? "Sending…" : "Send quest";

  return (
    <main className="send">
      <Sheet
        className="send__panel"
        label="New quest"
        // Smallest: just the title and Send, so the whole map is free for dropping the pin.
        snaps={[96, 0.44, 0.92]}
        initialSnap={1}
        header={
          <header className="send__header">
            <div className="send__titles">
              <Link href="/" className="kicker kicker--link" transitionTypes={["nav-back"]}>
                ← Side Quest
              </Link>
              <h1 className="title">New quest</h1>
              <p className="muted only-wide">Pick a friend, write the mission, drop a pin.</p>
            </div>
            <button
              type="submit"
              form="quest-form"
              className="btn btn--primary btn--sm only-phone"
              disabled={saving || !friends.length}
            >
              {saving ? "Sending…" : "Send"}
            </button>
            {error && <p className="send__error only-phone send__error--head">{error}</p>}
          </header>
        }
        footer={
          <div className="send__action">
            {error && <p className="send__error">{error}</p>}
            <button
              type="submit"
              form="quest-form"
              className="btn btn--primary btn--block"
              disabled={saving || !friends.length}
            >
              {sendLabel}
            </button>
          </div>
        }
      >
        <form id="quest-form" className="fields" onSubmit={send}>
          <div className="field">
            <span className="label">For</span>
            {friends.length ? (
              <div className="people" role="radiogroup" aria-label="Who is this quest for?">
                {friends.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    role="radio"
                    aria-checked={to === f.handle}
                    className={`person${to === f.handle ? " person--on" : ""}`}
                    onClick={() => setTo(f.handle)}
                  >
                    <Avatar user={f} size={26} />
                    <span>{f.name}</span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="muted">
                You need a friend to send quests to.{" "}
                <Link className="link" href="/?tab=friends">
                  Add one by handle
                </Link>
                .
              </p>
            )}
          </div>

          <label className="field">
            <span className="label">Quest</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Bring me flowers"
              maxLength={60}
            />
          </label>
          <div className="chips" role="group" aria-label="Quest ideas">
            {PRESETS.map((p, i) => (
              <button
                key={p.chip}
                type="button"
                className={`chip${title === p.title ? " chip--on" : ""}`}
                onClick={() => applyPreset(i)}
                aria-label={`${p.chip}: ${p.title}`}
              >
                <TypeIcon type={p.type} size={14} />
                {p.chip}
              </button>
            ))}
          </div>

          <label className="field">
            <span className="label">Quest details</span>
            <textarea
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Grab a bouquet on the way."
              rows={3}
              maxLength={280}
            />
          </label>

          <div className="field">
            <span className="label">Type</span>
            <div className="types" role="radiogroup" aria-label="Type">
              {QUEST_TYPES.map((t) => (
                <button
                  key={t}
                  type="button"
                  role="radio"
                  aria-checked={type === t}
                  aria-label={TYPE_LABELS[t]}
                  title={TYPE_LABELS[t]}
                  className={`tile${type === t ? " tile--on" : ""}`}
                  onClick={() => setType(t)}
                >
                  <TypeIcon type={t} />
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <span className="label">Reward</span>
            <div className="rewards" role="radiogroup" aria-label="Reward">
              {([1, 2, 3] as Reward[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  role="radio"
                  aria-checked={reward === r}
                  className={`tile tile--wide${reward === r ? " tile--on" : ""}`}
                  onClick={() => setReward(r)}
                >
                  <Hearts count={r} />
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <span className="label">Time limit</span>
            <div className="chips" role="radiogroup" aria-label="Time limit">
              {WHEN_OPTIONS.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={when === id}
                  className={`chip${when === id ? " chip--on" : ""}`}
                  onClick={() => chooseWhen(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            {when === "later" && (
              <input
                type="datetime-local"
                className="when__start"
                aria-label="Starts at"
                value={startInput}
                min={now ? toLocalInput(now) : undefined}
                onChange={(e) => setStartInput(e.target.value)}
              />
            )}
            {when !== "anytime" && (
              <>
                <div className="chips" role="radiogroup" aria-label="Duration">
                  {DURATIONS.map((d) => (
                    <button
                      key={d}
                      type="button"
                      role="radio"
                      aria-checked={duration === d}
                      className={`chip${duration === d ? " chip--on" : ""}`}
                      onClick={() => setDuration(d)}
                    >
                      {formatDuration(d)}
                    </button>
                  ))}
                </div>
                {draftWindow && now && (
                  <p className="note when__summary">
                    <Clock size={14} aria-hidden />
                    {when === "now"
                      ? `Starts when you send it, ends ${formatWhen(draftWindow.endsAt, now)}`
                      : formatWindow(draftWindow, now)}
                  </p>
                )}
              </>
            )}
          </div>

          <div className="field">
            <span className="label">Location</span>
            <div className="search">
              <Search size={16} aria-hidden />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search a place, or tap the map"
                aria-label="Quest location"
              />
            </div>
            {results.length > 0 && (
              <ul className="results">
                {results.map((r) => (
                  <li key={`${r.lat},${r.lng},${r.label}`}>
                    <button type="button" onClick={() => choosePlace(r)}>
                      <MapPin size={14} aria-hidden />
                      {r.label}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {searchNote && <p className="note">{searchNote}</p>}
            {pin && (
              <p className="picked">
                <MapPin size={14} aria-hidden /> {place || "Dropped pin"}
              </p>
            )}
          </div>
        </form>
      </Sheet>

      <div className="send__map">
        <QuestMap
          pins={pin ? [{ id: "draft", ...pin, type }] : []}
          selectedId="draft"
          onPick={dropPin}
          flyKey={flyKey}
          hint={pin ? undefined : "Tap the map to drop the pin"}
          cardOnlyWhenWide
          card={
            <QuestCard
              title={title}
              details={details}
              reward={reward}
              from={me}
              startsAt={draftWindow?.startsAt}
              endsAt={draftWindow?.endsAt}
            />
          }
        />
      </div>
      <Notifier userId={me.id} />
    </main>
  );
}
