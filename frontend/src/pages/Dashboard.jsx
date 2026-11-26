import { Link } from "react-router-dom";
import { Plus } from "lucide-react";
import { Card, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PipelineRail } from "@/components/PipelineRail";
import { Async, Empty } from "@/components/states";
import { useApi } from "@/lib/hooks";
import { SCAN_STATUS, duration, repoName, timeAgo } from "@/lib/format";

const SEV_COLOR = { critical: "var(--color-crit)", high: "var(--color-warn)", medium: "var(--color-signal)", low: "var(--color-hairline)" };
const ACT = { fixed: ["pass", "Fixed"], found: ["crit", "Found"], failed: ["crit", "Fix failed"], review: ["med", "Review"] };

export default function Dashboard() {
  const state = useApi("/api/dashboard", { interval: 4000 });
  return (
    <Async
      state={state}
      empty={(d) => d.scanCount === 0 && (
        <Empty title="No scans yet" action={<Link to="/launcher"><Button><Plus className="w-4 h-4" />Start your first scan</Button></Link>}>
          Point Causix at a repository and the agents will find, localize, patch and verify bugs for you.
        </Empty>
      )}
    >
      {(d) => {
        const { latest, counts } = d;
        const st = SCAN_STATUS[latest?.status] ?? SCAN_STATUS.queued;
        const max = Math.max(1, ...d.trend.map((t) => t.total));
        return (
          <>
            <div className="grid grid-cols-4 gap-4 mb-5">
              <Card><CardTitle>Open bugs</CardTitle><div className="font-display text-[30px] font-semibold leading-none">{counts.open}</div><div className="font-mono text-[11px] mt-2 text-text-dim">{counts.total} found in latest scan</div></Card>
              <Card><CardTitle>Critical severity</CardTitle><div className="font-display text-[30px] font-semibold leading-none text-crit">{counts.bySeverity.critical}</div><div className="font-mono text-[11px] mt-2 text-text-dim">{counts.bySeverity.high} high · {counts.bySeverity.medium} medium</div></Card>
              <Card><CardTitle>Auto-fixed &amp; verified</CardTitle><div className="font-display text-[30px] font-semibold leading-none text-pass">{d.allVerified}</div><div className="font-mono text-[11px] mt-2 text-pass">{counts.verified} in latest scan</div></Card>
              <Card><CardTitle>Latest scan</CardTitle><Badge variant={st.variant} dot className="mt-1.5">{st.label}</Badge><div className="font-mono text-[11px] mt-2 text-text-dim truncate">{repoName(latest.repoUrl)} · {timeAgo(latest.startedAt)}{latest.finishedAt ? ` · ${duration(new Date(latest.finishedAt) - new Date(latest.startedAt))}` : ""}</div></Card>
            </div>

            <PipelineRail nodes={latest.stages} title={`Scan #${latest.number} pipeline`} />

            <div className="grid grid-cols-[2fr_1fr] gap-4">
              <Card>
                <CardTitle>Bugs by severity: last {d.trend.length || 0} scans</CardTitle>
                {d.trend.length === 0 ? <div className="text-[12.5px] text-text-dim py-8">Trend appears after the first scan completes.</div> : (
                  <div className="flex items-end gap-3.5 h-[170px] pt-2.5">
                    {d.trend.map((t) => (
                      <div key={t.id} className="flex flex-col items-center gap-2 flex-1 justify-end h-full">
                        <div className="flex flex-col-reverse w-[26px] rounded-[3px] overflow-hidden" style={{ height: `${(t.total / max) * 130}px` }} title={`${t.total} bugs`}>
                          {["critical", "high", "medium", "low"].map((s) => t[s] > 0 && <div key={s} style={{ flex: t[s], background: SEV_COLOR[s] }} />)}
                        </div>
                        <span className="font-mono text-[10px] text-text-dim">#{t.number}</span>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
              <Card>
                <CardTitle>Recent activity</CardTitle>
                <div className="flex flex-col gap-3.5 mt-1">
                  {d.activity.length === 0 && <div className="text-[12.5px] text-text-dim">Nothing yet.</div>}
                  {d.activity.map((a, i) => (
                    <div key={i} className="flex gap-2.5">
                      <Badge variant={ACT[a.kind][0]} className="h-fit whitespace-nowrap">{ACT[a.kind][1]}</Badge>
                      <div className="min-w-0"><div className="text-[12.5px] truncate" title={a.text}>{a.text}</div><div className="font-mono text-[10.5px] text-text-dim">{a.key} · {timeAgo(a.time)}</div></div>
                    </div>
                  ))}
                </div>
              </Card>
            </div>
          </>
        );
      }}
    </Async>
  );
}
