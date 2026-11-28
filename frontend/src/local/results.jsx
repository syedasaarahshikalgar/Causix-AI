import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import {
  Braces,
  BrainCircuit,
  Pause,
  Trash2,
  RotateCcw,
  ArrowUpRight,
  Copy,
  Globe2,
  Image as ImageIcon,
  ScanLine,
  Bug,
  Check,
  ChevronRight,
  Download,
  ExternalLink,
  FileCode2,
  Fingerprint,
  GitBranch,
  GitCompareArrows,
  GitFork,
  History,
  LoaderCircle,
  Play,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
} from "lucide-react";
import { api, post, saveFile } from "./api";
import {
  Badge,
  Diff,
  Empty,
  Modal,
  PageHeading,
  PanelHeading,
  Status,
  date,
  projectName,
} from "./components";
import { exportBugPdf } from "../lib/pdf";
import { exportScanPdf } from "./reports";
import { findingGuidance } from "./finding-guidance.mjs";

export function Findings({ data, notify }) {
  const [search, setSearch] = useState(""),
    [severity, setSeverity] = useState("all"),
    [type, setType] = useState("all"),
    [source, setSource] = useState("all"),
    [status, setStatus] = useState("all"),
    [page, setPage] = useState("all"),
    [detail, setDetail] = useState(null),
    [working, setWorking] = useState(false),
    [animationsPaused, setAnimationsPaused] = useState(false);
  useEffect(() => setDetail(null), [data.selectedId]);
  const bugs = data.bugs.filter(
    (b) =>
      (severity === "all" || b.severity === severity) &&
      (type === "all" || b.type === type) &&
      (source === "all" || b.source === source) &&
      (status === "all" || b.status === status) &&
      (page === "all" || b.page === page) &&
      `${b.key} ${b.title} ${b.location?.file || ""}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const patch = detail && data.patches.find((p) => p.bugId === detail.id);
  const guidance = detail && findingGuidance(detail, patch);
  const json = async () => {
    try {
      const report = await api(`/scans/${data.selectedId}/report`);
      saveFile(
        `causix-scan-${data.scan.number}.json`,
        JSON.stringify(report, null, 2),
      );
    } catch (err) {
      notify(err.message, true);
    }
  };
  return (
    <>
      <PageHeading
        eyebrow="RUN FINDINGS"
        headingLevel={2}
        title="Findings"
        action={
          <div className="action-group">
            <button
              className="button button-secondary"
              disabled={!data.scan}
              onClick={json}
            >
              <Download size={16} />
              JSON report
            </button>
            <button
              className="button button-secondary"
              disabled={!data.scan}
              onClick={() =>
                exportScanPdf(data).catch((err) => notify(err.message, true))
              }
            >
              PDF
            </button>
            {data.scan && (
              <a
                className="button button-secondary"
                href={`/api/scans/${data.scan.id}/report?format=html`}
                download
              >
                HTML
              </a>
            )}
          </div>
        }
      >
        Browser failures, accessibility gaps, and source-level findings from
        investigation {data.scan ? `#${data.scan.number}` : "—"}.
      </PageHeading>
      <div className="finding-filters">
        <label className="search-field">
          <Search size={17} />
          <input
            aria-label="Search findings"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search findings, IDs, or source files…"
          />
        </label>
        <div className="filter-selects">
          {[
            [
              "Severity",
              severity,
              setSeverity,
              ["critical", "high", "medium", "low"],
            ],
            ["Type", type, setType, [...new Set(data.bugs.map((b) => b.type))]],
            ["Detection source", source, setSource, ["runtime", "static"]],
            [
              "Status",
              status,
              setStatus,
              [...new Set(data.bugs.map((b) => b.status))],
            ],
            [
              "Page",
              page,
              setPage,
              [...new Set(data.bugs.map((b) => b.page).filter(Boolean))],
            ],
          ].map(([label, value, set, options]) => (
            <label key={label}>
              <span>{label}</span>
              <select
                aria-label={label}
                value={value}
                onChange={(e) => set(e.target.value)}
              >
                <option value="all">
                  All{" "}
                  {label === "Detection source"
                    ? "sources"
                    : label.toLowerCase()}
                </option>
                {options.map((option) => (
                  <option key={option} value={option}>
                    {option.replaceAll("-", " ")}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      </div>
      <section className="panel findings-panel">
        <div className="findings-table-head">
          <span>FINDING / SOURCE</span>
          <span>SEVERITY</span>
          <span>STATUS</span>
          <span />
        </div>
        {bugs.map((bug) => (
          <button
            className="finding-row"
            key={bug.id}
            onClick={() => setDetail(bug)}
          >
            <div className="finding-main">
              <span className={`finding-symbol tone-${bug.severity}`}>
                <Bug size={18} />
              </span>
              <div>
                <span className="finding-key">{bug.key}{bug.explanationMethod === "llm" && <span className="finding-ai-marker"><Sparkles size={10} />AI enhanced</span>}</span>
                <strong>{bug.title}</strong>
                <small>
                  <FileCode2 size={12} />
                  {bug.location
                    ? `${bug.location.file}${bug.location.line ? `:${bug.location.line}` : ""}`
                    : "Source not reliably identified"}
                  <i />
                  {bug.source}
                </small>
              </div>
            </div>
            <Badge
              tone={
                ["critical", "high"].includes(bug.severity)
                  ? "red"
                  : bug.severity === "medium"
                    ? "amber"
                    : "blue"
              }
            >
              {bug.severity}
            </Badge>
            <Status value={bug.status} />
            <ChevronRight size={17} />
          </button>
        ))}
        {!bugs.length && (
          <Empty
            icon={data.loading ? LoaderCircle : Search}
            title={
              data.loading
                ? "Loading evidence…"
                : data.bugs.length
                  ? "No matching findings"
                  : "No findings yet"
            }
            action={
              !data.scan && (
                <button
                  className="button button-primary"
                  onClick={() => data.go("/new")}
                >
                  <Plus size={16} />
                  New investigation
                </button>
              )
            }
          >
            {data.bugs.length
              ? "Adjust the search or filters to see more results."
              : data.active
                ? "Findings will appear as the Explorer investigates."
                : "Choose a supported project and launch a real local scan."}
          </Empty>
        )}
        <div className="table-footer">
          <span>
            {bugs.length} of {data.bugs.length} findings
          </span>
          <span>Playwright · axe-core · ESLint</span>
        </div>
      </section>
      {detail && (
        <Modal
          wide
          className={`finding-modal finding-severity-${detail.severity}`}
          title={detail.title}
          eyebrow={<span className="finding-kicker"><span className="finding-kicker-mark"><Fingerprint size={18} /></span> EVIDENCE DOSSIER <span className="finding-kicker-divider" /><code>{detail.key}</code></span>}
          onClose={() => setDetail(null)}
        >
          <div className="finding-status-row">
            <div className="detail-badges">
              <Badge tone={["critical", "high"].includes(detail.severity) ? "red" : detail.severity === "medium" ? "amber" : "neutral"}><span className="finding-severity-dot" />{detail.severity}</Badge>
              <span className="finding-category">{detail.type.replaceAll("-", " ")}</span>
              <span className="finding-origin"><span />{detail.source === "runtime" ? "Browser detected" : "Source detected"}</span>
              {detail.explanationMethod === "llm" && <span className="finding-ai-marker"><BrainCircuit size={12} />AI enhanced</span>}
            </div>
            <Status value={detail.status} />
          </div>
          <div className="finding-dossier-grid">
            <div className="finding-narrative">
              <section className="finding-observation">
                <div className="finding-section-heading"><span className="finding-step-number">01</span><h3>What happened</h3><ScanLine size={16} /></div>
                <p>{detail.description}</p>
              </section>
              {(detail.rootCause || detail.description) && <section className={`finding-analysis ${detail.explanationMethod === "llm" ? "finding-analysis-ai" : ""} ${animationsPaused ? "intelligence-motion-paused" : ""}`}>
                {detail.explanationMethod === "llm" && <div className="intelligence-topline"><span><Sparkles size={12} />CAUSIX INTELLIGENCE</span><span><Check size={11} />Analysis complete</span></div>}
                <div className="finding-analysis-heading">
                  <span className={detail.explanationMethod === "llm" ? "intelligence-core" : "finding-analysis-symbol"} aria-hidden="true">{detail.explanationMethod === "llm" ? <><span className="intelligence-ring intelligence-ring-outer" /><span className="intelligence-ring intelligence-ring-inner" /><span className="intelligence-node intelligence-node-a" /><span className="intelligence-node intelligence-node-b" /><span className="intelligence-node intelligence-node-c" /><BrainCircuit size={30} strokeWidth={1.3} /></> : <Braces size={21} />}</span>
                  <div><span className="eyebrow">{detail.explanationMethod === "llm" ? "THE SIGNAL, INTERPRETED" : "CONNECTING THE EVIDENCE"}</span><h3>{detail.explanationMethod === "llm" ? "AI diagnosis" : "Likely cause"}</h3></div>
                  <Badge tone="violet">{detail.explanationMethod === "llm" ? "AI GENERATED" : "RULE BASED"}</Badge>
                </div>
                {detail.explanationMethod === "llm" && <p className="intelligence-intro">An AI-generated explanation of this finding and its source context.</p>}
                <div className="intelligence-answer-block"><h4><span>01</span>What is the issue?</h4><p className="intelligence-answer">{detail.rootCause || detail.description}</p></div>
                <div className="intelligence-fix-block"><div className="intelligence-fix-heading"><h4><Braces size={14} />How to fix it</h4><span>{guidance.label}</span></div><p>{guidance.text}</p>{patch && <span className="intelligence-fix-available"><GitBranch size={12} />{patch.status === "verified" ? "A verified patch is available below" : "A proposed diff is available for review"}</span>}</div>
                {detail.explanationMethod === "llm" && <div className="intelligence-evidence-path" aria-label="AI analysis inputs and output">
                  <div><ScanLine size={14} /><span><small>INPUT</small>Observed finding</span></div><ChevronRight size={13} aria-hidden="true" />
                  <div><FileCode2 size={14} /><span><small>CONTEXT</small>{detail.location ? "Source context" : "Finding details"}</span></div><ChevronRight size={13} aria-hidden="true" />
                  <div><Sparkles size={14} /><span><small>OUTPUT</small>AI explanation</span></div>
                </div>}
                <div className="finding-analysis-foot"><span className="finding-analysis-line" /><span>{detail.explanationMethod === "llm" ? `${detail.aiModel || detail.aiProvider || "AI-assisted analysis"} · Review alongside captured evidence` : "Derived from the observed finding and source location"}</span>{detail.explanationMethod === "llm" && <button className="intelligence-motion-toggle" type="button" aria-label={animationsPaused ? "Resume AI illustration" : "Pause AI illustration"} title={animationsPaused ? "Resume animation" : "Pause animation"} aria-pressed={animationsPaused} onClick={() => setAnimationsPaused(!animationsPaused)}>{animationsPaused ? <Play size={12} /> : <Pause size={12} />}</button>}</div>
              </section>}
            </div>
            <aside className="finding-context" aria-label="Finding context">
              <section className="finding-source-card">
                <div className="finding-context-heading"><FileCode2 size={15} /><h3>Source fingerprint</h3>{detail.location && <button className="icon-button" aria-label="Copy source location" title="Copy source location" onClick={async () => {
                  try { await navigator.clipboard.writeText(`${detail.location.file}${detail.location.line ? `:${detail.location.line}` : ""}`); notify("Source location copied."); }
                  catch { notify("Could not copy the source location.", true); }
                }}><Copy size={14} /></button>}</div>
                {detail.location ? <>
                  <code className="finding-source-path">{detail.location.file}</code>
                  <div className="finding-source-line"><span>Source line</span><strong>{detail.location.line ? `L${detail.location.line}` : "Not available"}</strong></div>
                  <div className={`finding-confidence confidence-${detail.location.confidence}`}><span className="finding-confidence-bars" aria-hidden="true">{["low", "medium", "high"].map((level, index) => <i key={level} className={index <= ["low", "medium", "high"].indexOf(detail.location.confidence) ? "confidence-lit" : ""} />)}</span><span>{detail.location.confidence} confidence</span></div>
                  <span className="finding-localization-method">{detail.location.method.replaceAll("-", " ")}</span>
                </> : <p className="finding-context-empty">A reliable source location could not be established.</p>}
                <div className="finding-page-location"><Globe2 size={14} /><span>{detail.page || "Project source"}</span></div>
              </section>
              <section className={`finding-verdict ${patch?.status === "verified" ? "finding-verdict-verified" : ""}`}>
                <span className="finding-verdict-symbol">{patch?.status === "verified" ? <ShieldCheck size={19} /> : patch ? <GitBranch size={19} /> : <Search size={19} />}</span>
                <div><h3>{patch?.status === "verified" ? "Fix verified on a branch" : patch ? "A suggestion is ready" : "Ready for investigation"}</h3><p>{patch?.status === "verified" ? "The baseline failure was reproduced and the patched version passed its targeted check." : patch ? "A proposed change is available. Review its diff and verification evidence before applying." : "Follow the source location and evidence to decide the next step."}</p></div>
              </section>
            </aside>
          </div>
          <section className="finding-capture">
            <div className="finding-section-heading"><span className="finding-step-number">02</span><h3>Captured evidence</h3><span className="finding-section-note">{detail.screenshot ? "A moment from the investigation" : "Evidence availability"}</span></div>
            {detail.screenshot ? <figure className="finding-browser-frame">
              <figcaption><span className="finding-browser-dots" aria-hidden="true"><i /><i /><i /></span><span className="finding-browser-address"><Globe2 size={12} />{detail.page || "Captured page"}</span><a href={detail.screenshot} target="_blank" rel="noreferrer" aria-label="Open full-size evidence screenshot" title="Open full-size screenshot"><ArrowUpRight size={17} /></a></figcaption>
              <a className="finding-screenshot-link" href={detail.screenshot} target="_blank" rel="noreferrer" aria-label="View captured page screenshot"><img className="evidence-image" src={detail.screenshot} alt={`Page at the time ${detail.key} was detected`} /></a>
              <div className="finding-capture-caption"><span><ImageIcon size={13} />Captured at detection</span><span>{date(detail.detectedAt)}</span></div>
            </figure> : <div className="finding-capture-empty"><ImageIcon size={23} /><div><strong>{detail.source === "static" ? "This finding comes from source analysis" : "No screenshot was captured"}</strong><p>{detail.source === "static" ? "Use the file location and analysis above to review the evidence. Source checks do not produce browser screenshots." : "The available technical evidence is included below. Screenshot capture may not have completed."}</p></div></div>}
          </section>
          <div className="finding-technical-evidence">
          {detail.domSnapshot && (
            <details className="evidence-details">
              <summary>DOM snapshot</summary>
              <pre>{detail.domSnapshot}</pre>
            </details>
          )}
          {detail.stack && (
            <details className="evidence-details">
              <summary>Stack trace</summary>
              <pre>{detail.stack}</pre>
            </details>
          )}
          {detail.consoleLogs?.length > 0 && (
            <details className="evidence-details">
              <summary>Console evidence</summary>
              <pre>{detail.consoleLogs.join("\n")}</pre>
            </details>
          )}
          {detail.networkLogs?.length > 0 && (
            <details className="evidence-details">
              <summary>Network evidence</summary>
              <pre>{JSON.stringify(detail.networkLogs, null, 2)}</pre>
            </details>
          )}
          </div>
          <footer className="finding-footer">
          <div className="detail-actions">
            {patch ? (
              <button
                className="button button-primary"
                onClick={() => {
                  setDetail(null);
                  data.go("/fixes", data.selectedId, { patch: patch.id });
                }}
              >
                <Braces size={17} />
                Review proposed fix <ArrowUpRight size={15} />
              </button>
            ) : (
              <button
                className="button button-primary"
                disabled={
                  (!data.scan?.local && !(data.scan?.hosted && data.scan?.request?.allowAi && data.runtime?.ai?.configured && (detail.aiAttempts?.length || 0) < (data.scan?.request?.maxAttempts || 2))) ||
                  Boolean(data.active) ||
                  !detail.location ||
                  detail.location.confidence === "low" ||
                  working
                }
                onClick={async () => {
                  setWorking(true);
                  try {
                    const result = await post(`/bugs/${detail.id}/fix`, data.scan?.hosted ? { scanId: data.scan.id, allowAi: true } : {});
                    setDetail(null);
                    await data.refresh();
                    data.go(data.scan?.hosted && result.patch ? "/fixes" : "/monitor");
                    notify(result.message || "The Patcher and Verifier are investigating this finding.");
                  } catch (err) {
                    notify(err.message, true);
                  } finally {
                    setWorking(false);
                  }
                }}
              >
                {working ? (
                  <LoaderCircle size={16} className="spin" />
                ) : (
                  <Braces size={16} />
                )}
                {data.scan?.hosted ? "Ask AI for a fix" : "Try supported fix"}
              </button>
            )}
            <button
              className="button button-secondary"
              onClick={() =>
                exportBugPdf({ bug: detail, patch, scan: data.scan }).catch(
                  (err) => notify(err.message, true),
                )
              }
            >
              <Download size={15} />
              Bug PDF
            </button>
            <a
              className="button button-secondary"
              href={`/api/bugs/${detail.id}/report`}
              download
            >
              HTML
            </a>
            <button
              className="button button-secondary"
              onClick={() =>
                saveFile(
                  `${detail.key}.json`,
                  JSON.stringify({ bug: detail, patch }, null, 2),
                )
              }
            >
              JSON
            </button>
          </div>
          <p className="finding-footer-note"><ShieldCheck size={13} />{patch?.status === "verified" ? "Verified on an isolated branch. Your original source is unchanged." : "Your original source is unchanged. Review every suggestion before applying."}</p>
          </footer>
        </Modal>
      )}
    </>
  );
}

export function Fixes({ data, notify }) {
  const location = useLocation(),
    requested = new URLSearchParams(location.search).get("patch");
  const [selected, setSelected] = useState(null),
    [tab, setTab] = useState("diff"),
    [busy, setBusy] = useState(false);
  const current =
    data.patches.find((p) => p.id === requested) ||
    data.patches.find((p) => p.id === selected) ||
    data.patches[0];
  const fixed = async () => {
    setBusy(true);
    try {
      const run = await post(`/patches/${current.id}/test-fixed`);
      await data.openedScan(run);
      notify(
        "Investigating this fixed branch. Your original project is still unchanged.",
      );
    } catch (err) {
      notify(err.message, true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <PageHeading
        eyebrow="PATCH REVIEW"
        headingLevel={2}
        title="Fixes"
        action={
          <Badge tone="green">
            <ShieldCheck size={14} />
            {data.patches.filter((p) => p.status === "verified").length}{" "}
            VERIFIED ON BRANCHES
          </Badge>
        }
      >
        Inspect the change, its source, and every verification attempt before
        applying it.
      </PageHeading>
      {data.patches.length ? (
        <>
          <div className="info-strip">
            <ShieldCheck size={17} />
            <span>
              {data.scan?.hosted ? "These are source suggestions, without branches or runtime verification. Review each diff before applying it." : "Every patch is isolated on its own branch. Original files are unchanged; combined changes require an additional review."}
            </span>
          </div>
          <div className="patch-layout">
            <div className="patch-list">
              {data.patches.map((patch) => (
                <button
                  key={patch.id}
                  className={`patch-card ${current?.id === patch.id ? "patch-selected" : ""}`}
                  onClick={() => {
                    setSelected(patch.id);
                    setTab("diff");
                    data.go("/fixes", data.selectedId, { patch: patch.id });
                  }}
                >
                  <div>
                    <span className="mono metadata">{patch.bugKey}</span>
                    <Status value={patch.status} />
                  </div>
                  <h3>{patch.title}</h3>
                  <p>
                    <FileCode2 size={14} />
                    {patch.file}
                  </p>
                  <small>
                    <Sparkles size={13} />
                    {patch.method === "llm" ||
                    patch.attempts?.at(-1)?.method === "llm"
                      ? "AI-assisted change"
                      : "Deterministic rule"}
                  </small>
                </button>
              ))}
            </div>
            <section className="panel patch-detail">
              <PanelHeading icon={FileCode2} title={current.file}>
                <button
                  className="text-button"
                  onClick={() =>
                    saveFile(
                      `${current.bugKey}.patch`,
                      current.diff,
                      "text/x-diff",
                    )
                  }
                >
                  <Download size={15} />
                  Download patch
                </button>
              </PanelHeading>
              <div className="patch-toolbar">
                <div className="tab-buttons">
                  {[
                    ["diff", "Unified diff"],
                    ["original", "Original"],
                    ["patched", "Patched"],
                  ].map(([key, label]) => (
                    <button
                      key={key}
                      className={tab === key ? "tab-active" : ""}
                      onClick={() => setTab(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <span>
                  <GitBranch size={13} />
                  {current.branch || "Suggestion · no branch created"}
                </span>
              </div>
              {tab === "diff" ? (
                <Diff diff={current.diff} />
              ) : (
                <pre className="source-code">
                  {(tab === "original"
                    ? current.originalCode
                    : current.patchedCode) ||
                    "Source snapshots are unavailable for this legacy patch. Inspect the unified diff instead."}
                </pre>
              )}
              <div className="patch-explanation">
                <h4>
                  <Braces size={17} />
                  What changed
                </h4>
                <p>
                  {current.explanation ||
                    current.attempts?.at(-1)?.explanation ||
                    "Inspect the unified diff for the proposed change."}
                </p>
                {current.codeTruncated && (
                  <small>
                    Large source previews are truncated. The unified diff
                    contains the actual change.
                  </small>
                )}
              </div>
              <div
                className={`verification ${current.status === "verified" ? "verification-good" : ""}`}
              >
                <ShieldCheck size={22} />
                <div>
                  <h4>
                    {current.status === "verified"
                      ? "Verified against a reproduced baseline"
                      : current.status === "verification-pending"
                        ? "Verification in progress"
                        : "Review the verification evidence"}
                  </h4>
                  <p>
                    {current.reason ||
                      current.attempts?.at(-1)?.reason ||
                      "The verifier has not produced a verdict yet."}
                  </p>
                </div>
              </div>
              <div className="patch-actions">
                {data.scan?.hosted && <button className="button button-secondary" disabled={busy || !data.scan.request.allowAi || !data.runtime?.ai?.configured || (current.aiAttempts?.length || 0) >= (data.scan.request.maxAttempts || 2)} onClick={async () => {
                  setBusy(true);
                  try {
                    const result = await post(`/bugs/${current.bugId}/fix`, { scanId: data.scan.id, allowAi: true });
                    await data.refresh();
                    notify(result.message);
                  } catch (err) { notify(err.message, true); }
                  finally { setBusy(false); }
                }}>{busy ? <LoaderCircle size={16} className="spin" /> : <Sparkles size={16} />}Retry suggestion with AI</button>}
                <button
                  className="button button-primary"
                  disabled={
                    current.status !== "verified" ||
                    !data.scan?.local ||
                    Boolean(data.active) ||
                    busy
                  }
                  onClick={fixed}
                >
                  {busy ? (
                    <LoaderCircle size={17} className="spin" />
                  ) : (
                    <Play size={16} />
                  )}
                  Test this fixed version
                </button>
                {current.prUrl ? (
                  <a
                    className="button button-secondary"
                    href={current.prUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Draft pull request <ExternalLink size={14} />
                  </a>
                ) : (
                  /^https:\/\/github\.com\//.test(data.scan?.repoUrl || "") &&
                  data.scan?.local && (
                    <button
                      className="button button-secondary"
                      disabled={
                        current.status !== "verified" ||
                        Boolean(data.active) ||
                        busy
                      }
                      onClick={async () => {
                        setBusy(true);
                        try {
                          const pr = await post(`/patches/${current.id}/pr`);
                          notify(`Draft PR created: ${pr.url}`);
                          await data.refresh();
                        } catch (err) {
                          notify(err.message, true);
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      <GitFork size={15} />
                      Create draft PR
                    </button>
                  )
                )}
              </div>
              <div className="attempt-history">
                <span className="eyebrow">VERIFICATION HISTORY</span>
                {current.attempts?.map((attempt, i) => (
                  <div key={i}>
                    <span
                      className={
                        attempt.passed ? "attempt-pass" : "attempt-fail"
                      }
                    >
                      {attempt.passed ? (
                        <Check size={14} />
                      ) : (
                        <TriangleAlert size={14} />
                      )}
                    </span>
                    <div>
                      <strong>
                        Attempt {attempt.attempt} · {attempt.method || "rule"}
                        {attempt.outcome ? ` · ${attempt.outcome}` : ""}
                      </strong>
                      <p>{attempt.reason}</p>
                      <small>{date(attempt.at)}</small>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </>
      ) : (
        <section className="panel">
          <Empty
            icon={Braces}
            title={
              data.active
                ? "The team is investigating"
                : "Your fix lab is ready"
            }
            action={
              !data.scan && (
                <button
                  className="button button-primary"
                  onClick={() => data.go("/new")}
                >
                  <Plus size={16} />
                  New investigation
                </button>
              )
            }
          >
            {data.active
              ? "Generated diffs and verification results will appear here as the pipeline progresses."
              : "Supported findings can receive small rule-based fixes. Other findings stay available for manual review."}
          </Empty>
        </section>
      )}
    </>
  );
}

export function ScanHistory({ data, notify }) {
  const [showDeleted, setShowDeleted] = useState(false), [removed, setRemoved] = useState([]);
  const [confirmRun, setConfirmRun] = useState(null), [working, setWorking] = useState(null);
  const [historyError, setHistoryError] = useState(""), [loadingRemoved, setLoadingRemoved] = useState(false);
  useEffect(() => {
    if (!showDeleted) return;
    const controller = new AbortController();
    setLoadingRemoved(true); setHistoryError("");
    api("/scans?deleted=true", { signal: controller.signal }).then(setRemoved)
      .catch(err => { if (!controller.signal.aborted) setHistoryError(err.message); })
      .finally(() => { if (!controller.signal.aborted) setLoadingRemoved(false); });
    return () => controller.abort();
  }, [showDeleted]);
  const removeRun = async () => {
    if (!confirmRun || working) return;
    setWorking(confirmRun.id); setHistoryError("");
    try {
      await api(`/scans/${confirmRun.id}`, { method: "DELETE" });
      setConfirmRun(null);
      await data.refresh();
      notify("Run moved to Recently deleted. You can restore it there.");
    } catch (err) { setHistoryError(err.message); notify(err.message, true); }
    finally { setWorking(null); }
  };
  const restoreRun = async scan => {
    if (working) return;
    setWorking(scan.id); setHistoryError("");
    try {
      await post(`/scans/${scan.id}/restore`);
      setRemoved(list => list.filter(item => item.id !== scan.id));
      await data.refresh();
      notify("Run restored to your history.");
    } catch (err) { setHistoryError(err.message); notify(err.message, true); }
    finally { setWorking(null); }
  };
  const runs = showDeleted ? removed : data.scans;
  return <>
    <PageHeading eyebrow="YOUR SAVED RUNS" title={showDeleted ? "Recently deleted" : "Scan History"} action={<div className="action-group">
      <button className="button button-secondary" onClick={() => { setHistoryError(""); setShowDeleted(!showDeleted); }}><History size={16} />{showDeleted ? "Back to history" : "Recently deleted"}</button>
      <button className="button button-primary" onClick={() => data.go("/new")}><Plus size={17} />New Scan</button>
    </div>}>{showDeleted ? "Removed runs stay private to your account. Restore one to reopen its findings and fixes." : "Choose a run to see its overview, findings, and fixes. Remove older runs with the trash button."}</PageHeading>
    {historyError && <div className="feedback feedback-error" role="alert">{historyError}</div>}
    <section className="panel history-panel">
      <div className="history-head"><span>PROJECT / RUN</span><span>STARTED</span><span>RESULTS</span><span>STATUS</span><span /></div>
      {runs.map(scan => <div className={`history-entry ${showDeleted ? "history-entry-removed" : ""}`} key={scan.id}>
        <button className="history-row history-run" aria-label={`Open scan ${scan.number}: ${projectName(scan)}`} disabled={showDeleted} onClick={() => data.go("/history", scan.id)}>
          <span className="history-project"><span className="project-symbol"><GitFork size={20} /></span><span><strong>{projectName(scan)}</strong><small>Run #{scan.number} · {scan.trigger === "fixed-version" ? "Fixed version" : scan.hosted ? "Source analysis" : scan.local ? "Original snapshot" : "Legacy scan"}</small></span></span>
          <span className="metadata history-date">{date(scan.startedAt)}</span>
          <span className="history-count"><strong>{scan.counts?.total ?? "—"}</strong> findings<small>{scan.counts?.verified ?? 0} verified fixes</small><small>{scan.counts?.bySeverity?.critical ?? 0} critical · {scan.counts?.bySeverity?.high ?? 0} high</small></span>
          {showDeleted ? <Badge>Removed</Badge> : <Status value={scan.status} />}<ChevronRight className="history-open" size={18} />
        </button>
        <button type="button" className={`icon-button history-manage ${showDeleted ? "history-restore" : "history-remove"}`} disabled={Boolean(working) || (!showDeleted && ["queued", "running"].includes(scan.status))} aria-label={`${showDeleted ? "Restore" : "Remove"} run #${scan.number}: ${projectName(scan)}`} title={showDeleted ? "Restore run" : ["queued", "running"].includes(scan.status) ? "Stop this run before removing it" : "Remove run"} onClick={() => showDeleted ? restoreRun(scan) : setConfirmRun(scan)}>
          {working === scan.id ? <LoaderCircle size={16} className="spin" /> : showDeleted ? <RotateCcw size={16} /> : <Trash2 size={16} />}
        </button>
      </div>)}
      {!runs.length && <Empty icon={showDeleted ? Trash2 : History} title={loadingRemoved ? "Loading removed runs…" : showDeleted ? "Nothing in Recently deleted" : "Your scans will appear here"} action={!showDeleted && <button className="button button-primary" onClick={() => data.go("/new")}><Plus size={16} />Start your first scan</button>}>{showDeleted ? "Runs removed from history will appear here, where you can restore them." : "Each run saves its findings, fixes, and activity so you can revisit it here."}</Empty>}
      <div className="table-footer"><span>{runs.length} {showDeleted ? "removed" : "saved"} scans</span><span>{data.runtime?.mode === "hosted" ? "Private account storage" : "Stored on your machine"}</span></div>
    </section>
    {confirmRun && <Modal className="history-remove-dialog" title={`Remove run #${confirmRun.number}?`} subtitle={projectName(confirmRun)} eyebrow="MANAGE RUN HISTORY" onClose={() => { if (!working) setConfirmRun(null); }}>
      <div className="history-remove-summary"><span><Trash2 size={23} /></span><div><strong>{projectName(confirmRun)}</strong><p>{confirmRun.counts?.total ?? "—"} findings · {date(confirmRun.startedAt)}</p></div></div>
      <p className="history-remove-explanation">This run will move to <strong>Recently deleted</strong>. Its findings and fixes will be hidden from your active history. You can restore the run later.</p>
      <div className="history-remove-buttons"><button className="button button-secondary" disabled={Boolean(working)} onClick={() => setConfirmRun(null)}>Cancel</button><button className="button history-remove-confirm" disabled={Boolean(working)} onClick={removeRun}>{working ? <LoaderCircle size={16} className="spin" /> : <Trash2 size={16} />}{working ? "Removing…" : "Remove run"}</button></div>
    </Modal>}
  </>;
}

export function Regression({ data }) {
  const regression = data.scan?.regression;
  return (
    <section className="panel regression-panel">
      <PanelHeading icon={GitCompareArrows} title="What changed between scans?">
        <span className="metadata">
          {data.scan
            ? `Selected investigation #${data.scan.number}`
            : "No scan selected"}
        </span>
      </PanelHeading>
      {regression ? (
        <>
          <div className="regression-cards">
            {[
              ["new", "New findings", "red"],
              ["resolved", "Absent in this version", "green"],
              ["recurring", "Recurring findings", "violet"],
            ].map(([key, label, tone]) => (
              <div key={key}>
                <Badge tone={tone}>{label}</Badge>
                <strong>{regression[key].length}</strong>
                <p>
                  {key === "resolved"
                    ? "Previously found; now absent on checked pages or in source analysis."
                    : key === "new"
                      ? "Not present in the previous comparable investigation."
                      : "Observed again in this project and scope."}
                </p>
              </div>
            ))}
          </div>
          {["resolved", "new", "recurring"].map(
            (key) =>
              regression[key].length > 0 && (
                <details
                  key={key}
                  className="regression-list"
                  open={key === "resolved"}
                >
                  <summary>
                    {key === "resolved"
                      ? "Findings absent in this version"
                      : key === "new"
                        ? "New findings"
                        : "Recurring findings"}{" "}
                    <span>{regression[key].length}</span>
                  </summary>
                  {regression[key].map((bug) => (
                    <div key={bug.id}>
                      <span className="mono">{bug.key}</span>
                      <p>{bug.title}</p>
                      <Badge
                        tone={bug.severity === "critical" ? "red" : "neutral"}
                      >
                        {bug.severity}
                      </Badge>
                    </div>
                  ))}
                </details>
              ),
          )}
          <p className="fine-print regression-note">
            Compares completed runs of the same project and crawl settings.
            Unvisited pages are not labeled resolved. A verified patch is
            distinct from an issue disappearing in a later scan.
          </p>
        </>
      ) : (
        <Empty icon={GitCompareArrows} title="A baseline is the beginning">
          {data.scan?.hosted ? "Analyze an updated copy of the same project to compare checked source files. Only findings in files checked again can be marked absent." : "Run the project again with the same scope, or choose “Test this fixed version” on a verified patch, to compare real results."}
        </Empty>
      )}
    </section>
  );
}
