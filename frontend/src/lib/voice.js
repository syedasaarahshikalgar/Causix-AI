// Voice commands through the browser's Web Speech API (Chrome/Edge). Commands run locally; nothing is sent to a server.
const ROUTES = [
  [/dashboard|home|overview/, "/"],
  [/new scan|launcher|start (a )?scan|run (a )?scan/, "/launcher"],
  [/monitor|live|agents?/, "/monitor"],
  [/explorer|errors?|bugs?|findings/, "/explorer"],
  [/fixer|fixes|patch(es)?/, "/fixer"],
  [/github|repository/, "/github"],
  [/regression/, "/regression"],
  [/history|trends?/, "/history"],
  [/settings|guardrails/, "/settings"],
];

function githubRepoUrl(value) {
  const spoken = value.trim().replace(/^[`'"]|[`'"]$/g, "").replace(/[.,!?]+$/, "");
  const githubUrl = spoken.match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/(.+)$/i);
  const path = githubUrl?.[1] ?? spoken;
  const parts = path.split("/").filter(Boolean);
  if (parts.length < 2) return null;

  const owner = parts[0];
  const repo = parts[1].replace(/\.git$/i, "");
  if (!/^[\w.-]+$/.test(owner) || !/^[\w.-]+$/.test(repo)) return null;
  if (!githubUrl && parts.length !== 2) return null;
  return `https://github.com/${owner}/${repo}`;
}

/** text -> scan | navigate | ask voice action */
export function parseCommand(raw) {
  const t = raw.toLowerCase().trim().replace(/[.!?]$/, "");
  const scan = t.match(/^(?:please\s+)?(?:run|start)\s+(?:a\s+)?scan(?:\s+(?:on\s+)?(?:repo(?:sitory)?\s+)?)?(.+)$/);
  if (scan) {
    const repoUrl = githubRepoUrl(scan[1]);
    if (repoUrl) return { kind: "scan", repoUrl };
  }
  const sev = t.match(/\b(critical|high|medium|low)\b/);
  if (sev && /(show|filter|list)/.test(t)) return { kind: "navigate", to: `/explorer?severity=${sev[1]}`, say: `Showing ${sev[1]} bugs` };
  const bug = t.match(/bug\s*(?:number\s*)?(\d{4})/);
  if (bug) return { kind: "navigate", to: `/explorer?q=BUG-${bug[1]}`, say: `Looking for BUG-${bug[1]}` };
  if (/^(ask|tell me|what|why|how|explain)/.test(t)) return { kind: "ask", text: raw };
  if (/^(open|go to|show|take me to|navigate to)/.test(t) || ROUTES.some(([re]) => re.test(t))) {
    const hit = ROUTES.find(([re]) => re.test(t));
    if (hit) return { kind: "navigate", to: hit[1], say: `Opening ${hit[1] === "/" ? "dashboard" : hit[1].slice(1)}` };
  }
  return { kind: "ask", text: raw };
}

export const voiceSupported = () => typeof window !== "undefined" && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

export function listen({ onResult, onEnd, onError }) {
  const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
  const rec = new Rec();
  rec.lang = "en-US";
  rec.interimResults = false;
  rec.onresult = (e) => onResult(e.results[0][0].transcript);
  rec.onerror = (e) => onError?.(e.error);
  rec.onend = () => onEnd?.();
  rec.start();
  return rec;
}
