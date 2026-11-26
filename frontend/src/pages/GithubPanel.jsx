import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Card, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SwitchRow } from "@/components/ui/switch";
import { Table, Th, Td, Tr } from "@/components/ui/table";
import { Async, ErrorNote } from "@/components/states";
import { api, API_URL } from "@/lib/api";
import { useApi } from "@/lib/hooks";

export default function GithubPanel() {
  const [params] = useSearchParams();
  const status = useApi("/api/github/status");
  const routes = useApi("/api/github/routes", { interval: 8000 });
  const trig = useApi("/api/github/triggers");
  const [form, setForm] = useState(null);
  const [note, setNote] = useState(params.get("error") ? { error: new Error(params.get("error")) } : null);
  useEffect(() => { if (trig.data && !form) setForm(trig.data); }, [trig.data, form]);

  async function connect() {
    try { const { url } = await api.get("/api/github/oauth/url"); window.location.href = url; }
    catch (e) { setNote({ error: e }); }
  }
  async function saveTriggers() {
    const { repoUrl, liveUrl, scanOnPush, scanOnPr, draftPrs } = form;
    try { await api.put("/api/github/triggers", { repoUrl, liveUrl, scanOnPush, scanOnPr, draftPrs }); setNote({ ok: "Trigger settings saved." }); }
    catch (e) { setNote({ error: e }); }
  }

  return (
    <div className="flex flex-col gap-4">
      {note?.error && <ErrorNote error={note.error} />}
      {note?.ok && <div className="text-[12.5px] text-pass bg-pass-dim rounded-md px-3 py-2">{note.ok}</div>}
      {params.get("connected") && <div className="text-[12.5px] text-pass bg-pass-dim rounded-md px-3 py-2">GitHub connected.</div>}

      <Card>
        <CardTitle>Connection</CardTitle>
        <Async state={status}>
          {(s) => (
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2"><Badge variant={s.connected ? "pass" : "low"} dot>{s.connected ? "Connected" : "Not connected"}</Badge>{s.login && <span className="font-mono text-[12.5px]">@{s.login}</span>}</div>
                <p className="text-[12px] text-text-dim mt-1.5 max-w-xl">{s.connected ? "Causix can clone private repositories and open draft pull requests." : s.oauthAvailable ? "Connect GitHub to scan private repositories and open pull requests." : "Set GITHUB_TOKEN (personal access token) or GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET in backend/.env, then restart the backend."}</p>
              </div>
              {s.connected ? <Button variant="ghost" onClick={async () => { await api.post("/api/github/disconnect"); status.reload(); }}>Disconnect</Button>
                : <Button disabled={!s.oauthAvailable} onClick={connect}>Connect GitHub</Button>}
            </div>
          )}
        </Async>
      </Card>

      <div className="grid grid-cols-2 gap-4 items-start">
        <Card>
          <CardTitle>Triggers</CardTitle>
          {form && (
            <>
              <div className="mb-3"><label className="block text-[12.5px] font-medium mb-1.5 text-text-muted" htmlFor="gr">Repository URL</label><Input id="gr" value={form.repoUrl} onChange={(e) => setForm({ ...form, repoUrl: e.target.value })} placeholder="https://github.com/org/repo" /></div>
              <div className="mb-2"><label className="block text-[12.5px] font-medium mb-1.5 text-text-muted" htmlFor="gl">Live URL for webhook scans</label><Input id="gl" value={form.liveUrl} onChange={(e) => setForm({ ...form, liveUrl: e.target.value })} placeholder="optional" /></div>
              <SwitchRow label="Scan on push" checked={form.scanOnPush} onChange={(v) => setForm({ ...form, scanOnPush: v })} />
              <SwitchRow label="Scan on pull request" checked={form.scanOnPr} onChange={(v) => setForm({ ...form, scanOnPr: v })} />
              <SwitchRow label="Open fixes as draft PRs" desc="Fix branches are named causix/fix-…" checked={form.draftPrs} onChange={(v) => setForm({ ...form, draftPrs: v })} />
              <Button className="mt-3" onClick={saveTriggers}>Save triggers</Button>
              <div className="mt-4 text-[11.5px] text-text-dim leading-relaxed">
                Webhook URL: <code className="font-mono text-text">{API_URL}{form.webhookUrl}</code> (content type <code className="font-mono">application/json</code>, events: push, pull requests).
                {form.webhookSecretSet ? " Signature verification is on." : " Set GITHUB_WEBHOOK_SECRET in backend/.env to accept webhooks."}
              </div>
            </>
          )}
        </Card>

        <Card className="p-0 overflow-hidden">
          <div className="px-[18px] pt-[18px]"><CardTitle>Route to file mapping{routes.data?.scan ? ` · scan #${routes.data.scan.number}` : ""}</CardTitle></div>
          <Async state={routes} empty={(d) => d.routes.length === 0 && <div className="px-[18px] pb-[18px] text-[12.5px] text-text-dim">Run a scan to see which page maps to which source file.</div>}>
            {(d) => (
              <Table>
                <thead><tr><Th>Route</Th><Th>Source file</Th><Th>Bugs</Th></tr></thead>
                <tbody>{d.routes.map((r) => <Tr key={r.route} hover={false}><Td className="font-mono">{r.route}</Td><Td className="font-mono text-text-muted">{r.file ?? "—"}</Td><Td className="font-mono">{r.bugs}</Td></Tr>)}</tbody>
              </Table>
            )}
          </Async>
        </Card>
      </div>
    </div>
  );
}
