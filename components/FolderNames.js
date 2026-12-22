"use client";
import { useState } from "react";
import { FOLDER_NAME_MAX } from "@/lib/subject-rules.mjs";

// Admins give the folders on Home other names. An empty box brings the
// original name back.
export default function FolderNames({ groups, onSaved, onClose }) {
  const [names, setNames] = useState(() => Object.fromEntries(groups.map((g) => [g.id, g.label])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const save = async (e) => {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ folderNames: names }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error);
      await onSaved();
      onClose();
    } catch (err) {
      setError(err.message || "Could not save the names. Check your connection.");
      setBusy(false);
    }
  };

  return (
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }} onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
      <form className="modal folder-names" role="dialog" aria-modal="true" aria-labelledby="folder-names-title" onSubmit={save}>
        <div className="modal-head"><h2 id="folder-names-title">Folder names</h2></div>
        <div className="modal-body">
          {groups.map((g, i) => (
            <label key={g.id}>
              <span className="label">Folder {i + 1}</span>
              <input className="field" autoFocus={i === 0} maxLength={FOLDER_NAME_MAX} placeholder={g.original} value={names[g.id]} onChange={(e) => setNames({ ...names, [g.id]: e.target.value })} />
            </label>
          ))}
          <p className="muted small-text">Everyone sees these names. Leave a box empty to get the original name back.</p>
          {error && <p role="alert" style={{ color: "var(--danger)" }}>{error}</p>}
        </div>
        <div className="modal-foot btn-row end">
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn" disabled={busy}>{busy ? <span className="spinner" /> : "Save names"}</button>
        </div>
      </form>
    </div>
  );
}
