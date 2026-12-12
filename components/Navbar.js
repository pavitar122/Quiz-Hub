"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { useState, useEffect, useRef } from "react";
import { LogoMark } from "@/components/Logo";
import { IconHome, IconShield, IconSun, IconMoon, IconLogout } from "@/components/Icons";

function initials(user) {
  const src = (user?.name || user?.email || "?").trim();
  const parts = src.split(/[\s@._-]+/).filter(Boolean);
  return ((parts[0]?.[0] || "") + (parts[1]?.[0] || "")).toUpperCase() || "?";
}

export default function Navbar() {
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const [isDark, setIsDark] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    // The theme class is applied to <html> before first paint by the boot
    // script in layout.js — this only syncs React state with it.
    setIsDark(document.documentElement.classList.contains("dark"));
  }, []);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e) => { if (!menuRef.current?.contains(e.target)) setMenuOpen(false); };
    const onKey = (e) => { if (e.key === "Escape") setMenuOpen(false); };
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onDown); window.removeEventListener("keydown", onKey); };
  }, [menuOpen]);
  useEffect(() => { setMenuOpen(false); }, [pathname]);

  const toggle = () => {
    const nd = !isDark;
    const apply = () => document.documentElement.classList.toggle("dark", nd);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (document.startViewTransition && !still) document.startViewTransition(apply); // crossfade
    else apply();
    setIsDark(nd);
    try { localStorage.setItem("theme", nd ? "dark" : "light"); } catch {}
  };

  const isAdmin = user?.role === "admin";

  // a question gets the whole screen; the quiz has its own header
  if (pathname.startsWith("/quiz/")) return null;

  return (
    <header className={`navbar ${scrolled ? "scrolled" : ""}`}>
      <div className="nav-inner">
        <Link href="/" className="brand" aria-label="Quiz Hub home"><LogoMark />Quiz Hub</Link>
        <nav className="nav-actions" aria-label="Main">
          {isAdmin && <Link href="/admin" className="nav-link" aria-current={pathname === "/admin" ? "page" : undefined}>Admin</Link>}
          <button className="icon-btn" onClick={toggle} title={isDark ? "Switch to light mode" : "Switch to dark mode"} aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}>
            {isDark ? <IconSun size={22} /> : <IconMoon size={22} />}
          </button>
          {user ? (
            <div className="menu-wrap" ref={menuRef}>
              <button className="icon-btn" onClick={() => setMenuOpen((o) => !o)} aria-label="Account menu" aria-haspopup="menu" aria-expanded={menuOpen}>
                <span className="avatar">{initials(user)}</span>
              </button>
              {menuOpen && (
                <div className="menu" role="menu">
                  <div className="menu-head"><b>{user.name || "Learner"}</b><span>{user.email}</span></div>
                  <Link href="/" className="menu-item" role="menuitem"><IconHome />Home</Link>
                  {isAdmin && <Link href="/admin" className="menu-item" role="menuitem"><IconShield />Admin panel</Link>}
                  <button className="menu-item" role="menuitem" onClick={toggle}>{isDark ? <IconSun /> : <IconMoon />}{isDark ? "Light mode" : "Dark mode"}</button>
                  <button className="menu-item" role="menuitem" onClick={() => { setMenuOpen(false); logout(); }}><IconLogout />Log out</button>
                </div>
              )}
            </div>
          ) : (
            <>
              <Link href="/auth/login" className="btn secondary">Log in</Link>
              <Link href="/auth/signup" className="btn hide-xs">Sign up</Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
