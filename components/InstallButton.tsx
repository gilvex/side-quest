"use client";

import { useRef, useSyncExternalStore } from "react";
import { Download, Share, SquarePlus } from "lucide-react";
import { installState, onInstallChange, promptInstall, serverInstallState } from "@/lib/install";

/**
 * "Install app" in the dashboard header. Where the browser offers an install prompt it opens it;
 * on iPhone and iPad it explains Add to Home Screen, which is also what turns on notifications there.
 * Hidden once installed, and where neither applies.
 */
export default function InstallButton() {
  const state = useSyncExternalStore(onInstallChange, installState, serverInstallState);
  const dialog = useRef<HTMLDialogElement>(null);

  if (state === "installed" || state === "none") return null;

  const ios = state === "ios";
  const label = ios ? "Install Side Quest on your Home Screen" : "Install Side Quest as an app";

  return (
    <>
      <button
        type="button"
        className="icon-btn install__btn"
        onClick={() => (ios ? dialog.current?.showModal() : promptInstall())}
        aria-label={label}
        aria-haspopup={ios ? "dialog" : undefined}
        title={label}
      >
        <Download size={18} />
      </button>
      {ios && (
        // A modal <dialog> sits in the top layer, so the drawer's transform and clipping can't trap it.
        <dialog
          ref={dialog}
          className="install"
          aria-labelledby="install-title"
          // A tap on the backdrop lands on the dialog itself (its body fills the rest), and closes it.
          onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
        >
          <div className="install__body card">
            <h2 className="card__title" id="install-title">
              Install Side Quest
            </h2>
            <ol className="install__steps">
              <li>
                Tap <Share size={16} aria-hidden className="install__glyph" /> Share in the browser&apos;s toolbar.
              </li>
              <li>
                Choose <SquarePlus size={16} aria-hidden className="install__glyph" />{" "}
                <strong>Add to Home Screen</strong>.
              </li>
              <li>Open Side Quest from your Home Screen.</li>
            </ol>
            <p className="install__note">
              On iPhone and iPad, notifications for new quests and reminders only work in the installed app.
            </p>
            <form method="dialog">
              <button className="btn btn--primary btn--sm install__ok" autoFocus>
                Got it
              </button>
            </form>
          </div>
        </dialog>
      )}
    </>
  );
}
