import { useEffect } from "react";
import ErrorBanner from "../components/ErrorBanner.jsx";
import ReportView from "../components/ReportView.jsx";
import { useStageProgress } from "../progress.js";

const kickResize = () => window.dispatchEvent(new Event("resize"));

/** Charts measure their width on screen, so narrow the page to the print width and let them redraw before printing. */
function printReport() {
  const root = document.documentElement;
  root.classList.add("printing");
  kickResize();
  setTimeout(() => window.print(), 450);
}

export default function ResultsPage({ report, onNew, jobError, stages, jobId }) {
  const pending = report.llm?.status === "pending" && !jobError;
  const { byKey } = useStageProgress(stages || [], jobId);
  useEffect(() => {
    const before = () => { document.documentElement.classList.add("printing"); kickResize(); };
    const after = () => { document.documentElement.classList.remove("printing"); kickResize(); };
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => { window.removeEventListener("beforeprint", before); window.removeEventListener("afterprint", after); };
  }, []);
  return (
    <div className="page page-wide">
      <div className="row row-between no-print toolbar">
        <button className="btn" onClick={onNew}>← New analysis</button>
        <div className="row">
          <span className="muted small">{pending ? "Export is available when the interpretation finishes." : "Opens the print dialog. Choose \"Save as PDF\"."}</span>
          <button className="btn btn-primary" disabled={pending} onClick={printReport}>Export PDF</button>
        </div>
      </div>
      {jobError && <ErrorBanner title={`Failed at: ${jobError.stage}`} message={jobError.message} details={jobError.details} />}
      <ReportView report={report} jobFailed={!!jobError} llmProgress={byKey.llm} />
    </div>
  );
}
