"use client";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";

// Requests that several pages share, so none of them is sent twice and no
// page waits for something another one already has.

// ---------- subject outline (titles, descriptions, question counts) ----------
let subjects = null; // last answer; lets a page draw at once on the way back

export const lastSubjects = () => subjects;

// `fresh` skips the copy the browser keeps for a minute.
export async function fetchSubjects({ fresh = false } = {}) {
  const res = await fetch("/api/questions?meta=1", fresh ? { cache: "reload" } : undefined);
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
// result of the test it ended; the writing on a page, then the next page's. A
// read waits for them, so a page never shows progress from before the last tap.
let writes = Promise.resolve();
let reading = null;
const READ_PATIENCE_MS = 1500; // a stuck write must not keep a page empty
const KEEPALIVE_CHARS = 60000; // browsers refuse to keep a larger request going

const afterWrites = (ms) => Promise.race([writes, new Promise((r) => setTimeout(r, ms))]);

// `now` skips the line, for a page that is about to close.
export const postProgress = (body, options) => post("/api/progress", body, options);

function post(url, body, { now = false } = {}) {
  const json = JSON.stringify(body);
  const send = async () => {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: json,
      keepalive: json.length < (now ? KEEPALIVE_CHARS : 1000), // finishes even if the tab closes
    });
    if (!res.ok) throw Object.assign(new Error("save failed"), { status: res.status });
  };
  const sent = now ? send() : writes.then(send);
  writes = Promise.allSettled([writes, sent]);
  reading = null; // an answer already on its way is out of date now
  return sent;
}

export function fetchProgress() {
  if (reading) return reading;
  const read = afterWrites(READ_PATIENCE_MS)
    .then(() => fetch("/api/progress"))
    .then((r) => r.json())
    .then((d) => d.progress || null)
    .finally(() => { if (reading === read) reading = null; });
  return (reading = read);
}

// ---------- saved Listen & Learn sessions ----------
export const saveListen = (body, options) => post("/api/listen", body, options);
export const deleteListen = ({ catId, type, idx }) => post("/api/listen", { action: "delete", catId, type, idx });

// The saved session of one set with all its handwriting, or null. It waits
// longer for a save on its way: an old copy would hide the last writing.
export async function fetchListen(catId, set) {
  await afterWrites(10000);
  let saved = null, after = "";
  do {
    const res = await fetch(`/api/listen?${new URLSearchParams({ id: catId, set, after })}`, { cache: "no-store" });
    if (!res.ok) throw new Error("Could not load your saved session.");
    const part = await res.json();
    if (!saved) saved = part.session && { ...part.session, notes: [] };
    if (!saved) return null;
    saved.notes.push(...part.notes);
    after = part.next;
  } while (after);
  return saved;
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
