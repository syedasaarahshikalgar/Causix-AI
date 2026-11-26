import { cn } from "@/lib/utils";

/** Renders a unified diff with red/green lines. */
export function DiffView({ diff, className }) {
  if (!diff) return null;
  const lines = diff.split("\n").filter((l) => !l.startsWith("Index:") && !l.startsWith("====="));
  return (
    <pre className={cn("font-mono text-[11.5px] leading-relaxed border border-hairline rounded-md overflow-x-auto", className)}>
      {lines.map((l, i) => (
        <div key={i} className={cn("px-3 whitespace-pre", l.startsWith("+") && !l.startsWith("+++") ? "bg-pass-dim text-pass" : l.startsWith("-") && !l.startsWith("---") ? "bg-crit-dim text-crit" : l.startsWith("@@") ? "bg-signal-dim text-signal" : "text-text-muted")}>{l || " "}</div>
      ))}
    </pre>
  );
}
