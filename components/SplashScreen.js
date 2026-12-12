"use client";
import { useEffect, useState } from "react";
import { LogoMark } from "@/components/Logo";

// Opening animation: plays once per browser session (installed PWA or a
// normal tab). The overlay is server-rendered so it covers the page from the
// very first paint; the boot script in layout.js adds `intro-skip` to <html>
// when it should not play (already shown this session / reduced motion),
// which hides it via CSS before paint. Tap anywhere to skip.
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
    <div className={`splash ${phase === "leaving" ? "leaving" : ""}`} aria-hidden="true" onClick={skip}>
      <LogoMark size={96} animated />
      <b>Quiz Hub</b>
      <span>Learn · Practice · Master</span>
      <em>Tap to skip</em>
    </div>
  );
}
