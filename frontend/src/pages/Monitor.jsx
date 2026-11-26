import { useEffect, useRef } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { PipelineRail } from "@/components/PipelineRail";
import { Empty, Loading } from "@/components/states";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useApi, useLive } from "@/lib/hooks";
import { clock, repoName } from "@/lib/format";

const agentColor = { explorer: "text-[#6EA0FF]", localizer: "text-[#C084FC]", patcher: "text-[#F5B14C]", verifier: "text-[#4ADE80]", system: "text-[#9AA4B2]", chat: "text-[#9AA4B2]" };
const toneColor = { ok: "text-[#4ADE80]", error: "text-[#F87171]", info: "text-[#C9D1DC]" };

export default function Monitor() {
  const [params] = useSearchParams();
  const dash = useApi("/api/dashboard", { interval: 4000 });
  const scanId = params.get("scan") ?? dash.data?.running?.id ?? dash.data?.latest?.id;
  const scan = useApi(scanId ? `/api/scans/${scanId}` : null, { interval: 3000 });
  const { events, stages, connected } = useLive(scanId);
  const box = useRef(null);

  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [events.length]);

  if (dash.loading && !dash.data) return <Loading />;
  if (!scanId) return <Empty title="Nothing to monitor" action={<Link to="/launcher"><Button>Start a scan</Button></Link>}>Start a scan and the agents' live feed will stream here.</Empty>;
  const s = scan.data;
  const running = s?.status === "running" || s?.status === "queued";

  return (
    <>
      <div className="flex items-center justify-between mb-3">
        <div className="text-[12.5px] text-text-dim font-mono">{s ? `scan #${s.number} · ${repoName(s.repoUrl)} · ${s.status}` : "loading…"}</div>
        {running && <Button variant="ghost" size="sm" onClick={() => api.post(`/api/scans/${scanId}/cancel`)}>Cancel scan</Button>}
      </div>
      {stages && <PipelineRail nodes={stages} title={null} />}
      {s?.error && <div className="mb-4 text-[12.5px] text-crit bg-crit-dim border border-crit/30 rounded-md px-3 py-2">{s.error}</div>}

      <div className="bg-[#0F1318] border border-hairline rounded-lg font-mono text-[12px] overflow-hidden">
        <div className="flex items-center gap-2 px-3.5 py-2.5 border-b border-[#232A33]">
          <span className="w-2.5 h-2.5 rounded-full bg-[#F87171]" /><span className="w-2.5 h-2.5 rounded-full bg-[#F5B14C]" /><span className="w-2.5 h-2.5 rounded-full bg-[#4ADE80]" />
          <span className="text-[#8A93A1] ml-1.5">{events.length} events · {connected ? "live via Socket.io" : "offline, retrying…"}</span>
        </div>
        <div ref={box} className="p-3.5 h-[380px] overflow-y-auto leading-loose">
          {events.length === 0 && <div className="text-[#8A93A1]">Waiting for the first agent message…</div>}
          {events.map((e, i) => (
            <div key={i} className="flex gap-2.5">
              <span className="text-[#6B7380] flex-shrink-0">{clock(e.time)}</span>
              <span className={`flex-shrink-0 w-[92px] font-semibold ${agentColor[e.agent] ?? "text-[#9AA4B2]"}`}>{e.agent}</span>
              <span className={toneColor[e.level] ?? toneColor.info}>{e.message}</span>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
