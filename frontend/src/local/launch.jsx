import { useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  CircleCheck,
  FileCode2,
  FlaskConical,
  FolderOpen,
  GitFork,
  Globe2,
  LoaderCircle,
  Play,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
} from "lucide-react";
import { api, folderSelection, post } from "./api";
import { HOSTED } from "./environment.mjs";
import { Badge, PageHeading, PanelHeading, Readiness } from "./components";

export function Launch({ data, notify }) {
  const [kind, setKind] = useState("sample"),
    [repo, setRepo] = useState(""),
    [folder, setFolder] = useState(null),
    [project, setProject] = useState(null),
    [directory, setDirectory] = useState("");
  const [busy, setBusy] = useState(false),
    [starting, setStarting] = useState(false),
    [error, setError] = useState("");
  const [liveUrl, setLiveUrl] = useState(""),
    [scope, setScope] = useState("full"),
    [prefix, setPrefix] = useState("/"),
    [pages, setPages] = useState(5),
    [patches, setPatches] = useState(3),
    [attempts, setAttempts] = useState(2),
    [allowAi, setAllowAi] = useState(false);
  const picker = useRef(null);
  const chooseKind = (value) => {
    setKind(value);
    setProject(null);
    setDirectory("");
    setError("");
  };
  const inspect = async () => {
    setError("");
    setBusy(true);
    try {
      let result;
      if (project?.id)
        result = await post("/projects/preflight", {
          projectId: project.id,
          directory,
        });
      else if (kind === "folder") {
        if (!folder) throw new Error("Choose a local project folder first.");
        const body = new FormData();
        body.set("name", folder.name);
        for (const { file, relative } of folder.files)
          body.append("files", file, relative);
        result = await api("/projects/import", { method: "POST", body });
        if (directory)
          result = await post("/projects/preflight", {
            projectId: result.id,
            directory,
          });
      } else
        result = await post("/projects/preflight", {
          source: {
            kind: kind === "github" ? "github" : "sample",
            repoUrl: repo,
          },
          directory,
        });
      setProject(result);
      return result;
    } catch (err) {
      setError(err.message);
      return null;
    } finally {
      setBusy(false);
    }
  };
  const launch = async (e) => {
    e.preventDefault();
    if (busy || starting) return;
    const inspected = project?.supported ? project : await inspect();
    if (!inspected?.supported) return;
    setStarting(true);
    setError("");
    try {
      const run = await post("/scans", {
        projectId: inspected.id,
        liveUrl,
        scope,
        pathPrefix: prefix || "/",
        maxPages: Number(pages),
        maxPatches: Number(patches),
        maxAttempts: Number(attempts),
        allowAi,
      });
      await data.openedScan(run);
    } catch (err) {
      setError(err.message);
      notify(err.message, true);
      await data.checkRuntime();
    } finally {
      setStarting(false);
    }
  };
  return (
    <>
      <PageHeading
        eyebrow="A FOCUSED INVESTIGATION"
        title="Give your code a second set of eyes."
      >
        Choose a small frontend. We’ll inspect its structure before running
        anything.
      </PageHeading>
      <div className="launch-layout">
        <form onSubmit={launch} className="launch-form">
          <section className="panel">
            <PanelHeading icon={FolderOpen} title="Choose your source">
              <Badge>READ-ONLY IMPORT</Badge>
            </PanelHeading>
            <div className="panel-body">
              <div className="source-choices">
                {[
                  [
                    "sample",
                    "Bundled sample",
                    "A storefront with known defects",
                    FlaskConical,
                  ],
                  [
                    "folder",
                    "Local folder",
                    "Import a copy of your frontend",
                    FolderOpen,
                  ],
                  [
                    "github",
                    "Public GitHub",
                    "Clone a public repository",
                    GitFork,
                  ],
                ].map(([value, title, hint, Icon]) => (
                  <button
                    type="button"
                    key={value}
                    className={`source-choice ${kind === value ? "source-selected" : ""}`}
                    onClick={() => chooseKind(value)}
                    aria-pressed={kind === value}
                  >
                    <span>
                      <Icon size={23} />
                      {kind === value && <Check size={15} />}
                    </span>
                    <strong>{title}</strong>
                    <small>{hint}</small>
                  </button>
                ))}
              </div>
              {kind === "github" && (
                <label className="field">
                  Public repository
                  <input
                    required
                    value={repo}
                    onChange={(e) => {
                      setRepo(e.target.value);
                      setProject(null);
                    }}
                    placeholder="https://github.com/your-team/small-vite-app"
                  />
                  <small>
                    Public repositories only. No token or GitHub sign-in
                    required.
                  </small>
                </label>
              )}
              {kind === "folder" && (
                <div className="folder-import">
                  <FolderOpen size={29} strokeWidth={1.5} />
                  <div>
                    <strong>
                      {folder ? folder.name : "Bring your frontend folder"}
                    </strong>
                    <p>
                      {folder
                        ? `${folder.files.length} source files · ${(folder.bytes / 1024 / 1024).toFixed(1)} MiB · ${folder.ignored} ignored files`
                        : "Dependencies, build output, Git metadata, and secret files are excluded."}
                    </p>
                  </div>
                  <input
                    ref={picker}
                    type="file"
                    webkitdirectory=""
                    multiple
                    hidden
                    onChange={(e) => {
                      try {
                        setFolder(folderSelection(e.target.files));
                        setProject(null);
                        setError("");
                      } catch (err) {
                        setError(err.message);
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={() => picker.current.click()}
                  >
                    Choose folder
                  </button>
                </div>
              )}
              {kind === "sample" && (
                <div className="source-note">
                  <FlaskConical size={20} />
                  <p>
                    {HOSTED ? "Analyze a small sample with missing assets, accessibility issues and a downloadable source suggestion. No browser is executed." : "The sample has real crashes, broken assets, and accessible-name problems. Results are generated live on your machine."}
                  </p>
                </div>
              )}
              <div className="field-with-action">
                <label className="field">
                  Project subdirectory <span>optional</span>
                  <input
                    aria-describedby="project-directory-help"
                    value={directory}
                    onChange={(e) => {
                      setDirectory(e.target.value);
                      if (project) setProject({ ...project, supported: false });
                    }}
                    placeholder="Repository root, or frontend"
                  />
                </label>
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={
                    busy ||
                    starting ||
                    (kind === "github" && !repo.trim()) ||
                    (kind === "folder" && !folder)
                  }
                  onClick={inspect}
                >
                  {busy ? (
                    <LoaderCircle size={16} className="spin" />
                  ) : (
                    <FileCode2 size={16} />
                  )}
                  {busy
                    ? "Inspecting source…"
                    : project
                      ? "Recheck project"
                      : "Inspect project"}
                </button>
                <small className="inspection-help" id="project-directory-help">
                  For larger repositories, select a self-contained frontend
                  package.
                </small>
              </div>
              {project && (
                <div
                  className={`preflight-result ${project.supported ? "preflight-good" : "preflight-unsupported"}`}
                >
                  <div>
                    {project.supported ? (
                      <CircleCheck size={21} />
                    ) : (
                      <TriangleAlert size={21} />
                    )}
                    <div>
                      <strong>
                        {project.supported
                          ? "This frontend is supported"
                          : "Choose a simpler frontend"}
                      </strong>
                      <p>
                        {project.supported
                          ? `${project.adapter === "vite" ? "React / Vite" : "Static JavaScript"} · ${project.fileCount} files · ${(project.bytes / 1024 / 1024).toFixed(1)} MiB`
                          : project.reason}
                      </p>
                    </div>
                  </div>
                  {project.supported && <small>{project.note}</small>}
                  {project.candidates?.length > 0 && (
                    <div className="candidate-folders">
                      <span>Try a detected folder:</span>
                      {project.candidates.map((candidate) => (
                        <button
                          type="button"
                          key={candidate}
                          onClick={() => {
                            setDirectory(candidate);
                            setProject({ ...project, supported: false });
                          }}
                        >
                          {candidate}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>
          <section className="panel">
            <PanelHeading icon={Globe2} title="Investigation settings" />
            <div className="panel-body">
              {HOSTED && <div className="info-strip"><ShieldCheck size={18} /><span>Vercel source analysis checks HTML and JavaScript without running uploaded code. Runtime errors, screenshots, builds, dependency audits and verified fixes require local Docker mode.</span></div>}
              {!HOSTED && <>
              <label className="field">
                Running website URL <span>optional</span>
                <input
                  type="url"
                  value={liveUrl}
                  onChange={(e) => setLiveUrl(e.target.value)}
                  placeholder="http://localhost:3000 or https://your-staging-site.com"
                />
                <small>
                  Leave empty to investigate the Docker preview. Source is
                  always required; live-site failures must also reproduce
                  locally before a fix can pass.
                </small>
              </label>
              <div className="field-grid">
                <label className="field">
                  Crawl scope
                  <select
                    value={scope}
                    onChange={(e) => setScope(e.target.value)}
                  >
                    <option value="full">Follow same-site links</option>
                    <option value="single">Single page</option>
                    <option value="prefix">Path prefix</option>
                  </select>
                </label>
                <label className="field">
                  Page budget
                  <select
                    value={pages}
                    onChange={(e) => setPages(Number(e.target.value))}
                  >
                    {[1, 3, 5, 10].map((n) => (
                      <option value={n} key={n}>
                        {n} {n === 1 ? "page" : "pages"}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {scope !== "full" && (
                <label className="field">
                  Starting path
                  <input
                    required
                    value={prefix}
                    onChange={(e) => setPrefix(e.target.value)}
                    placeholder="/products"
                    pattern="/[^\s]*"
                  />
                </label>
              )}
              </>}
              <details className="advanced-settings">
                <summary>
                  Fix budget and optional AI <ChevronDown size={15} />
                </summary>
                <div className="field-grid">
                  <label className="field">
                    Generated patch limit
                    <select
                      value={patches}
                      onChange={(e) => setPatches(Number(e.target.value))}
                    >
                      {[0, 1, 3, 5].map((n) => (
                        <option value={n} key={n}>
                          {n === 0
                            ? "Detect and locate only"
                            : HOSTED ? `${n} patch suggestions` : `${n} independent patches`}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    {HOSTED ? "AI suggestion attempts" : "Maximum attempts"}
                    <select
                      disabled={HOSTED && !allowAi}
                      value={attempts}
                      onChange={(e) => setAttempts(Number(e.target.value))}
                    >
                      {[1, 2, 3].map((n) => (
                        <option value={n} key={n}>
                          {`${n} ${n === 1 ? "attempt" : "attempts"} per finding`}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <label className="checkbox-field">
                  <input
                    type="checkbox"
                    checked={allowAi}
                    disabled={!data.runtime?.ai.configured}
                    onChange={(e) => setAllowAi(e.target.checked)}
                  />
                  <span>
                    <strong>Enhance explanations and patches with AI</strong>
                    <small>
                      {data.runtime?.ai.configured
                        ? `Send relevant source snippets to ${data.runtime.ai.providers.join(" / ")}. ${HOSTED ? "Up to 3 findings per scan; suggestions are not runtime-verified." : "AI assistance is optional."}`
                        : "Optional provider not configured. Detection and supported rule fixes work without one."}
                    </small>
                  </span>
                  <Sparkles size={18} />
                </label>
              </details>
              {error && (
                <div className="feedback feedback-error" role="alert">
                  <TriangleAlert size={17} />
                  <span>{error}</span>
                </div>
              )}
              {data.active && (
                <p className="form-note">
                  A scan is active. Open its Overview to follow progress or
                  cancel it.
                </p>
              )}
              {!data.runtime?.ready && <p className="form-note" role="status">{data.checking ? "Checking requirements…" : "Resolve the readiness checks on this page before launching."}</p>}
              {kind === "folder" && folder && !project && <p className="form-note">Your folder is selected. Launch will inspect it automatically before analysis starts.</p>}
              <button
                className="button button-primary full-width launch-button"
                disabled={
                  !data.runtime?.ready ||
                  (kind === "folder" && !folder) ||
                  (kind === "github" && !repo.trim()) ||
                  Boolean(data.active) ||
                  busy ||
                  starting
                }
              >
                {starting ? (
                  <LoaderCircle size={18} className="spin" />
                ) : (
                  <Play size={17} />
                )}
                {starting
                  ? "Starting investigation…"
                  : HOSTED ? "Analyze source" : project?.supported ? "Launch local investigation" : "Inspect and launch investigation"}
              </button>
              <p className="fine-print">
                <ShieldCheck size={13} />
                {HOSTED ? "Source text is analyzed without execution. Reports are private to your account." : "Imported source stays untouched. Repository builds and previews run inside Docker."}
              </p>
            </div>
          </section>
        </form>
        <aside className="launch-aside">
          <Readiness
            runtime={data.runtime}
            checking={data.checking}
            onCheck={data.checkRuntime}
          />
          <section className="panel limits-card">
            <span className="eyebrow">PURPOSEFULLY FOCUSED</span>
            <h3>
              Small projects.
              <br />
              Clearer answers.
            </h3>
            <ul>
              <li>Static HTML / JavaScript or standalone React / Vite</li>
              <li>{HOSTED ? "Up to 500 files and 2 MiB of text source" : "At most 2,000 files and 50 MiB"}</li>
              <li>{HOSTED ? "Up to 150 findings and 5 patch suggestions" : "Up to 10 pages and 5 independent patches"}</li>
              <li>No login flows, payment actions, or backend startup</li>
              <li>{HOSTED ? "No Docker, external runner, GitHub token or AI key required" : "Maximum 10 minutes per investigation"}</li>
            </ul>
          </section>
        </aside>
      </div>
    </>
  );
}
