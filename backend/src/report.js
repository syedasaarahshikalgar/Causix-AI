// Standalone HTML bug report (downloadable). No external assets, so it can be emailed or archived as is.
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function renderBugReport({ bug, scan, patch, screenshotDataUri }) {
  const last = patch?.attempts?.at(-1);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(bug.key)} · ${esc(bug.title)}</title>
<style>body{font:15px/1.6 system-ui,sans-serif;max-width:820px;margin:40px auto;padding:0 20px;color:#14171a}
h1{font-size:22px;margin:0 0 4px}.meta{color:#5b6472;font-size:13px}.pill{display:inline-block;padding:2px 10px;border-radius:99px;font-size:12px;background:#eef1f4;margin-right:6px}
.critical{background:#fde8e8;color:#b91c1c}.high{background:#fdf0dc;color:#b45309}.medium{background:#e3ecfd;color:#1d4ed8}
h2{font-size:14px;text-transform:uppercase;letter-spacing:.05em;color:#5b6472;margin:28px 0 8px}
pre{background:#f7f8fa;border:1px solid #e4e7ec;border-radius:8px;padding:12px;overflow:auto;font-size:12.5px}
img{max-width:100%;border:1px solid #e4e7ec;border-radius:8px}.add{color:#16a34a}.del{color:#dc2626}</style></head><body>
<div class="meta">Causix AI · bug report · generated ${esc(new Date().toISOString())}</div>
<h1>${esc(bug.key)}: ${esc(bug.title)}</h1>
<p><span class="pill ${esc(bug.severity)}">${esc(bug.severity)}</span><span class="pill">${esc(bug.type)}</span><span class="pill">${esc(bug.status)}</span></p>
<p class="meta">Page ${esc(bug.page ?? "n/a")} · detected ${esc(bug.detectedAt)}${scan ? ` · scan #${esc(scan.number)} of ${esc(scan.repoUrl)}` : ""}</p>
<h2>What happened</h2><p>${esc(bug.description)}</p>
${bug.rootCause ? `<h2>Root cause</h2><p>${esc(bug.rootCause)}</p>` : ""}
${bug.location ? `<h2>Location</h2><pre>${esc(bug.location.file)}${bug.location.line ? `:${esc(bug.location.line)}` : ""}  (${esc(bug.location.method)}, ${esc(bug.location.confidence)} confidence)</pre>` : ""}
${bug.stack ? `<h2>Stack</h2><pre>${esc(bug.stack)}</pre>` : ""}
${bug.domSnapshot ? `<h2>DOM snapshot</h2><pre>${esc(bug.domSnapshot)}</pre>` : ""}
${screenshotDataUri ? `<h2>Screenshot</h2><img alt="Screenshot at time of failure" src="${screenshotDataUri}">` : ""}
${patch?.diff ? `<h2>Suggested fix · ${esc(patch.status)}${patch.prUrl ? ` · <a href="${esc(patch.prUrl)}">pull request</a>` : ""}</h2>
<pre>${patch.diff.split("\n").map((l) => (l.startsWith("+") && !l.startsWith("+++") ? `<span class="add">${esc(l)}</span>` : l.startsWith("-") && !l.startsWith("---") ? `<span class="del">${esc(l)}</span>` : esc(l))).join("\n")}</pre>
${last ? `<p class="meta">Verification: ${esc(last.reason)}</p>` : ""}` : ""}
</body></html>`;
}
