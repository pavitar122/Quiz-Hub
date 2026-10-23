// Generates a short, typographic monogram from a title — used in place of
// emoji icons across subject cards, tabs and lists. e.g. "Building Construction" -> "BC"
export function monogram(title) {
  if (!title) return "—";
  const words = title.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return "—";
}

// Stable hue (0–359) per title so each subject keeps its own accent color
// across the home grid, subject page and checkpoints. Restricted to a
// pleasant band of hues (indigo → violet → teal → amber) for cohesion.
const TONES = [232, 248, 262, 276, 200, 186, 172, 158, 24, 330];
export function toneOf(title) {
  const s = String(title || "");
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return TONES[h % TONES.length];
}
