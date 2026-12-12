// Quiz Hub brand mark: the "graduation-cap" icon from Lucide
// (lucide-static v0.452.0, ISC license — see public/brand/LICENSE-lucide.txt)
// on a tile in the app's accent colour. Pure SVG so it stays crisp at any
// size; `animated` draws the strokes in (used by the intro animation).
export function LogoMark({ size = 36, animated = false }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={`logo-mark ${animated ? "is-animated" : ""}`} aria-hidden="true" focusable="false">
      <rect width="64" height="64" rx="18" style={{ fill: "var(--accent)" }} />
      <g
        transform="translate(32 33) scale(1.7) translate(-12 -12)"
        fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ stroke: "var(--on-accent)" }}
      >
        <path pathLength="100" d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z" />
        <path pathLength="100" d="M22 10v6" />
        <path pathLength="100" d="M6 12.5V16a6 3 0 0 0 12 0v-3.5" />
      </g>
    </svg>
  );
}
