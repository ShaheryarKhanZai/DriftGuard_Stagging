"""Job orchestration: extract -> validate -> drift -> plots -> LLM -> report."""
import copy
import logging
import shutil
import threading
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Optional

from config import get_settings
from services.drift_service import IntegrationError, publish_plots, run_drift
from services import feedback_service, telemetry
from services.llm_service import build_llm_input, run_llm
from services.validation_service import check_compatibility, validate_dataset
from services.zip_service import ZipError, cleanup, safe_extract

log = logging.getLogger("drift.pipeline")

STAGES = [
    ("extract", "Extract archives"),
    ("validate", "Validate datasets"),
    ("drift", "Run drift detection"),
    ("plots", "Prepare visualizations"),
    ("llm", "Interpret results"),
    ("report", "Build report"),
]
# Share of the overall progress bar per step (sums to 100).
WEIGHTS = {"extract": 8, "validate": 10, "drift": 42, "plots": 8, "llm": 27, "report": 5}
# These two run as a single call, so the backend cannot know their real percent. The UI shows an estimate.
ESTIMATED = {"drift", "llm"}
_JOBS: Dict[str, Dict[str, Any]] = {}
_LOCK = threading.Lock()


class StageError(Exception):
    def __init__(self, stage: str, code: str, message: str, details: Any = None):
        super().__init__(message)
        self.stage, self.code, self.message, self.details = stage, code, message, details


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def create_job(dataset_type: str, files: Dict[str, Any]) -> str:
    _purge_old()
    job_id = uuid.uuid4().hex[:12]
    job = {
        "job_id": job_id, "status": "queued", "progress": 0, "stage": None,
        "stages": [{"key": k, "label": l, "status": "pending", "message": "", "percent": 0, "estimated": k in ESTIMATED} for k, l in STAGES],
        "dataset_type": dataset_type, "files": files, "validation": None,
        "error": None, "report": None, "partial_report": None, "created_at": _now(), "_ts": time.time(),
    }
    with _LOCK:
        _JOBS[job_id] = job
    return job_id


def get_job(job_id: str) -> Optional[Dict[str, Any]]:
    with _LOCK:
        job = _JOBS.get(job_id)
        if job is None:
            return None
        # The partial report can be large (plots). Polls only get a flag; the UI fetches it once.
        snap = copy.deepcopy({k: v for k, v in job.items() if k != "partial_report"})
        snap["partial_ready"] = job.get("partial_report") is not None
    for k in [k for k in snap if k.startswith("_")]:
        snap.pop(k)
    return snap


def get_partial(job_id: str) -> Optional[Dict[str, Any]]:
    """Report without the LLM part. Available as soon as drift detection and plots are done."""
    with _LOCK:
        job = _JOBS.get(job_id)
        return copy.deepcopy(job.get("partial_report")) if job else None


def get_llm_input(job_id: str) -> Optional[Dict[str, Any]]:
    with _LOCK:
        job = _JOBS.get(job_id)
        return copy.deepcopy(job.get("_llm_input")) if job else None


def _purge_old() -> None:
    s = get_settings()
    cutoff = time.time() - s.job_ttl_minutes * 60
    with _LOCK:
        old = [j for j, v in _JOBS.items() if v["_ts"] < cutoff]
        for j in old:
            _JOBS.pop(j, None)
    for j in old:
        shutil.rmtree(s.generated_dir / j, ignore_errors=True)


def _stage(job_id: str, key: str, status: str, message: str = "", percent: Optional[int] = None) -> None:
    """Update one step. percent is the real progress inside the step (0-100), if the step can report it."""
    with _LOCK:
        job = _JOBS[job_id]
        job["status"] = "running"
        for st in job["stages"]:
            if st["key"] == key:
                st["status"], st["message"] = status, message
                if status in ("done", "skipped"):
                    st["percent"] = 100
                elif percent is not None:
                    st["percent"] = max(0, min(100, int(percent)))
        job["stage"] = key
        job["progress"] = _overall(job)


def _pct(job_id: str, key: str, percent: int) -> None:
    _stage(job_id, key, "running", "", percent)


def _overall(job: Dict[str, Any]) -> int:
    total = sum(WEIGHTS.get(st["key"], 1) for st in job["stages"])
    got = sum(WEIGHTS.get(st["key"], 1) * st.get("percent", 0) for st in job["stages"])
    return int(got / total) if total else 0


def _set(job_id: str, **kw) -> None:
    with _LOCK:
        _JOBS[job_id].update(kw)


def run_job(job_id: str, dataset_type: str, workdir: str, sources: Dict[str, str]) -> None:
    s = get_settings()
    work = Path(workdir)
    started = time.time()
    try:
        # 1. extract
        _stage(job_id, "extract", "running", "", 0)
        dirs = {}
        for n_done, name in enumerate(("reference", "production")):
            src = Path(sources[name])
            try:
                # a directory means the user uploaded plain files (no ZIP)
                dirs[name] = src if src.is_dir() else safe_extract(src, work / f"{name}_data", s)
            except ZipError as e:
                raise StageError("extract", e.code, f"{name.capitalize()} ZIP: {e.message}")
            _pct(job_id, "extract", (n_done + 1) * 50)
        _stage(job_id, "extract", "done")

        # 2. validate
        _stage(job_id, "validate", "running", "", 0)
        validation = {}
        for n_done, (n, d) in enumerate(dirs.items()):
            validation[n] = validate_dataset(dataset_type, d)
            _pct(job_id, "validate", (n_done + 1) * 33)
        validation["compatibility"] = check_compatibility(dataset_type, validation["reference"], validation["production"])
        validation["success"] = validation["reference"]["success"] and validation["production"]["success"] and validation["compatibility"]["compatible"]
        _set(job_id, validation=validation)
        if not validation["success"]:
            errs = [f"Reference: {e}" for e in validation["reference"]["errors"]] + \
                   [f"Production: {e}" for e in validation["production"]["errors"]] + validation["compatibility"]["errors"]
            raise StageError("validate", "validation_failed", "Dataset validation failed", errs)
        _stage(job_id, "validate", "done")

        # 3. drift
        _stage(job_id, "drift", "running")
        try:
            drift = run_drift(dataset_type, str(dirs["reference"]), str(dirs["production"]), s)
        except IntegrationError as e:
            raise StageError("drift", e.code, e.message, e.details)
        _stage(job_id, "drift", "done")

        # 4. plots (publish image files so the browser can load them)
        _stage(job_id, "plots", "running", "", 0)
        drift["plots"] = publish_plots(drift.get("plots", []), job_id, s,
                                       on_progress=lambda i, n: _pct(job_id, "plots", int(i / max(n, 1) * 100)))
        _stage(job_id, "plots", "done")

        # Show drift results now. The LLM section is marked "pending" until step 5 finishes.
        pending = {"status": "pending", "message": "Interpretation is being generated", "interpretation": None}
        _set(job_id, partial_report=build_report(job_id, dataset_type, get_job(job_id)["files"], validation, drift, pending))

        # 5. LLM (failure here never fails the job)
        _stage(job_id, "llm", "running")
        llm_input = build_llm_input(dataset_type, validation, drift, s)
        _set(job_id, _llm_input=llm_input)
        llm = run_llm(llm_input, s)
        if s.collect_training_data and llm["status"] == "ok":
            try:
                feedback_service.store("interpretations", {"job_id": job_id, "dataset_type": dataset_type, "llm_input": llm_input,
                                                           "interpretation": llm["interpretation"], "app_version": s.app_version}, s)
            except Exception:
                log.warning("could not store interpretation record", exc_info=True)
        if llm["status"] == "ok":
            _stage(job_id, "llm", "done")
        else:
            _stage(job_id, "llm", "skipped", llm["message"])

        # 6. report
        _stage(job_id, "report", "running")
        report = build_report(job_id, dataset_type, get_job(job_id)["files"], validation, drift, llm)
        _stage(job_id, "report", "done")
        _set(job_id, report=report, status="completed", progress=100)
        o = drift.get("overall", {})
        telemetry.emit("job_completed", job_id=job_id, dataset_type=dataset_type, duration_s=round(time.time() - started, 2),
                       drift_detected=o.get("drift_detected"), severity=o.get("severity"), score=o.get("score"),
                       n_features=len(drift.get("features", [])), llm_status=llm["status"], app_version=s.app_version)
    except StageError as e:
        _fail(job_id, e.stage, e.code, e.message, e.details)
    except Exception as e:  # unexpected
        log.exception("Job %s crashed", job_id)
        cur = get_job(job_id).get("stage") or "unknown"
        _fail(job_id, cur, "unexpected_error", f"{type(e).__name__}: {e}")
    finally:
        cleanup(work)


def _fail(job_id: str, stage: str, code: str, message: str, details: Any = None) -> None:
    with _LOCK:
        job = _JOBS[job_id]
        for st in job["stages"]:
            if st["key"] == stage:
                st["status"], st["message"] = "failed", message
        job["status"] = "failed"
        job["error"] = {"stage": stage, "code": code, "message": message, "details": details}
    telemetry.emit("job_failed", job_id=job_id, stage=stage, code=code, dataset_type=_JOBS[job_id]["dataset_type"])


def build_report(job_id, dataset_type, files, validation, drift, llm) -> Dict[str, Any]:
    warnings = []
    for n in ("reference", "production"):
        warnings += [f"{n.capitalize()}: {w}" for w in validation[n]["warnings"]]
    warnings += validation["compatibility"]["warnings"]
    warnings += drift.get("warnings", [])
    limitations = []
    if llm["status"] == "ok":
        limitations += llm["interpretation"].get("limitations", [])
    elif llm["status"] == "pending":
        pass
    else:
        warnings.append(f"LLM interpretation not available: {llm['message']}")
        limitations.append("No LLM interpretation is included. Findings above are numerical results only.")
    return {
        "job_id": job_id,
        "generated_at": _now(),
        "dataset_type": dataset_type,
        "datasets": {n: {"file": files.get(n, {}), "validation": validation[n]} for n in ("reference", "production")},
        "compatibility": validation["compatibility"],
        "drift": drift,
        "llm": llm,
        "warnings": warnings,
        "limitations": limitations,
    }
