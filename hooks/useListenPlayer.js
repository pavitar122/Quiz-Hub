"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getListenSegments } from "@/lib/speech-format";

// Listen & Learn playback engine.
//
// Cloud mode (a TTS provider is configured server-side): every section is
// fetched from /api/tts as immutable MP3 (browser + server caches make
// repeats free) and played through ONE shared HTMLAudioElement. That element
// is created and "unlocked" inside the user's tap, which is what iPad/iPhone
// Safari require — a fresh `new Audio()` created after an async fetch is
// blocked by their autoplay policy.
//
// Fallback mode (no provider configured): the browser SpeechSynthesis engine
// pinned to the two best available Indian-English device voices. Tablets and
// phones need extra care here:
//   - Chrome garbage-collects utterances that nothing references, and then
//     `onend` never fires → we keep the live utterance in a ref.
//   - Android often drops `onend` anyway, or never starts after a cancel() →
//     a watchdog polls `speechSynthesis.speaking` and advances / retries.
//   - Android treats pause() as a hard stop, so the desktop "keep-alive"
//     pause/resume heartbeat is only used for desktop network voices.
//   - iOS only allows the first speak() inside a gesture → primed on tap.
//   - The screen sleeping stops device speech → a screen wake lock is held
//     while playing.
//
// Concurrency model: every user action bumps runIdRef, invalidating any
// in-flight async chain from the previous action; intentRef tracks whether
// playback is wanted right now (so gap timers die on pause/stop).

const SPEEDS = [1, 1.5, 2, 2.5, 3];
const CLOUD_AUDIO_CACHE_MAX = 150;
const SILENT_WAV =
  "data:audio/wav;base64,UklGRsQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YaAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

function detectPlatform() {
  if (typeof navigator === "undefined") return { isAndroid: false, isIOS: false, isMobile: false };
  const ua = navigator.userAgent || "";
  const isAndroid = /Android/i.test(ua);
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return { isAndroid, isIOS, isMobile: isAndroid || isIOS || /Mobi|Tablet/i.test(ua) };
}

// ---- module-level cloud audio cache (survives navigation within a session) ----
const audioUrlCache = new Map(); // "voice|text" -> objectURL
const audioInFlight = new Map(); // "voice|text" -> Promise<objectURL>

function cacheObjectUrl(key, url) {
  if (audioUrlCache.size >= CLOUD_AUDIO_CACHE_MAX) {
    const first = audioUrlCache.keys().next().value;
    const old = audioUrlCache.get(first);
    audioUrlCache.delete(first);
    if (old) URL.revokeObjectURL(old);
  }
  audioUrlCache.set(key, url);
}

async function loadSegmentAudio(text, voice) {
  const key = `${voice}|${text}`;
  const hit = audioUrlCache.get(key);
  if (hit) return hit;
  if (audioInFlight.has(key)) return audioInFlight.get(key);

  const p = (async () => {
    const res = await fetch("/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, voice }),
    });
    const ctype = res.headers.get("Content-Type") || "";
    if (ctype.includes("application/json")) {
      const data = await res.json().catch(() => ({}));
      const err = new Error(data?.error || "No cloud voice provider configured");
      // Only a "no provider configured" response (X-TTS-Fallback) silently
      // degrades to device voices; provider failures surface as retryable.
      err.fallback = res.headers.get("X-TTS-Fallback") === "1";
      throw err;
    }
    if (!res.ok) throw new Error(`Speech service error (${res.status})`);
    const url = URL.createObjectURL(await res.blob());
    cacheObjectUrl(key, url);
    return url;
  })().finally(() => audioInFlight.delete(key));

  audioInFlight.set(key, p);
  return p;
}

// ---- SpeechSynthesis fallback: pin the two best Indian-English device voices ----
const normLang = (v) => String(v?.lang || "").replace("_", "-").toLowerCase();

function curateFallbackVoices() {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return { female: null, male: null, any: null };
  const all = window.speechSynthesis.getVoices() || [];
  if (all.length === 0) return { female: null, male: null, any: null };
  const en = all.filter((v) => normLang(v).startsWith("en"));
  const pool = en.length ? en : all;
  const score = (v) => {
    const s = `${v.name} ${v.voiceURI}`.toLowerCase();
    const lang = normLang(v);
    let sc = 0;
    if (lang === "en-in") sc += 10;
    else if (/india/.test(s)) sc += 8;
    else if (lang === "en-gb") sc += 3;
    else if (lang === "en-us") sc += 2;
    if (v.localService) sc += 1;
    return sc;
  };
  const femaleRe = /female|neerja|heera|kalpana|veena|priya|divya|deepa|aditi|isha|kajal|swara|raveena|ananya|lekha|woman|zira|aria|samantha/;
  const maleRe = /male|prabhat|madhur|hemant|ravi|rishi|arjun|rahul|vikram|david|mark|guy|daniel|george/;
  const females = pool.filter((v) => femaleRe.test(`${v.name} ${v.voiceURI}`.toLowerCase())).sort((a, b) => score(b) - score(a));
  const males = pool.filter((v) => maleRe.test(`${v.name} ${v.voiceURI}`.toLowerCase()) && !/female/.test(v.name.toLowerCase())).sort((a, b) => score(b) - score(a));
  const generic = pool.slice().sort((a, b) => score(b) - score(a));
  return {
    female: females[0] || generic[0] || null,
    male: males[0] || generic[0] || null,
    any: generic[0] || null,
  };
}

// rough spoken duration, used only by the fallback watchdog
function estimateSpeechMs(text, rate) {
  const words = text.split(/\s+/).filter(Boolean).length;
  return (words / (2.5 * Math.max(1, rate || 1))) * 1000 + 1500;
}

export function useListenPlayer({ queue, initialPrefs }) {
  const [provider, setProvider] = useState(undefined); // undefined = probing, null = fallback
  const [voice, setVoice] = useState(initialPrefs?.listenVoice === "male" ? "male" : "female");
  const [rate, setRateState] = useState(SPEEDS.includes(initialPrefs?.listenRate) ? initialPrefs.listenRate : 1);
  const [speakOptions, setSpeakOptions] = useState(initialPrefs?.listenSpeakOptions !== false);
  const [qIdx, setQIdx] = useState(0);
  const [phase, setPhase] = useState("idle"); // idle|question|options|answer|expl
  const [status, setStatus] = useState("idle"); // idle|loading|playing|paused|finished|error
  const [error, setError] = useState(null);
  const [previewing, setPreviewing] = useState(null);

  const runIdRef = useRef(0);
  const intentRef = useRef(false);      // is playback wanted right now
  const modeRef = useRef("cloud");      // "cloud" | "fallback"
  const voiceRef = useRef(voice);
  const rateRef = useRef(rate);
  const speakOptionsRef = useRef(speakOptions);
  const queueRef = useRef(queue);
  const posRef = useRef({ q: 0, seg: 0 });        // what plays next
  const lastSegRef = useRef({ q: 0, seg: 0 });    // section currently being spoken
  const sharedAudioRef = useRef(null);  // the one <audio> unlocked inside a tap
  const audioUnlockedRef = useRef(false);
  const audioRef = useRef(null);        // shared audio while it is the active source
  const gapTimerRef = useRef(null);
  const midSegmentRef = useRef(false);  // paused mid-audio (cloud): resume continues it
  const heartbeatRef = useRef(null);
  const watchdogRef = useRef(null);
  const utterRef = useRef(null);        // keeps the live utterance from being GC'd
  const synthPrimedRef = useRef(false);
  const previewAudioRef = useRef(null);
  const fallbackVoicesRef = useRef({ female: null, male: null, any: null });
  const platformRef = useRef({ isAndroid: false, isIOS: false, isMobile: false });
  const wakeLockRef = useRef(null);

  useEffect(() => { platformRef.current = detectPlatform(); }, []);
  useEffect(() => { queueRef.current = queue; }, [queue]);
  useEffect(() => { voiceRef.current = voice; }, [voice]);
  useEffect(() => { rateRef.current = rate; }, [rate]);
  useEffect(() => { speakOptionsRef.current = speakOptions; }, [speakOptions]);

  // ---------- probe the server provider once ----------
  useEffect(() => {
    let alive = true;
    fetch("/api/tts")
      .then((r) => r.json())
      .then((d) => {
        if (!alive) return;
        modeRef.current = d.provider ? "cloud" : "fallback";
        setProvider(d.provider || null);
      })
      .catch(() => {
        if (!alive) return;
        modeRef.current = "fallback";
        setProvider(null);
      });
    return () => { alive = false; };
  }, []);

  // ---------- fallback device voices ----------
  const loadFallbackVoices = useCallback(() => {
    fallbackVoicesRef.current = curateFallbackVoices();
  }, []);
  useEffect(() => {
    if (provider !== null) return; // only needed in fallback mode
    loadFallbackVoices();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      const synth = window.speechSynthesis;
      synth.addEventListener?.("voiceschanged", loadFallbackVoices);
      const t1 = setTimeout(loadFallbackVoices, 400);
      const t2 = setTimeout(loadFallbackVoices, 1500);
      return () => { clearTimeout(t1); clearTimeout(t2); synth.removeEventListener?.("voiceschanged", loadFallbackVoices); };
    }
  }, [provider, loadFallbackVoices]);

  // ---------- media unlock (must run synchronously inside a tap) ----------
  const unlockMedia = () => {
    if (typeof window === "undefined") return;
    if (!sharedAudioRef.current) {
      const a = new Audio();
      a.preload = "auto";
      a.setAttribute("playsinline", "true");
      a.setAttribute("webkit-playsinline", "true");
      sharedAudioRef.current = a;
    }
    if (modeRef.current === "cloud" && !audioUnlockedRef.current) {
      const a = sharedAudioRef.current;
      try {
        a.src = SILENT_WAV;
        const p = a.play();
        audioUnlockedRef.current = true;
        if (p && p.catch) p.catch(() => {});
      } catch {}
    }
    const synth = window.speechSynthesis;
    if (synth && modeRef.current !== "cloud") {
      try { if (synth.paused) synth.resume(); } catch {}
      if (!synthPrimedRef.current) {
        try {
          const u = new SpeechSynthesisUtterance(" ");
          u.volume = 0;
          synth.speak(u);
          synthPrimedRef.current = true;
        } catch {}
      }
    }
  };

  // ---------- low-level cancellation ----------
  const clearGapTimer = () => {
    if (gapTimerRef.current) { clearTimeout(gapTimerRef.current); gapTimerRef.current = null; }
  };
  const clearWatchdog = () => {
    if (watchdogRef.current) { clearInterval(watchdogRef.current); watchdogRef.current = null; }
  };
  const stopHeartbeat = () => {
    if (heartbeatRef.current) { clearInterval(heartbeatRef.current); heartbeatRef.current = null; }
  };
  const startHeartbeat = () => {
    stopHeartbeat();
    // Desktop Chrome silently stops *network* voices after ~15s; a pause +
    // resume poke keeps them alive. Never on Android/iOS: there pause() is a
    // hard stop and would cut the explanation off mid-sentence.
    heartbeatRef.current = setInterval(() => {
      const synth = typeof window !== "undefined" ? window.speechSynthesis : null;
      if (synth?.speaking && !synth.paused) {
        try { synth.pause(); synth.resume(); } catch {}
      }
    }, 12000);
  };
  const cancelAudioOnly = () => {
    const a = audioRef.current;
    if (a) { a.onended = null; a.onerror = null; try { a.pause(); } catch {} }
    audioRef.current = null;
    midSegmentRef.current = false;
  };
  const cancelSynthOnly = () => {
    stopHeartbeat();
    clearWatchdog();
    if (typeof window !== "undefined" && window.speechSynthesis) {
      try { window.speechSynthesis.cancel(); } catch {}
    }
  };
  const cancelAll = () => {
    runIdRef.current++;
    intentRef.current = false;
    clearGapTimer();
    cancelAudioOnly();
    cancelSynthOnly();
  };

  useEffect(() => {
    return () => {
      cancelAll();
      if (previewAudioRef.current) { previewAudioRef.current.pause(); previewAudioRef.current = null; }
      if (wakeLockRef.current) { wakeLockRef.current.release().catch(() => {}); wakeLockRef.current = null; }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------- core speaking chain ----------
  const playFromRef = useRef(null);

  // after a section finishes: its silence gap, then the next section
  const afterSegment = useCallback((q, seg, myRun) => {
    const list = queueRef.current;
    if (!list?.[q]) return;
    const segs = getListenSegments(list[q], q, { includeOptions: speakOptionsRef.current });
    const gap = segs[seg]?.gap ?? 300;
    clearGapTimer();
    gapTimerRef.current = setTimeout(() => playFromRef.current?.(q, seg + 1, myRun), gap);
  }, []);

  const speakDevice = useCallback((text, q, seg, myRun, attempt = 0) => {
    const synth = window.speechSynthesis;
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = Math.min(3, Math.max(1, rateRef.current));
    const pinned = fallbackVoicesRef.current?.[voiceRef.current] || fallbackVoicesRef.current?.any;
    if (pinned) {
      utter.voice = pinned;
      utter.lang = pinned.lang ? pinned.lang.replace("_", "-") : "en-IN";
      // subtle pitch shaping keeps the two options distinguishable even when
      // the device only exposes one underlying engine voice
      utter.pitch = voiceRef.current === "male" ? 0.9 : 1.05;
    } else {
      utter.lang = "en-IN";
    }
    utter.volume = 1;
    utterRef.current = utter;

    let started = false;
    let finished = false;
    let idleTicks = 0;
    const startedAt = Date.now();
    const ceiling = estimateSpeechMs(text, utter.rate) * 2.5 + 10000;
    const stale = () => runIdRef.current !== myRun || !intentRef.current;

    const finish = () => {
      if (finished) return;
      finished = true;
      clearWatchdog();
      stopHeartbeat();
      if (stale()) return;
      afterSegment(q, seg, myRun);
    };
    const failOrRetry = (msg) => {
      if (finished) return;
      finished = true;
      clearWatchdog();
      stopHeartbeat();
      if (stale()) return;
      if (attempt < 1) {
        try { synth.cancel(); } catch {}
        setTimeout(() => { if (!stale()) speakDevice(text, q, seg, myRun, attempt + 1); }, 250);
        return;
      }
      setError(msg);
      setStatus("error");
    };

    utter.onstart = () => { started = true; };
    utter.onend = finish;
    utter.onerror = (ev) => {
      if (stale()) { finished = true; clearWatchdog(); return; }
      failOrRetry(ev?.error === "not-allowed"
        ? "Tap Play to allow speech on this device."
        : "Device speech stopped unexpectedly. Tap Retry to continue.");
    };

    setStatus("playing");
    // Chrome can drop a speak() issued right after cancel(); brief kickoff delay.
    setTimeout(() => {
      if (stale()) return;
      try { if (synth.paused) synth.resume(); } catch {}
      const plat = platformRef.current;
      if (!plat.isMobile && pinned && !pinned.localService) startHeartbeat();
      synth.speak(utter);

      // Watchdog: covers engines that never fire onend (common on Android
      // tablets) or that silently ignore the speak() call.
      clearWatchdog();
      watchdogRef.current = setInterval(() => {
        if (finished) { clearWatchdog(); return; }
        if (stale()) { clearWatchdog(); return; }
        const elapsed = Date.now() - startedAt;
        const busy = synth.speaking || synth.pending;
        if (!started && synth.speaking) started = true; // engines that skip onstart
        if (started && !busy) {
          idleTicks++;
          if (idleTicks >= 2) finish();
          return;
        }
        idleTicks = 0;
        if (!started && elapsed > 6000) {
          failOrRetry("This device's speech engine isn't responding. Tap Retry, or check Text-to-speech in the device settings.");
          return;
        }
        if (elapsed > ceiling) finish();
      }, 450);
    }, 130);
  }, [afterSegment]);

  const playFrom = useCallback((q, seg, myRun) => {
    const list = queueRef.current;
    if (!list || list.length === 0) return;
    if (!intentRef.current || runIdRef.current !== myRun) return;

    if (q >= list.length) {
      intentRef.current = false;
      setPhase("idle");
      setStatus("finished");
      cancelAudioOnly();
      cancelSynthOnly();
      return;
    }
    const segs = getListenSegments(list[q], q, { includeOptions: speakOptionsRef.current });
    if (seg >= segs.length) {
      // question complete → short pause → auto-advance
      posRef.current = { q: q + 1, seg: 0 };
      clearGapTimer();
      gapTimerRef.current = setTimeout(() => playFromRef.current?.(q + 1, 0, myRun), 600);
      return;
    }
    const segDef = segs[seg];
    posRef.current = { q, seg: seg + 1 };       // what comes after this section
    lastSegRef.current = { q, seg };            // what is speaking right now
    setQIdx(q);
    setPhase(segDef.key);

    if (modeRef.current === "cloud") {
      setStatus("loading");
      (async () => {
        try {
          const url = await loadSegmentAudio(segDef.text, voiceRef.current);
          if (runIdRef.current !== myRun || !intentRef.current) return;
          if (!sharedAudioRef.current) {
            const fresh = new Audio();
            fresh.setAttribute("playsinline", "true");
            sharedAudioRef.current = fresh;
          }
          const a = sharedAudioRef.current;
          a.onended = null;
          a.onerror = null;
          a.src = url;
          a.defaultPlaybackRate = rateRef.current;
          a.playbackRate = rateRef.current;
          a.onended = () => {
            if (runIdRef.current !== myRun || !intentRef.current) return;
            a.onended = null;
            afterSegment(q, seg, myRun);
          };
          a.onerror = () => {
            if (runIdRef.current !== myRun || !intentRef.current) return;
            setError("Audio playback failed. Tap Retry to try again.");
            setStatus("error");
          };
          audioRef.current = a;
          setStatus("playing");
          await a.play();
        } catch (e) {
          if (runIdRef.current !== myRun || !intentRef.current) return;
          if (e?.fallback) {
            // provider disappeared — degrade gracefully to device voices
            modeRef.current = "fallback";
            setProvider(null);
            playFromRef.current?.(q, seg, myRun);
            return;
          }
          setError(e?.name === "NotAllowedError"
            ? "Your browser blocked audio. Tap Retry to start playback."
            : e?.message || "Could not reach the speech service.");
          setStatus("error");
        }
      })();
      return;
    }

    // ---- fallback: SpeechSynthesis ----
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setError("Speech is not supported in this browser. Try Chrome, Edge or Safari.");
      setStatus("error");
      return;
    }
    cancelAudioOnly();
    speakDevice(segDef.text, q, seg, myRun);
  }, [afterSegment, speakDevice]);
  playFromRef.current = playFrom;

  const startPlaying = useCallback((q, seg) => {
    cancelAll();
    intentRef.current = true;
    const myRun = runIdRef.current;
    setStatus("loading");
    // brief defer so the previous cancel() teardown completes (Chrome quirk)
    setTimeout(() => {
      if (runIdRef.current !== myRun || !intentRef.current) return;
      playFrom(q, seg, myRun);
    }, 30);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playFrom]);

  // ---------- controls ----------
  const play = useCallback(() => {
    unlockMedia();
    setError(null);
    if (status === "paused" && modeRef.current === "cloud" && midSegmentRef.current && audioRef.current) {
      // resume exactly where the audio paused, then continue the chain
      runIdRef.current++;
      intentRef.current = true;
      const myRun = runIdRef.current;
      const a = audioRef.current;
      const { q, seg } = lastSegRef.current;
      midSegmentRef.current = false;
      a.onended = () => {
        if (runIdRef.current !== myRun || !intentRef.current) return;
        a.onended = null;
        afterSegment(q, seg, myRun);
      };
      setStatus("playing");
      a.play().catch(() => startPlaying(q, seg));
      return;
    }
    startPlaying(posRef.current.q, posRef.current.seg);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, startPlaying, afterSegment]);

  const pause = useCallback(() => {
    if (!intentRef.current) return;
    runIdRef.current++;
    intentRef.current = false;
    clearGapTimer();
    const a = audioRef.current;
    if (modeRef.current === "cloud" && a && !a.paused && !a.ended) {
      a.onended = null;
      a.pause();
      midSegmentRef.current = true; // resume continues this audio
    } else {
      cancelAudioOnly();
      cancelSynthOnly();
      // device engine or paused inside a gap: replay the section that was speaking
      posRef.current = { ...lastSegRef.current };
    }
    setStatus("paused");
  }, []);

  const stop = useCallback(() => {
    cancelAll();
    const q = Math.min(posRef.current.q, (queueRef.current?.length || 1) - 1);
    posRef.current = { q, seg: 0 };
    lastSegRef.current = { q, seg: 0 };
    setQIdx(q);
    setPhase("idle");
    setStatus("idle");
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const jumpTo = useCallback((target, { keepPlaying }) => {
    cancelAll();
    setError(null);
    const total = queueRef.current?.length || 0;
    if (target >= total) {
      setPhase("idle");
      setStatus("finished");
      return;
    }
    const t = Math.min(total - 1, Math.max(0, target));
    posRef.current = { q: t, seg: 0 };
    lastSegRef.current = { q: t, seg: 0 };
    setQIdx(t);
    setPhase("idle");
    if (keepPlaying) startPlaying(t, 0);
    else setStatus("idle");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startPlaying]);

  const goNext = useCallback(() => { unlockMedia(); jumpTo(posRef.current.q + 1, { keepPlaying: intentRef.current }); }, [jumpTo]); // eslint-disable-line react-hooks/exhaustive-deps
  const goPrev = useCallback(() => { unlockMedia(); jumpTo(Math.max(0, posRef.current.q - 1), { keepPlaying: intentRef.current }); }, [jumpTo]); // eslint-disable-line react-hooks/exhaustive-deps
  const seekQuestion = useCallback((target) => { unlockMedia(); jumpTo(target, { keepPlaying: intentRef.current }); }, [jumpTo]); // eslint-disable-line react-hooks/exhaustive-deps

  const replayQuestion = useCallback(() => {
    unlockMedia();
    startPlaying(posRef.current.q >= (queueRef.current?.length || 0) ? 0 : lastSegRef.current.q, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startPlaying]);

  const retry = useCallback(() => {
    unlockMedia();
    setError(null);
    startPlaying(lastSegRef.current.q, lastSegRef.current.seg);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startPlaying]);

  // skip the failing section and move on
  const skipSection = useCallback(() => {
    unlockMedia();
    setError(null);
    startPlaying(lastSegRef.current.q, lastSegRef.current.seg + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startPlaying]);

  const setRate = useCallback((r) => {
    setRateState(r);
    rateRef.current = r;
    // cloud audio: change pace instantly without refetching (cache-friendly)
    if (audioRef.current) { audioRef.current.playbackRate = r; audioRef.current.defaultPlaybackRate = r; }
    // device engine: restart the current section at the new rate
    if (modeRef.current === "fallback" && intentRef.current) {
      startPlaying(lastSegRef.current.q, lastSegRef.current.seg);
    }
  }, [startPlaying]);

  const chooseVoice = useCallback((v) => {
    if (v === voiceRef.current) return;
    setVoice(v);
    voiceRef.current = v;
    // restart the current section so the new voice is heard immediately
    if (intentRef.current) startPlaying(lastSegRef.current.q, lastSegRef.current.seg);
  }, [startPlaying]);

  const toggleOptions = useCallback(() => {
    const next = !speakOptionsRef.current;
    speakOptionsRef.current = next;
    setSpeakOptions(next);
    // segment indexes shift when options are toggled → restart the question
    if (intentRef.current) startPlaying(lastSegRef.current.q, 0);
    else posRef.current = { q: lastSegRef.current.q, seg: 0 };
  }, [startPlaying]);

  const previewVoice = useCallback(async (v) => {
    setPreviewing(v);
    if (previewAudioRef.current) { previewAudioRef.current.pause(); previewAudioRef.current = null; }
    try {
      const sample = "Hello. This is your Indian English study voice. Let us begin the session.";
      if (modeRef.current === "cloud") {
        // create + unlock inside the tap, set the real source after the fetch
        const a = new Audio();
        a.setAttribute("playsinline", "true");
        a.src = SILENT_WAV;
        a.play().catch(() => {});
        previewAudioRef.current = a;
        const url = await loadSegmentAudio(sample, v);
        if (previewAudioRef.current !== a) return;
        a.src = url;
        a.onended = () => setPreviewing(null);
        a.onerror = () => setPreviewing(null);
        await a.play();
      } else {
        if (intentRef.current) pause();
        const synth = window.speechSynthesis;
        try { synth.cancel(); if (synth.paused) synth.resume(); } catch {}
        const utter = new SpeechSynthesisUtterance(sample);
        const pinned = fallbackVoicesRef.current?.[v] || fallbackVoicesRef.current?.any;
        if (pinned) { utter.voice = pinned; utter.lang = (pinned.lang || "en-IN").replace("_", "-"); }
        else utter.lang = "en-IN";
        utter.pitch = v === "male" ? 0.9 : 1.05;
        utterRef.current = utter;
        const done = () => setPreviewing((p) => (p === v ? null : p));
        utter.onend = done;
        utter.onerror = done;
        synth.speak(utter);
        synthPrimedRef.current = true;
        setTimeout(done, 9000); // Android may never fire onend
      }
    } catch {
      setPreviewing(null);
    }
  }, [pause]);

  const toggle = useCallback(() => {
    if (intentRef.current) { pause(); return; }
    unlockMedia();
    if (status === "finished") {
      posRef.current = { q: 0, seg: 0 };
      startPlaying(0, 0);
    } else play();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, pause, play, startPlaying]);

  // Keep the screen awake while listening — on tablets and phones a sleeping
  // screen suspends the browser and the speech stops mid-question.
  useEffect(() => {
    if (typeof navigator === "undefined" || !("wakeLock" in navigator)) return undefined;
    const wanted = status === "playing" || status === "loading";
    if (!wanted) {
      if (wakeLockRef.current) { wakeLockRef.current.release().catch(() => {}); wakeLockRef.current = null; }
      return undefined;
    }
    let cancelled = false;
    const acquire = async () => {
      if (wakeLockRef.current || document.visibilityState !== "visible") return;
      try {
        const lock = await navigator.wakeLock.request("screen");
        if (cancelled && wakeLockRef.current) { lock.release().catch(() => {}); return; }
        wakeLockRef.current = lock;
        lock.addEventListener("release", () => { if (wakeLockRef.current === lock) wakeLockRef.current = null; });
      } catch { /* battery saver / not allowed — playback still works */ }
    };
    acquire();
    const onVis = () => { if (document.visibilityState === "visible") acquire(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { cancelled = true; document.removeEventListener("visibilitychange", onVis); };
  }, [status]);

  // Register the player as a media session. Android then treats the cloud
  // voice as active media when the PWA is backgrounded or the screen locks,
  // and exposes play/pause/previous/next controls on the lock screen.
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return undefined;
    const mediaSession = navigator.mediaSession;
    const item = queueRef.current?.[qIdx];
    try {
      mediaSession.metadata = item
        ? new MediaMetadata({
            title: `Question ${qIdx + 1}`,
            artist: "Quiz Hub — Listen & Learn",
            album: item.subName || "Subject batch",
          })
        : null;
      mediaSession.playbackState = status === "playing" || status === "loading"
        ? "playing"
        : status === "paused" ? "paused" : "none";
      mediaSession.setActionHandler("play", play);
      mediaSession.setActionHandler("pause", pause);
      mediaSession.setActionHandler("nexttrack", goNext);
      mediaSession.setActionHandler("previoustrack", goPrev);
    } catch {
      // Media Session is optional and can be partially implemented on Android.
    }
    return () => {
      try {
        ["play", "pause", "nexttrack", "previoustrack"].forEach((action) => {
          mediaSession.setActionHandler(action, null);
        });
      } catch {}
    };
  }, [qIdx, status, play, pause, goNext, goPrev]);

  return {
    provider, voice, rate, speakOptions, qIdx, phase, status, error,
    speeds: SPEEDS, previewing,
    finished: status === "finished",
    isPlaying: status === "playing" || status === "loading",
    toggle, play, pause, stop, goNext, goPrev, seekQuestion, replayQuestion, retry, skipSection,
    setRate, chooseVoice, toggleOptions, previewVoice,
  };
}
