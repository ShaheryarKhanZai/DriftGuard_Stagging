import { fmt } from "../utils.js";

const COLORS = { none: "#16a34a", low: "#65a30d", medium: "#d97706", moderate: "#d97706", high: "#dc2626", critical: "#b91c1c" };

/** Circular gauge for a 0..1 drift score. */
export default function ScoreRing({ score, severity }) {
  const v = Math.max(0, Math.min(1, Number(score) || 0));
  const r = 40, c = 2 * Math.PI * r;
  const col = COLORS[String(severity || "").toLowerCase()] || "#2563eb";
  return (
    <div className="ring" role="img" aria-label={`Drift score ${fmt(score)}`}>
      <svg viewBox="0 0 100 100" width="96" height="96">
        <circle cx="50" cy="50" r={r} fill="none" stroke="#e5e7eb" strokeWidth="9" />
        <circle cx="50" cy="50" r={r} fill="none" stroke={col} strokeWidth="9" strokeLinecap="round" strokeDasharray={`${v * c} ${c}`} transform="rotate(-90 50 50)" />
      </svg>
      <div className="ring-num"><strong>{fmt(Number(v.toFixed(2)))}</strong></div>
    </div>
  );
}
