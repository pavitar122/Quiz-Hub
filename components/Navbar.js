"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { useState, useEffect, useRef } from "react";
import { Wordmark } from "@/components/Logo";
import { IconHome, IconShield, IconSun, IconMoon, IconLogout, IconUser } from "@/components/Icons";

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
    setIsDark(nd);
    document.documentElement.classList.toggle("dark", nd);
    try { localStorage.setItem("theme", nd ? "dark" : "light"); } catch {}
  };

  const isAdmin = user?.role === "admin";

  return (
    <header className={`navbar ${scrolled ? "scrolled" : ""}`}>
      <div className="nav-inner">
        <div className="nav-left">
          <Link href="/" className="brand" aria-label="Quiz Hub home"><Wordmark size={34} /></Link>
          <nav className="nav-links" aria-label="Main">
            <Link href="/" className={`nav-link ${pathname === "/" ? "current" : ""}`}><IconHome size={16} />Home</Link>
            {isAdmin && <Link href="/admin" className={`nav-link ${pathname === "/admin" ? "current" : ""}`}><IconShield size={16} />Admin</Link>}
          </nav>
        </div>
        <div className="nav-actions">
          <button className="icon-btn theme-toggle" onClick={toggle} title={isDark ? "Switch to light mode" : "Switch to dark mode"} aria-label="Toggle theme">
            {isDark ? <IconSun /> : <IconMoon />}
          </button>
          {user ? (
            <div className="avatar-wrap" ref={menuRef}>
              <button className="avatar-btn" onClick={() => setMenuOpen((o) => !o)} aria-haspopup="menu" aria-expanded={menuOpen}>
                <span className="avatar">{initials(user)}</span>
                <span className="avatar-name">{user.name || user.email}</span>
              </button>
              {menuOpen && (
                <div className="menu" role="menu">
                  <div className="menu-head">
                    <span className="avatar lg">{initials(user)}</span>
                    <span className="who"><b>{user.name || "Learner"}</b><span>{user.email}</span></span>
                  </div>
                  <Link href="/" className="menu-item only-mobile" role="menuitem"><IconHome />Home</Link>
                  {isAdmin && <Link href="/admin" className="menu-item" role="menuitem"><IconShield />Admin panel</Link>}
                  <button className="menu-item" role="menuitem" onClick={toggle}>{isDark ? <IconSun /> : <IconMoon />}{isDark ? "Light mode" : "Dark mode"}</button>
                  <button className="menu-item danger" role="menuitem" onClick={() => { setMenuOpen(false); logout(); }}><IconLogout />Log out</button>
                </div>
              )}
            </div>
          ) : (
            <>
              <Link href="/auth/login" className="btn small secondary"><IconUser size={16} />Log in</Link>
              <Link href="/auth/signup" className="btn small grad hide-xs">Sign up</Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
