import { useEffect, useRef, useState } from "react";

// Same weights as backend/services/pipeline.py (WEIGHTS).
const WEIGHTS = { extract: 8, validate: 10, drift: 42, plots: 8, llm: 27, report: 5 };
// Steps that run as one call have no real progress. We show an estimate that slows down and never passes 95%.
const TAU = { drift: 20, llm: 25 };

/** Percent per step plus the overall percent. Real values where the backend reports them, estimates otherwise. */
export function useStageProgress(stages = [], jobId = "") {
  const seen = useRef({});
  const [, tick] = useState(0);
  const needsTimer = stages.some((s) => s.status === "running" && s.estimated);
  useEffect(() => {
    if (!needsTimer) return undefined;
    const t = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(t);
  }, [needsTimer]);

  const now = Date.now();
  const byKey = {};
  let total = 0, weight = 0;
  for (const s of stages) {
    const id = `${jobId}:${s.key}`;
    let percent = 0, estimated = false, elapsed = null;
    if (s.status === "done" || s.status === "skipped") percent = 100;
    else if (s.status === "running") {
      if (seen.current[id] === undefined) seen.current[id] = now;
      elapsed = Math.round((now - seen.current[id]) / 1000);
      if (s.estimated) { percent = Math.min(95, Math.round(100 * (1 - Math.exp(-elapsed / (TAU[s.key] || 20))))); estimated = true; }
      else percent = s.percent || 0;
    } else if (s.status === "failed") percent = s.percent || 0;
    byKey[s.key] = { percent, estimated, elapsed };
    const w = WEIGHTS[s.key] || 1;
    total += w * percent; weight += w;
  }
  return { byKey, overall: weight ? Math.round(total / weight) : 0 };
}
