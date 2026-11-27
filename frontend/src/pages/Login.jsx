import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AlertCircle, ArrowLeft, ArrowRight, Check, Eye, EyeOff, LockKeyhole, Mail, ShieldCheck, Sparkles } from "lucide-react";
import { useAuth } from "@/lib/auth";

export default function Login({ mode = "in" }) {
  const navigate = useNavigate();
  const { signInEmail, signUpEmail, signInGoogle, enabled, authMode, authError } = useAuth();
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const isSignup = mode === "up";
  const run = (fn) => async (e) => {
    e?.preventDefault();
    setErr("");
    if (!enabled) {
      setErr("Firebase Authentication is not enabled. Set VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN, VITE_FIREBASE_PROJECT_ID, and VITE_FIREBASE_APP_ID in frontend/.env, plus FIREBASE_PROJECT_ID in backend/.env, then restart both servers. This account was not created.");
      return;
    }
    setBusy(true);
    try {
      await fn();
      navigate("/dashboard");
    } catch (x) {
      setErr((x.message || "Authentication failed. Please try again.").replace("Firebase: ", ""));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#f7f8fc] flex">
      <section className="hidden lg:flex lg:w-[48%] xl:w-[52%] flex-col justify-between overflow-hidden relative bg-[#10172a] text-white px-12 py-10 xl:px-20">
        <div className="absolute -top-32 -left-24 w-[520px] h-[520px] rounded-full border border-white/[0.06]" />
        <div className="absolute -top-16 -left-8 w-[390px] h-[390px] rounded-full border border-white/[0.06]" />
        <div className="absolute -bottom-48 -right-36 w-[560px] h-[560px] rounded-full bg-[#456cff]/20 blur-[90px]" />
        <Link to="/" className="relative z-10 inline-flex items-center gap-3 w-fit">
          <span className="w-10 h-10 rounded-xl bg-[#6b86ff] flex items-center justify-center shadow-[0_8px_30px_rgba(91,119,255,.35)]">
            <Sparkles className="w-5 h-5" />
          </span>
          <span className="font-display text-xl font-bold tracking-tight">causix<span className="text-[#8ea2ff]">.ai</span></span>
        </Link>
        <div className="relative z-10 max-w-xl">
          <p className="text-[#9badff] text-sm font-semibold tracking-[.18em] uppercase mb-5">Quality that ships with you</p>
          <h1 className="font-display text-[42px] xl:text-[52px] leading-[1.08] font-semibold tracking-[-.04em]">
            Find the bug.<br />Fix the cause.<br /><span className="text-[#91a4ff]">Ship with confidence.</span>
          </h1>
          <p className="mt-6 text-[16px] leading-7 text-slate-300 max-w-md">
            One connected workflow to explore your app, trace issues to the source, and verify every fix.
          </p>
          <div className="mt-10 space-y-4">
            {["Real browser exploration", "Code-aware bug localization", "Verified fixes, not guesswork"].map((item) => (
              <div key={item} className="flex items-center gap-3 text-sm text-slate-200">
                <span className="w-6 h-6 rounded-full bg-white/10 flex items-center justify-center text-[#a6b5ff]"><Check className="w-3.5 h-3.5" /></span>
                {item}
              </div>
            ))}
          </div>
        </div>
        <div className="relative z-10 flex items-center gap-2 text-xs text-slate-400">
          <ShieldCheck className="w-4 h-4 text-[#8ea2ff]" /> Built for teams that care about the details
        </div>
      </section>

      <section className="flex-1 flex flex-col min-h-screen">
        <header className="lg:hidden flex items-center justify-between p-5">
          <Link to="/" className="inline-flex items-center gap-2 font-display font-bold text-lg text-[#151a2d]">
            <span className="w-8 h-8 rounded-lg bg-[#536fff] text-white flex items-center justify-center"><Sparkles className="w-4 h-4" /></span>
            causix<span className="text-[#536fff]">.ai</span>
          </Link>
          <Link to="/" aria-label="Back to home" className="text-slate-500"><ArrowLeft className="w-5 h-5" /></Link>
        </header>
        <div className="flex-1 flex items-center justify-center px-5 py-10 sm:px-10">
          <div className="w-full max-w-[430px]">
            <Link to="/" className="hidden lg:inline-flex items-center gap-2 text-sm text-slate-500 hover:text-[#536fff] mb-12 transition-colors">
              <ArrowLeft className="w-4 h-4" /> Back to home
            </Link>
            <div className="mb-8">
              <div className="inline-flex items-center gap-2 rounded-full bg-[#edf0ff] px-3 py-1.5 text-xs font-semibold text-[#536fff] mb-5">
                <LockKeyhole className="w-3.5 h-3.5" /> Secure workspace access
              </div>
              <h2 className="font-display text-[32px] leading-tight font-semibold tracking-[-.035em] text-[#171b2c]">
                {isSignup ? "Create your account" : "Welcome back"}
              </h2>
              <p className="mt-2 text-sm text-slate-500">
                {isSignup ? "Start finding and fixing bugs with Causix." : "Sign in to pick up where your team left off."}
              </p>
            </div>

            {authMode === "local" && (
              <div role="status" className="mb-5 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-xs leading-5 text-emerald-900">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
                <p>Free local authentication is enabled. Your account is stored by this backend; passwords are hashed and never stored as plain text.</p>
              </div>
            )}
            {authError && <p role="alert" className="mb-4 text-sm text-red-600">{authError}</p>}
            {!enabled && (
              <div role="status" className="mb-5 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs leading-5 text-amber-900">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <p><strong>Demo mode:</strong> account sign-in needs Firebase Authentication. Set the four <code>VITE_FIREBASE_*</code> values in <code>frontend/.env</code> and <code>FIREBASE_PROJECT_ID</code> in <code>backend/.env</code>, then restart both servers. Your details are not saved in demo mode.</p>
              </div>
            )}
            <form onSubmit={run(() => (isSignup ? signUpEmail(email, pw) : signInEmail(email, pw)))} className="space-y-4">
              <label className="block">
                <span className="text-sm font-medium text-[#34394e]">Email address</span>
                <span className="mt-2 flex items-center gap-3 rounded-xl border border-[#dfe3ed] bg-white px-4 focus-within:border-[#7187ff] focus-within:ring-4 focus-within:ring-[#536fff]/10 transition">
                  <Mail className="w-4 h-4 text-slate-400" />
                  <input type="email" required autoComplete="email" placeholder="you@company.com" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full py-3.5 text-sm text-[#20243a] outline-none placeholder:text-slate-400 bg-transparent" />
                </span>
              </label>
              <label className="block">
                <span className="text-sm font-medium text-[#34394e]">Password</span>
                <span className="mt-2 flex items-center gap-3 rounded-xl border border-[#dfe3ed] bg-white px-4 focus-within:border-[#7187ff] focus-within:ring-4 focus-within:ring-[#536fff]/10 transition">
                  <LockKeyhole className="w-4 h-4 text-slate-400" />
                  <input type={showPassword ? "text" : "password"} required minLength={isSignup ? 8 : undefined} autoComplete={isSignup ? "new-password" : "current-password"} placeholder={isSignup ? "At least 8 characters" : "Your password"} value={pw} onChange={(e) => setPw(e.target.value)} className="w-full py-3.5 text-sm text-[#20243a] outline-none placeholder:text-slate-400 bg-transparent" />
                  <button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword((value) => !value)} className="text-slate-400 hover:text-slate-600">
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </span>
              </label>
              {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
              <button disabled={busy} className="w-full rounded-xl bg-[#536fff] hover:bg-[#405be0] disabled:opacity-60 text-white font-semibold text-sm py-3.5 flex items-center justify-center gap-2 transition-colors">
                {busy ? "Please wait…" : isSignup ? "Create account" : "Sign in"} {!busy && <ArrowRight className="w-4 h-4" />}
              </button>
            </form>
            {authMode === "firebase" && (
              <>
                <div className="flex items-center gap-4 my-6">
                  <span className="h-px bg-[#e6e9f1] flex-1" /><span className="text-xs text-slate-400">OR CONTINUE WITH</span><span className="h-px bg-[#e6e9f1] flex-1" />
                </div>
                <button onClick={run(signInGoogle)} disabled={busy} className="w-full rounded-xl border border-[#dfe3ed] bg-white hover:bg-slate-50 text-[#30364c] font-semibold text-sm py-3.5 flex items-center justify-center gap-2.5 transition-colors">
                  <span className="font-bold text-base text-[#4285f4]">G</span> Google
                </button>
              </>
            )}
            {!enabled && (
              <Link to="/dashboard" className="mt-4 w-full rounded-xl border border-[#dfe3ed] bg-white hover:bg-slate-50 text-[#30364c] font-semibold text-sm py-3.5 flex items-center justify-center gap-2 transition-colors">
                Continue to demo workspace <ArrowRight className="w-4 h-4" />
              </Link>
            )}

            <p className="text-center text-sm text-slate-500 mt-7">
              {isSignup ? "Already have an account?" : "New to Causix?"}{" "}
              <Link to={isSignup ? "/login" : "/signup"} className="font-semibold text-[#536fff] hover:text-[#405be0]">
                {isSignup ? "Sign in" : "Create an account"}
              </Link>
            </p>
            <p className="mt-10 text-center text-xs text-slate-400 flex items-center justify-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5" /> Your workspace data stays yours.
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}
