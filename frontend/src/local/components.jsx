import { HOSTED } from "./environment.mjs";
import { useEffect, useId, useRef } from "react";
import {
  Box,
  Check,
  ChevronRight,
  CircleCheck,
  CircleDot,
  Code2,
  Fingerprint,
  Layers3,
  LoaderCircle,
  Radar,
  ShieldCheck,
  X,
} from "lucide-react";

export const STAGES = [
  ["explorer", "Explore", Radar, "Browser investigation"],
  ["localizer", "Localize", Fingerprint, "Source + static analysis"],
  ["patcher", "Patch", Code2, "Targeted code changes"],
  ["verifier", "Verify", ShieldCheck, "Baseline + patched tests"],
];
export function Brand({ compact = false }) {
  return (
    <span className={`brand ${compact ? "brand-compact" : ""}`}>
      <span className="brand-symbol">
        <Layers3 size={compact ? 19 : 25} strokeWidth={1.7} />
      </span>
      {!compact && (
        <>
          <span>
            causix<span className="brand-ai">AI</span>
          </span>
          <span className="version">{HOSTED ? "SOURCE" : "LOCAL"}</span>
        </>
      )}
    </span>
  );
}
export function Badge({ children, tone = "neutral" }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}
export function Status({ value }) {
  const good = ["verified", "completed", "done"].includes(value),
    bad = ["failed", "fail"].includes(value),
    busy = ["running", "queued", "retrying", "verification-pending"].includes(
      value,
    );
  const label =
    {
      verified: "Verified on branch",
      "needs-review": "Needs review",
      "patch-drafted": "Patch drafted",
      localized: "Source mapped",
      open: "Detected",
      "verification-pending": "Verifying",
      "no-patch": "Manual review",
    }[value] ||
    value ||
    "Waiting";
  return (
    <Badge tone={good ? "green" : bad ? "red" : busy ? "violet" : "neutral"}>
      {busy ? (
        <LoaderCircle size={12} className="spin" />
      ) : good ? (
        <Check size={12} />
      ) : null}
      {label}
    </Badge>
  );
}
export function Empty({ icon: Icon = Box, title, children, action }) {
  return (
    <div className="empty">
      <span className="empty-symbol">
        <Icon size={30} strokeWidth={1.5} />
      </span>
      <h3>{title}</h3>
      <p>{children}</p>
      {action}
    </div>
  );
}
export function PageHeading({
  eyebrow,
  title,
  children,
  action,
  headingLevel = 1,
}) {
  const Heading = headingLevel === 2 ? "h2" : "h1";
  return (
    <div className="page-heading">
      <div>
        <span className="eyebrow">{eyebrow}</span>
        <Heading>{title}</Heading>
        {children && <p>{children}</p>}
      </div>
      {action}
    </div>
  );
}
export function PanelHeading({ icon: Icon, title, children }) {
  return (
    <div className="panel-heading">
      <h3>
        {Icon && <Icon size={18} />}
        {title}
      </h3>
      {children}
    </div>
  );
}
export function Modal({ title, subtitle, onClose, children, wide = false, className = "", eyebrow = "CHAIN OF EVIDENCE" }) {
  const ref = useRef(null),
    id = useId();
  useEffect(() => {
    const dialog = ref.current,
      previous = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      previous?.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      className={`modal ${wide ? "modal-wide" : ""} ${className}`}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="modal-body">
        <div className="modal-title">
          <div>
            <span className="eyebrow">{eyebrow}</span>
            <h2 id={id}>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button
            className="icon-button"
            onClick={onClose}
            aria-label="Close dialog"
          >
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export function Pipeline({ stages = [], onOpen }) {
  return (
    <div className="pipeline">
      {STAGES.map(([name, title, Icon, detail], i) => {
        const stage = stages.find((s) => s.name === name);
        return (
          <button
            key={name}
            className={`pipeline-stage stage-${i} ${stage?.status === "running" ? "stage-running" : ""}`}
            onClick={onOpen}
            disabled={!onOpen}
          >
            <span className="stage-symbol">
              <Icon size={23} strokeWidth={1.6} />
              {stage?.status === "done" && (
                <i>
                  <Check size={10} />
                </i>
              )}
            </span>
            <span>
              <strong>{title}</strong>
              <small>{stage?.detail || detail}</small>
            </span>
            {i < 3 && <ChevronRight size={16} className="stage-chevron" />}
          </button>
        );
      })}
    </div>
  );
}
export function Readiness({ runtime, checking, onCheck, compact = false }) {
  return (
    <section
      className={`panel readiness ${compact ? "readiness-compact" : ""}`}
    >
      <div className="readiness-top">
        <div>
          <span
            className={`readiness-symbol ${runtime?.ready ? "ready-symbol" : ""}`}
          >
            {checking ? (
              <LoaderCircle size={20} className="spin" />
            ) : runtime?.ready ? (
              <ShieldCheck size={20} />
            ) : (
              <CircleDot size={20} />
            )}
          </span>
          <div>
            <h3>
              {!runtime
                ? "Checking your workspace"
                : runtime.ready
                  ? "Your workspace is ready"
                  : "A few things need attention"}
            </h3>
            <p>
              {runtime?.ready
                ? HOSTED ? "Source analysis is ready. Scans and reports are private to your account." : "Local execution. Isolated previews. No cloud account required."
                : "Resolve the checks below before launching an investigation."}
            </p>
          </div>
        </div>
        <button
          className="button button-secondary"
          disabled={checking}
          onClick={onCheck}
        >
          {checking ? "Checking…" : "Recheck"}
        </button>
      </div>
      <div className="readiness-checks">
        {runtime?.checks.map((check) => (
          <div
            key={check.id}
            className={check.ok ? "check-good" : "check-missing"}
          >
            {check.ok ? <CircleCheck size={15} /> : <CircleDot size={15} />}
            <span>{check.name}</span>
            {!check.ok && <p>{check.detail}</p>}
          </div>
        ))}
      </div>
      {!runtime?.ready && !HOSTED && (
        <div className="readiness-help">
          First time here? Run <code>npm run setup</code> once, start Docker
          Desktop, then choose Recheck.
        </div>
      )}
    </section>
  );
}
export function Diff({ diff }) {
  return (
    <div
      className="diff"
      tabIndex={0}
      role="region"
      aria-label="Unified patch diff"
    >
      {(diff || "").split("\n").map((line, i) => (
        <div
          key={i}
          className={
            line.startsWith("+") && !line.startsWith("+++")
              ? "diff-add"
              : line.startsWith("-") && !line.startsWith("---")
                ? "diff-remove"
                : line.startsWith("@@")
                  ? "diff-range"
                  : ""
          }
        >
          <span>{i + 1}</span>
          <code>{line || " "}</code>
        </div>
      ))}
    </div>
  );
}
export const date = (value) =>
  value
    ? new Date(value).toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";
export const duration = (scan) =>
  !scan?.finishedAt
    ? "In progress"
    : `${Math.round((Date.parse(scan.finishedAt) - Date.parse(scan.startedAt)) / 1000)}s`;
export const projectName = (scan) =>
  scan?.projectName ||
  scan?.repoUrl?.replace("https://github.com/", "") ||
  "Local project";
