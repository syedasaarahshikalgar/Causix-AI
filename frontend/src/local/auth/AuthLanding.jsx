import { HOSTED } from "../environment.mjs";
import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUpRight,
  ArrowRight,
  Braces,
  Check,
  CheckCheck,
  ChevronRight,
  Code2,
  Eye,
  EyeOff,
  Fingerprint,
  FolderOpen,
  GitBranch,
  GitFork,
  Globe2,
  Layers3,
  LoaderCircle,
  LockKeyhole,
  Mail,
  Radar,
  ShieldCheck,
  Sparkles,
  Terminal,
  UserRound,
} from "lucide-react";
import { accountRequest } from "./client.mjs";

function Wordmark() {
  return (
    <a className="auth-brand" href="#top" aria-label="Causix home">
      <Layers3 size={28} strokeWidth={1.7} />
      <span>
        causix<span className="auth-brand-ai">AI</span>
      </span>
    </a>
  );
}
const signalStages = [
  { name: "Observe", icon: Radar, title: "Signal detected", detail: "booking.js:4", note: "Explorer · capture the failure" },
  { name: "Trace", icon: Fingerprint, title: "Source located", detail: "booking.total", note: "Localizer · follow the evidence" },
  { name: "Patch", icon: Braces, title: "Targeted change", detail: "booking?.total", note: "Patcher · propose a safe change" },
  { name: "Verify", icon: ShieldCheck, title: "Check the fix", detail: "baseline → patched", note: "Verifier · reproduce and compare" },
];
function SignalScene() {
  const [stage, setStage] = useState(0);
  const current = signalStages[stage];
  const Icon = current.icon;
  return (
    <div className="auth-signal-demo">
      <div className="auth-signal-scene" aria-hidden="true">
        <div className="auth-orbit orbit-one" />
        <div className="auth-orbit orbit-two" />
        <div className="auth-orbit orbit-three" />
        <div className="auth-core" key={stage}><Icon size={57} strokeWidth={1.2} /></div>
        <div className="auth-signal-chip signal-discovery" key={`signal-${stage}`}>
          <span><Icon size={15} />{current.title}</span>
          <code>{current.detail}</code>
        </div>
        <div className="auth-signal-chip signal-verification">
          <ShieldCheck size={16} /><span>Evidence. Then confidence.</span>
        </div>
        <span className="auth-spark spark-one">✦</span>
        <span className="auth-spark spark-two">+</span>
      </div>
      <div className="auth-signal-controls" role="group" aria-label="Explore the illustrative agent pipeline">
        {signalStages.map((item, index) => (
          <button key={item.name} type="button" aria-pressed={stage === index} onClick={() => setStage(index)}>
            <span>0{index + 1}</span>{item.name}
          </button>
        ))}
      </div>
      <p className="auth-signal-description" aria-live="polite">{current.note}<span>Interactive illustration</span></p>
    </div>
  );
}
function PasswordField({ name, label, value, onChange, error, signup }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="auth-field">
      <label htmlFor={`account-${name}`}>{label}</label>
      <div className={`auth-input ${error ? "auth-input-invalid" : ""}`}>
        <LockKeyhole size={17} />
        <input
          id={`account-${name}`}
          name={name}
          type={visible ? "text" : "password"}
          value={value}
          onChange={onChange}
          autoComplete={signup ? "new-password" : "current-password"}
          maxLength={128}
          aria-invalid={Boolean(error)}
          aria-describedby={
            error
              ? `error-${name}`
              : name === "password" && signup
                ? "password-hint"
                : undefined
          }
          required
        />
        <button
          type="button"
          aria-label={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`}
          aria-pressed={visible}
          onClick={() => setVisible(!visible)}
        >
          {visible ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
      </div>
      {error && (
        <small className="auth-field-error" id={`error-${name}`}>
          {error}
        </small>
      )}
    </div>
  );
}
function AccountForm({ mode, onMode, onAuthenticated }) {
  const signup = mode === "signup";
  const [form, setForm] = useState({
      name: "",
      email: "",
      password: "",
      confirmPassword: "",
    }),
    [errors, setErrors] = useState({}),
    [failure, setFailure] = useState(""),
    [busy, setBusy] = useState(false);
  const update = (event) => {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
    setErrors((current) => ({ ...current, [name]: null }));
    setFailure("");
  };
  const submit = async (event) => {
    event.preventDefault();
    const next = {};
    if (signup && form.name.trim().length < 2)
      next.name = "Enter your name (at least 2 characters).";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim()))
      next.email = "Enter a valid email address.";
    if (!form.password) next.password = "Enter your password.";
    else if (signup && form.password.length < 10)
      next.password = "Use at least 10 characters.";
    if (signup && form.password !== form.confirmPassword)
      next.confirmPassword = "Passwords do not match.";
    setErrors(next);
    setFailure("");
    if (Object.keys(next).length) {
      document.getElementById(`account-${Object.keys(next)[0]}`)?.focus();
      return;
    }
    setBusy(true);
    try {
      const result = await accountRequest(
        signup ? "signup" : "login",
        signup ? form : { email: form.email, password: form.password },
      );
      onAuthenticated(result.user);
    } catch (err) {
      setFailure(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="auth-form-heading">
        <span className="auth-form-icon">
          {signup ? <Sparkles size={22} /> : <Fingerprint size={25} />}
        </span>
        <span className="auth-mini-label">YOUR WORKSPACE AWAITS</span>
        <h2>
          {signup ? "Build your next breakthrough." : "Good to see you again."}
        </h2>
        <p>
          {signup
            ? "Create your local account. Follow the evidence."
            : "Log in. Pick up the investigation."}
        </p>
      </div>
      <div className="auth-mode" role="group" aria-label="Account access">
        <button
          type="button"
          aria-pressed={!signup}
          onClick={() => onMode("login")}
        >
          Log in
        </button>
        <button
          type="button"
          aria-pressed={signup}
          onClick={() => onMode("signup")}
        >
          Create account
        </button>
      </div>
      <form className="account-form" onSubmit={submit} noValidate>
        {signup && (
          <label className="auth-field" htmlFor="account-name">
            <span>Full name</span>
            <div
              className={`auth-input ${errors.name ? "auth-input-invalid" : ""}`}
            >
              <UserRound size={17} />
              <input
                id="account-name"
                name="name"
                placeholder="Your name"
                autoComplete="name"
                value={form.name}
                onChange={update}
                maxLength={80}
                aria-invalid={Boolean(errors.name)}
                aria-describedby={errors.name ? "error-name" : undefined}
                required
              />
            </div>
            {errors.name && (
              <small className="auth-field-error" id="error-name">
                {errors.name}
              </small>
            )}
          </label>
        )}
        <label className="auth-field" htmlFor="account-email">
          <span>Email address</span>
          <div
            className={`auth-input ${errors.email ? "auth-input-invalid" : ""}`}
          >
            <Mail size={17} />
            <input
              id="account-email"
              name="email"
              type="email"
              placeholder="you@example.com"
              autoComplete="username"
              value={form.email}
              onChange={update}
              maxLength={254}
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? "error-email" : undefined}
              required
            />
          </div>
          {errors.email && (
            <small className="auth-field-error" id="error-email">
              {errors.email}
            </small>
          )}
        </label>
        <PasswordField
          name="password"
          label="Password"
          value={form.password}
          onChange={update}
          error={errors.password}
          signup={signup}
        />
        {signup && (
          <>
            <p className="auth-password-hint" id="password-hint">
              <span
                className={form.password.length >= 10 ? "password-ready" : ""}
              >
                <Check size={12} />
              </span>
              At least 10 characters. Make it your own.
            </p>
            <div className="auth-password-progress" aria-hidden="true">
              <span style={{ width: `${Math.min(form.password.length / 10, 1) * 100}%` }} data-ready={form.password.length >= 10} />
            </div>
            <PasswordField
              name="confirmPassword"
              label="Confirm password"
              value={form.confirmPassword}
              onChange={update}
              error={errors.confirmPassword}
              signup
            />
          </>
        )}
        {failure && (
          <div className="auth-alert" role="alert">
            <ShieldCheck size={17} />
            <span>{failure}</span>
          </div>
        )}
        <button type="submit" className="auth-submit" disabled={busy}>
          {busy ? (
            <>
              <LoaderCircle size={17} className="spin" />
              {signup ? "Creating your account…" : "Opening your workspace…"}
            </>
          ) : (
            <>
              {signup ? "Create my account" : "Enter workspace"}
              <ArrowRight size={17} />
            </>
          )}
        </button>
        <p className="auth-form-switch">
          {signup ? "Already have an account?" : "New to the workspace?"}{" "}
          <button
            type="button"
            onClick={() => onMode(signup ? "login" : "signup")}
          >
            {signup ? "Log in" : "Create an account"}
          </button>
        </p>
      </form>
      <div className="auth-account-note">
        <ShieldCheck size={15} />
        <p>
          {HOSTED ? "Secure accounts. Private history." : "Local accounts. Secure sessions."}
          <br />
          <span>Your scans and history are private to your account.</span>
        </p>
      </div>
    </>
  );
}
const TOUR_STEPS = [
  {
    icon: FolderOpen,
    title: "Bring your code.",
    description:
      "Choose the sample, import a local frontend, or paste a public GitHub URL. Preflight checks the project before execution.",
    label: "Choose a source",
  },
  {
    icon: Radar,
    title: "Follow the evidence.",
    description:
      "Watch the agents investigate real pages. Inspect screenshots, errors, and source locations in one run.",
    label: "Inspect the findings",
  },
  {
    icon: GitBranch,
    title: "Review the fix.",
    description:
      "Read the diff and baseline verification. Test a fixed branch and compare the results without changing your original files.",
    label: "Verify the change",
  },
];
function ProductTour() {
  const [step, setStep] = useState(0);
  return (
    <section className="auth-tour auth-wrap" id="tour">
      <div className="auth-section-intro">
        <span className="auth-eyebrow">
          <span />
          EXPLORE THE WORKSPACE
        </span>
        <h2>
          A little less guesswork.
          <br />A much clearer <em>next step.</em>
        </h2>
        <p>
          Three steps from “something broke” to “here’s the evidence.”
          <br />
          Try the walkthrough below.
        </p>
      </div>
      <div className="auth-tour-grid">
        <div
          className="auth-tour-steps"
          role="group"
          aria-label="Product walkthrough steps"
        >
          {TOUR_STEPS.map(
            ({ icon: Icon, title, description, label }, index) => (
              <button
                key={title}
                className={step === index ? "tour-step-active" : ""}
                aria-pressed={step === index}
                onClick={() => setStep(index)}
              >
                <span className="tour-step-symbol">
                  <Icon size={22} />
                </span>
                <span>
                  <small>
                    0{index + 1} / {label}
                  </small>
                  <strong>{title}</strong>
                  <span>{description}</span>
                </span>
                <ChevronRight size={17} />
              </button>
            ),
          )}
        </div>
        <div className="auth-tour-window">
          <div className="tour-window-bar">
            <span className="tour-window-dots">
              <i />
              <i />
              <i />
            </span>
            <span>causix / orbit-pass</span>
            <span className="tour-illustration-label">ILLUSTRATIVE TOUR</span>
          </div>
          <div className="tour-window-body" key={step}>
            {step === 0 ? (
              <>
                <div className="tour-screen-heading">
                  <span className="tour-screen-icon">
                    <FolderOpen size={21} />
                  </span>
                  <div>
                    <small>NEW INVESTIGATION</small>
                    <h3>Start with your source.</h3>
                  </div>
                </div>
                <div className="tour-source-options">
                  <div>
                    <FolderOpen size={20} />
                    <strong>Local folder</strong>
                    <Check size={13} />
                  </div>
                  <div>
                    <GitFork size={20} />
                    <strong>Public GitHub</strong>
                  </div>
                  <div>
                    <Sparkles size={20} />
                    <strong>Sample app</strong>
                  </div>
                </div>
                <div className="tour-project">
                  <span className="tour-project-mark">
                    <Braces size={22} />
                  </span>
                  <div>
                    <strong>orbit-pass</strong>
                    <span>Static JavaScript · Source imported</span>
                  </div>
                  <span className="tour-status">
                    <Check size={12} />
                    Ready
                  </span>
                </div>
                <div className="tour-mini-settings">
                  <span>
                    Page budget<strong>5 pages</strong>
                  </span>
                  <span>
                    Automatic fixes<strong>3 patches</strong>
                  </span>
                  <span>
                    AI assistance<strong>Optional</strong>
                  </span>
                </div>
                <button className="tour-action" onClick={() => setStep(1)}>
                  Preview an investigation <ArrowRight size={15} />
                </button>
              </>
            ) : step === 1 ? (
              <>
                <div className="tour-screen-heading">
                  <span className="tour-screen-icon">
                    <Radar size={21} />
                  </span>
                  <div>
                    <small>EVIDENCE EXPLORER</small>
                    <h3>The signal, without the noise.</h3>
                  </div>
                </div>
                <div className="tour-agent-line">
                  <span>Explore</span>
                  <i />
                  <span>Localize</span>
                  <i />
                  <span>Patch</span>
                  <i />
                  <span>Verify</span>
                </div>
                {[
                  [
                    "Critical",
                    "Booking summary crashes",
                    "scripts/booking.js:4",
                  ],
                  ["Medium", "Campus-code field has no label", "booking.html"],
                  ["Low", "Poster needs alternative text", "index.html"],
                ].map(([severity, title, file]) => (
                  <div className="tour-finding" key={title}>
                    <span
                      className={`tour-severity severity-${severity.toLowerCase()}`}
                    >
                      {severity}
                    </span>
                    <div>
                      <strong>{title}</strong>
                      <code>{file}</code>
                    </div>
                    <ChevronRight size={15} />
                  </div>
                ))}
                <button className="tour-action" onClick={() => setStep(2)}>
                  Review the booking fix <ArrowRight size={15} />
                </button>
              </>
            ) : (
              <>
                <div className="tour-screen-heading">
                  <span className="tour-screen-icon">
                    <GitBranch size={21} />
                  </span>
                  <div>
                    <small>FIX REVIEW</small>
                    <h3>A small change. A tested result.</h3>
                  </div>
                </div>
                <div className="tour-code-header">
                  <Code2 size={14} />
                  scripts/booking.js<code>rule-based patch</code>
                </div>
                <pre className="tour-code">
                  <span> const booking = window.__ORBIT_BOOKING__;</span>
                  <del>-const total = booking.total;</del>
                  <ins>+const total = booking?.total;</ins>
                </pre>
                <div className="tour-verified">
                  <ShieldCheck size={27} />
                  <div>
                    <strong>Verified on a separate branch</strong>
                    <span>
                      The baseline reproduced the failure. The patched page
                      passed the same check.
                    </span>
                  </div>
                </div>
                <div className="tour-branch">
                  <GitBranch size={14} />
                  <code>causix/fix-booking</code>
                  <span>Original source unchanged</span>
                </div>
                <button className="tour-action" onClick={() => setStep(0)}>
                  Replay the walkthrough <ArrowRight size={15} />
                </button>
              </>
            )}
          </div>
          <div className="tour-window-footer">
            <span>
              <span className="auth-status-dot" />
              {HOSTED ? "Full local-mode product preview" : "Interactive product preview"}
            </span>
            <span>0{step + 1} / 03</span>
          </div>
        </div>
      </div>
    </section>
  );
}
export function AuthLanding({ mode, onMode, onAuthenticated }) {
  const root = useRef(null);
  const [effectsPaused, setEffectsPaused] = useState(false);
  useEffect(() => {
    const page = root.current;
    const preference = matchMedia("(prefers-reduced-motion: no-preference) and (pointer: fine)");
    let frame;
    let scrollTimer;
    let previousTime = 0;
    let position;
    let target;
    const paint = (time) => {
      const amount = 1 - Math.exp(-Math.min(time - previousTime || 16, 64) / 75);
      previousTime = time;
      position.x += (target.x - position.x) * amount;
      position.y += (target.y - position.y) * amount;
      page.style.setProperty("--glow-x", `${position.x}px`);
      page.style.setProperty("--glow-y", `${position.y}px`);
      page.style.setProperty("--pointer-x", `${(position.x / innerWidth - 0.5) * 12}px`);
      page.style.setProperty("--pointer-y", `${(position.y / innerHeight - 0.5) * 10}px`);
      if (Math.abs(target.x - position.x) + Math.abs(target.y - position.y) > 0.1) {
        frame = requestAnimationFrame(paint);
      } else {
        frame = undefined;
        previousTime = 0;
      }
    };
    const reset = () => {
      cancelAnimationFrame(frame);
      clearTimeout(scrollTimer);
      frame = undefined;
      previousTime = 0;
      position = undefined;
      target = undefined;
      delete page.dataset.pointerActive;
      delete page.dataset.scrolling;
      page.style.removeProperty("--pointer-x");
      page.style.removeProperty("--pointer-y");
    };
    const move = (event) => {
      if (!preference.matches || effectsPaused || event.pointerType === "touch") return;
      target = { x: event.clientX, y: event.clientY };
      position ||= { ...target };
      page.dataset.pointerActive = "true";
      if (frame === undefined) frame = requestAnimationFrame(paint);
    };
    const scroll = () => {
      if (!target || !preference.matches || effectsPaused) return;
      page.dataset.scrolling = "true";
      clearTimeout(scrollTimer);
      scrollTimer = setTimeout(() => delete page.dataset.scrolling, 180);
    };
    page.addEventListener("pointermove", move, { passive: true });
    page.addEventListener("pointerleave", reset);
    window.addEventListener("scroll", scroll, { passive: true });
    preference.addEventListener("change", reset);
    return () => {
      page.removeEventListener("pointermove", move);
      page.removeEventListener("pointerleave", reset);
      window.removeEventListener("scroll", scroll);
      preference.removeEventListener("change", reset);
      reset();
    };
  }, [effectsPaused]);
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) =>
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("auth-in-view");
            observer.unobserve(entry.target);
          }
        }),
      { threshold: 0.12 },
    );
    root.current
      ?.querySelectorAll("[data-reveal]")
      .forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, []);
  const toAccount = (nextMode) => {
    onMode(nextMode);
    document
      .getElementById("account-panel")
      ?.scrollIntoView({
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
        block: "center",
      });
  };
  return (
    <div className={`auth-page${effectsPaused ? " auth-effects-paused" : ""}`} id="top" ref={root}>
      <div className="auth-atmosphere" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
      <div className="auth-cursor-glow" aria-hidden="true" />
      <header className="auth-nav auth-wrap">
        <Wordmark />
        <nav aria-label="Introduction">
          <a href="#workflow">How it works</a>
          <a href="#tour">Take a tour</a>
          <a href="#benefits">Why Causix</a>
        </nav>
        <a href="#account-panel" className="auth-nav-access">
          <span className="auth-status-dot" />
          {HOSTED ? "Private workspace" : "Local workspace"}
          <ArrowUpRight size={14} />
        </a>
      </header>
      <main>
        <section className="auth-hero auth-wrap">
          <div className="auth-hero-copy">
            <span className="auth-eyebrow">
              <span />A CLEARER WAY TO DEBUG
            </span>
            <h1>
              Follow the signal.
              <br />
              <em>Find the fix.</em>
            </h1>
            <p className="auth-hero-description">
              {HOSTED ? "From source findings to a clearer next step." : "From a browser failure to the line behind it."}
              <br className="auth-desktop-break" /> One workspace. A clear chain
              of evidence.
            </p>
            <div className="auth-hero-tags">
              <span>
                <Radar size={14} />
                {HOSTED ? "Static source checks" : "Real browser checks"}
              </span>
              <span>
                <GitBranch size={14} />
                {HOSTED ? "Reviewable suggestions" : "Verified fixes"}
              </span>
              <span>
                <LockKeyhole size={13} />
                {HOSTED ? "Private account history" : "Local by design"}
              </span>
            </div>
            <SignalScene />
            <a className="auth-scroll-cue" href="#workflow">
              <span>
                <ArrowDown size={15} />
              </span>
              Scroll to see the investigation unfold
            </a>
            <button className="auth-motion-toggle" type="button" aria-pressed={effectsPaused} onClick={() => setEffectsPaused(!effectsPaused)}>
              {effectsPaused ? "Resume visual effects" : "Pause visual effects"}
            </button>
          </div>
          <section
            className="auth-panel"
            id="account-panel"
            aria-label="Account access"
          >
            <div className="auth-panel-glow" aria-hidden="true" />
            <div className="auth-panel-topline">
              <span>
                <span className="auth-status-dot" />
                YOUR PRIVATE COMMAND CENTER
              </span>
              <LockKeyhole size={13} />
            </div>
            <div className="auth-panel-content">
              <AccountForm
                key={mode}
                mode={mode}
                onMode={onMode}
                onAuthenticated={onAuthenticated}
              />
            </div>
          </section>
        </section>
        <div className="auth-toolbelt auth-wrap">
          <span>
            BUILT WITH THE TOOLS
            <br />
            <strong>developers already trust.</strong>
          </span>
          <div>
            <span>
              <Globe2 size={18} />
              Playwright
            </span>
            <span>
              <ShieldCheck size={18} />
              axe-core
            </span>
            <span>
              <Code2 size={18} />
              ESLint
            </span>
            <span>
              <GitBranch size={18} />
              LangGraph
            </span>
            <span>
              <Layers3 size={18} />
              SQLite accounts
            </span>
          </div>
        </div>
        <section className="auth-workflow auth-wrap" id="workflow">
          <div className="auth-section-intro" data-reveal>
            <span className="auth-eyebrow">
              <span />
              FOUR SPECIALISTS. ONE INVESTIGATION.
            </span>
            <h2>
              Every handoff brings you
              <br />
              <em>closer to the cause.</em>
            </h2>
            <p>
              Focused agents work together. You stay in control of the evidence
              and every proposed change.
            </p>
          </div>
          <div className="auth-agent-grid">
            {[
              [
                Radar,
                "Explorer",
                "Find the signal.",
                HOSTED ? "Inspects source for JavaScript issues, missing file references, and accessibility markup." : "Visits pages and captures runtime errors, broken assets, and accessibility findings.",
                "01",
              ],
              [
                Fingerprint,
                "Fault Localizer",
                "Connect it to code.",
                HOSTED ? "Points to source files and lines using deterministic analysis rules." : "Uses stack traces, source maps, and source search to identify likely locations.",
                "02",
              ],
              [
                Braces,
                "Patcher",
                "Make the small change.",
                HOSTED ? "Suggests targeted source diffs for review, without modifying your uploaded files." : "Proposes targeted fixes on independent branches in a managed copy of your source.",
                "03",
              ],
              [
                ShieldCheck,
                "Verifier",
                "Check what changed.",
                HOSTED ? "Runtime verification requires local Docker mode. Hosted suggestions remain unverified." : "Reproduces the baseline failure, then checks the patched version before calling it verified.",
                "04",
              ],
            ].map(([Icon, name, title, description, number]) => (
              <article key={name} className="auth-agent-card" data-reveal>
                <div>
                  <span className="auth-agent-symbol">
                    <Icon size={23} strokeWidth={1.6} />
                  </span>
                  <span className="auth-agent-number">{number}</span>
                </div>
                <small>{name}</small>
                <h3>{title}</h3>
                <p>{description}</p>
                <span className="auth-agent-rule" />
              </article>
            ))}
          </div>
        </section>
        <ProductTour />
        <section className="auth-benefits auth-wrap" id="benefits">
          <div className="auth-section-intro" data-reveal>
            <span className="auth-eyebrow">
              <span />
              SMALL FOOTPRINT. SERIOUS DETECTIVE WORK.
            </span>
            <h2>
              Built for the way
              <br />
              <em>you actually learn.</em>
            </h2>
            <p>
              A focused testing workspace for small frontends, student teams,
              and a convincing before-and-after demo.
            </p>
          </div>
          <div className="auth-benefit-grid">
            {[
              [
                Terminal,
                "Less setup. More discovery.",
                "Start one local server. Scan the bundled sample, a small static site, or a standalone React / Vite frontend.",
              ],
              [
                Eye,
                "Evidence you can explain.",
                "Screenshots, source locations, confidence, and diffs give every finding something concrete to stand on.",
              ],
              [
                CheckCheck,
                "A fix is a hypothesis. Test it.",
                "Review verification reasons, test a fixed branch, and compare completed runs in your saved history.",
              ],
            ].map(([Icon, title, text]) => (
              <article key={title} data-reveal>
                <span>
                  <Icon size={26} strokeWidth={1.5} />
                </span>
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
          <div className="auth-local-note" data-reveal>
            <LockKeyhole size={24} />
            <div>
              <h3>{HOSTED ? "Keep your investigations private." : "Keep the workspace close."}</h3>
              <p>
                {HOSTED ? "Accounts and private history persist in SQLite-compatible storage. Source analysis runs without installing or executing uploaded projects. Use local Docker mode for browser scans and runtime verification." : "SQLite-backed accounts and sessions live on this computer. Project builds run in Docker. AI assistance is optional; supported rule-based fixes work without an API key."}
              </p>
            </div>
            <span>{HOSTED ? "PRIVATE BY ACCOUNT" : "LOCAL FIRST"}</span>
          </div>
        </section>
        <section className="auth-bottom-cta auth-wrap" data-reveal>
          <span className="auth-eyebrow">
            <span />
            YOUR NEXT INVESTIGATION STARTS HERE
          </span>
          <h2>
            Give your code
            <br />
            <em>a second set of eyes.</em>
          </h2>
          <p>Bring a small project. Leave with a clearer picture.</p>
          <div>
            <button className="auth-submit" onClick={() => toAccount("signup")}>
              Create your account
              <ArrowRight size={17} />
            </button>
            <button
              className="auth-secondary"
              onClick={() => toAccount("login")}
            >
              I already have an account
            </button>
          </div>
        </section>
      </main>
      <footer className="auth-footer auth-wrap">
        <Wordmark />
        <p>Built to investigate. Designed to verify.</p>
        <span>{HOSTED ? "SOURCE ANALYSIS · PRIVATE HISTORY" : "LOCAL WORKSPACE · OPEN-SOURCE TOOLS"}</span>
      </footer>
    </div>
  );
}
