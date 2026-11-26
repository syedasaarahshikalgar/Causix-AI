import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { SwitchRow } from "@/components/ui/switch";
import { ErrorNote } from "@/components/states";
import { api } from "@/lib/api";

const steps = [
  { n: "01", color: "text-signal", title: "Explorer crawls the app", body: "Checks links, console errors, network responses and accessibility in a real browser." },
  { n: "02", color: "text-[#7C3AED]", title: "Fault localizer maps each bug", body: "Traces every finding to a file and line in your repo, plus ESLint and npm audit." },
  { n: "03", color: "text-warn", title: "Patcher drafts a fix", body: "Generates a diff and, if enabled, opens a draft pull request for review." },
  { n: "04", color: "text-pass", title: "Verifier confirms it", body: "Runs the patched app in the sandbox and re-checks the original bug, retrying up to 3 times." },
];

export default function Launcher() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ repoUrl: "", liveUrl: "", scope: "full", pathPrefix: "/", maxPages: 25, autoPr: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target?.value ?? e }));

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      let repoUrl = form.repoUrl.trim();
      for (const protocol of ["https://", "http://"]) {
        const repeated = repoUrl.indexOf(protocol, 1);
        if (repeated > 0) repoUrl = repoUrl.slice(repeated);
      }
      try {
        const u = new URL(repoUrl);
        if (u.protocol === "https:" && u.hostname.toLowerCase() === "github.com") {
          const parts = u.pathname.split("/").filter(Boolean).slice(0, 2);
          if (parts.length === 2) repoUrl = `https://github.com/${parts[0]}/${parts[1].replace(/\.git$/i, "")}`;
        }
      } catch {}
      setForm((f) => ({ ...f, repoUrl }));
      const body = { repoUrl, liveUrl: form.liveUrl.trim(), scope: form.scope, maxPages: Number(form.maxPages) || 25, autoPr: form.autoPr, ...(form.scope === "prefix" ? { pathPrefix: form.pathPrefix } : {}) };
      const { id } = await api.post("/api/scans", body);
      navigate(`/monitor?scan=${id}`);
    } catch (err) {
      setError(err); setBusy(false);
    }
  }

  return (
    <div className="grid grid-cols-2 gap-4">
      <Card>
        <CardTitle>Start a new scan</CardTitle>
        <form onSubmit={submit}>
          <div className="mb-4">
            <label className="block text-[12.5px] font-medium mb-1.5 text-text-muted" htmlFor="repo">Repository URL</label>
            <Input id="repo" required value={form.repoUrl} onChange={set("repoUrl")} placeholder="https://github.com/org/repo" />
            <div className="text-[11.5px] text-text-dim mt-1.5">Public repo, or private once GitHub is connected.</div>
          </div>
          <div className="mb-4">
            <label className="block text-[12.5px] font-medium mb-1.5 text-text-muted" htmlFor="live">Live URL <span className="text-text-dim font-normal">(optional)</span></label>
            <Input id="live" value={form.liveUrl} onChange={set("liveUrl")} placeholder="https://staging.example.com" />
            <div className="text-[11.5px] text-text-dim mt-1.5">Leave blank and Causix runs the repo in the sandbox (Docker if available, otherwise a static preview).</div>
          </div>
          <div className="grid grid-cols-2 gap-3 mb-4">
            <div>
              <label className="block text-[12.5px] font-medium mb-1.5 text-text-muted" htmlFor="scope">Crawl scope</label>
              <Select id="scope" value={form.scope} onChange={set("scope")}>
                <option value="full">Full site</option>
                <option value="single">Single page</option>
                <option value="prefix">Path prefix</option>
              </Select>
            </div>
            <div>
              <label className="block text-[12.5px] font-medium mb-1.5 text-text-muted" htmlFor="max">Max pages</label>
              <Input id="max" type="number" min={1} max={200} value={form.maxPages} onChange={set("maxPages")} />
            </div>
          </div>
          {form.scope === "prefix" && <div className="mb-4"><Input aria-label="Path prefix" value={form.pathPrefix} onChange={set("pathPrefix")} placeholder="/checkout" /></div>}
          <SwitchRow label="Open draft PRs for verified fixes" desc="Requires a GitHub connection; PRs are always drafts" checked={form.autoPr} onChange={(v) => setForm((f) => ({ ...f, autoPr: v }))} />
          <div className="text-[11.5px] text-text-dim mt-3">robots.txt and destructive-request guardrails are enforced for every scan. <Link to="/settings" className="text-signal">Adjust in Settings</Link>.</div>
          {error && <div className="mt-4"><ErrorNote error={error} /></div>}
          <Button disabled={busy} className="w-full justify-center mt-4.5">{busy ? "Launching…" : "Launch scan"}</Button>
        </form>
      </Card>

      <Card>
        <CardTitle>What happens next</CardTitle>
        <div className="flex flex-col gap-4 mt-1">
          {steps.map((s) => (
            <div key={s.n} className="flex gap-3">
              <div className={`font-mono ${s.color}`}>{s.n}</div>
              <div><div className="text-[13px] font-medium">{s.title}</div><div className="text-[12px] text-text-dim">{s.body}</div></div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
