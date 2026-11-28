import { HOSTED } from "./environment.mjs";
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { BrowserRouter, Link, Navigate, useLocation } from "react-router-dom";
import {
  Activity,
  Braces,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  Cpu,
  Fingerprint,
  FlaskConical,
  GitBranch,
  Globe2,
  History as HistoryIcon,
  LayoutDashboard,
  LoaderCircle,
  LogOut,
  Menu,
  Monitor as MonitorIcon,
  Moon,
  Plus,
  Radar,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Sun,
  TriangleAlert,
  X,
} from "lucide-react";
import { useWorkspace } from "./useWorkspace";
import { post } from "./api";
import {
  Badge,
  Brand,
  Empty,
  PanelHeading,
  Pipeline,
  Status,
  date,
  projectName,
} from "./components";
import { Launch } from "./launch";
import { Findings, Fixes, ScanHistory, Regression } from "./results";
import { Settings } from "./settings";
import { RUN_TABS, workspaceDestination } from "./navigation.mjs";
import { SessionGate } from "./auth/SessionGate";

const NAV = [
  ["/new", "New Scan", Plus],
  ["/history", "Scan History", HistoryIcon],
];
const TITLES = {
  "/new": "New Scan",
  "/history": "Scan History",
  "/settings": "Workspace settings",
};
function useTheme() {
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem("causix-theme") || "system";
    } catch {
      return "system";
    }
  });
  useLayoutEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      document.documentElement.dataset.theme =
        theme === "system" ? (media.matches ? "dark" : "light") : theme;
      document.documentElement.style.colorScheme =
        document.documentElement.dataset.theme;
    };
    apply();
    media.addEventListener("change", apply);
    try {
      localStorage.setItem("causix-theme", theme);
    } catch {
      /* Storage is optional. */
    }
    return () => media.removeEventListener("change", apply);
  }, [theme]);
  return [theme, setTheme];
}
const BirthdayWish = lazy(() => import("../personal/BirthdayWish"));
export default function App() {
  return <BrowserRouter><AppDestination /></BrowserRouter>;
}
function AppDestination() {
  const location = useLocation();
  if (location.pathname === "/saarah/birthday/wish")
    return <Suspense fallback={<div role="status" style={{ minHeight: "100vh", background: "#fff9ed", color: "#30413b", display: "grid", placeItems: "center" }}>One little moment…</div>}><BirthdayWish /></Suspense>;
  return <SessionGate>{(session) => <Workspace key={session.user.uid} session={session} />}</SessionGate>;
}
function ProfileMenu({ user, logout, loggingOut }) {
  const [open, setOpen] = useState(false);
  const container = useRef(null), trigger = useRef(null);
  const location = useLocation();
  useEffect(() => setOpen(false), [location.pathname, location.search]);
  useEffect(() => {
    if (!open) return;
    const dismiss = event => {
      if (!container.current?.contains(event.target)) setOpen(false);
    };
    const escape = event => {
      if (event.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  return (
    <div className="profile-menu" ref={container}>
      {open && (
        <div className="profile-options" id="profile-options">
          <div className="profile-account">
            <small>SIGNED IN AS</small>
            <strong>{user.name}</strong>
            <span title={user.email}>{user.email}</span>
          </div>
          <button type="button" className="profile-signout" disabled={loggingOut} onClick={logout}>
            {loggingOut ? <LoaderCircle size={16} className="spin" /> : <LogOut size={16} />}
            {loggingOut ? "Logging out…" : "Log out"}
          </button>
        </div>
      )}
      <button type="button" ref={trigger} className="sidebar-footer profile-trigger" aria-label="Profile options" aria-expanded={open} aria-controls="profile-options" onClick={() => setOpen(value => !value)}>
        <span className="team-avatar">{user.name.slice(0, 2).toUpperCase()}</span>
        <span className="profile-label">
          <strong title={user.name}>{user.name}</strong>
          <small>Private account · Personal history</small>
        </span>
        <ChevronDown size={16} className={open ? "profile-chevron-open" : ""} />
      </button>
    </div>
  );
}
function Workspace({ session }) {
  const data = useWorkspace(),
    location = useLocation();
  const query = new URLSearchParams(location.search);
  const runId = location.pathname === "/history" ? query.get("scan") : null;
  const runTab = RUN_TABS.includes(query.get("tab"))
    ? query.get("tab")
    : "overview";
  const page = TITLES[location.pathname] ? location.pathname : "/new";
  const [theme, setTheme] = useTheme(),
    [mobile, setMobile] = useState(false),
    [toast, setToast] = useState(null),
    [loggingOut, setLoggingOut] = useState(false);
  useEffect(() => setMobile(false), [location.pathname, location.search]);
  useEffect(() => {
    if (!mobile) return;
    const key = (e) => {
      if (e.key === "Escape") setMobile(false);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [mobile]);
  const notify = (message, error = false) => setToast({ message, error });
  const logout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await session.logout();
    } catch (err) {
      notify(err.message, true);
    } finally {
      setLoggingOut(false);
    }
  };
  const go = (path) => {
    data.go(path, null);
    setMobile(false);
  };
  if (!TITLES[location.pathname]) {
    const legacyRun = [
      "/monitor",
      "/overview",
      "/findings",
      "/explorer",
      "/fixes",
      "/patches",
    ].includes(location.pathname);
    if (legacyRun && data.loading && !data.selectedId)
      return (
        <div className="route-loading" role="status">
          Opening investigation…
        </div>
      );
    return (
      <Navigate
        replace
        to={workspaceDestination(
          location.pathname,
          query.get("scan") || (legacyRun ? data.selectedId : null),
          { patch: query.get("patch") },
        )}
      />
    );
  }
  return (
    <div className="workspace">
      {mobile && (
        <button
          className="sidebar-scrim"
          aria-label="Close navigation"
          onClick={() => setMobile(false)}
        />
      )}
      <aside
        id="workspace-navigation"
        className={`sidebar ${mobile ? "sidebar-open" : ""}`}
      >
        <a
          href="/"
          className="brand-link"
          onClick={(e) => {
            e.preventDefault();
            go("/");
          }}
          aria-label="Causix New Scan"
        >
          <Brand />
        </a>
        <div className="workspace-identity">
          <span>
            <FlaskConical size={20} />
          </span>
          <div>
            <strong>{HOSTED ? "Your private workspace" : "Your local workspace"}</strong>
            <small>Community edition</small>
          </div>
        </div>
        <span className="nav-label">INVESTIGATION</span>
        <nav aria-label="Main navigation">
          {NAV.map(([path, label, Icon]) => (
            <button
              key={path}
              className={`nav-item ${page === path ? "nav-active" : ""}`}
              aria-current={page === path ? "page" : undefined}
              onClick={() => go(path)}
            >
              <Icon size={19} strokeWidth={1.7} />
              <span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-note">
            <Cpu size={22} />
            <strong>
              Small footprint.
              <br />
              Serious detective work.
            </strong>
            <p>
              Open-source tools.
              <br />
              Your machine. Your code.
            </p>
          </div>
          <ProfileMenu user={session.user} logout={logout} loggingOut={loggingOut} />
        </div>
      </aside>
      <div className="main-shell" inert={mobile ? true : undefined}>
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="icon-button menu-button"
              aria-label="Open navigation"
              aria-controls="workspace-navigation"
              aria-expanded={mobile}
              onClick={() => setMobile(true)}
            >
              <Menu size={20} />
            </button>
            <span className="breadcrumb-workspace">
              <FlaskConical size={16} /> Workspace
            </span>
            <ChevronRight size={14} />
            <strong>{TITLES[page]}</strong>
          </div>
          <div className="topbar-actions">
            <button
              className={`icon-button ${page === "/settings" ? "utility-active" : ""}`}
              aria-label="Readiness and settings"
              onClick={() => go("/settings")}
            >
              <Settings2 size={18} />
            </button>
            <label className="theme-select">
              {theme === "dark" ? (
                <Moon size={16} />
              ) : theme === "light" ? (
                <Sun size={16} />
              ) : (
                <MonitorIcon size={16} />
              )}
              <select
                aria-label="Color theme"
                value={theme}
                onChange={(e) => setTheme(e.target.value)}
              >
                <option value="system">System</option>
                <option value="dark">Dark</option>
                <option value="light">Light</option>
              </select>
              <ChevronDown size={12} />
            </label>
            <button
              className="icon-button"
              onClick={data.refresh}
              aria-label="Refresh investigations"
            >
              <RefreshCw size={17} />
            </button>
          </div>
        </header>
        <main>
          <div className="local-strip">
            <span>
              <span className="live-dot" /> {HOSTED ? "HOSTED SOURCE ANALYSIS" : "LOCAL WORKSPACE"} <i />{" "}
              {HOSTED ? "Private account history" : data.connected ? "Live connection established" : "Connecting to local server…"}
            </span>
            <span className="local-strip-note">
              {HOSTED ? "No source execution. No AI key required." : "No cloud. No mandatory AI key."}
            </span>
          </div>
          {data.error && (
            <div className="feedback feedback-error" role="alert">
              <TriangleAlert size={18} />
              <span>{data.error}</span>
              <button
                className="icon-button"
                aria-label="Dismiss error"
                onClick={data.dismissError}
              >
                <X size={16} />
              </button>
            </div>
          )}
          {toast && (
            <div
              className={`feedback ${toast.error ? "feedback-error" : ""}`}
              role={toast.error ? "alert" : "status"}
            >
              {toast.error ? (
                <TriangleAlert size={18} />
              ) : (
                <CircleCheck size={18} />
              )}
              <span>{toast.message}</span>
              <button
                className="icon-button"
                aria-label="Dismiss message"
                onClick={() => setToast(null)}
              >
                <X size={16} />
              </button>
            </div>
          )}
          {page === "/new" && (
            <>
              {data.active && (
                <div className="active-run-banner">
                  <span>
                    <span className="live-dot" />
                    {projectName(data.active)} is being scanned
                  </span>
                  <button
                    className="text-button"
                    onClick={() => data.go("/monitor", data.active.id)}
                  >
                    View progress
                  </button>
                </div>
              )}
              <Launch data={data} notify={notify} />
            </>
          )}
          {page === "/history" &&
            (runId ? (
              <RunDetails
                key={runId}
                data={data}
                notify={notify}
                runId={runId}
                tab={runTab}
              />
            ) : (
              <ScanHistory data={data} notify={notify} />
            ))}
          {page === "/settings" && (
            <Settings
              data={data}
              theme={theme}
              setTheme={setTheme}
              notify={notify}
            />
          )}
          <footer className="page-footer">
            <span>
              <Brand compact /> Built to investigate. Designed to verify.
            </span>
            <span>
              OPEN SOURCE <i /> {HOSTED ? "HOSTED SOURCE EDITION" : "LOCAL EDITION"}
            </span>
          </footer>
        </main>
      </div>
    </div>
  );
}

function RunDetails({ data, notify, runId, tab }) {
  const [working, setWorking] = useState(false);
  const scan = data.scan?.id === runId ? data.scan : null;
  const rescan = async () => {
    setWorking(true);
    try {
      await data.openedScan(await post("/scans", scan.request));
    } catch (err) {
      notify(err.message, true);
    } finally {
      setWorking(false);
    }
  };
  if (!scan)
    return (
      <section className="panel">
        <Empty
          icon={HistoryIcon}
          title={data.loading ? "Opening scan…" : "Scan unavailable"}
          action={
            <button
              className="button button-secondary"
              onClick={() => data.go("/history", null)}
            >
              Back to Scan History
            </button>
          }
        >
          {data.loading
            ? "Loading the saved findings and verification evidence."
            : "Choose a saved run from Scan History."}
        </Empty>
      </section>
    );
  return (
    <>
      <button
        className="text-button run-back"
        onClick={() => data.go("/history", null)}
      >
        Back to Scan History
      </button>
      <div className="page-heading run-heading">
        <div>
          <span className="eyebrow">
            SCAN #{scan.number} ·{" "}
            {scan.trigger === "fixed-version"
              ? "FIXED VERSION"
              : "SOURCE SNAPSHOT"}
          </span>
          <h1>{projectName(scan)}</h1>
          <p>
            {date(scan.startedAt)} ·{" "}
            {scan.adapter === "vite" ? "React / Vite" : "Static frontend"}
            {scan.projectDirectory ? ` · ${scan.projectDirectory}` : ""}
          </p>
        </div>
        <div className="action-group">
          <Status value={scan.status} />
          {scan.local && scan.projectId && (
            <button
              className="button button-secondary"
              onClick={rescan}
              disabled={Boolean(data.active) || working}
            >
              <RefreshCw size={15} className={working ? "spin" : ""} />
              Run again
            </button>
          )}
        </div>
      </div>
      <nav className="run-tabs" aria-label="Scan sections">
        {[
          ["overview", "Overview", LayoutDashboard],
          ["findings", "Findings", Radar],
          ["fixes", "Fixes", Braces],
        ].map(([key, label, Icon]) => (
          <Link
            key={key}
            to={workspaceDestination("/history", runId, { tab: key })}
            aria-current={key === tab ? "page" : undefined}
          >
            <Icon size={17} />
            {label}
            {key !== "overview" && (
              <span>
                {key === "findings" ? data.bugs.length : data.patches.length}
              </span>
            )}
          </Link>
        ))}
      </nav>
      <div className="run-content" key={tab}>
        {tab === "overview" ? (
          <RunOverview data={data} notify={notify} />
        ) : tab === "findings" ? (
          <Findings data={data} notify={notify} />
        ) : (
          <Fixes data={data} notify={notify} />
        )}
      </div>
    </>
  );
}
function RunOverview({ data, notify }) {
  const { scan, bugs, patches } = data;
  return (
    <>
      <section className="metrics-grid" aria-label="Selected scan metrics">
        {[
          [
            Radar,
            "Findings",
            bugs.length,
            `${bugs.filter((b) => b.severity === "critical").length} critical · ${bugs.filter((b) => b.severity === "high").length} high`,
            "red",
          ],
          [
            Fingerprint,
            "Source locations",
            bugs.filter((b) => b.location).length,
            "Traced back to your code",
            "violet",
          ],
          [
            ShieldCheck,
            scan.hosted ? "Patch suggestions" : "Verified patches",
            scan.hosted ? patches.length : patches.filter((p) => p.status === "verified").length,
            scan.hosted ? "Review required · not runtime verified" : "Checked on separate branches",
            "green",
          ],
          [
            Globe2,
            scan.hosted ? "Source files checked" : "Pages explored",
            scan.hosted ? scan.filesAnalyzed?.length || 0 : scan.pagesVisited?.length || 0,
            scan.hosted ? "No browser was executed" : `${scan.request?.maxPages || "—"} page budget`,
            "blue",
          ],
        ].map(([Icon, label, number, hint, tone]) => (
          <article className={`metric metric-${tone}`} key={label}>
            <div>
              <span>{label}</span>
              <Icon size={19} />
            </div>
            <strong>{String(number).padStart(2, "0")}</strong>
            <small>{hint}</small>
          </article>
        ))}
      </section>
      {scan.hosted && scan.request?.allowAi && <div className="info-strip"><Cpu size={17} /><span>{scan.analysis?.ai?.status === "completed" ? `AI assistance: ${scan.analysis.ai.provider} enhanced ${scan.analysis.ai.explained} finding explanations. All suggestions remain unverified.` : scan.analysis?.ai?.message || "AI assistance was unavailable. Source-analysis findings are preserved."}</span></div>}
      <LiveMonitor data={data} notify={notify} />
      {scan.status === "completed" && <Regression data={data} />}
    </>
  );
}

function LiveMonitor({ data, notify }) {
  const [autoScroll, setAutoScroll] = useState(true);
  const { scan, events, go } = data;
  useEffect(() => {
    if (autoScroll && events.length) {
      const feed = document.getElementById("latest-agent-event")?.parentElement;
      if (feed) feed.scrollTop = feed.scrollHeight;
    }
  }, [events.length, autoScroll]);
  if (!scan)
    return (
      <Empty
        icon={Activity}
        title="Your agents are ready"
        action={
          <button className="button button-primary" onClick={() => go("/new")}>
            <Plus size={17} />
            New investigation
          </button>
        }
      >
        Start a scan to watch the orchestrator coordinate the team.
      </Empty>
    );
  const running = ["queued", "running"].includes(scan.status);
  return (
    <>
      <section className="panel pipeline-panel">
        <PanelHeading
          icon={GitBranch}
          title="Orchestrator → specialized agents"
        >
          {running ? (
            <button
              className="button button-danger"
              onClick={async () => {
                try {
                  await post(`/scans/${scan.id}/cancel`);
                  notify(
                    "Cancellation requested. Sandbox resources are being cleaned up.",
                  );
                } catch (err) {
                  notify(err.message, true);
                }
              }}
            >
              Cancel scan
            </button>
          ) : (
            <Badge tone="violet">SAVED RUN</Badge>
          )}
        </PanelHeading>
        <Pipeline stages={scan.stages} />
      </section>
      {scan.error && (
        <div className="feedback feedback-error">
          <TriangleAlert size={19} />
          <span>{scan.error}</span>
        </div>
      )}
      <details className="run-activity" open={running}>
        <summary>
          {running ? "Live agent activity" : "View saved agent activity"}
          <span>{events.length} events</span>
        </summary>
        <section className="terminal">
          <div className="terminal-top">
            <div>
              <span className="terminal-dots">
                <i />
                <i />
                <i />
              </span>
              <span>agent-stream / scan-{scan.number}</span>
            </div>
            <label>
              <input
                type="checkbox"
                checked={autoScroll}
                onChange={(e) => setAutoScroll(e.target.checked)}
              />
              Follow output
            </label>
          </div>
          <div
            className="terminal-events"
            role="log"
            aria-label="Agent activity"
            aria-live="off"
          >
            {events.length ? (
              events.map((event, i) => (
                <div
                  className={`terminal-event event-${event.level}`}
                  key={`${event.sequence}-${i}`}
                  id={
                    i === events.length - 1 ? "latest-agent-event" : undefined
                  }
                >
                  <time>{new Date(event.time).toLocaleTimeString()}</time>
                  <strong className={`agent-${event.agent}`}>
                    {event.agent}
                  </strong>
                  <span>{event.message}</span>
                </div>
              ))
            ) : (
              <div className="terminal-wait">
                <LoaderCircle size={17} className={running ? "spin" : ""} />
                {running
                  ? "Preparing the isolated workspace…"
                  : "No saved events for this legacy scan."}
              </div>
            )}
          </div>
          <div className="terminal-bottom">
            <span>
              <span className={`live-dot ${running ? "" : "dot-idle"}`} />
              {running
                ? "Live evidence from your local process"
                : HOSTED ? "Saved source-analysis activity" : "Saved activity · replayed from disk"}
            </span>
            <span>{events.length} events</span>
          </div>
        </section>
      </details>
      <div className="monitor-summary">
        <span>
          <strong>{data.bugs.length}</strong> findings
        </span>
        <span>
          <strong>{data.patches.length}</strong> proposed patches
        </span>
        <span>
          <strong>
            {data.patches.filter((p) => p.status === "verified").length}
          </strong>{" "}
          verified on branches
        </span>
        <button
          className="button button-secondary"
          onClick={() => go("/findings")}
        >
          Inspect findings <Radar size={16} />
        </button>
      </div>
      {!running && (
        <p className="fine-print">
          {scan.hosted ? "Your original project was not modified. These are source findings and unverified suggestions; no browser checks were performed." : "Your original project was not modified. Fix verification checks specific observable failures, not complete application behavior."}
        </p>
      )}
    </>
  );
}
