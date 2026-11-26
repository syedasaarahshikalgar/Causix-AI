import { useNavigate } from "react-router-dom";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, Th, Td, Tr } from "@/components/ui/table";
import { Async, Empty } from "@/components/states";
import { useApi } from "@/lib/hooks";
import { SCAN_STATUS, duration, repoName, timeAgo } from "@/lib/format";

export default function History() {
  const navigate = useNavigate();
  const state = useApi("/api/history", { interval: 6000 });
  return (
    <>
      <div className="mb-4"><h2 className="font-display text-[19px] font-semibold">History &amp; trends</h2><p className="text-[12.5px] text-text-dim mt-0.5">Every scan, newest first</p></div>
      <Async state={state} empty={(d) => d.length === 0 && <Empty title="No scans yet">Your scan history will build up here.</Empty>}>
        {(scans) => (
          <Card className="p-0 overflow-x-auto">
            <Table>
              <thead><tr><Th>Scan</Th><Th>Repository</Th><Th>Trigger</Th><Th>Found</Th><Th>Verified</Th><Th>Duration</Th><Th>Status</Th><Th>Started</Th></tr></thead>
              <tbody>
                {scans.map((s) => {
                  const st = SCAN_STATUS[s.status];
                  return (
                    <Tr key={s.id} onClick={() => navigate(`/monitor?scan=${s.id}`)}>
                      <Td className="font-mono">#{s.number}</Td>
                      <Td className="font-mono text-text-muted max-w-[220px] truncate" title={s.error ?? s.repoUrl}>{repoName(s.repoUrl)}</Td>
                      <Td className="text-text-muted">{s.trigger}</Td>
                      <Td className="font-mono">{s.counts?.total ?? "—"}</Td>
                      <Td className="font-mono">{s.counts?.verified ?? "—"}</Td>
                      <Td className="font-mono text-text-muted">{duration(s.durationMs)}</Td>
                      <Td><Badge variant={st.variant}>{st.label}</Badge></Td>
                      <Td className="font-mono text-text-muted whitespace-nowrap">{timeAgo(s.startedAt)}</Td>
                    </Tr>
                  );
                })}
              </tbody>
            </Table>
          </Card>
        )}
      </Async>
    </>
  );
}
