// One place for chart colours so every chart matches the UI.
export const REF = "#2563eb";
export const PROD = "#ea580c";
export const PALETTE = ["#7c3aed", "#0d9488", "#ca8a04", "#0891b2", "#dc2626", "#65a30d"];
export const INK = "#1f2937";
export const MUTED = "#6b7280";
export const GRID = "rgba(17,24,39,0.08)";

// Colours matplotlib used in the drift models (reference = blue, production = orange).
const MPL_REF = "#1f77b4";
const MPL_PROD = "#d95f02";

/** Pick a theme colour for a series from its name or its original colour. */
export function seriesColor(name, original, i = 0) {
  const n = String(name || "").toLowerCase();
  const o = String(original || "").toLowerCase();
  if (o === MPL_REF) return REF;
  if (o === MPL_PROD) return PROD;
  if (/(^|\s)reference/.test(n) && !/production/.test(n)) return REF;
  if (/production/.test(n) && !/reference/.test(n)) return PROD;
  if (n === "ref") return REF;
  if (n === "prod") return PROD;
  if (o && o !== "#d0d0d0" && o !== "#000000" && o !== "#7f7f7f") return o;
  return PALETTE[i % PALETTE.length];
}
