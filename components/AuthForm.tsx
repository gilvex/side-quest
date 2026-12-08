"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client";

export default function AuthForm({ mode, next }: { mode: "login" | "signup"; next: string }) {
  const router = useRouter();
  const [handle, setHandle] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const signup = mode === "signup";
  const query = next !== "/" ? `?next=${encodeURIComponent(next)}` : "";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api(`/api/auth/${mode}`, {
        method: "POST",
        body: signup ? { handle, name, password } : { handle, password },
      });
      router.replace(next, { transitionTypes: ["nav-forward"] });
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="start">
      <form className="start__box" onSubmit={submit}>
        <Link href="/" className="kicker kicker--link" transitionTypes={["nav-back"]}>
          Side Quest
        </Link>
        <h1 className="title title--xl">{signup ? "Sign up" : "Log in"}</h1>

        <div className="stack">
          <label className="field">
            <span className="label">Handle</span>
            <div className="handle-input">
              <span aria-hidden>@</span>
              <input
                value={handle}
                onChange={(e) => setHandle(e.target.value.replace(/\s/g, ""))}
                placeholder="yourhandle"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={21}
                required
                autoFocus
              />
            </div>
            {signup && <span className="note">3–20 letters, numbers or underscores. Friends add you with it.</span>}
          </label>
          {signup && (
            <label className="field">
              <span className="label">Name</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="What friends call you"
                maxLength={40}
                required
                autoComplete="nickname"
              />
            </label>
          )}
          <label className="field">
            <span className="label">Password</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={signup ? "At least 8 characters" : "Your password"}
              autoComplete={signup ? "new-password" : "current-password"}
              minLength={signup ? 8 : undefined}
              required
            />
          </label>
        </div>

        {error && <p className="send__error">{error}</p>}
        <button className="btn btn--primary btn--block" disabled={busy}>
          {busy ? (signup ? "Creating account…" : "Logging in…") : signup ? "Create account" : "Log in"}
        </button>
        <p className="muted start__switch">
          {signup ? "Have an account? " : "New here? "}
          <Link className="link" href={`/${signup ? "login" : "signup"}${query}`}>
            {signup ? "Log in" : "Sign up"}
          </Link>
        </p>
      </form>
    </main>
  );
}
