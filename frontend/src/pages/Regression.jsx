import { useState } from "react";
import { Link } from "react-router-dom";
import { Card, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/select";
import { Async, Empty } from "@/components/states";
import { useApi } from "@/lib/hooks";
import { SEV } from "@/lib/format";

function Column({ title, tone, bugs, hint }) {
  return (
    <Card>
      <div className="flex items-center justify-between mb-3"><CardTitle className="mb-0">{title}</CardTitle><Badge variant={tone}>{bugs.length}</Badge></div>
      {bugs.length === 0 && <div className="text-[12.5px] text-text-dim">{hint}</div>}
      <div className="flex flex-col gap-2.5">
        {bugs.map((b) => (
          <Link key={b.id} to={`/explorer/${b.id}`} className="block rounded-md border border-hairline px-3 py-2 hover:border-signal">
            <div className="flex items-center gap-2"><Badge variant={SEV[b.severity].variant}>{SEV[b.severity].label}</Badge><span className="font-mono text-[10.5px] text-text-dim">{b.key}</span></div>
            <div className="text-[12.5px] mt-1 line-clamp-2">{b.title}</div>
            {b.page && <div className="font-mono text-[10.5px] text-text-dim mt-0.5">{b.page}</div>}
          </Link>
        ))}
      </div>
    </Card>
  );
}

export default function Regression() {
  const [scanId, setScanId] = useState("");
  const state = useApi(`/api/regression${scanId ? `?scanId=${scanId}` : ""}`, { interval: 8000 });
  return (
    <Async state={state} empty={(d) => !d.scan && <Empty title="No completed scans">Run at least two scans of the same repository to compare them.</Empty>}>
      {(d) => (
        <>
          <div className="flex items-end justify-between mb-4">
            <div>
              <h2 className="font-display text-[19px] font-semibold">Regression view</h2>
              <p className="text-[12.5px] text-text-dim mt-0.5">{d.previous ? `Scan #${d.scan.number} compared with scan #${d.previous.number}` : `Scan #${d.scan.number} is the first scan of this repository, so there is nothing to compare yet.`}</p>
            </div>
            <Select aria-label="Scan" className="w-[160px] py-1.5" value={scanId || d.scan.id} onChange={(e) => setScanId(e.target.value)}>
              {d.scans.map((s) => <option key={s.id} value={s.id}>Scan #{s.number}</option>)}
            </Select>
          </div>
          {d.previous ? (
            <div className="grid grid-cols-3 gap-4 items-start">
              <Column title="New bugs" tone="crit" bugs={d.new} hint="No new bugs. Nothing regressed." />
              <Column title="Recurring" tone="high" bugs={d.recurring} hint="Nothing carried over." />
              <Column title="Resolved" tone="pass" bugs={d.resolved} hint="No bugs resolved since last scan." />
            </div>
          ) : <Empty title="Baseline scan">Run another scan of the same repository (after a fix or a new commit) to see what is new, recurring and resolved.</Empty>}
        </>
      )}
    </Async>
  );
}
