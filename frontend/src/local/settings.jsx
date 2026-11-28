import { HOSTED } from "./environment.mjs";
import { useEffect, useState } from "react";
import {
  Box,
  Check,
  Copy,
  Cpu,
  ExternalLink,
  GitFork,
  LoaderCircle,
  Monitor,
  Moon,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Sun,
  Terminal,
} from "lucide-react";
import { api, post } from "./api";
import { Badge, PageHeading, PanelHeading, Readiness } from "./components";

export function Settings({ data, theme, setTheme, notify }) {
  const [settings, setSettings] = useState(null),
    [github, setGithub] = useState(null),
    [saving, setSaving] = useState(false),
    [copied, setCopied] = useState(false);
  const [rpm, setRpm] = useState(60),
    [retries, setRetries] = useState(3),
    [code, setCode] = useState(""),
    [question, setQuestion] = useState(
      "Explain the likely bug and suggest a minimal fix.",
    ),
    [answer, setAnswer] = useState(""),
    [asking, setAsking] = useState(false);
  const loadGithub = async () => {
    try {
      setGithub(await api("/github/status"));
    } catch (err) {
      notify(err.message, true);
    }
  };
  useEffect(() => {
    if (HOSTED) return;
    api("/settings")
      .then((value) => {
        setSettings(value);
        setRpm(value.guardrails.maxRequestsPerMinute);
        setRetries(value.guardrails.maxRetries);
      })
      .catch((err) => notify(err.message, true));
    loadGithub();
  }, []);
  if (HOSTED) return <>
    <PageHeading eyebrow="YOUR PRIVATE WORKSPACE" title="Workspace settings">Hosted source analysis uses your account’s private SQLite-compatible storage.</PageHeading>
    <Readiness runtime={data.runtime} checking={data.checking} onCheck={data.checkRuntime} />
    <section className="panel"><PanelHeading icon={Monitor} title="Appearance" /><div className="panel-body"><div className="action-group">{["light", "dark", "system"].map(value => <button key={value} className={`button ${theme === value ? "button-primary" : "button-secondary"}`} aria-pressed={theme === value} onClick={() => setTheme(value)}>{value[0].toUpperCase() + value.slice(1)}</button>)}</div></div></section>
    <section className="panel"><PanelHeading icon={ShieldCheck} title="Hosted capabilities" /><div className="panel-body"><p>Analyze a sample, an uploaded frontend folder, or a public GitHub repository. View private history, source findings, suggested diffs and reports.</p><p>Browser crawling, screenshots, builds, dependency audits, Git branches and runtime verification require local Docker mode. Optional Gemini/Groq assistance is available here when configured. No uploaded code is executed here.</p></div></section>
    <HostedAiSettings runtime={data.runtime} notify={notify} />
  </>;
  return (
    <>
      <PageHeading
        eyebrow="YOUR WORKSPACE. YOUR RULES."
        title="Fine-tune the engine."
      >
        Everything needed for local scanning is on this machine. External
        services stay optional.
      </PageHeading>
      <Readiness
        runtime={data.runtime}
        checking={data.checking}
        onCheck={data.checkRuntime}
      />
      <div className="settings-grid">
        <section className="panel">
          <PanelHeading icon={Monitor} title="Appearance" />
          <div className="panel-body">
            <p className="settings-description">
              A quiet workspace or a luminous command center. Choose what feels
              right.
            </p>
            <div className="theme-options">
              {[
                ["light", "Light", Sun],
                ["dark", "Dark", Moon],
                ["system", "System", Monitor],
              ].map(([value, label, Icon]) => (
                <button
                  key={value}
                  aria-label={`Use ${value} theme`}
                  className={theme === value ? "theme-selected" : ""}
                  onClick={() => setTheme(value)}
                >
                  <span className={`theme-preview preview-${value}`}>
                    <i />
                    <i />
                    <i />
                  </span>
                  <span>
                    <Icon size={16} />
                    {label}
                    {theme === value && <Check size={15} />}
                  </span>
                </button>
              ))}
            </div>
            <p className="fine-print">
              Your selection is saved in this browser. System follows your
              operating system.
            </p>
          </div>
        </section>
        <section className="panel">
          <PanelHeading icon={ShieldCheck} title="Agent guardrails">
            <Badge tone="green">ALWAYS ENFORCED</Badge>
          </PanelHeading>
          <form
            className="panel-body"
            onSubmit={async (e) => {
              e.preventDefault();
              setSaving(true);
              try {
                await api("/settings", {
                  method: "PUT",
                  body: {
                    guardrails: {
                      respectRobots: true,
                      blockDestructive: true,
                      maxRequestsPerMinute: Number(rpm),
                      maxRetries: Number(retries),
                    },
                  },
                });
                await data.checkRuntime();
                notify("Guardrails saved locally.");
              } catch (err) {
                notify(err.message, true);
              } finally {
                setSaving(false);
              }
            }}
          >
            <div className="guardrail-locks">
              <span>
                <ShieldCheck size={15} />
                Non-read browser requests blocked
              </span>
              <span>
                <ShieldCheck size={15} />
                robots.txt respected
              </span>
              <span>
                <ShieldCheck size={15} />
                Source execution confined to Docker
              </span>
            </div>
            <div className="field-grid">
              <label className="field">
                Navigation/probe rate
                <select
                  value={rpm}
                  onChange={(e) => setRpm(Number(e.target.value))}
                >
                  {[15, 30, 60, 120].map((value) => (
                    <option value={value} key={value}>
                      {value} per minute
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Global retry ceiling
                <select
                  value={retries}
                  onChange={(e) => setRetries(Number(e.target.value))}
                >
                  {[1, 2, 3].map((value) => (
                    <option value={value} key={value}>
                      {value} {value === 1 ? "attempt" : "attempts"}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <button
              className="button button-secondary"
              disabled={!settings || saving}
            >
              {saving && <LoaderCircle size={15} className="spin" />}Save
              guardrails
            </button>
          </form>
        </section>
      </div>
      <section className="panel ai-panel">
        <PanelHeading icon={Sparkles} title="Optional AI assistant">
          <Badge tone={data.runtime?.ai.configured ? "green" : "neutral"}>
            {data.runtime?.ai.configured
              ? "PROVIDER CONFIGURED"
              : "NO KEY REQUIRED FOR SCANS"}
          </Badge>
        </PanelHeading>
        <div className="ai-layout">
          <div>
            <h3>
              Reason with a model.
              <br />
              Verify with evidence.
            </h3>
            <p>
              Detection, source tracing, and supported rule fixes work without
              AI. You can opt in per scan to improve explanations or try
              additional patches.
            </p>
            <p>
              Configure Gemini, Groq, or a local Ollama model in the root{" "}
              <code>.env</code> file, then restart the server. Keys are never
              returned to the browser.
            </p>
            <div className="config-example">
              <code>
                GEMINI_API_KEY=your-key
                <br /># or GROQ_API_KEY=your-key
                <br /># or OLLAMA_URL=http://localhost:11434
              </code>
              <button
                className="icon-button"
                aria-label="Copy optional AI configuration"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(
                      "GEMINI_API_KEY=your-key\n# Or GROQ_API_KEY=your-key\n# Or OLLAMA_URL=http://localhost:11434\n",
                    );
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  } catch {
                    notify("Copy the example into your root .env file.");
                  }
                }}
              >
                {copied ? <Check size={15} /> : <Copy size={15} />}
              </button>
            </div>
          </div>
          <form
            className="snippet-form"
            onSubmit={async (e) => {
              e.preventDefault();
              setAsking(true);
              setAnswer("");
              try {
                const result = await post("/chat", {
                  message: question,
                  snippet: code,
                });
                setAnswer(result.reply);
              } catch (err) {
                notify(err.message, true);
              } finally {
                setAsking(false);
              }
            }}
          >
            <label className="field">
              Ask about a snippet
              <input
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                maxLength={2000}
                required
              />
            </label>
            <label className="field">
              Code snippet
              <textarea
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Paste a small function or an error-producing snippet…"
                rows={6}
                maxLength={8000}
                required
              />
            </label>
            <button
              className="button button-secondary"
              disabled={!data.runtime?.ai.configured || asking}
            >
              {asking ? (
                <LoaderCircle size={16} className="spin" />
              ) : (
                <Play size={15} />
              )}
              Explain snippet
            </button>
            <small className="fine-print">
              A direct model request. This does not start a scan or modify
              source.
            </small>
            {answer && (
              <div className="snippet-answer" role="status">
                {answer}
              </div>
            )}
          </form>
        </div>
      </section>
      <section className="panel github-panel">
        <PanelHeading icon={GitFork} title="Optional GitHub connection">
          <Badge tone={github?.connected ? "green" : "neutral"}>
            {github?.connected
              ? `CONNECTED · ${github.login}`
              : "PUBLIC SCANS NEED NO CONNECTION"}
          </Badge>
        </PanelHeading>
        <div className="panel-body github-content">
          <div>
            <h3>Share a patch when you choose.</h3>
            <p>
              A GitHub connection is only needed to publish draft pull requests.
              Public repository scans work without one. Local folders and
              original branches are never pushed automatically.
            </p>
            <p>
              {github?.connected
                ? "Verified GitHub-source patches offer an explicit “Create draft PR” action in the run’s Fixes tab. Causix never merges or marks them ready automatically."
                : "For a repository you own, set GITHUB_TOKEN in the root .env with permission to push fix branches and create pull requests. Alternatively configure the existing OAuth integration."}
            </p>
          </div>
          <div className="action-group">
            <button className="button button-secondary" onClick={loadGithub}>
              <RefreshCw size={16} />
              Check connection
            </button>
            {github?.oauthAvailable && !github.connected && (
              <button
                className="button button-primary"
                onClick={async () => {
                  try {
                    const result = await api("/github/oauth/url");
                    window.location.assign(result.url);
                  } catch (err) {
                    notify(err.message, true);
                  }
                }}
              >
                Connect GitHub <ExternalLink size={14} />
              </button>
            )}
          </div>
        </div>
      </section>
      <section className="panel stack-panel">
        <PanelHeading icon={Box} title="Powered by open source">
          <span className="metadata">
            Specialized tools · structured handoffs
          </span>
        </PanelHeading>
        <div className="stack-grid">
          {[
            ["Playwright", "Real browser checks", "Apache-2.0"],
            ["axe-core", "Accessibility evidence", "MPL-2.0"],
            ["LangGraph + Zod", "Bounded agents and contracts", "MIT"],
            ["Docker", "Isolated builds and previews", "Sandbox runtime"],
            [
              "ESLint + source-map",
              "Static analysis and localization",
              "MIT / BSD-3-Clause",
            ],
            ["React + Vite", "Your local workspace", "MIT"],
          ].map(([name, desc, license]) => (
            <div key={name}>
              <Cpu size={19} />
              <h4>{name}</h4>
              <p>{desc}</p>
              <small>{license}</small>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

function HostedAiSettings({ runtime, notify }) {
  const [question, setQuestion] = useState('Explain the likely bug and suggest a minimal fix.');
  const [snippet, setSnippet] = useState('');
  const [consent, setConsent] = useState(false);
  const [answer, setAnswer] = useState(null);
  const [asking, setAsking] = useState(false);
  const configured = runtime?.ai?.configured;
  const providers = runtime?.ai?.providers?.join(' / ') || 'Gemini or Groq';
  return <section className="panel ai-panel hosted-ai-panel">
    <PanelHeading icon={Sparkles} title="Optional AI assistance"><Badge tone={configured ? 'green' : 'neutral'}>{configured ? providers : 'NOT CONFIGURED'}</Badge></PanelHeading>
    <div className="panel-body">
      <p>Get likely-cause explanations, source patch suggestions and help with code snippets. Enable AI explicitly for each scan. Up to three findings are sent per scan, and every AI patch requires review.</p>
      <p>Configure <code>GEMINI_API_KEY</code> or <code>GROQ_API_KEY</code> in Vercel Environment Variables, then redeploy. For local preview, add it to the root <code>.env</code> and restart. Set <code>GEMINI_MODEL</code> or <code>GROQ_MODEL</code> if needed. Keys stay on the server.</p>
      <form className="snippet-form" onSubmit={async event => {
        event.preventDefault();
        if (!configured || !consent || asking) return;
        setAsking(true); setAnswer(null);
        try { setAnswer(await post('/chat', { message: question, snippet, allowAi: true })); }
        catch (err) { notify(err.message, true); }
        finally { setAsking(false); }
      }}>
        <label className="field">Ask about a snippet<input value={question} onChange={event => setQuestion(event.target.value)} maxLength={2000} required /></label>
        <label className="field">Code snippet<textarea value={snippet} onChange={event => setSnippet(event.target.value)} maxLength={8000} rows={6} placeholder="Paste a small function to explain…" required /></label>
        <label className="checkbox-field"><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} disabled={!configured || asking} required /><span>Send this snippet and question to {providers}. Do not include secrets.</span></label>
        <button className="button button-secondary" disabled={!configured || !consent || asking}>{asking ? <LoaderCircle size={16} className="spin" /> : <Sparkles size={16} />}{asking ? 'Asking AI…' : 'Explain with AI'}</button>
        <small className="fine-print">This sends only your question and pasted snippet. It does not start a scan, execute code, or verify a fix.</small>
        {answer && <div className="snippet-answer" role="status"><small>AI ASSISTED · {answer.provider} · {answer.model}</small><p style={{ whiteSpace: 'pre-wrap' }}>{answer.reply}</p></div>}
      </form>
    </div>
  </section>;
}
