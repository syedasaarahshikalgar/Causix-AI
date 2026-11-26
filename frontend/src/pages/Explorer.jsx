import { useNavigate, useSearchParams } from "react-router-dom";
import { Search } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/select";
import { Table, Th, Td, Tr } from "@/components/ui/table";
import { Async, Empty } from "@/components/states";
import { useApi } from "@/lib/hooks";
import { BUG_STATUS, SEV, TYPE_LABEL, loc, timeAgo } from "@/lib/format";

const CHIPS = [["", "All"], ["runtime", "Runtime"], ["static", "Static"], ["unmapped", "Unmapped"]];

export default function Explorer() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const get = (k) => params.get(k) ?? "";
  const set = (k, v) => setParams((p) => { const n = new URLSearchParams(p); v ? n.set(k, v) : n.delete(k); return n; }, { replace: true });
  const chip = get("view");
  const qs = new URLSearchParams();
  for (const k of ["severity", "status", "q"]) if (get(k)) qs.set(k, get(k));
  if (chip === "runtime" || chip === "static") qs.set("source", chip);
  const state = useApi(`/api/bugs?${qs}`, { interval: 5000 });

  return (
    <>
      <div className="flex items-end justify-between mb-4 gap-4">
        <div>
          <h2 className="font-display text-[19px] font-semibold">Error explorer</h2>
          <p className="text-[12.5px] text-text-dim mt-0.5">{state.data ? `${state.data.bugs.length} findings${state.data.scan ? ` in scan #${state.data.scan.number}` : ""}` : "Loading…"}</p>
        </div>
        <div className="flex gap-2 items-center">
          <div className="flex items-center gap-2 bg-panel border border-hairline rounded-md px-2.5 py-1.5 w-[220px] text-text-dim">
            <Search className="w-3.5 h-3.5" />
            <input aria-label="Filter findings" value={get("q")} onChange={(e) => set("q", e.target.value)} placeholder="Filter…" className="bg-transparent text-[12px] text-text w-full outline-none" />
          </div>
          <Select aria-label="Severity" className="w-[130px] py-1.5" value={get("severity")} onChange={(e) => set("severity", e.target.value)}>
            <option value="">All severities</option>{Object.entries(SEV).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </Select>
          <Select aria-label="Status" className="w-[140px] py-1.5" value={get("status")} onChange={(e) => set("status", e.target.value)}>
            <option value="">All statuses</option>{Object.entries(BUG_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </Select>
        </div>
      </div>

      <div className="flex gap-2 mb-4">
        {CHIPS.map(([v, label]) => <button key={v} onClick={() => set("view", v)}><Badge variant={chip === v ? "med" : "low"} className="cursor-pointer">{label}</Badge></button>)}
      </div>

      <Async state={state} empty={(d) => d.bugs.length === 0 && <Empty title={d.scan ? "No findings match" : "No scans yet"}>{d.scan ? "Try clearing a filter." : "Run a scan from New scan to populate this list."}</Empty>}>
        {(d) => {
          const rows = chip === "unmapped" ? d.bugs.filter((b) => !b.location) : d.bugs;
          return (
            <Card className="p-0 overflow-x-auto">
              <Table>
                <thead><tr><Th>Severity</Th><Th>Bug</Th><Th>Page</Th><Th>Source</Th><Th>Location</Th><Th>Status</Th><Th>Detected</Th></tr></thead>
                <tbody>
                  {rows.map((b) => (
                    <Tr key={b.id} onClick={() => navigate(`/explorer/${b.id}`)}>
                      <Td><Badge variant={SEV[b.severity].variant}>{SEV[b.severity].label}</Badge></Td>
                      <Td className="max-w-[340px]"><div className="truncate" title={b.title}>{b.title}</div><div className="font-mono text-[10.5px] text-text-dim">{b.key}</div></Td>
                      <Td className="font-mono text-text-muted">{b.page ?? "—"}</Td>
                      <Td className="font-mono text-text-muted">{TYPE_LABEL[b.type] ?? b.type}</Td>
                      <Td className="font-mono text-[12px] text-text-muted">{loc(b.location)}</Td>
                      <Td><Badge variant={BUG_STATUS[b.status].variant}>{BUG_STATUS[b.status].label}</Badge></Td>
                      <Td className="font-mono text-text-muted whitespace-nowrap">{timeAgo(b.detectedAt)}</Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </Card>
          );
        }}
      </Async>
    </>
  );
}
