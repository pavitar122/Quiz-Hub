// Progress bar. `pct` is 0–100; `size` is "thin", "thick" or nothing.
export default function Bar({ pct, size = "" }) {
  return <div className={`bar ${size}`}><i style={{ width: Math.min(100, Math.max(0, pct)) + "%" }} /></div>;
}
