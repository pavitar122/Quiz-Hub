"use client";
import { Suspense, useEffect, useState, useRef, useCallback } from "react";
import { useParams, useSearchParams } from "next/navigation";
import Link from "next/link";
import Confetti from "@/components/Confetti";
import Toast from "@/components/Toast";
import Counter from "@/components/Counter";
import ReelFeed from "@/components/ReelFeed";
import { useAuth } from "@/context/AuthContext";
import {
  readCheckpoint, saveCheckpoint, removeCheckpoint, savePrefs, readPrefs,
} from "@/lib/checkpoint";
import { useListenPlayer } from "@/hooks/useListenPlayer";
import {
  IconArrowLeft, IconArrowRight, IconStar, IconPlay, IconReplay,
  IconClock, IconCheck, IconX, IconTarget, IconRepeat, IconTrophy,
} from "@/components/Icons";

export default function QuizPage() {
  // useSearchParams requires a Suspense boundary during prerendering.
  return (
    <Suspense fallback={<div className="loading-row"><span className="spinner"></span> Loading quiz…</div>}>
      <QuizInner />
    </Suspense>
  );
}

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
      .then((r) => { if (!r.ok) throw new Error("Could not load questions"); return r.json(); })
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
    if (pct >= 90) return { label: "Legendary", emoji: "🏆", xp: "+25 XP", tone: "gold" };
    if (pct >= 80) return { label: "Excellent", emoji: "🥇", xp: "+18 XP", tone: "gold" };
    if (pct >= 70) return { label: "Strong", emoji: "⭐", xp: "+12 XP", tone: "silver" };
    if (pct >= 55) return { label: "Solid", emoji: "✨", xp: "+8 XP", tone: "bronze" };
    return { label: "Review Run", emoji: "🔁", xp: "+4 XP", tone: "neutral" };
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

  // ================= Render helpers =================
  const backLink = <Link href={`/subject/${id}`} className="back-link"><IconArrowLeft size={16} />Back</Link>;
  const letter = (i) => String.fromCharCode(65 + i);

  // ================= Render: loading / error / empty =================
  if (loadError) {
    return (
      <div className="quiz-wrap">
        <div className="error-card">
          <span className="dwg-tag">Loading failed</span>
          <h2>Couldn&apos;t load this session</h2>
          <p>{loadError} Check your connection and try again.</p>
          <div className="btn-row center">
            <button className="btn" onClick={loadCategory}>Try again</button>
            <Link href={`/subject/${id}`} className="btn secondary">Back to subject</Link>
          </div>
        </div>
      </div>
    );
  }
  if (empty) {
    return (
      <div className="quiz-wrap">
        <div className="top-bar">{backLink}</div>
        <div className="dwg-card result-card">
          <span className="stat-icon" style={{ margin: "0 auto 14px", width: 56, height: 56 }}>{type === "bookmarked" ? <IconStar /> : <IconRepeat />}</span>
          <h2 className="result-title">Nothing here yet</h2>
          <p className="verdict">{type === "bookmarked"
            ? "Tap the star on any question to bookmark it — your saved questions will collect here."
            : type === "missed"
              ? "Questions you answer wrong in Test mode show up here for smart review."
              : "This set has no questions yet. New questions will appear here as soon as they're added."}</p>
          <div className="btn-row center">
            <Link href={`/subject/${id}`} className="btn">Back to subject</Link>
          </div>
        </div>
      </div>
    );
  }

  // ================= Render: Listen mode =================
  if (mode === "listen") {
    if (!cat || !listenQueue) return <div className="loading-row"><span className="spinner"></span> Loading Listen &amp; Learn…</div>;
    return (
      <ReelFeed
        key={listenBuiltRef.current}
        queue={listenQueue}
        lp={lp}
        backHref={`/subject/${id}`}
        practiceHref={`/quiz/${id}?mode=practice&type=${type}${idx ? `&idx=${idx}` : ""}`}
        isBookmarked={isBookmarked}
        onToggleBookmark={toggleBookmark}
      >
        <Toast message={toastMsg} show={toastShow} />
      </ReelFeed>
    );
  }

  // ================= Render: quiz (test / practice) =================
  if (!cat) return <div className="loading-row"><span className="spinner"></span> Loading quiz…</div>;

  // Resume prompt — shown before a saved practice session is re-entered
  if (mode === "practice" && resumeOffer && !quiz) {
    const cp = resumeOffer.checkpoint;
    const done = cp.completedCount || 0;
    const totalU = cp.totalUnique || 0;
    const pct = totalU > 0 ? Math.round((done / totalU) * 100) : 0;
    const posLabel = Math.min(totalU, done + 1);
    return (
      <div className="quiz-wrap">
        <div className="top-bar">{backLink}</div>
        <div className="resume-card">
          <span className="dwg-tag">Checkpoint found</span>
          <h2 className="resume-title">Continue your practice session?</h2>
          <p className="resume-sub">You have an unfinished session in <b>{cat.title}</b>.</p>
          <div className="resume-progress">
            <span>{done}/{totalU}</span>
            <div className="bar"><div className="fill" style={{ width: pct + "%" }}></div></div>
            <span>{pct}%</span>
          </div>
          <div className="resume-meta">
            <span>You were on <b>question {posLabel} of {totalU}</b></span>
            <span>Mastered so far: <b>{cp.mastered || 0}</b></span>
            <span>Last activity: <b>{timeAgo(cp.updatedAt)}</b></span>
          </div>
          <div className="resume-actions">
            <button className="btn" onClick={() => restoreFromCheckpoint(cp, cat)}><IconPlay size={14} />Continue session</button>
            <button className="btn secondary" onClick={() => { removeCheckpoint(user, id); startFresh(cat); }}>Start again</button>
            <Link href={`/subject/${id}`} className="btn ghost">Not now</Link>
          </div>
        </div>
      </div>
    );
  }

  if (!quiz) return <div className="loading-row"><span className="spinner"></span> Loading quiz…</div>;

  if (quiz.finished) {
    if (quiz.mode === "test") {
      const isCelebrated = quiz.pct >= 70;
      const badgeLabel = quiz.pct >= 90 ? "Outstanding" : quiz.pct >= 80 ? "Great work" : "Well done";
      const secs = Math.max(1, Math.round(((quiz.finishedAt || Date.now()) - quiz.startTime) / 1000));
      return (
        <div className="quiz-wrap">
          <div className="top-bar">{backLink}</div>
          <div className={`dwg-card result-card ${isCelebrated ? "result-celebrated" : ""}`}>
            {isCelebrated && <Confetti />}
            {isCelebrated ? <span className="result-badge"><IconTrophy size={14} />{badgeLabel}</span> : <span className="dwg-tag">Test result</span>}
            <ScoreRing pct={quiz.pct} label={`${quiz.score} of ${quiz.total}`} />
            <h2 className="result-title">{isCelebrated ? "You cleared the threshold!" : quiz.pct >= 50 ? "Almost there" : "Keep going"}</h2>
            <p className="verdict">{isCelebrated
              ? "Strong performance — keep the streak alive with another set."
              : "Review your misses below, then try again. The next celebration is closer than you think."}</p>
            <div className="stat-grid">
              <div className="stat-box"><div className="num" style={{ color: "var(--correct)" }}><Counter value={quiz.score} /></div><div className="lab">Correct</div></div>
              <div className="stat-box"><div className="num" style={{ color: "var(--wrong)" }}><Counter value={quiz.total - quiz.score} /></div><div className="lab">Wrong</div></div>
              <div className="stat-box"><div className="num">{formatListenTime(secs)}</div><div className="lab">Time taken</div></div>
              <div className="stat-box"><div className="num">{Math.round(secs / quiz.total)}s</div><div className="lab">Avg / question</div></div>
            </div>
            <div className="btn-row center">
              <button className="btn" onClick={restart}><IconReplay size={15} />Retry this set</button>
              {quiz.missed.length > 0 && <Link href={`/quiz/${id}?mode=practice&type=missed`} className="btn secondary"><IconRepeat size={15} />Practice misses</Link>}
              <Link href={`/subject/${id}`} className="btn ghost">Back to subject</Link>
            </div>
            {quiz.missed.length > 0 && (
              <div className="review-list">
                <div className="section-head" style={{ marginTop: 0 }}><div><h2>Review your misses</h2></div><span className="aside">{quiz.missed.length} questions</span></div>
                {quiz.missed.map((m, i) => (
                  <div key={i} className="review-item">
                    <div className="rq">{m.item.q.text}</div>
                    <div className="ra wrong-ans"><IconX size={15} />Your answer: {letter(m.selected)}) {m.item.q.options[m.selected]}</div>
                    <div className="ra right-ans"><IconCheck size={15} />Correct: {letter(m.item.q.correct)}) {m.item.q.options[m.item.q.correct]}</div>
                    {m.item.q.expl && <div className="rx">{m.item.q.expl}</div>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      );
    }

    const wrongList = Object.values(quiz.wrongAnswers || {});
    const practicePct = quiz.totalUnique > 0 ? Math.round((quiz.firstTryCorrect / quiz.totalUnique) * 100) : 0;
    const isCelebrated = practicePct >= 70;
    return (
      <div className="quiz-wrap">
        <div className="top-bar">{backLink}</div>
        <div className={`dwg-card result-card ${isCelebrated ? "result-celebrated" : ""}`}>
          {isCelebrated && <Confetti />}
          {isCelebrated ? <span className="result-badge"><IconTrophy size={14} />All mastered</span> : <span className="dwg-tag">Practice complete</span>}
          <ScoreRing pct={practicePct} label="first-try accuracy" />
          <h2 className="result-title">You mastered all {quiz.totalUnique} questions</h2>
          <p className="verdict">{isCelebrated ? "Every re-queue you survived made this possible. Beautiful persistence." : "Resilience counts — every retry locked in an answer."}</p>
          <div className="stat-grid">
            <div className="stat-box"><div className="num"><Counter value={quiz.totalUnique} /></div><div className="lab">Mastered</div></div>
            <div className="stat-box"><div className="num"><Counter value={quiz.attempts} /></div><div className="lab">Attempts</div></div>
            <div className="stat-box"><div className="num"><Counter value={quiz.firstTryCorrect} /></div><div className="lab">First-try correct</div></div>
          </div>
          <div className="btn-row center">
            <button className="btn" onClick={restart}><IconReplay size={15} />Practice again</button>
            {wrongList.length > 0 && <button className="btn secondary" onClick={retryWrong}>Retry wrong answers ({wrongList.length})</button>}
            <Link href={`/subject/${id}`} className="btn ghost">Back to subject</Link>
          </div>
          {wrongList.length > 0 && (
            <div className="review-list">
              <div className="section-head" style={{ marginTop: 0 }}><div><h2>Answered wrong at least once</h2></div><span className="aside">{wrongList.length} questions</span></div>
              {wrongList.map((m, i) => (
                <div key={i} className="review-item">
                  <div className="rq">{m.item.q.text}</div>
                  <div className="ra wrong-ans"><IconX size={15} />Your answer: {letter(m.selected)}) {m.item.q.options[m.selected]}</div>
                  <div className="ra right-ans"><IconCheck size={15} />Correct: {letter(m.item.q.correct)}) {m.item.q.options[m.item.q.correct]}</div>
                  {m.item.q.expl && <div className="rx">{m.item.q.expl}</div>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (quiz.mode === "practice" && quiz.waitingForNextCheckpoint) {
    const summary = quiz.checkpointSummary || {};
    const reward = summary.reward || { label: "Reward", emoji: "✨", xp: "+0 XP", tone: "neutral" };
    const nextLabel = (quiz.practiceGroupIndex ?? 0) + 1 >= (quiz.practiceGroups?.length || 1) ? "Finish chapter" : "Next checkpoint";
    return (
      <div className="quiz-wrap">
        <div className="top-bar">{backLink}<span className="pill ok"><IconCheck size={14} />Progress saved</span></div>
        <div className="dwg-card result-card">
          <span className="result-badge">{reward.emoji} {reward.label} · {reward.xp}</span>
          <ScoreRing pct={summary.pct || 0} label={`${summary.correct || 0} of ${summary.total || 0} correct`} />
          <h2 className="result-title">Checkpoint {summary.groupNumber || 1} of {summary.totalGroups || 1} complete</h2>
          <p className="verdict">You can close this page and resume anytime — your place is saved.</p>
          <div className="btn-row center">
            <button className="btn lg" onClick={startNextPracticeCheckpoint}>{nextLabel}<IconArrowRight size={16} /></button>
            <Link href={`/subject/${id}`} className="btn ghost">Take a break</Link>
          </div>
        </div>
      </div>
    );
  }

  const q = current.q;
  const progressPct = quiz.mode === "test"
    ? Math.round(((quiz.pos + (quiz.answered ? 1 : 0)) / quiz.total) * 100)
    : Math.round((quiz.mastered / quiz.totalUnique) * 100);
  const practiceCheckpointText = quiz.mode === "practice" && quiz.practiceGroups ? `Checkpoint ${((quiz.practiceGroupIndex ?? 0) + 1)}/${quiz.practiceGroups.length}` : null;
  const checkpointMarkers = quiz.mode === "practice" && quiz.practiceGroups ? quiz.practiceGroups.map((_, index) => ({
    left: (((index + 1) / quiz.practiceGroups.length) * 100),
    active: index <= (quiz.practiceGroupIndex ?? 0),
    label: index + 1,
  })) : [];
  const elapsed = Math.max(0, Math.round((nowTick - quiz.startTime) / 1000));
  const answeredRight = quiz.answered && quiz.selected === q.correct;

  return (
    <div className="quiz-wrap">
      <div className="quiz-head">
        {backLink}
        <div className="right">
          {quiz.mode === "practice" && savingNote === "saved" && <span className="pill ok"><IconCheck size={13} />Saved</span>}
          {quiz.mode === "practice" && savingNote === "error" && <span className="pill" style={{ color: "var(--wrong)" }}>Save failed</span>}
          {quiz.mode === "test" && <span className="score-badge tnum" title="Time elapsed"><IconClock size={15} />{formatListenTime(elapsed)}</span>}
          <span className="score-badge tnum">
            {quiz.mode === "test"
              ? <><IconTarget size={15} />{quiz.score}/{quiz.pos + (quiz.answered ? 1 : 0)}</>
              : <><IconRepeat size={15} />{quiz.attempts} tries</>}
          </span>
        </div>
      </div>
      <div className="quiz-title">
        <span><b>{current.subName}</b> · {quiz.mode === "test" ? `Question ${quiz.pos + 1} of ${quiz.total}` : practiceCheckpointText ? `${practiceCheckpointText} · Mastered ${quiz.mastered} of ${quiz.totalUnique}` : `Mastered ${quiz.mastered} of ${quiz.totalUnique}`}</span>
        <span className="pill accent" style={{ padding: "3px 10px", fontSize: 12 }}>{quiz.mode === "test" ? "Test" : "Practice"}</span>
      </div>
      <div className="quiz-progress-bar">
        <div className="quiz-progress-fill" style={{ width: progressPct + "%" }}></div>
        {checkpointMarkers.map((marker) => (
          <div key={marker.label} className={`quiz-progress-marker ${marker.active ? "active" : ""}`} style={{ left: `${marker.left}%` }} title={`Checkpoint ${marker.label}`} />
        ))}
      </div>
      <div className="dwg-card question-card" key={(quiz.mode === "test" ? quiz.pos : quiz.attempts) + "-" + q.num}>
        <div className="q-head-row q-transition">
          <p className="question-text">{q.text}</p>
          <button className={`bookmark-btn ${isBookmarked(current) ? "active" : ""}`} onClick={() => toggleBookmark(current)} title="Bookmark" aria-label="Bookmark question"><IconStar /></button>
        </div>
        <div className={`options ${quiz.answered ? "answered" : ""}`} role="radiogroup" aria-label="Answer options">
          {q.options.map((opt, i) => {
            let cls = "option-row";
            let showOk = false, showNo = false;
            if (quiz.answered) {
              if (i === q.correct) { cls += " correct"; showOk = true; }
              else if (i === quiz.selected) { cls += " wrong"; showNo = true; }
              else cls += " dim";
            }
            return (
              <div key={i} className={cls} onClick={() => selectOption(i)} role="radio" aria-checked={quiz.selected === i} tabIndex={quiz.answered ? -1 : 0}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); selectOption(i); } }}>
                {showOk && <span className="stamp stamp-ok">✓ Correct</span>}
                {showNo && <span className="stamp stamp-no">✗ Your answer</span>}
                <span className="option-letter">{letter(i)}</span>
                <span>{opt}</span>
              </div>
            );
          })}
        </div>
        {quiz.answered && (
          <div className={`explain-box ${answeredRight ? "ok" : "no"}`}>
            <span className="label">{answeredRight ? <IconCheck size={14} /> : <IconX size={14} />}{answeredRight ? "Correct" : `Answer: ${letter(q.correct)}`}</span>
            {q.expl}
            {quiz.mode === "practice" && !answeredRight && <div className="practice-note">This question will come back later in this checkpoint.</div>}
          </div>
        )}
        <div className="q-foot">
          <span className="kbd-hint">
            <span><kbd>1</kbd>–<kbd>4</kbd> answer</span>
            <span><kbd>↵</kbd> next</span>
          </span>
          <button className="btn lg" onClick={nextQuestion} disabled={!quiz.answered}>Next<IconArrowRight size={16} /></button>
        </div>
      </div>
      <Toast message={toastMsg} show={toastShow} />
    </div>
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

function ScoreRing({ pct, label }) {
  const R = 74, C = 2 * Math.PI * R;
  const [shown, setShown] = useState(0);
  useEffect(() => { const t = setTimeout(() => setShown(pct), 60); return () => clearTimeout(t); }, [pct]);
  const color = pct >= 70 ? "var(--correct)" : pct >= 50 ? "var(--star)" : "var(--wrong)";
  return (
    <div className="score-ring">
      <svg width="170" height="170" viewBox="0 0 170 170">
        <circle className="track" cx="85" cy="85" r={R} fill="none" strokeWidth="14" />
        <circle className="bar" cx="85" cy="85" r={R} fill="none" strokeWidth="14" strokeLinecap="round" stroke={color}
          strokeDasharray={C} strokeDashoffset={C * (1 - Math.min(100, Math.max(0, shown)) / 100)} />
      </svg>
      <div className="val"><b><Counter value={pct} suffix="%" /></b><span>{label}</span></div>
    </div>
  );
}
