import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  Box,
  Braces,
  Bug,
  Check,
  ChevronRight,
  CircleCheck,
  CircleDot,
  Clock3,
  Code2,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  FileCode2,
  Fingerprint,
  FlaskConical,
  GitBranch,
  GitFork as Github,
  Globe2,
  History,
  Layers3,
  LayoutDashboard,
  LoaderCircle,
  LockKeyhole,
  LogOut,
  Menu,
  Orbit,
  Play,
  Plus,
  Radar,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Terminal,
  TriangleAlert,
  X,
  Zap,
} from "lucide-react";
import { demoReport, demoRuns } from "./demo";

const NAV = [
  ["overview", "Overview", LayoutDashboard],
  ["findings", "Scan explorer", Radar],
  ["patches", "Patch lab", Braces],
  ["history", "Run history", History],
];
const STAGES = [
  ["explorer", "Explore", Radar, "Browser checks"],
  ["localizer", "Localize", Fingerprint, "Source tracing"],
  ["patcher", "Patch", Code2, "Targeted changes"],
  ["verifier", "Verify", ShieldCheck, "Evidence first"],
];
const TITLES = {
  overview: "Mission control",
  findings: "Scan explorer",
  patches: "Patch lab",
  history: "Run history",
  deployment: "Deployment",
};
const date = (value) =>
  value
    ? new Date(value).toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";
const projectName = (value) =>
  value === "sample" ? "Acme storefront" : value || "No project selected";
const duration = (ms) =>
  !ms
    ? "—"
    : ms < 60000
      ? `${Math.round(ms / 1000)}s`
      : `${Math.floor(ms / 60000)}m ${Math.round(ms / 1000) % 60}s`;
const isActive = (run) => run && run.status !== "completed";
async function api(route, body) {
  const response = await fetch(`/api/${route}`, {
    ...(body !== undefined
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  const data = await response.json().catch(() => ({
    error:
      "The API is unavailable. Use npm run dev locally or deploy the repository root to Vercel.",
  }));
  if (!response.ok)
    throw Object.assign(new Error(data.error || "Request failed"), {
      status: response.status,
    });
  return data;
}
function saveFile(name, content, type = "application/json") {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function Logo({ small = false }) {
  return (
    <div className={`brand ${small ? "brand-small" : ""}`}>
      <span className="brand-mark">
        <Layers3 size={23} strokeWidth={1.8} />
      </span>
      {!small && (
        <>
          <span>
            causix<span className="brand-ai">AI</span>
          </span>
          <span className="brand-version">2.0</span>
        </>
      )}
    </div>
  );
}
function Badge({ children, tone = "muted" }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}
function Status({ value }) {
  return (
    <Badge
      tone={
        ["verified", "success", "completed"].includes(value)
          ? "green"
          : ["failed", "failure", "critical"].includes(value)
            ? "red"
            : ["queued", "in_progress", "running", "needs-review"].includes(
                  value,
                )
              ? "violet"
              : "muted"
      }
    >
      {value?.replaceAll("_", " ").replaceAll("-", " ") || "pending"}
    </Badge>
  );
}
function Empty({ icon: Icon = Box, title, children, action }) {
  return (
    <div className="empty-state">
      <span className="empty-icon">
        <Icon size={30} />
      </span>
      <h3>{title}</h3>
      <p>{children}</p>
      {action}
    </div>
  );
}
function Modal({ title, subtitle, onClose, children, wide = false }) {
  const headingId = useId();
  const ref = useRef(null);
  useEffect(() => {
    const previous = document.activeElement;
    const dialog = ref.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
      previous?.focus();
    };
  }, []);
  return (
    <dialog
      aria-labelledby={headingId}
      ref={ref}
      className={`modal ${wide ? "modal-wide" : ""}`}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="modal-inner">
        <div className="modal-heading">
          <div>
            <span className="eyebrow">CAUSIX WORKSPACE</span>
            <h2 id={headingId}>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button
            className="icon-button"
            onClick={onClose}
            aria-label="Close dialog"
          >
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
function OrbitGraphic() {
  return (
    <div className="orbit-graphic" aria-hidden="true">
      <div className="orbit-grid" />
      <div className="orbit-halo" />
      <div className="orbit-ring ring-one" />
      <div className="orbit-ring ring-two" />
      <div className="orbit-ring ring-three" />
      <div className="orbital-track">
        <i />
        <i />
      </div>
      <div className="orbit-core">
        <Layers3 size={56} strokeWidth={1.15} />
      </div>
      <div className="orbit-label label-top">
        <span className="micro-dot" /> SOURCE MAPPED
      </div>
      <div className="orbit-label label-bottom">
        <ShieldCheck size={13} /> VERIFICATION ENGINE
      </div>
      <span className="orbit-cross cross-one">+</span>
      <span className="orbit-cross cross-two">+</span>
    </div>
  );
}
function Diff({ diff }) {
  return (
    <div
      className="diff-code"
      tabIndex={0}
      role="region"
      aria-label="Unified patch diff"
    >
      {(diff || "").split("\n").map((line, i) => (
        <div
          key={i}
          className={
            line.startsWith("+") && !line.startsWith("+++")
              ? "diff-add"
              : line.startsWith("-") && !line.startsWith("---")
                ? "diff-remove"
                : line.startsWith("@@")
                  ? "diff-range"
                  : ""
          }
        >
          <span className="line-number">{i + 1}</span>
          <code>{line || " "}</code>
        </div>
      ))}
    </div>
  );
}

export default function Workspace() {
  const [page, setPage] = useState(() => {
    const key = window.location.pathname.slice(1);
    return TITLES[key] ? key : "overview";
  });
  const [config, setConfig] = useState(null),
    [runs, setRuns] = useState([]),
    [selected, setSelected] = useState(null),
    [report, setReport] = useState(null);
  const [demo, setDemo] = useState(true),
    [loading, setLoading] = useState(false),
    [notice, setNotice] = useState(""),
    [error, setError] = useState("");
  const [modal, setModal] = useState(null),
    [detail, setDetail] = useState(null),
    [mobile, setMobile] = useState(false),
    [pending, setPending] = useState(null);
  const [search, setSearch] = useState(""),
    [severity, setSeverity] = useState("all"),
    [patchIndex, setPatchIndex] = useState(0);
  const authenticated = config?.configured && config?.authenticated;
  const displayRuns = demo ? demoRuns : runs,
    displayReport = demo ? demoReport : report;
  const run = demo ? demoRuns[0] : runs.find((r) => r.id === selected),
    active = !demo && runs.find(isActive);
  const navigate = useCallback((key) => {
    setPage(key);
    window.history.pushState({}, "", key === "overview" ? "/" : `/${key}`);
    setMobile(false);
  }, []);
  useEffect(() => {
    const fn = () =>
      setPage(
        TITLES[window.location.pathname.slice(1)]
          ? window.location.pathname.slice(1)
          : "overview",
      );
    window.addEventListener("popstate", fn);
    return () => window.removeEventListener("popstate", fn);
  }, []);
  const loadRuns = useCallback(async () => {
    const data = await api("runs");
    setRuns(data.runs);
    setSelected((current) =>
      data.runs.some((run) => run.id === current)
        ? current
        : (data.runs[0]?.id ?? null),
    );
    return data.runs;
  }, []);
  const bootstrap = useCallback(async () => {
    try {
      const data = await api("config");
      setConfig(data);
      if (data.configured && data.authenticated) {
        setDemo(false);
        await loadRuns();
      }
    } catch (err) {
      setError(err.message);
    }
  }, [loadRuns]);
  useEffect(() => {
    bootstrap();
  }, [bootstrap]);
  useEffect(() => {
    if (!authenticated || demo) return;
    const timer = setInterval(
      () => loadRuns().catch((err) => setError(err.message)),
      active || pending ? 8000 : 30000,
    );
    return () => clearInterval(timer);
  }, [authenticated, demo, active?.id, pending, loadRuns]);
  useEffect(() => {
    if (!pending) return;
    const found = runs.find((r) => r.title.includes(pending));
    if (found) {
      setSelected(found.id);
      setPending(null);
      setNotice(
        "Scan queued. The report will appear when the workflow finishes.",
      );
    }
  }, [runs, pending]);
  useEffect(() => {
    if (demo || !selected || !authenticated) {
      setReport(null);
      return;
    }
    let alive = true;
    setReport(null);
    setLoading(true);
    api(`runs/${selected}/report`)
      .then((data) => {
        if (alive) {
          setReport(data.report || null);
          setError("");
        }
      })
      .catch((err) => {
        if (alive) setError(err.message);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [selected, demo, authenticated, run?.status, run?.conclusion]);
  useEffect(() => {
    setPatchIndex(0);
    setDetail(null);
  }, [selected, demo]);
  const refresh = async () => {
    setLoading(true);
    setError("");
    try {
      await bootstrap();
      if (authenticated && !demo && selected) {
        const data = await api(`runs/${selected}/report`);
        setReport(data.report || null);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };
  const startScan = async (input) => {
    if (demo) {
      setModal(null);
      navigate("overview");
      setNotice(
        "Illustrative sample report loaded. Configure Deployment and unlock the workspace to run a real scan.",
      );
      return;
    }
    const result = await api("runs", input);
    setPending(result.requestId);
    setNotice(result.message);
    setModal(null);
    navigate("history");
    if (result.runId) setSelected(result.runId);
    await loadRuns();
  };
  const chooseRun = (id) => {
    if (!demo) setSelected(id);
    setError("");
    navigate("overview");
  };
  const counts = displayReport?.counts || {
      total: 0,
      verified: 0,
      critical: 0,
      localized: 0,
    },
    bugs = displayReport?.bugs || [],
    patches = displayReport?.patches || [];
  const filtered = bugs.filter(
    (b) =>
      (severity === "all" || b.severity === severity) &&
      `${b.key} ${b.title} ${b.location?.file || ""}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const currentPatch = patches[patchIndex] || patches[0];
  return (
    <div className="workspace">
      {mobile && (
        <button
          className="sidebar-scrim"
          aria-label="Close menu"
          onClick={() => setMobile(false)}
        />
      )}
      <aside
        id="workspace-navigation"
        className={`sidebar ${mobile ? "sidebar-open" : ""}`}
      >
        <a
          className="brand-link"
          href="/"
          onClick={(e) => {
            e.preventDefault();
            navigate("overview");
          }}
          aria-label="Causix overview"
        >
          <Logo />
        </a>
        <div className="workspace-switch">
          <span className="workspace-avatar">
            <FlaskConical size={17} />
          </span>
          <div>
            <strong>Student workspace</strong>
            <span>Community edition</span>
          </div>
        </div>
        <span className="nav-label">WORKSPACE</span>
        <nav aria-label="Main navigation">
          {NAV.map(([key, title, Icon]) => (
            <button
              key={key}
              onClick={() => navigate(key)}
              className={`nav-item ${page === key ? "nav-active" : ""}`}
              aria-current={page === key ? "page" : undefined}
            >
              <Icon size={19} strokeWidth={1.6} />
              <span>{title}</span>
              {key === "findings" && bugs.length > 0 && (
                <span className="nav-count">{bugs.length}</span>
              )}
            </button>
          ))}
        </nav>
        <span className="nav-label system-label">SYSTEM</span>
        <button
          className={`nav-item ${page === "deployment" ? "nav-active" : ""}`}
          onClick={() => navigate("deployment")}
        >
          <Settings2 size={19} strokeWidth={1.6} />
          <span>Deployment</span>
          {!authenticated && <span className="setup-indicator" />}
        </button>
        <div className="sidebar-bottom">
          <div className="engine-card">
            <div className="engine-card-icon">
              <Cpu size={20} />
            </div>
            <strong>
              Small footprint.
              <br />
              Serious detective work.
            </strong>
            <p>
              Open-source tools.
              <br />
              No AI key required.
            </p>
            <button onClick={() => navigate("deployment")}>
              Explore the stack <ArrowUpRight size={14} />
            </button>
          </div>
          <div className="workspace-footer">
            <span className="user-avatar">ST</span>
            <div>
              <strong>Student team</strong>
              <span>{demo ? "Demo workspace" : "Cloud workspace"}</span>
            </div>
            {authenticated ? (
              <button
                className="icon-button"
                aria-label="Lock workspace"
                onClick={async () => {
                  try {
                    await api("logout", {});
                    setDemo(true);
                    setRuns([]);
                    setSelected(null);
                    await bootstrap();
                  } catch (err) {
                    setError(err.message);
                  }
                }}
              >
                <LogOut size={16} />
              </button>
            ) : (
              <LockKeyhole size={15} />
            )}
          </div>
        </div>
      </aside>
      <div className="main-shell" inert={mobile ? true : undefined}>
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="icon-button mobile-toggle"
              aria-label="Open menu"
              aria-controls="workspace-navigation"
              aria-expanded={mobile}
              onClick={() => setMobile(true)}
            >
              <Menu size={20} />
            </button>
            <span className="breadcrumb-home">
              <Orbit size={17} /> Workspace
            </span>
            <ChevronRight size={13} />
            <strong>{TITLES[page]}</strong>
          </div>
          <div className="topbar-actions">
            <span className="runtime-status">
              <span
                className={`micro-dot ${authenticated ? "green-dot" : ""}`}
              />
              {demo
                ? "Preview mode"
                : active
                  ? "Worker active"
                  : "Workspace unlocked"}
            </span>
            <span className="topbar-divider" />
            <button
              className="icon-button"
              aria-label="Refresh workspace"
              onClick={refresh}
            >
              <RefreshCw size={17} className={loading ? "spin" : ""} />
            </button>
            <button
              className="team-avatar"
              aria-label={
                authenticated ? "Workspace deployment" : "Unlock workspace"
              }
              onClick={() =>
                authenticated
                  ? navigate("deployment")
                  : config?.configured
                    ? setModal("login")
                    : navigate("deployment")
              }
            >
              ST
            </button>
          </div>
        </header>
        <main>
          <div className={`mode-banner ${demo ? "" : "live-banner"}`}>
            <div>
              <span className="banner-tag">{demo ? "DEMO" : "CLOUD"}</span>
              <span>
                {demo
                  ? "You’re exploring an illustrative sample. Ready to scan your own code?"
                  : "One Vercel app. Scans powered by GitHub Actions."}
              </span>
            </div>
            <button
              onClick={() =>
                demo
                  ? authenticated
                    ? setDemo(false)
                    : config?.configured
                      ? setModal("login")
                      : navigate("deployment")
                  : (setDemo(true), setError(""))
              }
            >
              {demo
                ? authenticated
                  ? "Open cloud workspace"
                  : config?.configured
                    ? "Unlock workspace"
                    : "Connect your workspace"
                : "Explore demo"}
              <ChevronRight size={14} />
            </button>
          </div>
          {error && (
            <div className="feedback feedback-error" role="alert">
              <TriangleAlert size={17} />
              <span>{error}</span>
              <button
                className="icon-button"
                onClick={() => setError("")}
                aria-label="Dismiss error"
              >
                <X size={15} />
              </button>
            </div>
          )}
          {notice && (
            <div className="feedback" role="status">
              <CircleCheck size={17} />
              <span>{notice}</span>
              <button
                className="icon-button"
                onClick={() => setNotice("")}
                aria-label="Dismiss message"
              >
                <X size={15} />
              </button>
            </div>
          )}
          {page === "overview" && (
            <>
              <section className="hero">
                <div className="hero-copy">
                  <div className="hero-kicker">
                    <span className="kicker-line" /> AUTOMATED WEB QUALITY{" "}
                    <Badge tone="violet">OPEN SOURCE</Badge>
                  </div>
                  <h1>
                    Find the fault.
                    <br />
                    <span>Ship the fix.</span>
                  </h1>
                  <p>
                    Your code has a story. Follow the evidence from
                    <br className="desktop-break" /> first error to a verified
                    patch.
                  </p>
                  <div className="hero-buttons">
                    <button
                      className="button button-primary"
                      onClick={() => setModal("scan")}
                    >
                      <Plus size={18} /> New scan
                    </button>
                    <button
                      className="button button-secondary"
                      onClick={() => navigate("findings")}
                    >
                      <Radar size={17} /> Explore findings
                    </button>
                  </div>
                  <div className="hero-footnote">
                    <ShieldCheck size={14} /> Rule-based detection{" "}
                    <span>·</span> Human-reviewed changes
                  </div>
                </div>
                <OrbitGraphic />
              </section>
              <div className="section-heading">
                <div>
                  <span className="eyebrow">WORKSPACE PULSE</span>
                  <h2>A clear view of your code.</h2>
                </div>
                <span className="subtle mono">
                  {demo
                    ? "SAMPLE REPORT"
                    : run
                      ? `RUN #${run.number}`
                      : "AWAITING FIRST SCAN"}
                </span>
              </div>
              <section
                className="metrics-grid"
                aria-label="Latest scan metrics"
              >
                {[
                  [
                    Bug,
                    "Issues detected",
                    counts.total,
                    `${counts.critical} critical finding${counts.critical === 1 ? "" : "s"}`,
                    "red",
                  ],
                  [
                    Fingerprint,
                    "Source locations",
                    counts.localized,
                    "Findings traced to code",
                    "violet",
                  ],
                  [
                    ShieldCheck,
                    "Verified patches",
                    counts.verified,
                    "Independently checked",
                    "green",
                  ],
                  [
                    Globe2,
                    "Pages explored",
                    displayReport?.pages?.length || 0,
                    "Read-only browser checks",
                    "blue",
                  ],
                ].map(([Icon, label, value, sub, tone]) => (
                  <article className={`metric-card metric-${tone}`} key={label}>
                    <div className="metric-top">
                      <span>{label}</span>
                      <Icon size={18} />
                    </div>
                    <strong>{String(value).padStart(2, "0")}</strong>
                    <div className="metric-foot">
                      <span className={`metric-dash ${tone}`} />
                      {sub}
                    </div>
                  </article>
                ))}
              </section>
              <section className="panel pipeline-panel">
                <div className="panel-heading">
                  <div>
                    <span className="section-icon">
                      <GitBranch size={18} />
                    </span>
                    <h3>The investigation pipeline</h3>
                  </div>
                  <Badge tone="violet">4 SPECIALIZED STAGES</Badge>
                </div>
                <div className="pipeline-grid">
                  {STAGES.map(([key, title, Icon, subtitle], i) => {
                    const state = displayReport?.stages?.find(
                      (s) => s.name === key,
                    );
                    return (
                      <div className={`pipeline-stage stage-${i}`} key={key}>
                        <span
                          className={`stage-node ${state?.status === "done" ? "stage-complete" : ""}`}
                        >
                          <Icon size={22} />
                          {state?.status === "done" && (
                            <i>
                              <Check size={9} />
                            </i>
                          )}
                        </span>
                        <div>
                          <h4>{title}</h4>
                          <p>{state?.detail || subtitle}</p>
                        </div>
                        {i !== 3 && (
                          <ChevronRight className="stage-connector" size={16} />
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
              <div className="dashboard-bottom">
                <section className="panel latest-panel">
                  <div className="panel-heading">
                    <div>
                      <span className="section-icon">
                        <Activity size={18} />
                      </span>
                      <h3>Latest investigation</h3>
                    </div>
                    <button
                      className="text-button"
                      onClick={() => navigate("history")}
                    >
                      All runs <ChevronRight size={14} />
                    </button>
                  </div>
                  {run ? (
                    <>
                      <div className="latest-project">
                        <div className="project-icon">
                          <Github size={23} />
                        </div>
                        <div>
                          <h3>{projectName(run.repository)}</h3>
                          <span className="mono subtle">
                            {demo
                              ? "bundled-sample / storefront"
                              : run.repository}
                          </span>
                        </div>
                        <Status
                          value={
                            displayReport?.status === "failed"
                              ? "failure"
                              : run.conclusion || run.status
                          }
                        />
                      </div>
                      <div className="latest-meta">
                        <span>
                          <Clock3 size={14} />{" "}
                          {demo ? "Illustrative run" : date(run.createdAt)}
                        </span>
                        <span>
                          <Layers3 size={14} />
                          {displayReport?.adapter === "vite"
                            ? "React / Vite"
                            : "Static JavaScript"}
                        </span>
                        <span>
                          <Zap size={14} />
                          {duration(displayReport?.durationMs)}
                        </span>
                      </div>
                      <div
                        className="severity-bar"
                        aria-label={`${bugs.length} findings by severity`}
                      >
                        {["critical", "high", "medium", "low"].map((s) => (
                          <div
                            key={s}
                            className={`severity-segment severity-${s}`}
                            style={{
                              flex:
                                bugs.filter((b) => b.severity === s).length ||
                                0,
                            }}
                          />
                        ))}
                      </div>
                      <div className="severity-legend">
                        {["critical", "high", "medium", "low"].map((s) => (
                          <span key={s}>
                            <i className={`severity-dot severity-${s}`} />
                            {s}
                            <strong>
                              {bugs.filter((b) => b.severity === s).length}
                            </strong>
                          </span>
                        ))}
                      </div>
                      <button
                        className="button button-secondary latest-button"
                        onClick={() => navigate("findings")}
                      >
                        View investigation <Search size={15} />
                      </button>
                    </>
                  ) : (
                    <Empty
                      title={
                        pending
                          ? "Waiting for GitHub"
                          : "Your first investigation starts here"
                      }
                      icon={Radar}
                      action={
                        <button
                          className="button button-primary"
                          onClick={() => setModal("scan")}
                        >
                          <Plus size={16} /> New scan
                        </button>
                      }
                    >
                      {pending
                        ? "Run history refreshes automatically."
                        : "Launch the bundled sample or an enabled repository."}
                    </Empty>
                  )}
                </section>
                <section className="panel activity-panel">
                  <div className="panel-heading">
                    <div>
                      <span className="section-icon">
                        <Terminal size={18} />
                      </span>
                      <h3>Agent signals</h3>
                    </div>
                    <span className="mono subtle">
                      {demo ? "SAMPLE" : "REPORT LOG"}
                    </span>
                  </div>
                  <div className="activity-stream">
                    {(displayReport?.events || []).slice(-4).map((event, i) => (
                      <div className="activity-row" key={i}>
                        <span
                          className={`activity-marker activity-${event.agent}`}
                        >
                          <span />
                        </span>
                        <div>
                          <span className="activity-agent">{event.agent}</span>
                          <p>{event.message}</p>
                        </div>
                        <Check size={13} className="subtle" />
                      </div>
                    ))}
                    {!displayReport?.events?.length && (
                      <p className="subtle activity-empty">
                        Agent logs arrive with the completed report.{" "}
                        {active && "Open GitHub Actions for live worker logs."}
                      </p>
                    )}
                  </div>
                  <div className="activity-footer">
                    <span className="micro-dot green-dot" />
                    {demo
                      ? "Illustrative pipeline events"
                      : "Evidence saved in workflow artifacts"}
                  </div>
                </section>
              </div>
            </>
          )}
          {page === "findings" && (
            <>
              <PageHeading
                eyebrow="FOLLOW THE EVIDENCE"
                title="Every finding. In focus."
                description="Browser failures, accessibility gaps, and source-level findings in one place."
                action={
                  <button
                    className="button button-secondary"
                    disabled={!displayReport}
                    onClick={() =>
                      saveFile(
                        "causix-report.json",
                        JSON.stringify(displayReport, null, 2),
                      )
                    }
                  >
                    <Download size={16} /> Export report
                  </button>
                }
              />
              <div className="filter-row">
                <div className="filter-tabs">
                  {["all", "critical", "high", "medium", "low"].map((s) => (
                    <button
                      key={s}
                      className={severity === s ? "filter-active" : ""}
                      onClick={() => setSeverity(s)}
                    >
                      {s === "all" ? "All findings" : s}
                      <span>
                        {s === "all"
                          ? bugs.length
                          : bugs.filter((b) => b.severity === s).length}
                      </span>
                    </button>
                  ))}
                </div>
                <label className="search-input">
                  <Search size={16} />
                  <input
                    placeholder="Search findings…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    aria-label="Search findings"
                  />
                </label>
              </div>
              <section className="panel table-panel">
                <div className="findings-header">
                  <span>FINDING / SOURCE</span>
                  <span>SEVERITY</span>
                  <span>STATUS</span>
                  <span />
                </div>
                {filtered.map((bug) => (
                  <button
                    className="finding-row"
                    key={bug.id}
                    onClick={() => setDetail(bug)}
                  >
                    <div className="finding-main">
                      <span className={`finding-icon finding-${bug.severity}`}>
                        <Bug size={18} />
                      </span>
                      <div>
                        <div className="finding-title">
                          <span className="mono">{bug.key}</span>
                          <strong>{bug.title}</strong>
                        </div>
                        <p>
                          <FileCode2 size={12} />
                          {bug.location
                            ? `${bug.location.file}${bug.location.line ? `:${bug.location.line}` : ""}`
                            : "Source location not identified"}
                          <span>·</span>
                          {bug.source}
                        </p>
                      </div>
                    </div>
                    <Badge
                      tone={
                        bug.severity === "critical" || bug.severity === "high"
                          ? "red"
                          : bug.severity === "medium"
                            ? "amber"
                            : "blue"
                      }
                    >
                      {bug.severity}
                    </Badge>
                    <Status value={bug.status} />
                    <ChevronRight size={16} className="subtle" />
                  </button>
                ))}
                {!filtered.length && (
                  <Empty
                    icon={Search}
                    title={loading ? "Loading evidence" : "No findings to show"}
                  >
                    {bugs.length
                      ? "Try another search or severity filter."
                      : active
                        ? "Results appear when the scan completes."
                        : "Run a scan or explore the demo workspace."}
                  </Empty>
                )}
                <div className="table-footer">
                  <span>
                    {filtered.length} of {bugs.length} findings
                  </span>
                  <span>Page-load checks · ESLint · axe-core</span>
                </div>
              </section>
            </>
          )}
          {page === "patches" && (
            <>
              <PageHeading
                eyebrow="SMALL CHANGES. REAL EVIDENCE."
                title="From fault to fix."
                description="Inspect every change and its verification result before applying it."
                action={
                  <Badge tone="green">
                    <ShieldCheck size={13} />
                    {patches.filter((p) => p.status === "verified").length}{" "}
                    VERIFIED
                  </Badge>
                }
              />
              {patches.length ? (
                <div className="patch-layout">
                  <div className="patch-list">
                    {patches.map((patch, i) => (
                      <button
                        className={`patch-card ${i === patchIndex ? "patch-selected" : ""}`}
                        key={patch.bugId}
                        onClick={() => setPatchIndex(i)}
                      >
                        <div>
                          <span className="mono subtle">{patch.bugKey}</span>
                          <Status value={patch.status} />
                        </div>
                        <h3>{patch.title}</h3>
                        <p>
                          <FileCode2 size={14} />
                          {patch.file}
                        </p>
                        <span className="patch-method">
                          <Sparkles size={12} /> Deterministic rule
                        </span>
                      </button>
                    ))}
                  </div>
                  <section className="panel patch-detail">
                    <div className="panel-heading">
                      <div>
                        <FileCode2 size={17} />
                        <h3>{currentPatch.file}</h3>
                      </div>
                      <button
                        className="text-button"
                        onClick={() =>
                          saveFile(
                            `${currentPatch.bugKey}.patch`,
                            currentPatch.diff,
                            "text/x-diff",
                          )
                        }
                      >
                        <Download size={15} /> Download
                      </button>
                    </div>
                    <Diff diff={currentPatch.diff} />
                    <div className="patch-explanation">
                      <h4>
                        <Braces size={16} /> What changed
                      </h4>
                      <p>{currentPatch.explanation}</p>
                    </div>
                    <div
                      className={`verification-box ${currentPatch.status === "verified" ? "" : "verification-review"}`}
                    >
                      <ShieldCheck size={20} />
                      <div>
                        <h4>
                          {currentPatch.status === "verified"
                            ? "Verification passed"
                            : "Review required"}
                        </h4>
                        <p>{currentPatch.reason}</p>
                      </div>
                    </div>
                    <p className="patch-disclaimer">
                      Patches are checked independently against the original
                      project. Review behavior and combined changes before
                      merging.
                    </p>
                  </section>
                </div>
              ) : (
                <section className="panel">
                  <Empty icon={Braces} title="Your patch lab is ready">
                    Supported fixes and their verification evidence appear here
                    after a scan.
                  </Empty>
                </section>
              )}
            </>
          )}
          {page === "history" && (
            <>
              <PageHeading
                eyebrow="EVERY RUN LEAVES A TRACE"
                title="The investigation log."
                description="Scan history comes directly from your GitHub Actions workflow."
                action={
                  <button
                    className="button button-primary"
                    disabled={Boolean(active || pending)}
                    onClick={() => setModal("scan")}
                  >
                    <Plus size={17} />
                    New scan
                  </button>
                }
              />
              {pending && (
                <div className="feedback">
                  <LoaderCircle size={17} className="spin" />
                  <span>
                    Waiting for GitHub to register request{" "}
                    <code>{pending}</code>. Refreshing automatically.
                  </span>
                </div>
              )}
              <section className="panel table-panel">
                <div className="runs-header">
                  <span>PROJECT</span>
                  <span>RUN</span>
                  <span>STARTED</span>
                  <span>STATUS</span>
                  <span />
                </div>
                {displayRuns.map((item) => (
                  <div className="run-row" key={item.id}>
                    <button
                      className="run-project"
                      onClick={() => chooseRun(item.id)}
                    >
                      <span className="project-icon">
                        <Github size={19} />
                      </span>
                      <div>
                        <strong>{projectName(item.repository)}</strong>
                        <span>
                          {demo
                            ? "Illustrative sample report"
                            : item.title?.split(" | ")[2] || "Workflow run"}
                        </span>
                      </div>
                    </button>
                    <span className="mono subtle">#{item.number}</span>
                    <span className="subtle">
                      {demo ? "Sample run" : date(item.createdAt)}
                    </span>
                    <Status value={item.conclusion || item.status} />
                    <div className="run-actions">
                      <button
                        className="icon-button"
                        aria-label={`View run ${item.number}`}
                        onClick={() => chooseRun(item.id)}
                      >
                        <ChevronRight size={18} />
                      </button>
                      {item.url && (
                        <a
                          className="icon-button"
                          href={item.url}
                          target="_blank"
                          rel="noreferrer"
                          aria-label="Open GitHub logs"
                        >
                          <ExternalLink size={15} />
                        </a>
                      )}
                      {!demo && isActive(item) && (
                        <button
                          className="icon-button"
                          aria-label="Cancel scan"
                          onClick={async () => {
                            try {
                              await api(`runs/${item.id}/cancel`, {});
                              setNotice("Cancellation requested.");
                              await loadRuns();
                            } catch (err) {
                              setError(err.message);
                            }
                          }}
                        >
                          <X size={15} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                {!displayRuns.length && (
                  <Empty icon={History} title="A fresh start">
                    Your investigations will appear here after you launch a
                    scan.
                  </Empty>
                )}
                <div className="table-footer">
                  <span>
                    {displayRuns.length}{" "}
                    {demo ? "illustrative run" : "recent runs"}
                  </span>
                  <span>Reports retained for 14 days</span>
                </div>
              </section>
              {run && isActive(run) && (
                <div className="worker-notice">
                  <LoaderCircle size={24} className="spin" />
                  <div>
                    <h3>Investigation in progress</h3>
                    <p>
                      Results refresh automatically. You can safely close this
                      page and return later.
                    </p>
                  </div>
                  {run.url && (
                    <a
                      className="button button-secondary"
                      href={run.url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Worker logs <ExternalLink size={14} />
                    </a>
                  )}
                </div>
              )}
            </>
          )}
          {page === "deployment" && (
            <Deployment
              config={config}
              onLogin={() => setModal("login")}
              onRefresh={refresh}
              onDemo={() => {
                setDemo(true);
                setError("");
                navigate("overview");
              }}
            />
          )}
          {displayReport?.error && page === "overview" && (
            <div className="feedback feedback-error">
              <TriangleAlert size={18} />
              <span>{displayReport.error}</span>
              {run?.url && (
                <a href={run.url} target="_blank" rel="noreferrer">
                  Open logs
                </a>
              )}
            </div>
          )}
          <footer className="page-footer">
            <span>
              <Logo small /> Built to investigate. Designed to verify.
            </span>
            <span>
              OPEN SOURCE <span className="footer-slash">/</span> COMMUNITY
              EDITION
            </span>
          </footer>
        </main>
      </div>
      {modal === "scan" && (
        <ScanModal
          onClose={() => setModal(null)}
          onSubmit={startScan}
          demo={demo}
          active={Boolean(active || pending)}
          config={config}
        />
      )}
      {modal === "login" && (
        <LoginModal
          onClose={() => setModal(null)}
          onSubmit={async (password) => {
            await api("session", { password });
            setModal(null);
            setError("");
            setSelected(null);
            await bootstrap();
            setNotice(
              "Workspace unlocked. You can now launch real cloud scans.",
            );
          }}
        />
      )}
      {detail && (
        <Modal
          title={detail.key}
          subtitle={detail.title}
          wide
          onClose={() => setDetail(null)}
        >
          <div className="detail-badges">
            <Badge tone="violet">{detail.type}</Badge>
            <Status value={detail.status} />
            <Badge tone={detail.severity === "critical" ? "red" : "amber"}>
              {detail.severity}
            </Badge>
          </div>
          <div className="detail-section">
            <span className="eyebrow">THE EVIDENCE</span>
            <p>{detail.description}</p>
          </div>
          <div className="source-location">
            <FileCode2 size={18} />
            <div>
              <strong>
                {detail.location?.file || "Location not identified"}
                {detail.location?.line ? `:${detail.location.line}` : ""}
              </strong>
              <span>
                {detail.location
                  ? `${detail.location.method} · ${detail.location.confidence} confidence`
                  : "Manual source investigation required"}
              </span>
            </div>
          </div>
          {detail.rootCause && (
            <div className="detail-section">
              <span className="eyebrow">LIKELY CAUSE</span>
              <p>{detail.rootCause}</p>
            </div>
          )}
          {detail.evidence?.startsWith("data:image/png;base64,") && (
            <img
              className="evidence-image"
              src={detail.evidence}
              alt="Page captured when the finding was detected"
            />
          )}
          {patches.find((p) => p.bugId === detail.id) ? (
            <button
              className="button button-primary"
              onClick={() => {
                setPatchIndex(patches.findIndex((p) => p.bugId === detail.id));
                setDetail(null);
                navigate("patches");
              }}
            >
              <Braces size={17} />
              Inspect patch
            </button>
          ) : (
            <div className="detail-note">
              <TriangleAlert size={17} />
              No automatic patch was generated. This finding needs manual
              review.
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}

function PageHeading({ eyebrow, title, description, action }) {
  return (
    <div className="page-heading">
      <div>
        <span className="eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {action}
    </div>
  );
}
function ScanModal({ onClose, onSubmit, demo, config, active }) {
  const [source, setSource] = useState("sample"),
    [repository, setRepository] = useState(config?.allowedRepos?.[0] || ""),
    [adapter, setAdapter] = useState("static"),
    [directory, setDirectory] = useState(""),
    [pages, setPages] = useState(5),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <Modal
      title="Start an investigation."
      subtitle="A focused scan. A clear chain of evidence."
      onClose={onClose}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            await onSubmit({
              repository: source === "sample" ? "sample" : repository,
              adapter,
              directory,
              maxPages: Number(pages),
            });
          } catch (err) {
            setError(err.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="source-options">
          <button
            type="button"
            className={source === "sample" ? "source-selected" : ""}
            onClick={() => setSource("sample")}
          >
            <FlaskConical size={23} />
            <strong>Bundled sample</strong>
            <span>A storefront with seeded bugs</span>
          </button>
          <button
            type="button"
            className={source === "github" ? "source-selected" : ""}
            onClick={() => setSource("github")}
          >
            <Github size={23} />
            <strong>Your repository</strong>
            <span>Enabled public GitHub project</span>
          </button>
        </div>
        {source === "github" && (
          <>
            <label className="form-field">
              Repository
              <select
                required
                value={repository}
                onChange={(e) => setRepository(e.target.value)}
              >
                <option value="">Choose an enabled repository</option>
                {config?.allowedRepos?.map((repo) => (
                  <option key={repo}>{repo}</option>
                ))}
              </select>
              <small>
                Enable repositories with CAUSIX_ALLOWED_REPOS in Vercel.
              </small>
            </label>
            <div className="form-columns">
              <label className="form-field">
                Project type
                <select
                  value={adapter}
                  onChange={(e) => setAdapter(e.target.value)}
                >
                  <option value="static">Static HTML / JavaScript</option>
                  <option value="vite">React / Vite</option>
                </select>
              </label>
              <label className="form-field">
                Project directory
                <input
                  value={directory}
                  onChange={(e) => setDirectory(e.target.value)}
                  placeholder="Repository root"
                  pattern="[a-zA-Z0-9_./-]*"
                />
              </label>
            </div>
          </>
        )}
        <label className="form-field">
          Page budget <span className="range-value">{pages} pages</span>
          <input
            type="range"
            min="1"
            max="10"
            value={pages}
            onChange={(e) => setPages(e.target.value)}
          />
          <div className="range-labels">
            <span>Focused · 1</span>
            <span>Broader · 10</span>
          </div>
        </label>
        <div className="scan-guarantees">
          <span>
            <ShieldCheck size={15} />
            Read-only browser checks
          </span>
          <span>
            <Cpu size={15} />
            No AI key required
          </span>
          <span>
            <Braces size={15} />
            Up to 5 independent patches
          </span>
        </div>
        {demo && (
          <div className="detail-note">
            <FlaskConical size={17} />
            Preview mode loads an illustrative report. Connect the workspace to
            run actual scans.
          </div>
        )}
        {active && (
          <div className="detail-note">
            A scan is already active. Wait or cancel it from Run history.
          </div>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button
          className="button button-primary full-width"
          disabled={
            busy || active || (!demo && source === "github" && !repository)
          }
        >
          {busy ? (
            <LoaderCircle size={17} className="spin" />
          ) : (
            <Play size={16} />
          )}
          {demo ? "Explore sample report" : "Launch cloud scan"}
        </button>
      </form>
    </Modal>
  );
}
function LoginModal({ onClose, onSubmit }) {
  const [password, setPassword] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <Modal
      title="Enter your workspace."
      subtitle="Use the shared password configured by your team."
      onClose={onClose}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await onSubmit(password);
          } catch (err) {
            setError(err.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="form-field">
          Workspace password
          <input
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoFocus
          />
        </label>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button className="button button-primary full-width" disabled={busy}>
          {busy ? (
            <LoaderCircle size={17} className="spin" />
          ) : (
            <LockKeyhole size={17} />
          )}
          Unlock workspace
        </button>
      </form>
    </Modal>
  );
}

function Deployment({ config, onLogin, onRefresh, onDemo }) {
  const [copied, setCopied] = useState(false);
  const env =
    "GITHUB_TOKEN=github_pat_...\nCAUSIX_GITHUB_REPO=your-account/Causix-AI\nCAUSIX_GITHUB_REF=main\nCAUSIX_ACCESS_PASSWORD=choose-a-long-password\nCAUSIX_ALLOWED_REPOS=your-account/demo-app";
  return (
    <>
      <PageHeading
        eyebrow="ONE PROJECT. ONE DEPLOYMENT."
        title="A lighter kind of cloud."
        description="Vercel serves your workspace. GitHub Actions does the heavy lifting."
        action={
          <Badge tone={config?.configured ? "green" : "amber"}>
            {config?.configured ? "CONFIGURED" : "SETUP REQUIRED"}
          </Badge>
        }
      />
      <section className="deployment-architecture">
        <div>
          <span className="architecture-icon">
            <TriangleAlert className="vercel-logo" size={26} />
          </span>
          <h3>Vercel</h3>
          <p>Dashboard + serverless API</p>
          <Badge tone="violet">ONE DEPLOYMENT</Badge>
        </div>
        <span className="architecture-link">
          <i />
          <span>dispatch / reports</span>
          <i />
        </span>
        <div>
          <span className="architecture-icon">
            <Github size={27} />
          </span>
          <h3>GitHub Actions</h3>
          <p>Browser + builds + verification</p>
          <Badge>BOUNDED JOBS</Badge>
        </div>
      </section>
      <div className="deployment-grid">
        <section className="panel setup-panel">
          <div className="panel-heading">
            <div>
              <Settings2 size={18} />
              <h3>Connect in a few steps</h3>
            </div>
          </div>
          <ol className="setup-steps">
            <li>
              <h4>Push this project to GitHub</h4>
              <p>
                Keep <code>causix-scan.yml</code> on the default branch and
                enable GitHub Actions. The bundled sample works immediately.
              </p>
            </li>
            <li>
              <h4>Import the repository into Vercel</h4>
              <p>
                Use the repository root, framework “Other”, and Node.js 22. The
                checked-in configuration builds the frontend and deploys the API
                together.
              </p>
            </li>
            <li>
              <h4>Add your environment variables</h4>
              <p>
                Create a fine-grained GitHub token scoped to this repository
                with <strong>Actions: read/write</strong> and{" "}
                <strong>Contents: read</strong>. Keep it in Vercel’s server-side
                environment.
              </p>
            </li>
            <li>
              <h4>Deploy, unlock, investigate</h4>
              <p>
                Redeploy after adding variables. Unlock with your workspace
                password and launch the sample scan. Reports expire after 14
                days.
              </p>
            </li>
          </ol>
          <div className="setup-actions">
            {config?.configured ? (
              <button
                className="button button-primary"
                onClick={config.authenticated ? onRefresh : onLogin}
              >
                {config.authenticated ? (
                  <RefreshCw size={16} />
                ) : (
                  <LockKeyhole size={16} />
                )}
                {config.authenticated
                  ? "Refresh connection"
                  : "Unlock workspace"}
              </button>
            ) : (
              <button className="button button-secondary" onClick={onRefresh}>
                <RefreshCw size={16} />
                Check configuration
              </button>
            )}
            <button className="text-button" onClick={onDemo}>
              Explore demo <ChevronRight size={14} />
            </button>
          </div>
        </section>
        <div className="deployment-side">
          <section className="panel env-panel">
            <div className="panel-heading">
              <div>
                <Terminal size={17} />
                <h3>Environment</h3>
              </div>
              <button
                className="icon-button"
                aria-label="Copy environment template"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(env);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2500);
                  } catch {
                    setCopied(false);
                  }
                }}
              >
                {copied ? <Check size={16} /> : <Copy size={16} />}
              </button>
            </div>
            <pre>{env}</pre>
            <div className="env-state">
              {config?.configured ? (
                <>
                  <CircleCheck size={15} /> Server variables are configured
                </>
              ) : (
                <>
                  <CircleDot size={15} />
                  Missing: {config?.missing?.join(", ") || "API connection"}
                </>
              )}
            </div>
          </section>
          <section className="panel limits-panel">
            <h3>
              <ShieldCheck size={18} /> Intentional limits
            </h3>
            <p>
              Static sites and Vite builds. Up to 10 public pages and 5
              rule-based patches per run. No login flows or arbitrary backend
              execution.
            </p>
            <p>
              Enable only repositories you trust: their Vite build scripts
              execute on your Actions runner. GitHub usage and storage
              allowances apply.
            </p>
          </section>
        </div>
      </div>
      <section className="panel stack-panel">
        <div className="panel-heading">
          <div>
            <Box size={18} />
            <h3>Built on open source</h3>
          </div>
          <a
            className="text-button"
            href="https://github.com/dequelabs/axe-core"
            target="_blank"
            rel="noreferrer"
          >
            About axe-core <ExternalLink size={14} />
          </a>
        </div>
        <div className="stack-grid">
          {[
            ["Playwright", "Real browser investigation", "Apache-2.0"],
            ["axe-core", "Accessibility checks", "MPL-2.0"],
            ["ESLint", "Source-level analysis", "MIT"],
            ["React + Vite", "Interactive workspace", "MIT"],
            ["Lucide", "Interface iconography", "ISC"],
            [
              "fflate + diff",
              "Reports and patch artifacts",
              "MIT / BSD-3-Clause",
            ],
          ].map(([name, description, license]) => (
            <div key={name}>
              <Box size={18} />
              <strong>{name}</strong>
              <span>{description}</span>
              <small>{license}</small>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
