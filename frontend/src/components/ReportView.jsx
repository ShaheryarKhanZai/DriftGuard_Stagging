import { bytes, fmt } from "../utils.js";
import Charts from "./Charts.jsx";
import FeatureTable from "./FeatureTable.jsx";
import LlmPanel from "./LlmPanel.jsx";
import MetricsGrid from "./MetricsGrid.jsx";
import ScoreRing from "./ScoreRing.jsx";
import Severity from "./Severity.jsx";

const TYPE_LABEL = { tabular: "Tabular", text: "Text", vision: "Computer Vision", timeseries: "Time Series", audio: "Audio" };

/** n is the section number shown in the printed report (the order of the printed document). */
function Section({ n, cls, title, children }) {
  return (
    <section className={`card report-section ${cls}`}>
      <h3><span className="sec-n">{n}.</span>{title}</h3>
      {children}
    </section>
  );
}

function Kpi({ label, tone, children }) {
  return <div className={`kpi ${tone || ""}`}><div className="kpi-label">{label}</div><div className="kpi-value">{children}</div></div>;
}

function DriftTypes({ items }) {
  if (!Array.isArray(items) || !items.length) return null;
  return (
    <>
      <h4 className="sub">Drift types detected</h4>
      <div className="dtypes">
        {items.map((t, i) => (
          <div key={i} className="dtype is-detected">
            <div className="t">{String(t.drift_type).replace(/_/g, " ")} <Severity value={t.severity} /></div>
            <div className="score-bar" aria-hidden><i style={{ width: `${Math.min(100, (Number(t.drift_score) || 0) * 100)}%` }} /></div>
            <div className="s">score {fmt(t.drift_score)}{t.top_feature ? ` · top: ${t.top_feature}` : ""}{t.n_features_detected !== undefined ? ` · ${t.n_features_detected} flagged` : ""}</div>
          </div>
        ))}
      </div>
    </>
  );
}

function Summary({ data }) {
  const entries = Object.entries(data || {}).filter(([, v]) => v !== null && v !== undefined);
  if (!entries.length) return <span className="muted">–</span>;
  return (
    <dl className="kv">
      {entries.map(([k, v]) => (
        <div key={k}><dt>{k.replace(/_/g, " ")}</dt><dd>{typeof v === "object" && !Array.isArray(v) ? JSON.stringify(v) : fmt(v)}</dd></div>
      ))}
    </dl>
  );
}

export default function ReportView({ report, jobFailed, llmProgress }) {
  const d = report.drift || {};
  const o = d.overall || {};
  const ds = report.datasets;
  const typeLabel = TYPE_LABEL[report.dataset_type] || report.dataset_type;
  const when = new Date(report.generated_at).toLocaleString();
  const feats = Array.isArray(d.features) ? d.features : [];
  const flagged = feats.filter((f) => f && f.drift_detected === true).length;
  const verdict = o.drift_detected === undefined ? "Not reported" : o.drift_detected ? "Drift detected" : "No drift detected";
  return (
    <article className="report">
      <div className="print-only print-cover">
        <div className="pc-brand">DriftGuard</div>
        <h1>Data Drift Report</h1>
        <div className="pc-sub">{typeLabel} dataset comparison</div>
        <table className="pc-meta">
          <tbody>
            <tr><th>Report ID</th><td>{report.job_id}</td><th>Generated</th><td>{when}</td></tr>
            <tr><th>Reference data</th><td>{ds.reference.file?.name} {ds.reference.file?.size_bytes ? `(${bytes(ds.reference.file.size_bytes)})` : ""}</td><th>Production data</th><td>{ds.production.file?.name} {ds.production.file?.size_bytes ? `(${bytes(ds.production.file.size_bytes)})` : ""}</td></tr>
          </tbody>
        </table>
        <div className={`pc-verdict ${o.drift_detected ? "bad" : "good"}`}>
          <strong>{verdict}</strong>
          <span>Severity: {fmt(o.severity)}{o.score !== undefined ? ` · Drift score: ${fmt(o.score)}` : ""}{feats.length ? ` · ${flagged} of ${feats.length} features flagged` : ""}</span>
        </div>
      </div>

      <header className="report-head">
        <h2>Data drift report</h2>
        <p className="muted">{typeLabel} · generated {when} · report {report.job_id}</p>
      </header>

      <div className="report-grid">
      <div className="report-main">
      <Section n={1} cls="sec-overall" title="Overall drift status">
        <div className="kpis">
          <Kpi label="Drift detected" tone={o.drift_detected === undefined ? "" : o.drift_detected ? "bad" : "good"}>{o.drift_detected === undefined ? "Not reported" : fmt(o.drift_detected)}</Kpi>
          <Kpi label="Severity"><Severity value={o.severity} large /></Kpi>
          {feats.length > 0 && <Kpi label="Features flagged">{flagged}<span className="kpi-of"> of {feats.length}</span></Kpi>}
          {o.score !== undefined && <Kpi label="Drift score"><ScoreRing score={o.score} severity={o.severity} /></Kpi>}
        </div>
        <Summary data={Object.fromEntries(Object.entries(o).filter(([k]) => !["drift_detected", "severity", "score", "score_definition"].includes(k)))} />
        {o.score_definition && <details className="def"><summary>How the score is defined</summary><p>{o.score_definition}</p></details>}
        <DriftTypes items={d.metadata?.drift_types_detected} />
        {d.metadata?.method && <p className="def"><strong>Method:</strong> {d.metadata.method}</p>}
      </Section>

      <Section n={3} cls="sec-metrics" title="Metrics">
        <MetricsGrid metrics={d.metrics} />
      </Section>

      <Section n={4} cls="sec-features" title="Feature-level findings">
        <FeatureTable features={d.features} />
      </Section>

      <Section n={5} cls="sec-viz" title="Visualizations">
        <Charts distributions={d.distributions} timeseries={d.timeseries} charts={d.charts} plots={d.plots} />
      </Section>

      <Section n={6} cls="sec-compare" title="Dataset comparison">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Dataset</th><th>File</th><th>Size</th><th>Validation</th><th>Summary</th></tr></thead>
            <tbody>
              {["reference", "production"].map((k) => (
                <tr key={k}>
                  <td className="cap">{k}</td>
                  <td>{ds[k].file?.name}</td>
                  <td>{bytes(ds[k].file?.size_bytes)}</td>
                  <td><span className={ds[k].validation.success ? "good" : "bad"}>{ds[k].validation.success ? "Passed" : "Failed"}</span></td>
                  <td><Summary data={ds[k].validation.summary} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>Compatibility: <strong className={report.compatibility.compatible ? "good" : "bad"}>{report.compatibility.compatible ? "Compatible" : "Incompatible"}</strong></p>
      </Section>

      </div>
      <aside className="report-side">
      <Section n={2} cls="sec-interp" title="Interpretation, causes and recommendations">
        <LlmPanel llm={report.llm} jobId={report.job_id} jobFailed={jobFailed} progress={llmProgress} />
      </Section>

      <Section n={7} cls="sec-warn" title="Warnings and limitations">
        {report.warnings.length === 0 && report.limitations.length === 0 && <p className="muted">None reported.</p>}
        {report.warnings.length > 0 && (<><h4 className="sub">Warnings</h4><ul>{report.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></>)}
        {report.limitations.length > 0 && (<><h4 className="sub">Limitations</h4><ul>{report.limitations.map((w, i) => <li key={i}>{typeof w === "string" ? w : fmt(w)}</li>)}</ul></>)}
      </Section>
      </aside>
      </div>
    </article>
  );
}
