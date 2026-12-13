"use client";
import { useEffect, useRef } from "react";

// Temporary handwriting on top of a question.
//
// A stylus writes straight away while fingers keep scrolling. With write mode
// on, the page holds still and a finger or mouse can draw too — unless a
// stylus has been seen, in which case touches are treated as a resting palm.
//
// Ink is kept as strokes (not pixels) in `note`, owned by the feed, so it
// survives rotation and swiping away and back. Nothing is saved to disk.
// x is stored relative to the page centre because the content is centred.

export const newNote = () => ({ strokes: [], past: [] });

const ERASE_RADIUS = 14;
const MAX_UNDO = 60;
let penSeen = false;

const inkColor = (key) => {
  if (key === "blue") return "#3b82f6";
  if (key === "red") return "#ef4444";
  return getComputedStyle(document.documentElement).getPropertyValue("--ink").trim() || "#111";
};

function distToSegment(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}
const hits = (stroke, p) =>
  stroke.pts.some((pt, i) => distToSegment(p, pt, stroke.pts[i + 1] || pt) < ERASE_RADIUS);

// draws the piece of the stroke that ends at point i, smoothed through midpoints
function drawPiece(ctx, pts, i) {
  const p = pts[i], a = pts[i - 1], z = pts[i - 2];
  ctx.lineWidth = 1.4 + p.w * 2.6;
  ctx.beginPath();
  if (!a) { ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + 0.01, p.y); }
  else {
    if (z) ctx.moveTo((z.x + a.x) / 2, (z.y + a.y) / 2); else ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo(a.x, a.y, (a.x + p.x) / 2, (a.y + p.y) / 2);
  }
  ctx.stroke();
}

// pieces stop at midpoints, so a finished stroke still needs its last half
function drawTail(ctx, pts) {
  const p = pts[pts.length - 1], a = pts[pts.length - 2];
  if (!a) return;
  ctx.beginPath();
  ctx.moveTo((a.x + p.x) / 2, (a.y + p.y) / 2);
  ctx.lineTo(p.x, p.y);
  ctx.stroke();
}

export default function ScribbleLayer({ note, version, tool, writing, onChange }) {
  const canvasRef = useRef(null);
  const live = useRef({});
  live.current = { note, tool, writing, onChange };
  const redrawRef = useRef(() => {});

  useEffect(() => {
    const canvas = canvasRef.current;
    const page = canvas.parentElement;
    const ctx = canvas.getContext("2d");
    let activeId = null;
    let stroke = null;   // stroke being written
    let erasing = false;
    let changed = false;

    const pen = (color) => {
      ctx.strokeStyle = inkColor(color);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
    };
    const redraw = () => {
      const w = page.clientWidth, h = page.clientHeight;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(w * dpr); // also clears
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, (w / 2) * dpr, 0);
      const all = live.current.note.strokes;
      (stroke ? [...all, stroke] : all).forEach((s) => {
        pen(s.color);
        s.pts.forEach((_, i) => drawPiece(ctx, s.pts, i));
        if (s !== stroke) drawTail(ctx, s.pts);
      });
    };
    redrawRef.current = redraw;

    const onControl = (e) => !!e.target.closest?.("button, a");
    const point = (e) => {
      const r = page.getBoundingClientRect();
      const k = r.width / page.clientWidth || 1; // below 1 while the page still grows into place
      // mice report a constant 0.5; some stylus drivers report 0
      return { x: (e.clientX - r.left - r.width / 2) / k, y: (e.clientY - r.top) / k, w: e.pressure || 0.5 };
    };
    const remember = () => {
      const n = live.current.note;
      n.past = [...n.past, n.strokes].slice(-MAX_UNDO);
    };
    const eraseAt = (p) => {
      const n = live.current.note;
      const left = n.strokes.filter((s) => !hits(s, p));
      if (left.length === n.strokes.length) return;
      if (!changed) remember();
      changed = true;
      n.strokes = left;
      redraw();
    };

    const down = (e) => {
      if (onControl(e) || activeId !== null) return;
      const { tool: t, writing: w } = live.current;
      if (e.pointerType === "pen") penSeen = true;
      else if (!w || e.button !== 0 || (e.pointerType === "touch" && penSeen)) return;
      activeId = e.pointerId;
      changed = false;
      try { page.setPointerCapture(activeId); } catch {}
      erasing = t === "eraser" || (e.buttons & 32) !== 0; // 32 = stylus eraser end
      const p = point(e);
      if (erasing) { eraseAt(p); return; }
      stroke = { color: t, pts: [p] };
      pen(t);
      drawPiece(ctx, stroke.pts, 0);
    };
    const move = (e) => {
      if (e.pointerId !== activeId) return;
      const batch = e.getCoalescedEvents?.() || [];
      (batch.length ? batch : [e]).forEach((ev) => {
        const p = point(ev);
        if (erasing) { eraseAt(p); return; }
        const last = stroke.pts[stroke.pts.length - 1];
        if (Math.hypot(p.x - last.x, p.y - last.y) < 0.8) return;
        stroke.pts.push(p);
        drawPiece(ctx, stroke.pts, stroke.pts.length - 1);
      });
    };
    const up = (e) => {
      if (e.pointerId !== activeId) return;
      activeId = null;
      if (stroke) {
        drawTail(ctx, stroke.pts);
        remember();
        const n = live.current.note;
        n.strokes = [...n.strokes, stroke];
        stroke = null;
        changed = true;
      }
      if (changed) live.current.onChange();
    };
    // pointerdown fires first, so by now we know whether a stylus is writing:
    // cancelling the touch is what stops the browser scrolling under it.
    const holdStill = (e) => {
      if (!e.cancelable || (onControl(e) && activeId === null)) return;
      if (activeId !== null || live.current.writing) e.preventDefault();
    };
    const noMenu = (e) => { if (activeId !== null || live.current.writing) e.preventDefault(); };

    page.addEventListener("pointerdown", down);
    page.addEventListener("pointermove", move);
    page.addEventListener("pointerup", up);
    page.addEventListener("pointercancel", up);
    page.addEventListener("touchstart", holdStill, { passive: false });
    page.addEventListener("touchmove", holdStill, { passive: false });
    page.addEventListener("contextmenu", noMenu);
    const ro = new ResizeObserver(redraw);
    ro.observe(page);
    return () => {
      ro.disconnect();
      page.removeEventListener("pointerdown", down);
      page.removeEventListener("pointermove", move);
      page.removeEventListener("pointerup", up);
      page.removeEventListener("pointercancel", up);
      page.removeEventListener("touchstart", holdStill);
      page.removeEventListener("touchmove", holdStill);
      page.removeEventListener("contextmenu", noMenu);
    };
  }, []);

  // undo / clear happen outside this component
  useEffect(() => { redrawRef.current(); }, [version, note]);

  return <canvas ref={canvasRef} className="scribble-canvas" aria-hidden="true" />;
}
