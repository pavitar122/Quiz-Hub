// Color themes an admin can pick for the whole app. The actual colors live in
// app/globals.css under :root[data-color="<id>"]; this list is what the admin
// picker shows and what the settings API accepts. `swatch` is only for the
// picker preview (the light-mode accent).
export const COLOR_THEMES = [
  { id: "indigo",  name: "Indigo",   swatch: "#4636d8" },
  { id: "ocean",   name: "Ocean",    swatch: "#1d4ed8" },
  { id: "emerald", name: "Emerald",  swatch: "#047857" },
  { id: "sunset",  name: "Sunset",   swatch: "#c2410c" },
  { id: "rose",    name: "Rose",     swatch: "#be185d" },
  { id: "grape",   name: "Grape",    swatch: "#7e22ce" },
  { id: "slate",   name: "Graphite", swatch: "#334155" },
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
