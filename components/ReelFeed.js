"use client";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import Bar from "@/components/Bar";
import MathText from "@/components/MathText";
import ScribbleLayer, { newNote } from "@/components/ScribbleLayer";
import { useListenSaver } from "@/hooks/useListenSaver";
import {
  IconArrowLeft, IconArrowDown, IconArrowUp, IconCheck, IconEdit, IconEraser, IconPause, IconPlay,
  IconReplay, IconStar, IconTrash, IconUndo, IconVolume, IconVolumeOff,
} from "@/components/Icons";

// Listen & Learn as a reel: one question per screen. The learner stays as long
// as they like and swipes when ready; nothing advances by itself. The place and
// the writing are saved online (see useListenSaver), to go on another time.

const letter = (i) => String.fromCharCode(65 + i);
const PENS = [["ink", "Dark pen"], ["blue", "Blue pen"], ["red", "Red pen"]];
const PHASES = ["question", "options", "answer", "expl"];
const LONG_QUESTION = 130; // characters; beyond this the type steps down
const SETTLE_MS = 160; // wait for the swipe to land before switching the audio

export default function ReelFeed({ queue, initial, saveTo, maths, lp, backHref, practiceHref, isBookmarked, onToggleBookmark, children }) {
  const total = queue.length;
  const [active, setActive] = useState(initial.start); // === total on the closing screen
  const [revealed, setRevealed] = useState(initial.revealed);
  const [writing, setWriting] = useState(false);
  const [tool, setTool] = useState("ink");
  const [inkVersion, setInkVersion] = useState(0);
  const notesRef = useRef(initial.notes); // question index -> note
  const scrollerRef = useRef(null);
  const activeRef = useRef(initial.start);
  const settledRef = useRef(initial.start);
  const settleTimer = useRef(null);
  const lpRef = useRef(lp);
  lpRef.current = lp;

  const noteFor = (i) => (notesRef.current[i] ||= newNote());
  const saver = useListenSaver({ target: saveTo, queue, active, revealed, notesRef });
  const inked = (i) => { setInkVersion((v) => v + 1); saver.inked(i); };

  // ---------- moving between questions ----------
  const scrollToIndex = useCallback((i, smooth = true) => {
    const el = scrollerRef.current;
    const t = Math.min(total, Math.max(0, i));
    const near = Math.abs(t - activeRef.current) <= 1;
    el?.scrollTo({ top: t * el.clientHeight, behavior: smooth && near ? "smooth" : "instant" });
  }, [total]);

  const settle = useCallback(() => {
    const i = activeRef.current;
    if (i === settledRef.current) return;
    settledRef.current = i;
    if (i >= total) lpRef.current.stop();
    else lpRef.current.goTo(i);
  }, [total]);

  const onScroll = () => {
    const el = scrollerRef.current;
    if (!el?.clientHeight) return;
    const i = Math.min(total, Math.round(el.scrollTop / el.clientHeight));
    if (i !== activeRef.current) { activeRef.current = i; setActive(i); }
    clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(settle, SETTLE_MS);
  };

  // headset / lock-screen next & previous move the player first; follow it
  useEffect(() => {
    if (lp.qIdx === settledRef.current || settledRef.current >= total) return;
    settledRef.current = lp.qIdx;
    scrollToIndex(lp.qIdx, false);
  }, [lp.qIdx, total, scrollToIndex]);

  // a saved session opens on the question it was left at
  useLayoutEffect(() => {
    if (activeRef.current > 0) scrollToIndex(activeRef.current, false);
  }, [scrollToIndex]);

  // keep the same question on screen when the tablet rotates
  useEffect(() => {
    const el = scrollerRef.current;
    let h = el.clientHeight;
    const ro = new ResizeObserver(() => {
      if (el.clientHeight === h) return;
      h = el.clientHeight;
      scrollToIndex(activeRef.current, false);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [scrollToIndex]);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
      clearTimeout(settleTimer.current);
      lpRef.current.stop();
    };
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === " " && document.activeElement?.tagName !== "BUTTON") {
        e.preventDefault();
        if (activeRef.current < total) lpRef.current.toggle();
      }
      const step = { ArrowDown: 1, ArrowRight: 1, PageDown: 1, ArrowUp: -1, ArrowLeft: -1, PageUp: -1 }[e.key];
      if (step) { e.preventDefault(); scrollToIndex(activeRef.current + step); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [total, scrollToIndex]);

  // ---------- answer ----------
  // hidden until it is spoken or asked for, then it stays visible
  useEffect(() => {
    if (["answer", "expl", "done"].includes(lp.phase)) setRevealed((r) => (r[lp.qIdx] ? r : { ...r, [lp.qIdx]: true }));
  }, [lp.phase, lp.qIdx]);

  // ---------- pen ----------
  const ended = active >= total;
  const note = ended ? null : notesRef.current[active];
  const hasInk = !!note?.strokes.length;
  const canUndo = !!note?.past.length;
  const undo = () => { note.strokes = note.past[note.past.length - 1]; note.past = note.past.slice(0, -1); inked(active); };
  const clear = () => { note.past = [...note.past, note.strokes]; note.strokes = []; inked(active); };
  const toggleWriting = () => {
    // the tools hide when writing ends, so never leave a stylus stuck erasing
    if (writing && tool === "eraser") setTool("ink");
    setWriting(!writing);
  };

  // the colours behind the glass move a little with every question
  useEffect(() => {
    document.body.dataset.turn = active % 4;
    return () => { delete document.body.dataset.turn; };
  }, [active]);

  // A subject can hold a thousand questions: only the one on screen and its
  // neighbours have content. The empty pages are made once, so React skips them.
  const blanks = useMemo(() => queue.map((_, i) => (
    <section key={i} className="reel-slide" aria-label={`Question ${i + 1} of ${total}`} />
  )), [queue, total]);

  const item = queue[Math.min(active, total - 1)];
  const saved = !ended && isBookmarked(item);
  const pos = Math.min(active + 1, total);
  const fast = lp.rate !== lp.speeds[0];
  const nextSpeed = lp.speeds[(lp.speeds.indexOf(lp.rate) + 1) % lp.speeds.length];
  const steps = PHASES.filter((p) => lp.speakOptions || p !== "options");
  const stepNow = lp.phase === "done" ? steps.length : steps.indexOf(lp.phase);
  const statusText = ended ? "All done"
    : lp.status === "error" ? "Playback problem"
    : lp.status === "loading" ? "Getting ready…"
    : lp.status === "playing" ? `Reading ${lp.phase === "expl" ? "explanation" : lp.phase}`
    : lp.status === "paused" ? "Paused"
    : lp.status === "done" ? "Swipe for next" : "Tap to listen";
  const inkButtons = (
    <>
      <button onClick={undo} disabled={!canUndo} aria-label="Undo" title="Undo"><IconUndo size={22} /></button>
      <button onClick={clear} disabled={!hasInk} aria-label="Clear all writing" title="Clear all writing"><IconTrash size={22} /></button>
    </>
  );

  return createPortal(
    <div className={`reel ${writing ? "writing" : ""}`}>
      <header className="quiz-head">
        <Link href={backHref} className="icon-btn" aria-label="Back to subject"><IconArrowLeft size={22} /></Link>
        <div
          className="reel-jump" role="slider" aria-label="Question progress — tap to jump" aria-valuemin={1} aria-valuemax={total} aria-valuenow={pos}
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            scrollToIndex(Math.min(total - 1, Math.max(0, Math.floor(((e.clientX - rect.left) / rect.width) * total))));
          }}
        >
          <Bar pct={(pos / total) * 100} />
        </div>
        <span>{pos} of {total}</span>
        <SaveState state={saveTo ? saver.state : "guest"} />
      </header>

      {/* above the page, away from a hand that rests on the screen while writing */}
      <div className="dock">
        <div>
          <button className={`play ${lp.isPlaying ? "on" : ""}`} onClick={lp.toggle} disabled={ended} aria-label={lp.isPlaying ? "Pause" : lp.status === "done" ? "Listen again" : "Play"}>
            {lp.isPlaying ? <IconPause size={26} /> : lp.status === "done" && !ended ? <IconReplay size={24} /> : <IconPlay size={26} />}
          </button>
          <div className="now">
            <span aria-live="polite">{statusText}</span>
            <div aria-hidden="true">
              {steps.map((p, i) => <i key={p} className={ended || i < stepNow ? "past" : i === stepNow ? (lp.isPlaying ? "here" : "past") : ""} />)}
            </div>
          </div>
          <button className="speed" aria-pressed={fast} onClick={() => lp.setRate(nextSpeed)} aria-label={`Speed ${lp.rate}×, tap for ${nextSpeed}×`}>{lp.rate}×</button>

          {!ended && (writing ? (
            <div className="dock-tools" role="toolbar" aria-label="Pen tools">
              {PENS.map(([key, label]) => (
                <button key={key} className={tool === key ? "picked" : ""} aria-pressed={tool === key} onClick={() => setTool(key)} aria-label={label} title={label}><i className={`pen-dot ${key}`} /></button>
              ))}
              <button className={tool === "eraser" ? "picked" : ""} aria-pressed={tool === "eraser"} onClick={() => setTool("eraser")} aria-label="Eraser" title="Eraser"><IconEraser size={22} /></button>
              <hr />
              {inkButtons}
              <button className="finish" onClick={toggleWriting}><IconCheck size={22} /><span>Done</span></button>
            </div>
          ) : (
            <div className="dock-tools" role="toolbar" aria-label="Question actions">
              {(hasInk || canUndo) && <>{inkButtons}<hr /></>}
              <button className={saved ? "saved-on" : ""} aria-pressed={saved} onClick={() => onToggleBookmark(item)} aria-label="Bookmark question"><IconStar size={22} /><span>{saved ? "Saved" : "Save"}</span></button>
              <button className={lp.speakOptions ? "" : "is-off"} aria-pressed={lp.speakOptions} onClick={lp.toggleOptions} aria-label="Read the options aloud" title="Read the options aloud">
                {lp.speakOptions ? <IconVolume size={22} /> : <IconVolumeOff size={22} />}<span>Options</span>
              </button>
              <button onClick={toggleWriting} aria-label="Write on the page"><IconEdit size={22} /><span>Write</span></button>
              <button onClick={() => scrollToIndex(active - 1)} disabled={active === 0} aria-label="Previous question"><IconArrowUp size={22} /></button>
              <button className="next" onClick={() => scrollToIndex(active + 1)} aria-label="Next question"><IconArrowDown size={22} /></button>
            </div>
          ))}
        </div>
      </div>

      {lp.error && (
        <div className="notice" role="alert">
          <span>{lp.error}</span>
          <span className="btn-row">
            <button className="btn" onClick={lp.retry}><IconReplay />Retry</button>
            <button className="btn ghost" onClick={lp.skipSection}>Skip section</button>
          </span>
        </div>
      )}

      <div className="reel-scroller" ref={scrollerRef} onScroll={onScroll}>
        {blanks.map((blank, i) => Math.abs(i - active) > 1 ? blank : (
          <section key={i} className="reel-slide" aria-label={`Question ${i + 1} of ${total}`}>
            <Slide
              item={queue[i]} maths={maths} current={i === active}
              phase={lp.isPlaying && lp.qIdx === i && i === active ? lp.phase : "idle"}
              reveal={!!revealed[i]} onReveal={() => setRevealed((r) => ({ ...r, [i]: true }))}
            >
              <ScribbleLayer note={noteFor(i)} version={inkVersion} tool={tool} writing={writing} onChange={() => inked(i)} />
            </Slide>
          </section>
        ))}
        <section className="reel-slide reel-end" aria-label="End of set">
          <h1>That&apos;s all {total} questions</h1>
          <div className="btn-row">
            <button className="btn" onClick={() => scrollToIndex(0, false)}><IconReplay />Start again</button>
            <Link href={practiceHref} className="btn secondary">Practice these</Link>
            <Link href={backHref} className="btn ghost">Back to subject</Link>
          </div>
        </section>
      </div>
      {children}
    </div>,
    document.body
  );
}

function SaveState({ state }) {
  if (state === "idle") return null;
  if (state === "guest") return <Link href="/auth/login" className="reel-save">Log in to save</Link>;
  // the login ran out: a new tab, so the writing on this page is kept and then saved
  if (state === "login") return <Link href="/auth/login" target="_blank" className="reel-save bad">Log in to save</Link>;
  return (
    <span className={`reel-save ${state === "error" || state === "deleted" ? "bad" : state === "saved" ? "ok" : ""}`} role="status">
      {state === "saved" ? <><IconCheck size={18} />Saved</> : state === "saving" ? "Saving…" : state === "deleted" ? "Session deleted" : "Not saved"}
    </span>
  );
}

function Slide({ item, maths, current, phase, reveal, onReveal, children }) {
  const q = item.q;
  return (
    <div className={`reel-page ${current ? "current" : ""}`}>
      <div className="reel-content" data-phase={phase}>
        <p className="quiz-meta">{item.subName}</p>
        <p className={`question ${q.text.length > LONG_QUESTION ? "long" : ""}`}><MathText text={q.text} maths={maths} /></p>
        <div className="reel-options">
          {q.options.map((opt, i) => {
            const right = reveal && i === q.correct;
            return (
              <div key={i} className={`reel-option ${right ? "right" : reveal ? "other" : ""}`}>
                <b>{right ? <IconCheck size={24} /> : letter(i)}</b>
                <span><MathText text={opt} maths={maths} /></span>
              </div>
            );
          })}
        </div>
        {reveal ? (
          <div className="why">
            <h2>Answer: {letter(q.correct)}</h2>
            <p><MathText text={q.expl} maths={maths} /></p>
          </div>
        ) : (
          <button className="btn secondary" onClick={onReveal}>Show answer</button>
        )}
      </div>
      {children}
    </div>
  );
}
