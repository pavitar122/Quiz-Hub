"use client";
import { useEffect, useRef } from "react";
import ReelFeed from "@/components/ReelFeed";
import { useListenPlayer } from "@/hooks/useListenPlayer";
import { readPrefs } from "@/lib/prefs";

// Listen & Learn: the player and its screen. The quiz page loads this file only
// in listen mode, so Test and Practice carry none of the speech code.
// `initial` is where a saved session was left: { start, revealed, notes }.
export default function ListenMode({ queue, initial, user, progress, onPrefs, ...feed }) {
  const lp = useListenPlayer({ queue, initialPrefs: readPrefs(user, progress), startAt: initial.start });

  // persist speed + read-options — server for logged-in users (follows the
  // account across devices), localStorage for guests
  useEffect(() => {
    if (lp.provider === undefined) return;      // provider probe not resolved yet
    if (user && !progress) return;              // wait for synced prefs before writing
    const prefs = { listenRate: lp.rate, listenSpeakOptions: lp.speakOptions };
    const stored = user ? progress.prefs : null;
    if (stored && Object.keys(prefs).every((k) => stored[k] === prefs[k])) return;
    const t = setTimeout(() => onPrefs(prefs), 600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lp.rate, lp.speakOptions, lp.provider, user, progress]);

  // apply account-synced prefs once, before first playback
  const prefsAppliedRef = useRef(false);
  useEffect(() => {
    if (prefsAppliedRef.current || !user || !progress) return;
    prefsAppliedRef.current = true;
    const p = progress.prefs || {};
    if (lp.speeds.includes(p.listenRate) && p.listenRate !== lp.rate) lp.setRate(p.listenRate);
    if (typeof p.listenSpeakOptions === "boolean" && p.listenSpeakOptions !== lp.speakOptions) lp.toggleOptions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, progress]);

  return <ReelFeed queue={queue} initial={initial} lp={lp} {...feed} />;
}
