"use client";
import { useEffect, useRef } from "react";

export default function ConfirmDialog({ open, title, message, confirmLabel = "Confirm", danger = true, busy = false, onConfirm, onCancel }) {
  const btnRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    btnRef.current?.focus();
    const onKey = (e) => {
      if (e.key === "Escape") onCancel();
      if (e.key === "Enter") onConfirm();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onCancel, onConfirm]);

  if (!open) return null;

  return (
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
      <div className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title">
        <h2 id="confirm-title">{title}</h2>
        <p>{message}</p>
        <div className="btn-row end">
          <button className="btn ghost" onClick={onCancel}>Cancel</button>
          <button
            ref={btnRef}
            className={`btn ${danger ? "danger" : ""}`}
            disabled={busy}
            onClick={onConfirm}
          >
            {busy ? <span className="spinner"></span> : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
