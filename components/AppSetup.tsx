"use client";

import { useEffect } from "react";
import "@/lib/install"; // starts listening for the browser's install prompt as early as possible
import { registerWorker } from "@/lib/notify";

/**
 * Registers the service worker on every page. Browsers want it before they offer installing the app,
 * and it serves the offline page and receives push.
 */
export default function AppSetup() {
  useEffect(() => {
    registerWorker();
  }, []);
  return null;
}
