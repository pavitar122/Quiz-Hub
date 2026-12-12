"use client";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";

// Requests that several pages share, so none of them is sent twice and no
// page waits for something another one already has.

// ---------- subject outline (titles, descriptions, question counts) ----------
let subjects = null; // last answer; lets a page draw at once on the way back

export const lastSubjects = () => subjects;

export async function fetchSubjects() {
  const res = await fetch("/api/questions?meta=1");
  if (!res.ok) throw new Error("Could not load subjects.");
  return (subjects = await res.json());
}

// ---------- app settings (daily goal, color theme) ----------
let settings = null; // request on its way

export function fetchSettings() {
  settings ||= fetch("/api/settings", { cache: "no-store" })
    .then((r) => r.json())
    .finally(() => { settings = null; });
  return settings;
}

// ---------- progress ----------
// Writes leave one at a time, in the order they were made: an answer, then the
// result of the test it ended; a checkpoint, then its removal. A read waits for
// them, so a page never shows progress from before the last tap.
let writes = Promise.resolve();
let reading = null;
const READ_PATIENCE_MS = 1500; // a stuck write must not keep a page empty

// `now` skips the line, for a page that is about to close.
export function postProgress(body, { now = false } = {}) {
  const json = JSON.stringify(body);
  const send = async () => {
    const res = await fetch("/api/progress", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: json,
      keepalive: now || json.length < 1000, // finishes even if the tab closes
    });
    if (!res.ok) throw new Error("save failed");
  };
  const sent = now ? send() : writes.then(send);
  writes = Promise.allSettled([writes, sent]);
  reading = null; // an answer already on its way is out of date now
  return sent;
}

export function fetchProgress() {
  if (reading) return reading;
  const patience = new Promise((r) => setTimeout(r, READ_PATIENCE_MS));
  const read = Promise.race([writes, patience])
    .then(() => fetch("/api/progress"))
    .then((r) => r.json())
    .then((d) => d.progress || null)
    .finally(() => { if (reading === read) reading = null; });
  return (reading = read);
}

// The learner's progress, or null for a guest. On a fresh page load it is
// requested together with the login check instead of after it.
export function useProgress() {
  const { user, loading } = useAuth();
  const [progress, setProgress] = useState(null);
  const loadedFor = useRef(null);
  const userId = user?.id || null;

  useEffect(() => {
    if (!loading && !userId) { loadedFor.current = null; setProgress(null); return undefined; }
    if (userId && loadedFor.current === userId) return undefined;
    let alive = true;
    fetchProgress()
      .then((p) => { if (alive) { loadedFor.current = p?.userId || null; setProgress(p); } })
      .catch(() => {});
    return () => { alive = false; };
  }, [userId, loading]);

  return user ? progress : null;
}
