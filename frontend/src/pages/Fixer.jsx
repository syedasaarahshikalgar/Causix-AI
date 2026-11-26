import { useState } from "react";
import { Link } from "react-router-dom";
import { Card, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs } from "@/components/ui/tabs";
import { DiffView } from "@/components/DiffView";
import { Async, Empty } from "@/components/states";
import { useApi } from "@/lib/hooks";
import { PATCH_STATUS, timeAgo } from "@/lib/format";

const GROUPS = [
  ["Open", (p) => ["drafting", "retrying", "needs-review", "no-patch"].includes(p.status)],
  ["Verified", (p) => p.status === "verified"],
  ["Failed", (p) => p.status === "failed"],
];

export default function Fixer() {
  const state = useApi("/api/patches", { interval: 4000 });
  const [tab, setTab] = useState(0);
  const [sel, setSel] = useState(null);

  return (
    <>
      <div className="mb-4">
        <h2 className="font-display text-[19px] font-semibold">Code fixer</h2>
        <p className="text-[12.5px] text-text-dim mt-0.5">Generated patches, pull requests and verification outcomes</p>
      </div>
      <Async state={state} empty={(d) => d.patches.length === 0 && <Empty title="No patches yet">Patches appear here once the Patcher drafts fixes for localized bugs.</Empty>}>
        {(d) => {
          const list = d.patches.filter(GROUPS[tab][1]);
          const current = d.patches.find((p) => p.id === sel) ?? list[0];
          return (
            <>
              <Tabs tabs={GROUPS.map(([n, f]) => `${n} (${d.patches.filter(f).length})`)} onChange={(i) => { setTab(i); setSel(null); }} />
              <div className="grid grid-cols-2 gap-4">
                <div className="flex flex-col gap-3.5 min-w-0">
                  {list.length === 0 && <div className="text-[12.5px] text-text-dim">Nothing in this tab.</div>}
                  {list.map((p) => (
                    <Card key={p.id} className={`cursor-pointer ${current?.id === p.id ? "border-signal" : ""}`} onClick={() => setSel(p.id)}>
                      <div className="flex justify-between items-start gap-3">
                        <div className="min-w-0">
                          <div className="font-semibold text-[13.5px] truncate">{p.title}</div>
                          <div className="font-mono text-[11px] text-text-dim">{p.bugKey} · {p.file} · {timeAgo(p.createdAt)}</div>
                        </div>
                        <Badge variant={PATCH_STATUS[p.status]?.variant}>{PATCH_STATUS[p.status]?.label}</Badge>
                      </div>
                      {p.prUrl && <a href={p.prUrl} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="text-signal text-[12px] font-mono mt-2 inline-block">View PR #{p.prNumber} →</a>}
                    </Card>
                  ))}
                </div>
                {current && (
                  <div className="flex flex-col gap-4 min-w-0">
                    <Card>
                      <CardTitle>Diff · {current.bugKey}</CardTitle>
                      {current.diff ? <DiffView diff={current.diff} /> : <div className="text-[12.5px] text-text-dim">No diff was produced.</div>}
                      <Link to={`/explorer/${current.bugId}`} className="text-signal text-[12px] font-mono mt-2.5 inline-block">Open bug report →</Link>
                    </Card>
                    <Card>
                      <CardTitle>Retry history · {current.attempts.length} of 3 attempts used</CardTitle>
                      <div className="flex flex-col gap-3.5 mt-1.5">
                        {current.attempts.length === 0 && <div className="text-[12.5px] text-text-dim">Waiting for the first attempt…</div>}
                        {current.attempts.map((a) => (
                          <div key={a.attempt} className="flex gap-3">
                            <div className={`w-[26px] h-[26px] rounded-full border flex items-center justify-center font-mono text-[10px] flex-shrink-0 ${a.passed ? "border-pass text-pass bg-pass-dim" : "border-crit text-crit bg-crit-dim"}`}>{a.attempt}</div>
                            <div><div className="text-[12.5px] font-medium">Attempt {a.attempt}: {a.passed ? "verified" : "rejected"}</div><div className="text-[11.5px] text-text-dim">{a.reason}</div></div>
                          </div>
                        ))}
                      </div>
                    </Card>
                  </div>
                )}
              </div>
            </>
          );
        }}
      </Async>
    </>
  );
}
