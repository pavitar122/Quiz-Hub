"use client";
import { useEffect, useState } from "react";
import { LogoMark } from "@/components/Logo";

// Opening animation: plays once per browser session (installed PWA or a
// normal tab). The overlay is server-rendered so it covers the page from the
// very first paint; the boot script in layout.js adds `intro-skip` to <html>
// when it should not play (already shown this session / reduced motion),
// which hides it via CSS before paint. Tap anywhere to skip.
const WORD = ["Q", "u", "i", "z"];
const WORD2 = ["H", "u", "b"];

export default function SplashScreen() {
  const [phase, setPhase] = useState("visible"); // visible -> leaving -> gone

  useEffect(() => {
    if (document.documentElement.classList.contains("intro-skip")) {
      setPhase("gone");
      return;
    }
    document.body.style.overflow = "hidden";
    const leaveTimer = setTimeout(() => setPhase("leaving"), 2050);
    const goneTimer = setTimeout(() => setPhase("gone"), 2600);
    return () => {
      clearTimeout(leaveTimer);
      clearTimeout(goneTimer);
      document.body.style.overflow = "";
    };
  }, []);

  useEffect(() => {
    if (phase === "gone") document.body.style.overflow = "";
  }, [phase]);

  if (phase === "gone") return null;

  const skip = () => {
    if (phase !== "visible") return;
    setPhase("leaving");
    setTimeout(() => setPhase("gone"), 550);
  };

  return (
    <div className={`splash-overlay ${phase === "leaving" ? "leaving" : ""}`} aria-hidden="true" onClick={skip}>
      <div className="splash-grid" />
      <div className="splash-orb a" />
      <div className="splash-orb b" />
      <div className="splash-mark">
        <div className="splash-logo"><LogoMark size={112} animated /></div>
        <div className="splash-word">
          {WORD.map((ch, i) => (
            <span key={"a" + i} style={{ animationDelay: `${0.75 + i * 0.05}s` }}>{ch}</span>
          ))}
          {WORD2.map((ch, i) => (
            <span key={"b" + i} className="g" style={{ animationDelay: `${0.95 + i * 0.05}s` }}>{ch}</span>
          ))}
        </div>
        <div className="splash-sub">Learn · Practice · Master</div>
      </div>
      <div className="splash-bar"><div className="splash-bar-fill" /></div>
      <div className="splash-skip">Tap to skip</div>
    </div>
  );
}
