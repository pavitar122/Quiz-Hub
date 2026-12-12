"use client";
import { Suspense, useEffect, useState, useRef, useCallback } from "react";
import { useParams, useSearchParams } from "next/navigation";
import Link from "next/link";
import Confetti from "@/components/Confetti";
import Toast from "@/components/Toast";
import Counter from "@/components/Counter";
import Bar from "@/components/Bar";
import ReelFeed from "@/components/ReelFeed";
import { useAuth } from "@/context/AuthContext";
import {
  readCheckpoint, saveCheckpoint, removeCheckpoint, savePrefs, readPrefs,
} from "@/lib/checkpoint";
import { useListenPlayer } from "@/hooks/useListenPlayer";
import {
  IconArrowLeft, IconArrowRight, IconStar, IconPlay, IconReplay, IconClock, IconCheck, IconX, IconTrophy,
} from "@/components/Icons";

export default function QuizPage() {
  // useSearchParams requires a Suspense boundary during prerendering.
  return (
    <Suspense fallback={<Loading />}>
      <QuizInner />
    </Suspense>
  );
}

const LONG_QUESTION = 130; // characters; beyond this the type steps down
const letter = (i) => String.fromCharCode(65 + i);
const itemKey = (item) => item.subIdx + "-" + item.q.num;

function formatListenTime(seconds) {
  const total = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(total / 60);
  const secs = total % 60;
  return `${minutes}:${String(secs).padStart(2, "0")}`;
}

function QuizInner() {
  const { id } = useParams();
  const sp = useSearchParams();
  const { user } = useAuth();
  const mode = sp.get("mode") || "test";
  const type = sp.get("type") || "full";
  const idx = sp.get("idx");
  const resumeNow = sp.get("resume") === "1";
  const [cat, setCat] = useState(null);
  const [quiz, setQuiz] = useState(null);
  const [progress, setProgress] = useState(null);
  const [toastMsg, setToastMsg] = useState("");
  const [toastShow, setToastShow] = useState(false);
  const [empty, setEmpty] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [resumeOffer, setResumeOffer] = useState(null); // { checkpoint } awaiting user choice
  const [savingNote, setSavingNote] = useState(null); // "saved" | "error" | null

  // ---- Listen & Learn state ----
  const [listenQueue, setListenQueue] = useState(null);
  const listenBuiltRef = useRef(null); // which set listenQueue was built for
  const [nowTick, setNowTick] = useState(() => Date.now()); // drives the test timer

  const quizRef = useRef(null);
  useEffect(() => { quizRef.current = quiz; }, [quiz]);

  // active question for the quiz UI (test follows order, practice follows its stream)
  const current = quiz ? (quiz.mode === "test" ? quiz.order[quiz.pos] : quiz.practiceCurrent) : null;

  // Listen & Learn engine — the hook is always mounted (hooks can't be
  // conditional); it only does work while the listen UI is active.
  const lp = useListenPlayer({ queue: listenQueue, initialPrefs: readPrefs(user, progress) });
  const flashToast = (msg) => {
    setToastMsg(msg);
    setToastShow(true);
    setTimeout(() => setToastShow(false), 1800);
  };

  // ================= Practice checkpoints =================
  const subIdxForCheckpoint = type === "sub" ? (Number.isNaN(parseInt(idx)) ? null : parseInt(idx)) : null;

  // Snapshot of an in-flight practice session, safe to persist + restore.
  // Sessions with zero answers never create checkpoints — there is nothing
  // meaningful to resume, and prompting "continue?" on a fresh session
  // would only add friction.
  function buildCheckpointPayload(qz) {
    if (!qz || qz.mode !== "practice" || qz.finished) return null;
    if ((qz.attempts || 0) === 0) return null;
    const unattempted = [
      ...(qz.practiceCurrent ? [qz.practiceCurrent] : []),
      ...(qz.remaining || []),
      ...((qz.practiceGroups || []).slice((qz.practiceGroupIndex ?? 0) + 1).flat()),
    ];
    const remainingKeys = [...new Set(unattempted.map(itemKey))];
    return {
      mode: "practice",
      type,
      idx: subIdxForCheckpoint,
      remaining: remainingKeys,
      retryCounts: qz.retryCounts || {},
      wrongAnswers: Object.fromEntries(
        Object.entries(qz.wrongAnswers || {}).map(([k, v]) => [k, { selected: v.selected }])
      ),
      mastered: qz.mastered || 0,
      attempts: qz.attempts || 0,
      firstTryCorrect: qz.firstTryCorrect || 0,
      totalUnique: qz.totalUnique || 0,
      completedCount: Math.max(0, (qz.totalUnique || 0) - remainingKeys.length),
      startedAt: qz.startTime || Date.now(),
      completed: false,
    };
  }

  const flushCheckpoint = useCallback(async (qz) => {
    if (!cat) return;
    const checkpoint = buildCheckpointPayload(qz);
    if (!checkpoint) return;
    const res = await saveCheckpoint(user, id, checkpoint);
    setSavingNote(res.ok ? "saved" : "error");
    if (!res.ok) flashToast("⚠ Progress could not be saved — check your connection");
    setTimeout(() => setSavingNote(null), 1600);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cat, id, subIdxForCheckpoint, type, user]);

  const saveTimerRef = useRef(null);
  const scheduleCheckpointSave = useCallback(() => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => flushCheckpoint(quizRef.current), 900);
  }, [flushCheckpoint]);

  // save immediately when leaving (tab close, route change, background)
  useEffect(() => {
    const flushNow = () => {
      const qz = quizRef.current;
      const checkpoint = buildCheckpointPayload(qz);
      if (!checkpoint) return;
      const body = JSON.stringify({ type: "checkpoint", catId: id, checkpoint });
      if (user) {
        try { fetch("/api/progress", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }); } catch {}
      } else {
        try {
          const all = JSON.parse(window.localStorage.getItem("qh_practice_checkpoints") || "{}");
          all[id] = { ...checkpoint, updatedAt: Date.now() };
          window.localStorage.setItem("qh_practice_checkpoints", JSON.stringify(all));
        } catch {}
      }
    };
    const onVis = () => { if (document.visibilityState === "hidden") flushNow(); };
    window.addEventListener("beforeunload", flushNow);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("beforeunload", flushNow);
      document.removeEventListener("visibilitychange", onVis);
      // route-change/unmount: flush whatever is pending
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      flushNow();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, type, subIdxForCheckpoint, user]);

  // live clock for the test-mode timer (stops once the quiz is finished)
  useEffect(() => {
    if (!quiz || quiz.finished || mode === "listen") return undefined;
    const t = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(t);
  }, [quiz, mode]);

  // ================= Data loading =================
  const loadCategory = useCallback(() => {
    setLoadError(null);
    setEmpty(false);
    fetch(`/api/questions?id=${id}`)
      .then((r) => { if (!r.ok) throw new Error("Could not load questions."); return r.json(); })
      .then((d) => {
        if (!d.category) throw new Error("Questions not found for this subject.");
        setCat(d.category);
      })
      .catch((e) => { setLoadError(e.message || "Something went wrong while loading."); setCat(null); });
    fetch("/api/progress").then((r) => r.json()).then((d) => setProgress(d.progress)).catch(() => {});
  }, [id]);

  useEffect(() => { loadCategory(); }, [loadCategory]);

  function buildQueue(category, qType, qIdx) {
    const all = [];
    category.subcats.forEach((sc, sIdx) => sc.questions.forEach((q) => all.push({ subIdx: sIdx, subName: sc.name, q })));
    if (qType === "full") return all;
    if (qType === "random") return shuffle(all).slice(0, Math.min(30, all.length));
    if (qType === "sub") {
      const sIdx = parseInt(qIdx);
      const sc = category.subcats[sIdx];
      return sc ? sc.questions.map((q) => ({ subIdx: sIdx, subName: sc.name, q })) : [];
    }
    return all;
  }
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  function buildSpecialQueue(category, qType, prog) {
    // bookmarked / missed need the progress document first
    if (qType === "bookmarked") {
      const keys = new Set(prog?.bookmarks?.[category.id] || []);
      const out = [];
      category.subcats.forEach((sc, sIdx) => sc.questions.forEach((q) => { if (keys.has(sIdx + "-" + q.num)) out.push({ subIdx: sIdx, subName: sc.name, q }); }));
      return out;
    }
    if (qType === "missed") {
      const miss = prog?.missCounts?.[category.id] || {};
      const keys = Object.keys(miss).filter((k) => miss[k] > 0);
      const out = [];
      category.subcats.forEach((sc, sIdx) => sc.questions.forEach((q) => { if (keys.includes(sIdx + "-" + q.num)) out.push({ subIdx: sIdx, subName: sc.name, q }); }));
      return shuffle(out);
    }
    return null;
  }

  function chunkPracticeQueue(queue, size = 5) {
    const chunks = [];
    for (let i = 0; i < queue.length; i += size) { chunks.push(queue.slice(i, i + size)); }
    return chunks;
  }

  function rewardForPerformance(pct) {
    if (pct >= 90) return { label: "Legendary", emoji: "🏆", xp: "+25 XP" };
    if (pct >= 80) return { label: "Excellent", emoji: "🥇", xp: "+18 XP" };
    if (pct >= 70) return { label: "Strong", emoji: "⭐", xp: "+12 XP" };
    if (pct >= 55) return { label: "Solid", emoji: "✨", xp: "+8 XP" };
    return { label: "Review Run", emoji: "🔁", xp: "+4 XP" };
  }

  function initQuiz(queue, category) {
    const practiceGroups = mode === "practice" ? chunkPracticeQueue(queue, 5) : [];
    setQuiz({
      catId: category.id,
      mode,
      order: queue,
      pos: 0,
      answered: false,
      selected: null,
      score: 0,
      total: queue.length,
      missed: [],
      remaining: mode === "practice" ? (practiceGroups[0]?.slice(1) || []) : null,
      mastered: 0,
      totalUnique: queue.length,
      attempts: 0,
      firstTryCorrect: 0,
      retryCounts: {},
      wrongAnswers: {},
      practiceCurrent: mode === "practice" ? (practiceGroups[0]?.[0] || null) : null,
      practiceGroups,
      practiceGroupIndex: mode === "practice" ? 0 : null,
      groupCorrect: 0,
      groupTotal: 0,
      waitingForNextCheckpoint: false,
      checkpointSummary: null,
      rewardHistory: [],
      startTime: Date.now(),
      resumed: false,
    });
  }

  // restore a saved practice session
  function restoreFromCheckpoint(cp, category) {
    const lookup = new Map();
    category.subcats.forEach((sc, sIdx) => sc.questions.forEach((q) => lookup.set(sIdx + "-" + q.num, { subIdx: sIdx, subName: sc.name, q })));
    const remainingItems = (cp.remaining || []).filter((k) => lookup.has(k)).map((k) => lookup.get(k));
    if (remainingItems.length === 0) { removeCheckpoint(user, id); startFresh(category); return; }
    const wrongAnswers = {};
    Object.entries(cp.wrongAnswers || {}).forEach(([k, v]) => {
      if (lookup.has(k)) wrongAnswers[k] = { item: lookup.get(k), selected: v.selected };
    });
    const groups = chunkPracticeQueue(remainingItems, 5);
    setQuiz({
      catId: category.id,
      mode: "practice",
      order: remainingItems,
      pos: 0,
      answered: false,
      selected: null,
      score: 0,
      total: remainingItems.length,
      missed: [],
      remaining: groups[0]?.slice(1) || [],
      mastered: cp.mastered || 0,
      totalUnique: cp.totalUnique || remainingItems.length,
      attempts: cp.attempts || 0,
      firstTryCorrect: cp.firstTryCorrect || 0,
      retryCounts: cp.retryCounts || {},
      wrongAnswers,
      practiceCurrent: groups[0]?.[0] || null,
      practiceGroups: groups,
      practiceGroupIndex: 0,
      groupCorrect: 0,
      groupTotal: 0,
      waitingForNextCheckpoint: false,
      checkpointSummary: null,
      rewardHistory: [],
      startTime: cp.startedAt || Date.now(),
      resumed: true,
    });
    setResumeOffer(null);
    flashToast("✓ Session restored — continuing where you left off");
  }

  function startFresh(category) {
    const special = buildSpecialQueue(category, type, progress);
    let queue;
    if (special) queue = special;
    else {
      queue = buildQueue(category, type, idx);
      if (queue.length === 0 && type !== "bookmarked" && type !== "missed") { setEmpty(true); return; }
    }
    if (queue.length === 0) { setEmpty(true); return; }
    setResumeOffer(null);
    initQuiz(queue, category);
  }

  // reset any live session when the session definition changes (nav between
  // full / random / sub / bookmarked / missed, or mode switches)
  useEffect(() => {
    setQuiz(null);
    setResumeOffer(null);
    setEmpty(false);
  }, [id, type, idx, mode]);

  // build the queue and start — or, in practice mode, offer to resume a
  // saved session that matches the same chapter + range
  useEffect(() => {
    if (!cat) return;
    if (mode !== "test" && mode !== "practice") return; // listen has its own effect
    if (quiz) return;
    // bookmarks, misses and (for logged-in users) checkpoints live in the
    // progress document — wait for it before deciding
    const needsProgress = type === "bookmarked" || type === "missed" || (mode === "practice" && user);
    if (needsProgress && !progress) return;
    if (type === "bookmarked" || type === "missed") {
      const queue = buildSpecialQueue(cat, type, progress);
      if (!queue || queue.length === 0) { setEmpty(true); return; }
      if (mode === "practice") maybeOfferResume(queue, cat); else initQuiz(queue, cat);
      return;
    }
    const queue = buildQueue(cat, type, idx);
    if (queue.length === 0) { setEmpty(true); return; }
    if (mode === "practice") maybeOfferResume(queue, cat); else initQuiz(queue, cat);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cat, progress, mode, type, idx, quiz]);

  function maybeOfferResume(queue, category) {
    const cp = readCheckpoint(user, id, progress);
    const matchesType = cp && cp.type === type && (cp.idx ?? null) === subIdxForCheckpoint;
    if (matchesType && (cp.remaining || []).length > 0) {
      if (resumeNow) { restoreFromCheckpoint(cp, category); return; }
      setResumeOffer({ checkpoint: cp });
      return;
    }
    if (resumeNow) { /* nothing to resume — start normally */ }
    initQuiz(queue, category);
  }

  const startNextPracticeCheckpoint = () => {
    if (!quiz || quiz.mode !== "practice") return;
    setQuiz((q) => {
      if (!q.practiceGroups || q.practiceGroupIndex === null) return { ...q, finished: true };
      const nextIndex = q.practiceGroupIndex + 1;
      const hasNext = nextIndex < q.practiceGroups.length;
      if (!hasNext) {
        return { ...q, waitingForNextCheckpoint: false, checkpointSummary: null, finished: true };
      }
      const nextGroup = q.practiceGroups[nextIndex];
      return {
        ...q,
        practiceGroupIndex: nextIndex,
        practiceCurrent: nextGroup[0],
        remaining: nextGroup.slice(1),
        answered: false,
        selected: null,
        waitingForNextCheckpoint: false,
        checkpointSummary: null,
        groupCorrect: 0,
        groupTotal: 0,
      };
    });
    scheduleCheckpointSave();
  };

  const selectOption = async (choiceIdx) => {
    if (!quiz || quiz.answered) return;
    const item = current;
    const correct = choiceIdx === item.q.correct;
    const updated = { ...quiz, answered: true, selected: choiceIdx };
    if (quiz.mode === "test") {
      if (correct) updated.score++;
      else updated.missed.push({ item, selected: choiceIdx });
    } else {
      updated.attempts++;
      const groupTotal = (quiz.groupTotal || 0) + 1;
      updated.groupTotal = groupTotal;
      const rkey = itemKey(item);
      if (correct) {
        updated.groupCorrect = (quiz.groupCorrect || 0) + 1;
        if (!(rkey in quiz.retryCounts)) updated.firstTryCorrect++;
        updated.mastered++;
      } else {
        updated.retryCounts[rkey] = (updated.retryCounts[rkey] || 0) + 1;
        updated.wrongAnswers = { ...quiz.wrongAnswers, [rkey]: { item, selected: choiceIdx } };
        const remaining = [...(updated.remaining || [])];
        const insertPos = remaining.length === 0 ? 0 : 1 + Math.floor(Math.random() * remaining.length);
        remaining.splice(insertPos, 0, item);
        updated.remaining = remaining;
      }
    }
    setQuiz(updated);
    if (quiz.mode === "test") {
      try {
        await fetch("/api/progress", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ type: "answer", catId: quiz.catId, subIdx: item.subIdx, num: item.q.num, correct, mode: "test" }),
        });
      } catch {}
    } else {
      scheduleCheckpointSave();
    }
  };

  const nextQuestion = async () => {
    if (!quiz) return;
    if (quiz.mode === "test") {
      const nextPos = quiz.pos + 1;
      if (nextPos >= quiz.order.length) {
        const snap = quiz;
        try {
          await fetch("/api/progress", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              type: "complete", catId: snap.catId,
              kind: type === "full" ? "FULL" : type === "random" ? "RANDOM" : type === "bookmarked" ? "BOOKMARKED" : type === "missed" ? "MISSED" : String(idx),
              score: snap.score, total: snap.total, mode: "test",
            }),
          });
        } catch {}
        setQuiz((q) => ({ ...q, finished: true, finishedAt: Date.now(), pct: Math.round(q.score / q.total * 100) }));
        return;
      }
      setQuiz((q) => ({ ...q, pos: nextPos, answered: false, selected: null }));
    } else {
      if (quiz.remaining.length === 0) {
        const totalInGroup = quiz.groupTotal || 0;
        const correctInGroup = quiz.groupCorrect || 0;
        const pct = totalInGroup > 0 ? Math.round((correctInGroup / totalInGroup) * 100) : 0;
        const reward = rewardForPerformance(pct);
        const currentGroupNumber = (quiz.practiceGroupIndex ?? 0) + 1;
        const totalGroups = quiz.practiceGroups?.length || 1;
        const summary = { correct: correctInGroup, total: totalInGroup, pct, reward, groupNumber: currentGroupNumber, totalGroups };
        if ((quiz.practiceGroupIndex ?? 0) + 1 < (quiz.practiceGroups?.length || 0)) {
          setQuiz((q) => ({ ...q, waitingForNextCheckpoint: true, checkpointSummary: summary, answered: false, selected: null, practiceCurrent: null, remaining: [], rewardHistory: [...q.rewardHistory, reward] }));
          scheduleCheckpointSave();
          return;
        }
        setQuiz((q) => ({ ...q, finished: true, waitingForNextCheckpoint: false, checkpointSummary: summary, rewardHistory: [...q.rewardHistory, reward] }));
        removeCheckpoint(user, id); // chapter finished — no need to keep the session
        return;
      }
      setQuiz((q) => {
        const remaining = [...q.remaining];
        const nextItem = remaining.shift();
        return { ...q, practiceCurrent: nextItem, answered: false, selected: null, remaining };
      });
      scheduleCheckpointSave();
    }
  };

  const toggleBookmark = async (activeItem) => {
    if (!activeItem) return;
    const key = activeItem.subIdx + "-" + activeItem.q.num;
    const wasBookmarked = !!progress?.bookmarks?.[id]?.includes(key);
    setProgress((p) => {
      const base = p || {};
      const existing = base.bookmarks?.[id] || [];
      const nextList = wasBookmarked ? existing.filter((k) => k !== key) : [...existing, key];
      return { ...base, bookmarks: { ...(base.bookmarks || {}), [id]: nextList } };
    });
    flashToast(wasBookmarked ? "Bookmark removed" : "★ Bookmarked");
    try {
      await fetch("/api/progress", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "bookmark", catId: id, subIdx: activeItem.subIdx, num: activeItem.q.num }),
      });
    } catch {}
  };
  const isBookmarked = (item) => !!item && !!progress?.bookmarks?.[id]?.includes(itemKey(item));

  const restart = () => {
    if (!cat) return;
    removeCheckpoint(user, id);
    const q = buildQueue(cat, type, idx);
    if (q.length > 0) { initQuiz(q, cat); return; }
    if (type === "bookmarked" || type === "missed") setQuiz(null);
  };

  const retryWrong = () => {
    if (!cat || !quiz || quiz.mode !== "practice") return;
    const wrongItems = Object.values(quiz.wrongAnswers || {}).map((w) => w.item);
    if (wrongItems.length === 0) return;
    removeCheckpoint(user, id);
    initQuiz(wrongItems, cat);
  };

  // ================= Listen & Learn =================
  // (listenQueue + player hook are declared at the top with the other state)

  // persist speed + read-options — server for logged-in users (follows the account
  // across devices), localStorage for guests
  useEffect(() => {
    if (lp.provider === undefined) return;      // provider probe not resolved yet
    if (mode !== "listen") return;              // only persist while the player is in use
    if (user && !progress) return;              // wait for synced prefs before writing
    const t = setTimeout(() => {
      savePrefs(user, { listenRate: lp.rate, listenSpeakOptions: lp.speakOptions });
    }, 600);
    return () => clearTimeout(t);
  }, [lp.rate, lp.speakOptions, lp.provider, user, progress, mode]);

  // apply account-synced prefs once, before first playback
  const prefsAppliedRef = useRef(false);
  useEffect(() => {
    if (prefsAppliedRef.current || !user || !progress || mode !== "listen") return;
    prefsAppliedRef.current = true;
    const p = progress.prefs || {};
    if (lp.speeds.includes(p.listenRate) && p.listenRate !== lp.rate) lp.setRate(p.listenRate);
    if (typeof p.listenSpeakOptions === "boolean" && p.listenSpeakOptions !== lp.speakOptions) lp.toggleOptions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, progress, mode]);

  useEffect(() => {
    if (mode !== "listen" || !cat) return;
    // Build each set once: `progress` also changes when a bookmark is toggled,
    // and a rebuild would reshuffle the questions under the learner.
    const setKey = `${cat.id}|${type}|${idx}`;
    if (listenBuiltRef.current === setKey) return;
    if (type === "bookmarked" || type === "missed") {
      if (!progress) return;
      listenBuiltRef.current = setKey;
      const out = buildSpecialQueue(cat, type, progress);
      if (out && out.length > 0) setListenQueue(out);
      else setEmpty(true);
      return;
    }
    const q = buildQueue(cat, type, idx);
    listenBuiltRef.current = setKey;
    if (q.length === 0) { setEmpty(true); return; }
    setListenQueue(q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cat, progress, mode, type, idx]);

  // keyboard shortcuts
  useEffect(() => {
    const onKey = (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (mode === "listen") return; // ReelFeed has its own keys
      if (!quiz || quiz.finished || quiz.waitingForNextCheckpoint) return;
      if (!quiz.answered) {
        const map = { "1": 0, "2": 1, "3": 2, "4": 3, a: 0, b: 1, c: 2, d: 3 };
        const pick = map[e.key?.toLowerCase?.()];
        if (pick !== undefined) { e.preventDefault(); selectOption(pick); }
      } else if (e.key === "Enter" || e.key === "ArrowRight") {
        e.preventDefault();
        nextQuestion();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, quiz]);

  // A new question starts at the top of the page. After an answer, bring the
  // explanation and the Next button under it into view.
  const whyRef = useRef(null);
  const screen = !quiz ? "none" : quiz.finished ? "done" : quiz.waitingForNextCheckpoint ? "checkpoint" : quiz.mode === "test" ? quiz.pos : quiz.attempts - (quiz.answered ? 1 : 0);
  useEffect(() => { window.scrollTo(0, 0); }, [screen]);
  useEffect(() => {
    if (!quiz?.answered) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    whyRef.current?.scrollIntoView({ block: "nearest", behavior: still ? "auto" : "smooth" });
  }, [quiz?.answered, screen]);

  // The colours behind the glass move a little with every question and turn
  // green for a right answer (see "ambience" in globals.css).
  const right = !!quiz?.answered && !quiz.finished && !quiz.waitingForNextCheckpoint && quiz.selected === current?.q.correct;
  useEffect(() => {
    if (mode === "listen") return; // ReelFeed moves them itself
    document.body.dataset.turn = (Number(screen) || 0) % 4;
    document.body.dataset.glow = right ? "ok" : "";
  }, [mode, screen, right]);
  useEffect(() => () => { delete document.body.dataset.turn; delete document.body.dataset.glow; }, []);

  // ================= Render helpers =================
  const backHref = `/subject/${id}`;

  // ================= Render: loading / error / empty =================
  if (loadError) {
    return (
      <Screen backHref={backHref}>
        <div className="message">
          <h2>Couldn&apos;t load this session</h2>
          <p>{loadError} Check your connection and try again.</p>
          <div className="btn-row">
            <button className="btn" onClick={loadCategory}>Try again</button>
            <Link href={backHref} className="btn secondary">Back to subject</Link>
          </div>
        </div>
      </Screen>
    );
  }
  if (empty) {
    return (
      <Screen backHref={backHref}>
        <div className="message">
          <h2>Nothing here yet</h2>
          <p>{type === "bookmarked"
            ? "Tap the star on any question to bookmark it — your saved questions will collect here."
            : type === "missed"
              ? "Questions you answer wrong in Test mode show up here for smart review."
              : "This set has no questions yet. New questions will appear here as soon as they're added."}</p>
          <div className="btn-row"><Link href={backHref} className="btn">Back to subject</Link></div>
        </div>
      </Screen>
    );
  }

  // ================= Render: Listen mode =================
  if (mode === "listen") {
    if (!cat || !listenQueue) return <Loading />;
    return (
      <ReelFeed
        key={listenBuiltRef.current}
        queue={listenQueue}
        lp={lp}
        backHref={backHref}
        practiceHref={`/quiz/${id}?mode=practice&type=${type}${idx ? `&idx=${idx}` : ""}`}
        isBookmarked={isBookmarked}
        onToggleBookmark={toggleBookmark}
      >
        <Toast message={toastMsg} show={toastShow} />
      </ReelFeed>
    );
  }

  // ================= Render: quiz (test / practice) =================
  if (!cat) return <Loading />;

  // Resume prompt — shown before a saved practice session is re-entered
  if (mode === "practice" && resumeOffer && !quiz) {
    const cp = resumeOffer.checkpoint;
    const done = cp.completedCount || 0;
    const totalU = cp.totalUnique || 0;
    const pct = totalU > 0 ? Math.round((done / totalU) * 100) : 0;
    return (
      <Screen
        backHref={backHref} backLabel="Not now"
        foot={<>
          <button className="btn xl secondary" onClick={() => { removeCheckpoint(user, id); startFresh(cat); }}>Start again</button>
          <button className="btn xl" onClick={() => restoreFromCheckpoint(cp, cat)}><IconPlay />Continue</button>
        </>}
      >
        <div className="result">
          <p>Continue your practice session?</p>
          <h1 style={{ fontSize: 38, lineHeight: 1.15 }}>{cat.title}</h1>
          <p>Question {Math.min(totalU, done + 1)} of {totalU} · mastered {cp.mastered || 0} · {timeAgo(cp.updatedAt)}</p>
        </div>
        <Bar pct={pct} size="thick" />
      </Screen>
    );
  }

  if (!quiz) return <Loading />;

  if (quiz.finished) {
    if (quiz.mode === "test") {
      const isCelebrated = quiz.pct >= 70;
      const badgeLabel = quiz.pct >= 90 ? "Outstanding" : quiz.pct >= 80 ? "Great work" : "Well done";
      const secs = Math.max(1, Math.round(((quiz.finishedAt || Date.now()) - quiz.startTime) / 1000));
      return (
        <Screen backHref={backHref} backLabel="Back to subject">
          {isCelebrated && <Confetti />}
          <Score
            pct={quiz.pct} label={`${quiz.score} of ${quiz.total} correct`} cheer={isCelebrated ? badgeLabel : null} tag="Test result"
            title={isCelebrated ? "You cleared the threshold!" : quiz.pct >= 50 ? "Almost there" : "Keep going"}
            text={isCelebrated
              ? "Strong performance — keep the streak alive with another set."
              : "Review your misses below, then try again. The next celebration is closer than you think."}
          />
          <dl className="stats">
            <div><dt>Correct</dt><dd><Counter value={quiz.score} /></dd></div>
            <div><dt>Wrong</dt><dd><Counter value={quiz.total - quiz.score} /></dd></div>
            <div><dt>Time taken</dt><dd>{formatListenTime(secs)}</dd></div>
            <div><dt>Avg / question</dt><dd>{Math.round(secs / quiz.total)}s</dd></div>
          </dl>
          <div className="actions">
            {quiz.missed.length > 0 && <Link href={`/quiz/${id}?mode=practice&type=missed`} className="btn xl">Practice misses</Link>}
            <button className={`btn xl ${quiz.missed.length > 0 ? "secondary" : ""}`} onClick={restart}><IconReplay />Retry this set</button>
          </div>
          <Review title="Review your misses" list={quiz.missed} />
        </Screen>
      );
    }

    const wrongList = Object.values(quiz.wrongAnswers || {});
    const practicePct = quiz.totalUnique > 0 ? Math.round((quiz.firstTryCorrect / quiz.totalUnique) * 100) : 0;
    const isCelebrated = practicePct >= 70;
    return (
      <Screen backHref={backHref} backLabel="Back to subject">
        {isCelebrated && <Confetti />}
        <Score
          pct={practicePct} label="first-try accuracy" cheer={isCelebrated ? "All mastered" : null} tag="Practice complete"
          title={`You mastered all ${quiz.totalUnique} questions`}
          text={isCelebrated ? "Every re-queue you survived made this possible. Beautiful persistence." : "Resilience counts — every retry locked in an answer."}
        />
        <dl className="stats">
          <div><dt>Mastered</dt><dd><Counter value={quiz.totalUnique} /></dd></div>
          <div><dt>Attempts</dt><dd><Counter value={quiz.attempts} /></dd></div>
          <div><dt>First-try correct</dt><dd><Counter value={quiz.firstTryCorrect} /></dd></div>
        </dl>
        <div className="actions">
          {wrongList.length > 0 && <button className="btn xl" onClick={retryWrong}>Retry wrong answers ({wrongList.length})</button>}
          <button className={`btn xl ${wrongList.length > 0 ? "secondary" : ""}`} onClick={restart}><IconReplay />Practice again</button>
        </div>
        <Review title="Answered wrong at least once" list={wrongList} />
      </Screen>
    );
  }

  if (quiz.mode === "practice" && quiz.waitingForNextCheckpoint) {
    const summary = quiz.checkpointSummary || {};
    const reward = summary.reward || { label: "Reward", emoji: "✨", xp: "+0 XP" };
    const nextLabel = (quiz.practiceGroupIndex ?? 0) + 1 >= (quiz.practiceGroups?.length || 1) ? "Finish chapter" : "Next checkpoint";
    return (
      <Screen
        backHref={backHref}
        foot={<>
          <Link href={backHref} className="btn xl secondary">Take a break</Link>
          <button className="btn xl" onClick={startNextPracticeCheckpoint}>{nextLabel}<IconArrowRight size={20} /></button>
        </>}
      >
        <Score
          pct={summary.pct || 0} label={`${summary.correct || 0} of ${summary.total || 0} correct`} tag={`${reward.emoji} ${reward.label} · ${reward.xp}`}
          title={`Checkpoint ${summary.groupNumber || 1} of ${summary.totalGroups || 1} complete`}
          text="Progress saved. You can close this page and resume anytime."
        />
      </Screen>
    );
  }

  const q = current.q;
  const isTest = quiz.mode === "test";
  const progressPct = isTest
    ? Math.round(((quiz.pos + (quiz.answered ? 1 : 0)) / quiz.total) * 100)
    : Math.round((quiz.mastered / quiz.totalUnique) * 100);
  const groups = isTest ? 0 : quiz.practiceGroups?.length || 0;
  const groupNow = (quiz.practiceGroupIndex ?? 0) + 1;
  const elapsed = Math.max(0, Math.round((nowTick - quiz.startTime) / 1000));
  const marked = isBookmarked(current);

  return (
    <div className="quiz">
      <header className="quiz-head">
        <Link href={backHref} className="icon-btn" aria-label="Back to subject"><IconArrowLeft size={22} /></Link>
        <div className={`quiz-bar ${groups > 24 ? "many" : ""}`}>
          <Bar pct={progressPct} />
          {Array.from({ length: groups }, (_, i) => (
            <i key={i} className={`tick ${i < groupNow ? "on" : ""}`} style={{ left: ((i + 1) / groups) * 100 + "%" }} title={`Checkpoint ${i + 1}`} />
          ))}
        </div>
        <span>{isTest ? `${quiz.pos + 1} of ${quiz.total}` : `Mastered ${quiz.mastered} of ${quiz.totalUnique}`}</span>
      </header>

      {/* keyed, so every question slides in as a new page */}
      <div className="quiz-body" key={screen}>
        <div className="quiz-top">
        <p className="quiz-meta">
          {current.subName} · {isTest
            ? `Test · score ${quiz.score}/${quiz.pos + (quiz.answered ? 1 : 0)}`
            : `Practice${groups ? ` · Checkpoint ${groupNow}/${groups}` : ""} · ${quiz.attempts} ${quiz.attempts === 1 ? "try" : "tries"}`}
        </p>
        {isTest
          ? <span className="quiz-status" title="Time elapsed"><IconClock />{formatListenTime(elapsed)}</span>
          : <span className={`quiz-status ${savingNote === "error" ? "bad" : "ok"}`} role="status">
              {savingNote === "saved" && <><IconCheck />Saved</>}
              {savingNote === "error" && "Save failed"}
            </span>}
        <button className={`star-btn ${marked ? "on" : ""}`} onClick={() => toggleBookmark(current)} title="Bookmark" aria-label="Bookmark question" aria-pressed={marked}><IconStar size={24} /></button>
        </div>
        <h1 className={`question ${q.text.length > LONG_QUESTION ? "long" : ""}`}>{q.text}</h1>
        <div className={`options ${quiz.answered ? "answered" : ""}`} role="radiogroup" aria-label="Answer options">
          {q.options.map((opt, i) => {
            const ok = quiz.answered && i === q.correct;
            const no = quiz.answered && !ok && i === quiz.selected;
            return (
              <button key={i} className={`option ${ok ? (right ? "ok hit" : "ok") : no ? "no" : ""}`} onClick={() => selectOption(i)} role="radio" aria-checked={quiz.selected === i} tabIndex={quiz.answered ? -1 : 0}>
                <b>{ok ? <IconCheck size={22} /> : no ? <IconX size={22} /> : letter(i)}</b>
                <span>{opt}</span>
                {ok && <small>Correct</small>}
                {no && <small>Your answer</small>}
              </button>
            );
          })}
        </div>
        <div aria-live="polite">
          {quiz.answered && (
            <div className="why" ref={whyRef}>
              <h2>{right ? "Correct" : `Answer: ${letter(q.correct)}`}</h2>
              <p>{q.expl}</p>
              {!isTest && !right && <p>This question will come back later in this checkpoint.</p>}
            </div>
          )}
        </div>
        {quiz.answered && <button className="btn xl go" onClick={nextQuestion}>Next<IconArrowRight size={22} /></button>}
        <p className="kbd-hint">{quiz.answered ? <><kbd>↵</kbd> next</> : <><kbd>1</kbd>–<kbd>4</kbd> answer</>}</p>
      </div>

      <Toast message={toastMsg} show={toastShow} />
    </div>
  );
}

const Loading = () => <div className="loading" role="status"><span className="spinner" />Loading…</div>;

// Frame for every quiz screen that is not a question: a way back on top and,
// when there is a next step, its button right under the content, like Next.
function Screen({ backHref, backLabel = "Back", foot, children }) {
  return (
    <div className="quiz">
      <header className="quiz-head"><Link href={backHref} className="back-link"><IconArrowLeft size={22} />{backLabel}</Link></header>
      <div className="quiz-body">
        {children}
        {foot && <div className="actions">{foot}</div>}
      </div>
    </div>
  );
}

function Score({ pct, label, cheer, tag, title, text }) {
  const [shown, setShown] = useState(0);
  useEffect(() => { const t = setTimeout(() => setShown(pct), 60); return () => clearTimeout(t); }, [pct]);
  return (
    <div className="result">
      {cheer ? <p className="cheer"><IconTrophy />{cheer}</p> : <p>{tag}</p>}
      <h1><Counter value={pct} suffix="%" /><small>{label}</small></h1>
      <Bar pct={shown} size="thick" />
      <h2>{title}</h2>
      <p>{text}</p>
    </div>
  );
}

function Review({ title, list }) {
  if (!list.length) return null;
  return (
    <section>
      <div className="head" style={{ marginBottom: 14 }}><h2>{title}</h2><span>{list.length} questions</span></div>
      {list.map(({ item: { q }, selected }, i) => (
        <div key={i} className="review">
          <h3>{q.text}</h3>
          <p className="mine"><IconX />Your answer: {letter(selected)}) {q.options[selected]}</p>
          <p className="right"><IconCheck />Correct: {letter(q.correct)}) {q.options[q.correct]}</p>
          {q.expl && <p className="expl">{q.expl}</p>}
        </div>
      ))}
    </section>
  );
}

function timeAgo(ts) {
  if (!ts) return "just now";
  const s = Math.max(1, Math.floor((Date.now() - Number(ts)) / 1000));
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} hr ago`;
  const d = Math.floor(h / 24);
  return `${d} day${d > 1 ? "s" : ""} ago`;
}
