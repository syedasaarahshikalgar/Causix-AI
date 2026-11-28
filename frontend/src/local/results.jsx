import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import {
  Braces,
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

export function Findings({ data, notify }) {
  const [search, setSearch] = useState(""),
    [severity, setSeverity] = useState("all"),
    [type, setType] = useState("all"),
    [source, setSource] = useState("all"),
    [status, setStatus] = useState("all"),
    [page, setPage] = useState("all"),
    [detail, setDetail] = useState(null),
    [working, setWorking] = useState(false);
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
                <span className="finding-key">{bug.key}</span>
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
          title={detail.key}
          subtitle={detail.title}
          onClose={() => setDetail(null)}
        >
          <div className="detail-badges">
            <Badge
              tone={
                ["critical", "high"].includes(detail.severity) ? "red" : "amber"
              }
            >
              {detail.severity}
            </Badge>
            <Badge>{detail.type}</Badge>
            <Badge>{detail.source}</Badge>
            <Status value={detail.status} />
          </div>
          <section className="detail-section">
            <span className="eyebrow">WHAT HAPPENED</span>
            <p>{detail.description}</p>
          </section>
          {detail.location && (
            <div className="source-location">
              <Fingerprint size={20} />
              <div>
                <strong>
                  {detail.location.file}
                  {detail.location.line ? `:${detail.location.line}` : ""}
                </strong>
                <small>
                  {detail.location.method} · {detail.location.confidence}{" "}
                  confidence
                </small>
              </div>
            </div>
          )}
          {detail.rootCause && (
            <section className="detail-section">
              <span className="eyebrow">
                LIKELY CAUSE ·{" "}
                {detail.explanationMethod === "llm"
                  ? "AI ASSISTED"
                  : "RULE BASED"}
              </span>
              <p>{detail.rootCause}</p>
            </section>
          )}
          {detail.screenshot && (
            <section className="detail-section">
              <span className="eyebrow">CAPTURED EVIDENCE</span>
              <img
                className="evidence-image"
                src={detail.screenshot}
                alt={`Page at the time ${detail.key} was detected`}
              />
            </section>
          )}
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
                Inspect patch
              </button>
            ) : (
              <button
                className="button button-primary"
                disabled={
                  !data.scan?.local ||
                  Boolean(data.active) ||
                  !detail.location ||
                  detail.location.confidence === "low" ||
                  working
                }
                onClick={async () => {
                  setWorking(true);
                  try {
                    await post(`/bugs/${detail.id}/fix`);
                    setDetail(null);
                    data.go("/monitor");
                    notify(
                      "The Patcher and Verifier are investigating this finding.",
                    );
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
                Try supported fix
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
          <p className="fine-print">
            A verified fix exists on a separate managed branch. It does not
            change your original source. Findings without a supported patch
            remain available for manual review.
          </p>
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

export function ScanHistory({ data }) {
  return (
    <>
      <PageHeading
        eyebrow="YOUR SAVED RUNS"
        title="Scan History"
        action={
          <button
            className="button button-primary"
            onClick={() => data.go("/new")}
          >
            <Plus size={17} />
            New Scan
          </button>
        }
      >
        Choose a run to see its overview, findings, and fixes.
      </PageHeading>
      <section className="panel history-panel">
        <div className="history-head">
          <span>PROJECT / RUN</span>
          <span>STARTED</span>
          <span>RESULTS</span>
          <span>STATUS</span>
          <span />
        </div>
        {data.scans.map((scan) => (
          <button
            key={scan.id}
            className="history-row history-run"
            aria-label={`Open scan ${scan.number}: ${projectName(scan)}`}
            onClick={() => data.go("/history", scan.id)}
          >
            <span className="history-project">
              <span className="project-symbol">
                <GitFork size={20} />
              </span>
              <span>
                <strong>{projectName(scan)}</strong>
                <small>
                  Run #{scan.number} ·{" "}
                  {scan.trigger === "fixed-version"
                    ? "Fixed version"
                    : scan.hosted ? "Source analysis" : scan.local
                      ? "Original snapshot"
                      : "Legacy scan"}
                </small>
              </span>
            </span>
            <span className="metadata history-date">
              {date(scan.startedAt)}
            </span>
            <span className="history-count">
              <strong>{scan.counts?.total ?? "—"}</strong> findings
              <small>{scan.counts?.verified ?? 0} verified fixes</small>
              <small>
                {scan.counts?.bySeverity?.critical ?? 0} critical ·{" "}
                {scan.counts?.bySeverity?.high ?? 0} high
              </small>
            </span>
            <Status value={scan.status} />
            <ChevronRight className="history-open" size={18} />
          </button>
        ))}
        {!data.scans.length && (
          <Empty
            icon={History}
            title="Your scans will appear here"
            action={
              <button
                className="button button-primary"
                onClick={() => data.go("/new")}
              >
                Start your first scan
              </button>
            }
          >
            Each run saves its findings, fixes, and activity so you can revisit
            it here.
          </Empty>
        )}
        <div className="table-footer">
          <span>{data.scans.length} saved scans</span>
          <span>{data.runtime?.mode === "hosted" ? "Private account storage" : "Stored on your machine"}</span>
        </div>
      </section>
    </>
  );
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
