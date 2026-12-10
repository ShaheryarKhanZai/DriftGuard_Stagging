import { useState } from "react";
import DatasetTypeSelector, { TYPES } from "../components/DatasetTypeSelector.jsx";
import ErrorBanner from "../components/ErrorBanner.jsx";
import FileField from "../components/FileField.jsx";

const ext = (n) => { const i = n.lastIndexOf("."); return i < 0 ? "" : n.slice(i).toLowerCase(); };

/** Quick client-side relevance check. The server re-validates the content. */
function check(files, type) {
  if (!files.length) return null;
  const zips = files.filter((f) => ext(f.name) === ".zip");
  if (zips.length && files.length > 1) return "Upload either one ZIP or individual files, not both.";
  if (zips.length) return null;
  const allowed = TYPES.find((t) => t.id === type).exts;
  const bad = files.filter((f) => !allowed.includes(ext(f.name)));
  if (bad.length) return `${bad.length} file(s) are not valid for this type (e.g. ${bad[0].name}). Allowed: ${allowed.join(", ")} or a .zip.`;
  return null;
}

export default function UploadPage({ onRun, error, backendDown }) {
  const [type, setType] = useState("tabular");
  const [ref, setRef] = useState([]);
  const [prod, setProd] = useState([]);
  const exts = TYPES.find((t) => t.id === type).exts;
  const accept = [".zip", ...exts].join(",");
  const re = check(ref, type), pe = check(prod, type);
  const ready = ref.length && prod.length && !re && !pe;

  return (
    <div className="page page-fit">
      <section className="upload-intro">
        <span className="eyebrow">Data drift monitoring</span>
        <h2>Check whether production data still matches your training data</h2>
        <p className="muted lead-in">Upload a reference dataset and a production dataset. DriftGuard validates them, measures drift for tabular, text, image, time-series or audio data, and produces a report you can share.</p>
        <ol className="how">
          <li><strong>Choose</strong><span>the data type</span></li>
          <li><strong>Upload</strong><span>reference and production data, as one ZIP or plain files</span></li>
          <li><strong>Review</strong><span>drift scores, charts and an AI interpretation, then export a PDF</span></li>
        </ol>
      </section>
      <section className="upload-form">
        {backendDown && <ErrorBanner title="Backend unreachable" message="Start the FastAPI server (see README) and reload this page." />}
        <ErrorBanner message={error} />
        <div className="card"><DatasetTypeSelector value={type} onChange={setType} /></div>
        <div className="grid-2">
          <FileField role="ref" title="Reference dataset" files={ref} onFiles={setRef} accept={accept} error={re} />
          <FileField role="prod" title="Production dataset" files={prod} onFiles={setProd} accept={accept} error={pe} />
        </div>
        <div className="row">
          <button className="btn btn-primary" disabled={!ready} onClick={() => onRun(type, ref, prod)}>Run analysis</button>
          {!ready && <span className="muted">Choose a type and both datasets to continue.</span>}
        </div>
      </section>
    </div>
  );
}
