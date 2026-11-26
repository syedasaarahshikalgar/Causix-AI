import { Loader2, AlertTriangle, Inbox } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export function Loading({ label = "Loading…" }) {
  return <div className="flex items-center gap-2 text-text-dim text-[13px] py-10 justify-center"><Loader2 className="w-4 h-4 animate-spin" />{label}</div>;
}

export function ErrorNote({ error, onRetry }) {
  return (
    <Card className="flex items-start gap-3 border-crit/30 bg-crit-dim">
      <AlertTriangle className="w-4 h-4 text-crit mt-0.5 flex-shrink-0" />
      <div className="flex-1">
        <div className="text-[13px] font-medium text-crit">{error?.offline ? "Backend not reachable" : "Something went wrong"}</div>
        <div className="text-[12.5px] text-text-muted mt-0.5">{error?.message}</div>
      </div>
      {onRetry && <Button variant="ghost" size="sm" onClick={onRetry}>Retry</Button>}
    </Card>
  );
}

export function Empty({ title, children, action }) {
  return (
    <Card className="flex flex-col items-center text-center py-12">
      <Inbox className="w-7 h-7 text-text-dim mb-3" />
      <div className="font-display font-semibold text-[15px]">{title}</div>
      <div className="text-[12.5px] text-text-dim mt-1 max-w-sm">{children}</div>
      {action && <div className="mt-4">{action}</div>}
    </Card>
  );
}

/** Render loading / error / content for a useApi result. */
export function Async({ state, children, empty }) {
  if (state.loading && !state.data) return <Loading />;
  if (state.error && !state.data) return <ErrorNote error={state.error} onRetry={state.reload} />;
  const emptyView = empty?.(state.data);
  return emptyView || children(state.data);
}
