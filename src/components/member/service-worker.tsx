"use client";
import { useEffect } from "react";

/** Registers KOIN's service worker, which keeps member pages working on a poor connection. */
export function MemberServiceWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.getRegistration("/").then((r) => r ?? navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" })).catch(() => undefined);
  }, []);
  return null;
}

/** Forgets the pages kept for offline use (on sign-out). */
export async function clearMemberCache() {
  if (typeof caches !== "undefined") await caches.delete("koin-member-pages-v1").catch(() => undefined);
}
