"use client";

import { useEffect, useState } from "react";
import { Bell, BellOff, BellRing } from "lucide-react";
import { enableNotify, muteNotify, notifyState, onNotifyChange, type NotifyState } from "@/lib/notify";

const LABELS: Record<Exclude<NotifyState, "unsupported">, string> = {
  default: "Turn on notifications for new quests and reminders",
  granted: "Notifications on. Tap to mute",
  muted: "Notifications muted. Tap to turn on",
  denied: "Notifications are blocked. Allow them for this site in your browser settings",
};

/** Bell in the dashboard header: asks for permission, then toggles notifications. */
export default function NotifyButton() {
  const [state, setState] = useState<NotifyState | null>(null);
  const [note, setNote] = useState("");

  useEffect(() => {
    const sync = () => setState(notifyState());
    sync();
    return onNotifyChange(sync);
  }, []);

  if (!state || state === "unsupported") return null;

  async function toggle() {
    setNote("");
    if (state === "granted") return muteNotify();
    if (state === "denied") return setNote("Blocked in browser settings");
    const next = await enableNotify();
    if (next === "denied") setNote("Blocked in browser settings");
  }

  const Icon = state === "granted" ? BellRing : state === "default" ? Bell : BellOff;
  return (
    <span className="notify">
      <button
        type="button"
        className={`icon-btn notify__btn notify__btn--${state}`}
        onClick={toggle}
        aria-label={LABELS[state]}
        aria-pressed={state === "granted"}
        title={LABELS[state]}
      >
        <Icon size={18} />
        {state === "default" && <span className="notify__dot" aria-hidden />}
      </button>
      {note && (
        <span className="notify__note" role="status">
          {note}
        </span>
      )}
    </span>
  );
}
