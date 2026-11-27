import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Search, Mic, LogOut } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth";
import { listen, parseCommand, voiceSupported } from "@/lib/voice";
import { api } from "@/lib/api";

export function Topbar({ title, subtitle }) {
  const navigate = useNavigate();
  const { user, signOut, enabled } = useAuth();
  const [listening, setListening] = useState(false);
  const [toast, setToast] = useState("");
  const [q, setQ] = useState("");
  const search = useRef(null);

  useEffect(() => {
    const onKey = (e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); search.current?.focus(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const flash = (m) => { setToast(m); setTimeout(() => setToast(""), 3000); };

  function toggleMic() {
    if (!voiceSupported()) return flash("Voice commands need Chrome or Edge.");
    setListening(true);
    listen({
      onResult: (text) => {
        const cmd = parseCommand(text);
        flash(`“${text}”`);
        if (cmd.kind === "scan") {
          setToast(`Starting scan for ${cmd.repoUrl}…`);
          api.post("/api/scans", { repoUrl: cmd.repoUrl })
            .then(({ id }) => {
              flash("Scan started");
              navigate(`/monitor?scan=${encodeURIComponent(id)}`);
            })
            .catch((err) => flash(`Scan failed: ${err.message}`));
        } else if (cmd.kind === "navigate") navigate(cmd.to);
        else window.dispatchEvent(new CustomEvent("causix:ask", { detail: cmd.text }));
      },
      onError: (e) => flash(e === "not-allowed" ? "Microphone permission was denied." : `Voice error: ${e}`),
      onEnd: () => setListening(false),
    });
  }

  return (
    <header className="h-[60px] border-b border-hairline flex items-center px-6 gap-4 sticky top-0 z-10 bg-panel/90 backdrop-blur-md shadow-[0_1px_0_rgba(16,24,40,0.04)]">
      <div>
        <div className="font-display font-semibold text-[16px]">{title}</div>
        <div className="text-[12px] text-text-dim -mt-0.5">{subtitle}</div>
      </div>

      <form className="ml-auto flex items-center gap-2 bg-panel border border-hairline rounded-md px-2.5 py-1.5 w-[260px] text-text-dim" onSubmit={(e) => { e.preventDefault(); navigate(`/explorer?q=${encodeURIComponent(q)}`); }}>
        <Search className="w-3.5 h-3.5" />
        <input ref={search} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search bugs, files, pages…" className="bg-transparent border-none text-[12px] text-text w-full outline-none placeholder:text-text-dim" />
        <span className="font-mono text-[10px] bg-panel-raised border border-hairline rounded px-1.5 text-text-dim">⌘K</span>
      </form>

      <button onClick={toggleMic} title="Voice command (try: “show critical bugs” or “run a scan on owner/repo”)" className={cn("w-8 h-8 rounded-full border flex items-center justify-center transition-colors relative", listening ? "bg-crit-dim border-crit text-crit pulse-ring" : "bg-panel border-hairline text-text-muted hover:border-signal hover:text-signal")}>
        <Mic className="w-[15px] h-[15px]" />
      </button>

      <div className="flex items-center gap-2">
        <div title={user?.email} className="w-[30px] h-[30px] rounded-full bg-gradient-to-br from-signal to-pass flex items-center justify-center font-display font-semibold text-[12px] text-void">
          {(user?.name ?? "D")[0].toUpperCase()}
        </div>
        {enabled && <button onClick={signOut} title="Sign out" className="text-text-dim hover:text-text"><LogOut className="w-4 h-4" /></button>}
      </div>

      {toast && <div className="absolute top-[68px] right-6 bg-text text-void text-[12px] px-3 py-1.5 rounded-md shadow-lg">{toast}</div>}
    </header>
  );
}
