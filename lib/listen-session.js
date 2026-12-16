// What the pages and the server share about saved Listen & Learn sessions.

export const SET_TYPES = ["full", "random", "sub", "bookmarked", "missed"];

// The name of a set of questions within a subject: "full", "random", "sub-3"...
export const setOf = (type, idx) => (type === "sub" ? `sub-${Number(idx)}` : type);

// The question's key everywhere in saved progress.
export const itemKey = (item) => item.subIdx + "-" + item.q.num;

// ---------- handwriting ----------
// A stroke is saved as its colour and one line of whole numbers, each the step
// from the point before: x and y in tenths of a pixel, pressure in hundredths.
// That is about a fifth of the size of the points themselves.
const packed = new WeakMap(); // a finished stroke never changes

export function packStrokes(strokes) {
  return strokes.map((s) => {
    if (!packed.has(s)) {
      let x = 0, y = 0, w = 0;
      const p = s.pts.map((pt) => {
        const nx = Math.round(pt.x * 10), ny = Math.round(pt.y * 10), nw = Math.round(pt.w * 100);
        const step = `${nx - x} ${ny - y} ${nw - w}`;
        x = nx; y = ny; w = nw;
        return step;
      }).join(" ");
      packed.set(s, { c: s.color, p });
    }
    return packed.get(s);
  });
}

export function unpackStrokes(list) {
  return (list || []).map(({ c, p }) => {
    const n = String(p).split(" ").map(Number);
    const pts = [];
    let x = 0, y = 0, w = 0;
    for (let i = 0; i + 2 < n.length; i += 3) {
      x += n[i]; y += n[i + 1]; w += n[i + 2];
      pts.push({ x: x / 10, y: y / 10, w: w / 100 });
    }
    return { color: c, pts };
  }).filter((s) => s.pts.length && s.pts.every((pt) => Number.isFinite(pt.x + pt.y + pt.w)));
}

// ---------- how a saved session is described and opened ----------
const LABELS = { full: "Full subject", random: "Random 30", bookmarked: "Bookmarked", missed: "Past misses" };

export const sessionLabel = (s) => (s.type === "sub" ? `Chapter ${Number(s.idx) + 1}` : LABELS[s.type] || "Session");
export const sessionPct = (s) => (s.done ? 100 : s.total > 0 ? Math.round(((s.pos || 0) / s.total) * 100) : 0);
export const sessionHref = (s) => `/quiz/${s.catId}?mode=listen&type=${s.type}${s.type === "sub" ? `&idx=${s.idx}` : ""}&resume=1`;

export function sessionPlace(s) {
  return [
    s.done ? `all ${s.total} heard` : `question ${Math.min(s.total, (s.pos || 0) + 1)} of ${s.total}`,
    s.written > 0 && `writing on ${s.written}`,
    timeAgo(s.savedAt),
  ].filter(Boolean).join(" · ");
}

function timeAgo(date) {
  const s = Math.floor((Date.now() - new Date(date).getTime()) / 1000);
  if (!(s >= 60)) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} hr ago`;
  const d = Math.floor(h / 24);
  return `${d} day${d > 1 ? "s" : ""} ago`;
}
