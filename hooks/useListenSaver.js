"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { saveListen } from "@/lib/api-client";
import { itemKey, packStrokes } from "@/lib/listen-session";

// Saves a Listen & Learn session online while it is used: the question on
// screen, the answers showing and the handwriting. Only pages written on since
// the last save are sent. A save that fails is tried again until it works.
//
// `target` names the set: { catId, type, idx, keepOrder, saved }. Without it (a
// guest) nothing is saved. `saved`: the session is already stored.

const WAIT_MS = 1200;  // a pause in the writing
const RETRY_MS = 8000;
const MAX_CHARS = 1_000_000; // handwriting in one request; the rest follows in the next

export function useListenSaver({ target, queue, active, revealed, notesRef }) {
  const [state, setState] = useState("idle"); // idle | saving | saved | error | login | deleted
  const live = useRef(null);
  live.current = { target, queue, active, revealed };
  const job = useRef({ client: "", seq: 0, dirty: false, notes: new Set(), timer: null, open: true, saved: !!target?.saved, deleted: false });

  const save = useCallback((now = false) => {
    const j = job.current;
    const { target: t, queue: q, active: at, revealed: shown } = live.current;
    clearTimeout(j.timer);
    if (!t || !j.dirty || j.deleted) return;
    j.client ||= `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

    const sent = [];
    const notes = [];
    let size = 0;
    for (const i of j.notes) {
      const strokes = packStrokes(notesRef.current[i].strokes);
      size += strokes.reduce((n, s) => n + s.p.length, 0);
      notes.push({ q: itemKey(q[i]), strokes });
      sent.push(i);
      if (size > MAX_CHARS) break;
    }
    sent.forEach((i) => j.notes.delete(i));
    j.dirty = j.notes.size > 0;
    setState("saving");

    const later = (ms) => { clearTimeout(j.timer); j.timer = setTimeout(save, ms); };
    saveListen({
      catId: t.catId, type: t.type, idx: t.idx, client: j.client, seq: ++j.seq, saved: j.saved, notes,
      order: t.keepOrder ? q.map(itemKey) : undefined,
      at: at < q.length ? itemKey(q[at]) : "",
      pos: Math.min(at, q.length - 1),
      total: q.length,
      done: at >= q.length,
      revealed: Object.keys(shown).map((i) => itemKey(q[i])),
      written: Object.values(notesRef.current).filter((n) => n.strokes.length).length,
    }, { now }).then(
      () => { j.saved = true; if (!j.dirty) setState("saved"); },
      (e) => {
        if (e.status === 410) { j.deleted = true; clearTimeout(j.timer); setState("deleted"); return; }
        sent.forEach((i) => j.notes.add(i));
        j.dirty = true;
        setState(e.status === 401 ? "login" : "error");
        if (j.open) later(RETRY_MS);
      }
    );
    if (j.dirty) later(0);
  }, [notesRef]);

  const changed = useCallback((note) => {
    const j = job.current;
    if (!live.current.target || j.deleted) return;
    if (note !== undefined) j.notes.add(note);
    j.dirty = true;
    clearTimeout(j.timer);
    j.timer = setTimeout(save, WAIT_MS);
  }, [save]);

  // Opening a set is not worth saving; moving on or seeing an answer is.
  const seen = useRef({ active, revealed });
  useEffect(() => {
    if (seen.current.active === active && seen.current.revealed === revealed) return;
    seen.current = { active, revealed };
    changed();
  }, [active, revealed, changed]);

  // leaving: another page of the app, another app, or closing it
  useEffect(() => {
    const j = job.current;
    j.open = true;
    const leave = () => save(true);
    const onVis = () => { if (document.visibilityState === "hidden") leave(); };
    const again = () => save();
    window.addEventListener("pagehide", leave);
    window.addEventListener("online", again);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("online", again);
      document.removeEventListener("visibilitychange", onVis);
      j.open = false;
      leave();
    };
  }, [save]);

  return { state, inked: changed };
}
