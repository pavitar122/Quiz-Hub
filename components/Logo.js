// Quiz Hub brand mark: the "graduation-cap" icon from Lucide
// (lucide-static v0.452.0, ISC license — see public/brand/LICENSE-lucide.txt)
// in white on the app's gradient tile. Pure SVG so it stays crisp at any
// size; `animated` draws the strokes in (used by the intro animation).
export function LogoMark({ size = 32, animated = false, className = "" }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={`logo-mark ${animated ? "is-animated" : ""} ${className}`}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="qh-tile" x1="6" y1="4" x2="58" y2="62" gradientUnits="userSpaceOnUse">
          <stop offset="0" style={{ stopColor: "rgb(var(--g1, 99,102,241))" }} />
          <stop offset=".55" style={{ stopColor: "rgb(var(--g2, 124,58,237))" }} />
          <stop offset="1" style={{ stopColor: "rgb(var(--g3, 14,165,164))" }} />
        </linearGradient>
        <radialGradient id="qh-shine" cx="18" cy="10" r="40" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#fff" stopOpacity=".38" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect className="logo-tile" x="2" y="2" width="60" height="60" rx="17" fill="url(#qh-tile)" />
      <rect x="2" y="2" width="60" height="60" rx="17" fill="url(#qh-shine)" />
      <g
        transform="translate(32 33) scale(1.75) translate(-12 -12)"
        fill="none"
        stroke="#fff"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path className="logo-ring" pathLength="100" d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z" />
        <path className="logo-check" pathLength="100" d="M22 10v6" />
        <path className="logo-check" pathLength="100" d="M6 12.5V16a6 3 0 0 0 12 0v-3.5" />
      </g>
    </svg>
  );
}

export function Wordmark({ size = 30, sub = false }) {
  return (
    <span className="brand">
      <LogoMark size={size} />
      <span className="brand-text">
        <span className="brand-name">Quiz<span>Hub</span></span>
        {sub && <span className="brand-sub">Civil Engineering</span>}
      </span>
    </span>
  );
}
