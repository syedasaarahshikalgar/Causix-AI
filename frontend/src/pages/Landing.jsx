import { Link } from "react-router-dom";
import { ArrowRight, ArrowUpRight, Check, ChevronRight, CircleCheck, Code2, GitPullRequest, Radar, Sparkles, Workflow } from "lucide-react";
import { useAuth } from "@/lib/auth";

const features = [
  { icon: Radar, title: "Explore every path", text: "A real browser agent checks pages, links, network calls, and accessibility—not just a happy-path script." },
  { icon: Code2, title: "Trace issues to code", text: "Turn an observed problem into a concrete, file-level finding your team can act on." },
  { icon: GitPullRequest, title: "Verify before shipping", text: "Review generated patches and run the same checks again to confirm the issue is resolved." },
];

function Logo() {
  return (
    <Link to="/" className="inline-flex items-center gap-2.5 font-display font-bold text-[19px] tracking-tight text-[#172039]">
      <span className="w-9 h-9 rounded-xl bg-[#536fff] text-white flex items-center justify-center shadow-[0_5px_16px_rgba(83,111,255,.28)]"><Sparkles className="w-[18px] h-[18px]" /></span>
      causix<span className="text-[#536fff]">.ai</span>
    </Link>
  );
}

function ProductPreview() {
  return (
    <div className="relative mx-auto w-full max-w-[570px]">
      <div className="absolute -inset-8 rounded-[36px] bg-[#748aff]/20 blur-3xl" />
      <div className="relative rounded-[20px] border border-white/15 bg-[#111a31] p-3 shadow-[0_30px_90px_rgba(12,21,48,.45)]">
        <div className="flex items-center gap-1.5 px-2 py-2.5">
          <i className="w-2 h-2 rounded-full bg-[#ff7d75]" /><i className="w-2 h-2 rounded-full bg-[#f6c867]" /><i className="w-2 h-2 rounded-full bg-[#63d9a1]" />
          <div className="mx-auto rounded-md bg-white/[0.07] px-20 py-1 text-[9px] text-slate-400 font-mono">app.causix.ai / scans</div>
        </div>
        <div className="rounded-xl border border-white/[0.08] bg-[#0c1327] p-5 sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[10px] uppercase tracking-[.16em] font-semibold text-[#8295ff]">Scan complete</p>
              <h3 className="font-display text-white text-lg mt-1">acme / storefront</h3>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/10 px-2.5 py-1 text-[10px] font-medium text-emerald-300"><span className="w-1.5 h-1.5 rounded-full bg-emerald-300" /> Verified</span>
          </div>
          <div className="grid grid-cols-3 gap-2.5 mt-5">
            {[["24", "pages checked"], ["03", "issues found"], ["02", "fixes verified"]].map(([value, label]) => (
              <div key={label} className="rounded-lg border border-white/[0.07] bg-white/[0.025] p-3">
                <p className="font-display text-xl font-semibold text-white">{value}</p><p className="mt-1 text-[9px] text-slate-500">{label}</p>
              </div>
            ))}
          </div>
          <div className="mt-4 rounded-lg border border-white/[0.07] overflow-hidden">
            <div className="flex items-center justify-between border-b border-white/[0.07] px-3.5 py-2.5 text-[10px] text-slate-400">
              <span>Latest findings</span><span>3 total <ChevronRight className="inline w-3 h-3" /></span>
            </div>
            {[
              ["High", "Checkout button has no action", "src/pages/Checkout.jsx:42", "bg-rose-400"],
              ["Medium", "Image missing alt text", "src/components/Hero.jsx:18", "bg-amber-300"],
              ["Fixed", "Navigation link returns 404", "src/components/Nav.jsx:27", "bg-emerald-300"],
            ].map(([severity, issue, file, dot]) => (
              <div key={issue} className="flex items-center gap-2.5 px-3.5 py-3 border-b last:border-b-0 border-white/[0.05]">
                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dot}`} />
                <div className="min-w-0 flex-1"><p className="truncate text-[10px] text-slate-200">{issue}</p><p className="truncate mt-1 text-[9px] font-mono text-slate-500">{file}</p></div>
                <span className="text-[9px] text-slate-400">{severity}</span>
              </div>
            ))}
          </div>
          <div className="mt-4 flex items-center gap-2 rounded-lg bg-[#536fff]/10 px-3 py-2.5 text-[10px] text-[#b5c0ff]">
            <CircleCheck className="w-3.5 h-3.5 text-emerald-300" /> Patch verified against the original issue
          </div>
        </div>
      </div>
      <div className="absolute -left-7 top-[30%] hidden sm:flex items-center gap-2.5 rounded-xl border border-white/10 bg-[#1a2542]/95 px-3.5 py-3 shadow-xl">
        <span className="w-8 h-8 rounded-lg bg-emerald-400/10 flex items-center justify-center text-emerald-300"><Check className="w-4 h-4" /></span>
        <div><p className="text-[10px] font-semibold text-white">Fix confirmed</p><p className="text-[9px] text-slate-400 mt-0.5">Regression check passed</p></div>
      </div>
    </div>
  );
}

export default function Landing() {
  const { enabled } = useAuth();
  const primaryHref = enabled ? "/signup" : "/dashboard";
  const primaryText = enabled ? "Get started for free" : "Explore the demo";

  return (
    <main className="min-h-screen bg-white text-[#172039] overflow-hidden">
      <header className="relative z-10 mx-auto flex max-w-7xl items-center justify-between px-5 py-5 sm:px-8 lg:px-12">
        <Logo />
        <nav className="hidden md:flex items-center gap-8 text-[13px] font-medium text-slate-500">
          <a href="#product" className="hover:text-[#536fff] transition-colors">Product</a>
          <a href="#how-it-works" className="hover:text-[#536fff] transition-colors">How it works</a>
          <a href="#features" className="hover:text-[#536fff] transition-colors">Features</a>
        </nav>
        <div className="flex items-center gap-3">
          <Link to="/login" className="hidden sm:inline-flex px-3 py-2 text-[13px] font-semibold text-slate-600 hover:text-[#536fff]">Sign in</Link>
          <Link to={primaryHref} className="inline-flex items-center gap-2 rounded-lg bg-[#536fff] px-4 py-2.5 text-[12px] sm:text-[13px] font-semibold text-white shadow-[0_5px_16px_rgba(83,111,255,.24)] hover:bg-[#405be0] transition-colors">
            {primaryText}<ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </header>

      <section id="product" className="relative bg-[#10172a] text-white">
        <div className="absolute inset-0 opacity-30" style={{ backgroundImage: "radial-gradient(#8797ce 0.6px, transparent 0.6px)", backgroundSize: "24px 24px" }} />
        <div className="absolute -top-56 left-[28%] h-[500px] w-[500px] rounded-full bg-[#405fff]/20 blur-[100px]" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-14 px-5 py-16 sm:px-8 sm:py-20 lg:grid-cols-[.94fr_1.06fr] lg:px-12 lg:py-[104px]">
          <div className="max-w-[550px]">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-3 py-1.5 text-[11px] font-medium text-slate-300">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-300" /> Autonomous QA, with humans in control
            </div>
            <h1 className="mt-7 font-display text-[44px] leading-[1.04] font-semibold tracking-[-.045em] sm:text-[58px] lg:text-[64px]">
              Your AI team for <span className="text-[#91a4ff]">bug-free</span> releases.
            </h1>
            <p className="mt-6 max-w-[480px] text-[16px] leading-7 text-slate-300">
              Causix explores your web app, finds real issues, traces them to your code, and verifies the fix—so your team can ship with confidence.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link to={primaryHref} className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#6b83ff] px-5 py-3.5 text-sm font-semibold text-white hover:bg-[#7d92ff] transition-colors">
                {primaryText}<ArrowRight className="w-4 h-4" />
              </Link>
              <a href="#how-it-works" className="inline-flex items-center justify-center gap-2 rounded-lg border border-white/15 px-5 py-3.5 text-sm font-semibold text-slate-200 hover:bg-white/[0.06] transition-colors">
                See how it works<ArrowUpRight className="w-4 h-4" />
              </a>
            </div>
            <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1.5"><Check className="w-3.5 h-3.5 text-emerald-300" />No credit card required</span>
              <span className="inline-flex items-center gap-1.5"><Check className="w-3.5 h-3.5 text-emerald-300" />Review every change</span>
            </div>
          </div>
          <div className="lg:pl-2"><ProductPreview /></div>
        </div>
      </section>

      <section id="how-it-works" className="border-b border-slate-100 bg-white">
        <div className="mx-auto grid max-w-7xl grid-cols-2 gap-6 px-5 py-7 sm:px-8 sm:grid-cols-4 lg:px-12">
          {[
            ["01", "Explore", "Browser agent tests your app"],
            ["02", "Localize", "Findings traced to source"],
            ["03", "Patch", "Review a targeted code fix"],
            ["04", "Verify", "Re-run checks before merge"],
          ].map(([n, title, text], index) => (
            <div key={n} className="relative flex items-start gap-3">
              <span className="font-mono text-[11px] font-semibold text-[#536fff] mt-0.5">{n}</span>
              <div><p className="font-semibold text-sm">{title}</p><p className="text-[11px] leading-5 text-slate-500 mt-1">{text}</p></div>
              {index < 3 && <span className="hidden lg:block absolute right-0 top-2 text-slate-300"><ArrowRight className="w-3.5 h-3.5" /></span>}
            </div>
          ))}
        </div>
      </section>

      <section id="features" className="mx-auto max-w-7xl px-5 py-16 sm:px-8 sm:py-20 lg:px-12">
        <div className="max-w-xl">
          <p className="text-[11px] font-bold uppercase tracking-[.18em] text-[#536fff]">From finding to fixed</p>
          <h2 className="mt-3 font-display text-3xl sm:text-[40px] leading-tight font-semibold tracking-[-.04em]">Less triage. More confidence.</h2>
          <p className="mt-4 text-sm leading-6 text-slate-500">A practical quality workflow built around your codebase and your review process.</p>
        </div>
        <div className="mt-9 grid gap-4 md:grid-cols-3">
          {features.map(({ icon: Icon, title, text }) => (
            <article key={title} className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_8px_30px_rgba(26,42,83,.035)]">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#eef1ff] text-[#536fff]"><Icon className="w-5 h-5" /></span>
              <h3 className="mt-5 font-display text-lg font-semibold">{title}</h3>
              <p className="mt-2 text-[13px] leading-6 text-slate-500">{text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="px-5 pb-16 sm:px-8 lg:px-12">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 rounded-2xl bg-[#eef1ff] px-7 py-8 sm:flex-row sm:items-center sm:px-10">
          <div>
            <div className="flex items-center gap-2 text-[#536fff] text-xs font-semibold"><Workflow className="w-4 h-4" /> YOUR NEXT RELEASE STARTS HERE</div>
            <h2 className="mt-2 font-display text-2xl font-semibold tracking-tight">Make quality part of the workflow.</h2>
            <p className="mt-1.5 text-sm text-slate-600">Find issues earlier. Ship fixes you can trust.</p>
          </div>
          <Link to={primaryHref} className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-[#536fff] px-5 py-3 text-sm font-semibold text-white hover:bg-[#405be0] transition-colors">
            {primaryText}<ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </section>

      <footer className="border-t border-slate-100">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-5 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-8 lg:px-12">
          <Logo />
          <p className="text-xs text-slate-400">AI-powered quality assurance, built for the way teams ship.</p>
          <Link to="/login" className="text-xs font-medium text-slate-500 hover:text-[#536fff]">Sign in <ArrowRight className="inline w-3 h-3" /></Link>
        </div>
      </footer>
    </main>
  );
}
