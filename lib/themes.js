// Color themes an admin can pick for the whole app. The actual colors live in
// app/globals.css under :root[data-color="<id>"]; this list is what the admin
// picker shows and what the settings API accepts. `swatch` is only for the
// picker preview.
export const COLOR_THEMES = [
  { id: "indigo",  name: "Indigo",   swatch: ["#6366f1", "#7c3aed", "#0ea5a4"] },
  { id: "ocean",   name: "Ocean",    swatch: ["#3b82f6", "#0ea5e9", "#14b8a6"] },
  { id: "emerald", name: "Emerald",  swatch: ["#10b981", "#0d9488", "#84cc16"] },
  { id: "sunset",  name: "Sunset",   swatch: ["#f97316", "#ef4444", "#ec4899"] },
  { id: "rose",    name: "Rose",     swatch: ["#ec4899", "#a855f7", "#6366f1"] },
  { id: "grape",   name: "Grape",    swatch: ["#a855f7", "#d946ef", "#6366f1"] },
  { id: "slate",   name: "Graphite", swatch: ["#475569", "#1e293b", "#64748b"] },
];

export const DEFAULT_COLOR_THEME = "indigo";
export const COLOR_THEME_IDS = COLOR_THEMES.map((t) => t.id);
export const COLOR_STORAGE_KEY = "qh-color";

// Applies a theme to the page right away and remembers it, so the next visit
// paints in the right colors before the settings request finishes.
export function applyColorTheme(id) {
  if (typeof document === "undefined") return;
  const theme = COLOR_THEME_IDS.includes(id) ? id : DEFAULT_COLOR_THEME;
  document.documentElement.setAttribute("data-color", theme);
  try { localStorage.setItem(COLOR_STORAGE_KEY, theme); } catch {}
}
