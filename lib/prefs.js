"use client";
import { postProgress } from "@/lib/api-client";

// ---- Listen & Learn preferences (voice + speed) ----
// Logged-in users get these synced through their Progress document; guests
// fall back to localStorage.

export function readPrefs(user, progressDoc) {
  if (user) return progressDoc?.prefs || {};
  if (typeof window === "undefined") return {};
  try { return JSON.parse(window.localStorage.getItem("qh_prefs") || "{}") || {}; } catch { return {}; }
}

export async function savePrefs(user, prefs) {
  if (!user) {
    try {
      const cur = readPrefs(null, null);
      window.localStorage.setItem("qh_prefs", JSON.stringify({ ...cur, ...prefs }));
    } catch {}
    return;
  }
  try { await postProgress({ type: "prefs", prefs }); } catch {}
}
