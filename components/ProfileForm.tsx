"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { api } from "@/lib/client";
import { dropPush } from "@/lib/notify";
import type { PublicUser } from "@/lib/types";
import Avatar from "./Avatar";
import AvatarCropper from "./AvatarCropper";

export default function ProfileForm({ user }: { user: PublicUser }) {
  const router = useRouter();
  const [name, setName] = useState(user.name);
  const [avatar, setAvatar] = useState(user.avatar);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [framing, setFraming] = useState<File | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  function pick(input: HTMLInputElement) {
    const file = input.files?.[0];
    // Clear it so choosing the same photo again still opens the framer.
    input.value = "";
    if (!file) return;
    setMsg(null);
    setFraming(file);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await api("/api/me", { method: "PATCH", body: { name, avatar: avatar ?? "" } });
      setMsg({ ok: true, text: "Saved." });
      router.refresh();
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    // This device shouldn't keep getting this account's notifications.
    await dropPush().catch(() => {});
    await api("/api/auth/logout", { method: "POST" });
    router.replace("/", { transitionTypes: ["nav-back"] });
    router.refresh();
  }

  return (
    <main className="start">
      <form className="start__box" onSubmit={save}>
        <Link href="/" className="kicker kicker--link" transitionTypes={["nav-back"]}>
          ← Side Quest
        </Link>
        <h1 className="title title--xl">Profile</h1>
        <div className="stack">
          <div className="field">
            <span className="label">Handle</span>
            <p className="handle">@{user.handle}</p>
          </div>
          <label className="field">
            <span className="label">Name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required />
          </label>
          <div className="field">
            <span className="label">Profile pic</span>
            <div className="photo">
              <Avatar user={{ name, avatar }} size={44} />
              <button type="button" className="btn btn--ghost" onClick={() => fileRef.current?.click()}>
                {avatar ? "Change" : "Choose photo"}
              </button>
              {avatar && (
                <button type="button" className="link" onClick={() => setAvatar(undefined)}>
                  Remove
                </button>
              )}
              <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => pick(e.currentTarget)} />
            </div>
          </div>
        </div>
        {framing && (
          <AvatarCropper
            file={framing}
            onApply={(dataUrl) => {
              setAvatar(dataUrl);
              setFraming(null);
            }}
            onCancel={() => setFraming(null)}
            onError={() => {
              setFraming(null);
              setMsg({ ok: false, text: "Couldn't open that photo. Choose another image." });
            }}
          />
        )}
        {msg && <p className={msg.ok ? "note note--ok" : "send__error"}>{msg.text}</p>}
        <button className="btn btn--primary btn--block" disabled={busy}>
          {busy ? "Saving…" : "Save"}
        </button>
        <button type="button" className="link start__back" onClick={logout}>
          Log out
        </button>
      </form>
    </main>
  );
}
