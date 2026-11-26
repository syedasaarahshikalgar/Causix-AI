import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Card, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DiffView } from "@/components/DiffView";
import { Async } from "@/components/states";
import { api, API_URL, download } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { BUG_STATUS, PATCH_STATUS, SEV, TYPE_LABEL, loc, timeAgo } from "@/lib/format";

function Row({ label, ok, text }) {
  return <div className="flex justify-between text-[12.5px]"><span>{label}</span><Badge variant={ok ? "pass" : "low"}>{text}</Badge></div>;
}

export default function BugDetail() {
  const { id } = useParams();
  const state = useApi(`/api/bugs/${id}`, { interval: 3000 });
  const [msg, setMsg] = useState("");

  return (
    <Async state={state}>
      {({ bug, patch, scan }) => {
        const sev = SEV[bug.severity];
        const st = BUG_STATUS[bug.status];
        const busy = patch && ["drafting", "retrying"].includes(patch.status) && bug.status === "localized";
        async function send() {
          setMsg("");
          try { await api.post(`/api/bugs/${bug.id}/fix`); setMsg("Sent to the Patcher. Watch progress in Live monitor."); state.reload(); }
          catch (e) { setMsg(e.message); }
        }
        async function pdf() { const { exportBugPdf } = await import("@/lib/pdf"); exportBugPdf({ bug, patch, scan }); }
        return (
          <>
            <div className="flex items-start justify-between mb-4 gap-4">
              <div className="min-w-0">
                <Link to="/explorer" className="font-mono text-[11px] text-text-dim hover:text-signal">← Error explorer</Link>
                <div className="font-mono text-[11px] text-text-dim mt-1">{bug.key}</div>
                <h2 className="font-display text-[19px] font-semibold mt-0.5 break-words">{bug.title}</h2>
                <p className="mt-1.5 text-[12.5px] text-text-muted flex items-center gap-1.5 flex-wrap">
                  <Badge variant={sev.variant}>{sev.label}</Badge><Badge variant={st.variant}>{st.label}</Badge>
                  {TYPE_LABEL[bug.type]}{bug.page ? ` · ${bug.page}` : ""} · detected {timeAgo(bug.detectedAt)}{scan ? ` · scan #${scan.number}` : ""}
                </p>
              </div>
              <div className="flex gap-2 flex-shrink-0">
                <Button variant="ghost" size="sm" onClick={pdf}>Download PDF</Button>
                <Button variant="ghost" size="sm" onClick={() => download(`/api/bugs/${bug.id}/report`, `${bug.key}.html`)}>HTML report</Button>
                <Button size="sm" disabled={!bug.location || bug.status === "ignored" || busy} onClick={send}>Send to Patcher</Button>
              </div>
            </div>
            {msg && <div className="mb-4 text-[12.5px] text-text-muted bg-panel-raised border border-hairline rounded-md px-3 py-2">{msg}</div>}

            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-4 min-w-0">
                <Card>
                  <CardTitle>Screenshot at time of failure</CardTitle>
                  {bug.screenshot ? <img src={API_URL + bug.screenshot} alt={`Screenshot of ${bug.page}`} className="w-full rounded-md border border-hairline" />
                    : <div className="h-[120px] rounded-md flex items-center justify-center text-text-dim text-[12px] bg-panel-raised">{bug.source === "static" ? "Static finding: no page screenshot" : "No screenshot captured"}</div>}
                </Card>
                <Card>
                  <CardTitle>Description</CardTitle>
                  <p className="text-[13px] text-text-muted leading-relaxed">{bug.description}</p>
                  {bug.rootCause && <><div className="text-[11px] font-mono uppercase tracking-wide text-text-dim mt-4 mb-1">Root cause</div><p className="text-[13px] leading-relaxed">{bug.rootCause}</p></>}
                </Card>
                {(bug.domSnapshot || bug.stack) && (
                  <Card>
                    <CardTitle>{bug.domSnapshot ? "DOM snapshot" : "Stack trace"}</CardTitle>
                    <pre className="font-mono text-[11px] text-text-muted whitespace-pre-wrap break-all">{bug.domSnapshot ?? bug.stack}</pre>
                  </Card>
                )}
              </div>

              <div className="flex flex-col gap-4 min-w-0">
                <Card>
                  <CardTitle>Location</CardTitle>
                  <div className="font-mono text-[12.5px] text-signal break-all">{loc(bug.location)}</div>
                  {bug.location && <div className="text-[12px] text-text-dim mt-1.5">via {bug.location.method} · confidence {bug.location.confidence}</div>}
                </Card>
                <Card>
                  <CardTitle>Suggested fix</CardTitle>
                  {patch?.diff ? (
                    <>
                      <p className="text-[12.5px] text-text-muted mb-2.5">{patch.attempts.at(-1)?.explanation ?? "Patch drafted by the Patcher agent."}</p>
                      <DiffView diff={patch.diff} />
                      <div className="flex gap-2 mt-3">
                        <Button variant="ghost" size="sm" onClick={() => download(`/api/patches/${patch.id}/diff`, `${bug.key}.patch`)}>Download .patch</Button>
                        {patch.prUrl && <a href={patch.prUrl} target="_blank" rel="noreferrer"><Button variant="ghost" size="sm">View PR #{patch.prNumber} →</Button></a>}
                      </div>
                    </>
                  ) : <div className="text-[12.5px] text-text-dim">{patch?.status === "no-patch" ? "No safe automatic fix could be generated for this bug." : "No patch yet. Use “Send to Patcher”."}</div>}
                </Card>
                <Card>
                  <CardTitle>Pipeline status</CardTitle>
                  <div className="flex flex-col gap-2.5">
                    <Row label="Localized" ok={Boolean(bug.location)} text={bug.location ? "Done" : "Not mapped"} />
                    <Row label="Patch drafted" ok={Boolean(patch?.diff)} text={patch ? PATCH_STATUS[patch.status]?.label : "Pending"} />
                    <Row label="Verified" ok={bug.status === "verified"} text={bug.status === "verified" ? "Verified" : "Pending"} />
                  </div>
                </Card>
              </div>
            </div>
          </>
        );
      }}
    </Async>
  );
}
