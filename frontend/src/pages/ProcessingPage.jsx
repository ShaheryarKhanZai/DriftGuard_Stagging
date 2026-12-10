import ErrorBanner from "../components/ErrorBanner.jsx";
import { useStageProgress } from "../progress.js";

const ICON = { pending: "○", running: "◐", done: "✓", failed: "✕", skipped: "–" };

export default function ProcessingPage({ job, uploadPct, error, onBack }) {
  const failed = job?.status === "failed" || (!job && error);
  const stages = job?.stages || [];
  const v = job?.validation;
  const { byKey, overall } = useStageProgress(stages, job?.job_id);
  return (
    <div className="page page-proc">
      <div className="page-title">
        <h2>{failed ? "Analysis stopped" : "Analysing your datasets"}</h2>
        {job && !failed && <span className="big-pct">{overall}%</span>}
      </div>
      {!job && !error && (
        <div className="card">
          <div className="row row-between"><strong>Uploading files</strong><span className="muted">{uploadPct}%</span></div>
          <div className="bar"><div style={{ width: `${uploadPct}%` }} /></div>
        </div>
      )}
      <div className="proc-grid">
        {job && (
          <div className="card">
            <div className="row row-between"><strong>Overall progress</strong><span className="muted">{overall}%</span></div>
            <div className="bar" aria-label="progress"><div style={{ width: `${overall}%` }} /></div>
            <ol className="stages">
              {stages.map((s) => {
                const p = byKey[s.key] || { percent: 0 };
                return (
                  <li key={s.key} className={`stage st-${s.status}`}>
                    <span className="st-icon" aria-hidden>{ICON[s.status]}</span>
                    <span className="st-label">{s.label}</span>
                    <span className="st-pct">
                      {s.status === "pending" ? "Waiting" : `${p.percent}%`}
                      {p.estimated && s.status === "running" && <em> est.</em>}
                      {s.status === "running" && p.elapsed !== null && <em> · {p.elapsed}s</em>}
                    </span>
                    <div className="st-bar" aria-hidden><i style={{ width: `${p.percent}%` }} /></div>
                    {s.message && <div className="st-msg">{s.message}</div>}
                  </li>
                );
              })}
            </ol>
            <p className="muted small note">Steps marked "est." run as a single operation and cannot report exact progress. Their percentage is an estimate.</p>
          </div>
        )}
        <div className="proc-side">
          {v && (
            <div className="card">
              <h3>Validation</h3>
              {["reference", "production"].map((k) => (
                <div key={k} className="val">
                  <strong className="cap">{k}</strong>: <span className={v[k].success ? "good" : "bad"}>{v[k].success ? "passed" : "failed"}</span>
                  {v[k].errors.length > 0 && <ul>{v[k].errors.map((e, i) => <li key={i}>{e}</li>)}</ul>}
                  {v[k].warnings.length > 0 && <ul className="warn">{v[k].warnings.map((e, i) => <li key={i}>{e}</li>)}</ul>}
                </div>
              ))}
            </div>
          )}
          {job?.error && <ErrorBanner title={`Failed at: ${job.error.stage}`} message={job.error.message} details={job.error.details} />}
          {!job && error && <ErrorBanner message={error} />}
          {failed && <button className="btn btn-primary" onClick={onBack}>Back to upload</button>}
        </div>
      </div>
    </div>
  );
}
