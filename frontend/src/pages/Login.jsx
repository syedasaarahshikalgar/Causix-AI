import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/lib/auth";

export default function Login() {
  const { signInEmail, signUpEmail, signInGoogle } = useAuth();
  const [mode, setMode] = useState("in");
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const run = (fn) => async (e) => { e?.preventDefault(); setErr(""); try { await fn(); } catch (x) { setErr(x.message.replace("Firebase: ", "")); } };

  return (
    <div className="min-h-screen flex items-center justify-center px-4">
      <div className="w-full max-w-[380px] bg-panel border border-hairline rounded-xl p-7 shadow-[0_20px_50px_rgba(16,24,40,0.08)]">
        <div className="flex items-center gap-2.5 mb-6">
          <div className="w-7 h-7 rounded-md bg-gradient-to-br from-signal to-pass relative"><div className="absolute inset-1.5 rounded-sm bg-void" /></div>
          <div className="font-display font-semibold text-[18px]">Causix <span className="text-signal">AI</span></div>
        </div>
        <h1 className="font-display text-[20px] font-semibold">{mode === "in" ? "Sign in" : "Create your account"}</h1>
        <p className="text-[12.5px] text-text-dim mt-1 mb-5">Multi-agent testing and debugging for your web apps.</p>
        <form onSubmit={run(() => (mode === "in" ? signInEmail(email, pw) : signUpEmail(email, pw)))} className="flex flex-col gap-3">
          <Input type="email" required aria-label="Email" placeholder="you@company.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          <Input type="password" required minLength={6} aria-label="Password" placeholder="Password" value={pw} onChange={(e) => setPw(e.target.value)} />
          {err && <div className="text-[12px] text-crit">{err}</div>}
          <Button className="w-full justify-center">{mode === "in" ? "Sign in" : "Sign up"}</Button>
        </form>
        <Button variant="ghost" className="w-full justify-center mt-3" onClick={run(signInGoogle)}>Continue with Google</Button>
        <button className="text-[12px] text-signal mt-4" onClick={() => setMode(mode === "in" ? "up" : "in")}>{mode === "in" ? "New here? Create an account" : "Have an account? Sign in"}</button>
      </div>
    </div>
  );
}
