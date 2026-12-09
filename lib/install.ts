"use client";

/**
 * Installing Side Quest as an app.
 * - Chrome, Edge and Android offer an install prompt (`beforeinstallprompt`) that a button can show.
 * - iPhone and iPad have no prompt: people add it from the Share menu. Installed there, it can also
 *   get notifications, which Safari tabs on iOS can't.
 */

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export type InstallState = "installed" | "prompt" | "ios" | "none";

const CHANGE = "sq:install-change";
let deferred: InstallPrompt | null = null;
const fire = () => window.dispatchEvent(new Event(CHANGE));

// Listen from the moment this module loads: the browser may offer the prompt before React is ready.
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // show our button instead of the browser's own banner
    deferred = e as InstallPrompt;
    fire();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    fire();
  });
}

const standaloneQuery = () => window.matchMedia("(display-mode: standalone)");

export function isStandalone() {
  return standaloneQuery().matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function isIOS() {
  const ua = navigator.userAgent;
  // iPadOS reports itself as a Mac; touch gives it away.
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

export function installState(): InstallState {
  if (isStandalone()) return "installed";
  if (deferred) return "prompt";
  if (isIOS()) return "ios";
  return "none";
}

export const serverInstallState = (): InstallState => "none";

export function onInstallChange(cb: () => void) {
  window.addEventListener(CHANGE, cb);
  const mq = standaloneQuery();
  mq.addEventListener("change", cb);
  return () => {
    window.removeEventListener(CHANGE, cb);
    mq.removeEventListener("change", cb);
  };
}

/** Show the browser's install dialog (call from a click). The prompt can be used once. */
export async function promptInstall() {
  const p = deferred;
  if (!p) return false;
  deferred = null;
  await p.prompt();
  const { outcome } = await p.userChoice;
  fire();
  return outcome === "accepted";
}
