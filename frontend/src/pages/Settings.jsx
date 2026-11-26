import { useEffect, useState } from "react";
import { Card, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { SwitchRow } from "@/components/ui/switch";
import { Async, ErrorNote } from "@/components/states";
import { api } from "@/lib/api";
import { useApi } from "@/lib/hooks";

export default function Settings() {
  const state = useApi("/api/settings");
  const [g, setG] = useState(null);
  const [n, setN] = useState(null);
  const [msg, setMsg] = useState(null);
  useEffect(() => { if (state.data && !g) { setG(state.data.guardrails); setN(state.data.notifications); } }, [state.data, g]);

  async function save() {
    try {
      await api.put("/api/settings", { guardrails: { respectRobots: g.respectRobots, blockDestructive: g.blockDestructive, maxRequestsPerMinute: Number(g.maxRequestsPerMinute), maxRetries: Number(g.maxRetries) }, notifications: n });
      setMsg({ ok: "Settings saved." });
    } catch (e) { setMsg({ error: e }); }
  }

  return (
    <Async state={state}>
      {(d) => g && n && (
        <div className="grid grid-cols-2 gap-4 items-start">
          <div className="flex flex-col gap-4">
            <Card>
              <CardTitle>Account</CardTitle>
              <div className="text-[13px] font-medium">{d.auth.user?.name ?? d.auth.user?.email ?? "Demo user"}</div>
              <div className="text-[12px] text-text-dim mt-0.5">{d.auth.enabled ? "Signed in with Firebase" : "Demo mode: Firebase login is not configured, so the app is open."}</div>
            </Card>
            <Card>
              <CardTitle>Guardrails</CardTitle>
              <SwitchRow label="Respect robots.txt" desc="Skip pages the site disallows" checked={g.respectRobots} onChange={(v) => setG({ ...g, respectRobots: v })} />
              <SwitchRow label="Block destructive requests" desc="Aborts POST / PUT / PATCH / DELETE while crawling" checked={g.blockDestructive} onChange={(v) => setG({ ...g, blockDestructive: v })} />
              <div className="grid grid-cols-2 gap-3 mt-3">
                <div><label className="block text-[12.5px] font-medium mb-1.5 text-text-muted" htmlFor="rpm">Requests per minute</label><Input id="rpm" type="number" min={1} max={600} value={g.maxRequestsPerMinute} onChange={(e) => setG({ ...g, maxRequestsPerMinute: e.target.value })} /></div>
                <div><label className="block text-[12.5px] font-medium mb-1.5 text-text-muted" htmlFor="retries">Patch retries</label><Select id="retries" value={g.maxRetries} onChange={(e) => setG({ ...g, maxRetries: e.target.value })}>{[1, 2, 3].map((x) => <option key={x}>{x}</option>)}</Select></div>
              </div>
            </Card>
          </div>
          <div className="flex flex-col gap-4">
            <Card>
              <CardTitle>Notifications</CardTitle>
              <SwitchRow label="Email notifications" checked={n.email} onChange={(v) => setN({ ...n, email: v })} />
              <SwitchRow label="Critical bug found" checked={n.critical} onChange={(v) => setN({ ...n, critical: v })} />
              <SwitchRow label="Verification failed" checked={n.failedVerification} onChange={(v) => setN({ ...n, failedVerification: v })} />
              <SwitchRow label="Scan complete" checked={n.scanComplete} onChange={(v) => setN({ ...n, scanComplete: v })} />
            </Card>
            <Card>
              <CardTitle>Runtime</CardTitle>
              <div className="flex flex-col gap-2.5 text-[12.5px]">
                <div className="flex justify-between"><span>LLM providers</span><span className="font-mono text-text-muted">{d.llm.providers.join(" → ")}</span></div>
                <div className="flex justify-between"><span>Gemini key</span><Badge variant={d.llm.gemini ? "pass" : "low"}>{d.llm.gemini ? "set" : "not set"}</Badge></div>
                <div className="flex justify-between"><span>Groq key</span><Badge variant={d.llm.groq ? "pass" : "low"}>{d.llm.groq ? "set" : "not set"}</Badge></div>
                <div className="flex justify-between"><span>Sandbox</span><span className="font-mono text-text-muted">{d.sandbox.verifyMode} · docker {d.sandbox.docker ? "available" : "unavailable"}</span></div>
              </div>
            </Card>
            {msg?.error && <ErrorNote error={msg.error} />}
            {msg?.ok && <div className="text-[12.5px] text-pass bg-pass-dim rounded-md px-3 py-2">{msg.ok}</div>}
            <Button onClick={save} className="self-start">Save settings</Button>
          </div>
        </div>
      )}
    </Async>
  );
}
