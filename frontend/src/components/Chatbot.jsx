import { useEffect, useRef, useState } from "react";
import { MessageSquare, Send, Code2 } from "lucide-react";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

const welcome = { from: "bot", text: "Ask me about any bug or fix in the latest scan (for example “BUG-1004” or “what is critical?”). Toggle the code button to paste a snippet for me to explain." };

export function Chatbot() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([welcome]);
  const [input, setInput] = useState("");
  const [snippetMode, setSnippetMode] = useState(false);
  const [busy, setBusy] = useState(false);
  const end = useRef(null);

  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, open]);

  async function send(text, snippet) {
    const msg = (text ?? input).trim();
    if (!msg && !snippet) return;
    setMessages((m) => [...m, { from: "user", text: snippet ? `${msg || "Explain this code"}\n\n${snippet.slice(0, 300)}${snippet.length > 300 ? "…" : ""}` : msg }]);
    setInput("");
    setBusy(true);
    try {
      const res = await api.post("/api/chat", snippet ? { message: msg, snippet } : { message: msg });
      setMessages((m) => [...m, { from: "bot", text: res.reply }]);
    } catch (e) {
      setMessages((m) => [...m, { from: "bot", text: e.message }]);
    } finally {
      setBusy(false);
    }
  }

  // Voice "ask" commands from the top bar land here.
  useEffect(() => {
    const onAsk = (e) => { setOpen(true); send(e.detail); };
    window.addEventListener("causix:ask", onAsk);
    return () => window.removeEventListener("causix:ask", onAsk);
  });

  return (
    <>
      <button onClick={() => setOpen((o) => !o)} title="Ask Causix" className="fixed bottom-6 right-6 w-[52px] h-[52px] rounded-full bg-signal flex items-center justify-center shadow-[0_8px_24px_rgba(61,111,232,0.35)] z-50 text-void">
        <MessageSquare className="w-5 h-5" fill="currentColor" strokeWidth={0} />
      </button>

      <div className={cn("fixed bottom-[90px] right-6 w-[360px] h-[470px] bg-panel border border-hairline rounded-xl z-50 shadow-[0_20px_50px_rgba(16,24,40,0.18)] overflow-hidden flex-col", open ? "flex" : "hidden")}>
        <div className="px-4 py-3.5 border-b border-hairline flex items-center gap-2.5">
          <span className="w-2 h-2 rounded-full bg-pass shadow-[0_0_0_3px_var(--color-pass-dim)]" />
          <div>
            <div className="font-semibold text-[13px]">Causix assistant</div>
            <div className="font-mono text-[10px] text-text-dim">answers from your stored scan data</div>
          </div>
        </div>

        <div className="flex-1 p-3.5 overflow-y-auto flex flex-col gap-2.5">
          {messages.map((m, i) => (
            <div key={i} className={cn("max-w-[88%] px-3 py-2 rounded-[10px] text-[12.5px] leading-relaxed whitespace-pre-wrap break-words", m.from === "bot" ? "bg-panel-raised border border-hairline self-start rounded-bl-[2px]" : "bg-signal-dim self-end rounded-br-[2px]")}>{m.text}</div>
          ))}
          {busy && <div className="text-[12px] text-text-dim self-start">Thinking…</div>}
          <div ref={end} />
        </div>

        <form className="flex gap-2 p-3 border-t border-hairline items-end" onSubmit={(e) => { e.preventDefault(); snippetMode ? send("Explain this code", input) : send(); }}>
          <button type="button" onClick={() => setSnippetMode((s) => !s)} title="Paste a code snippet" className={cn("w-8 h-8 rounded-full border flex-shrink-0 flex items-center justify-center", snippetMode ? "bg-signal-dim border-signal text-signal" : "border-hairline text-text-dim")}>
            <Code2 className="w-3.5 h-3.5" />
          </button>
          {snippetMode ? (
            <textarea value={input} onChange={(e) => setInput(e.target.value)} rows={3} placeholder="Paste code to explain…" className="flex-1 bg-page border border-hairline rounded-lg px-3 py-2 text-[12px] font-mono outline-none focus:border-signal resize-none" />
          ) : (
            <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask about a bug or fix…" className="flex-1 bg-page border border-hairline rounded-full px-3.5 py-2 text-[12.5px] outline-none focus:border-signal" />
          )}
          <button disabled={busy} className="w-8 h-8 rounded-full bg-signal flex-shrink-0 flex items-center justify-center text-void disabled:opacity-40"><Send className="w-3.5 h-3.5" /></button>
        </form>
      </div>
    </>
  );
}
