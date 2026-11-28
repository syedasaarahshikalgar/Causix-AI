import express from 'express';
import { birthdayLetter } from '../backend/src/personal/birthday.js';
import crypto from 'node:crypto';
import { z, ZodError } from 'zod';
import { configuredDatabase, fail, sessionAge } from './database.js';
import { analyzeSources, validateFiles, inspectSources, HOSTED_LIMITS, safePath, textSource } from './analysis.js';
import { LocalScanRequestSchema, ScanRunSchema } from '../shared/schemas.js';
import { createHostedAi, AI_LIMITS } from './ai.js';

const cookieName = 'causix_hosted_session';
const wrap = handler => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
const token = req => String(req.headers.cookie || '').split(';').map(v => v.trim()).find(v => v.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1);
const safeProject = ({ files: _files, ...project }) => project;
const id = prefix => `${prefix}_${crypto.randomUUID()}`;
const sampleFiles = [
  { path: 'index.html', content: '<!doctype html>\n<html>\n<head><title>Orbit demo</title></head>\n<body>\n<h1>Orbit Pass</h1>\n<img src="missing-banner.png">\n<button></button>\n<a href="missing.html">View schedule</a>\n<a href="https://example.com" target="_blank">Visit partner</a>\n<script src="app.js"></script>\n</body></html>' },
  { path: 'app.js', content: 'const booking = {};\nconsole.log(booking.total);\ndebugger;\n' },
];
export async function githubFiles(repoUrl, directory = '') {
  const match = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(repoUrl || '');
  if (!match) throw fail(400, 'Use a public GitHub repository URL, such as https://github.com/owner/project.');
  const slug = `${match[1]}/${match[2]}`;
  const signal = AbortSignal.timeout(18000);
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'Causix-Source-Analyzer' };
  if (directory && !safePath(directory)) throw fail(400, 'Choose a valid frontend subdirectory.');
  const commitResponse = await fetch(`https://api.github.com/repos/${slug}/commits/HEAD`, { headers, signal, redirect: 'error' });
  if (!commitResponse.ok) throw fail(400, 'Could not read this public repository. Check visibility, or import its downloaded folder.');
  const commit = await commitResponse.json();
  if (!/^[a-f0-9]{40}$/.test(commit.sha)) throw fail(400, 'GitHub returned an invalid source revision.');
  const treeResponse = await fetch(`https://api.github.com/repos/${slug}/git/trees/${commit.sha}?recursive=1`, { headers, signal, redirect: 'error' });
  if (!treeResponse.ok) throw fail(400, treeResponse.status === 403 || treeResponse.status === 429 ? 'GitHub public API rate limit reached. Import the downloaded frontend folder instead.' : 'The public GitHub repository could not be read. Check the URL and visibility.');
  const tree = await treeResponse.json();
  if (tree.truncated) throw fail(400, 'This repository is too large. Import only its frontend folder.');
  const entries = (tree.tree || []).filter(f => f.type === 'blob' && f.mode !== '120000' && safePath(f.path) && (!directory || f.path.startsWith(`${directory}/`)));
  if (!entries.length || entries.length > HOSTED_LIMITS.maxFiles) throw fail(400, 'Hosted imports support up to 500 files. Import a smaller frontend folder.');
  const text = entries.filter(f => textSource(f.path));
  if (text.length > 80 || text.some(f => f.size > HOSTED_LIMITS.fileBytes) || text.reduce((n, f) => n + f.size, 0) > HOSTED_LIMITS.textBytes) throw fail(413, 'Choose a smaller public repository: up to 80 text files, 200 KiB each, and 2 MiB total.');
  const contents = new Map();
  for (let offset = 0; offset < text.length; offset += 6) {
    await Promise.all(text.slice(offset, offset + 6).map(async file => {
      const response = await fetch(`https://raw.githubusercontent.com/${slug}/${commit.sha}/${file.path.split('/').map(encodeURIComponent).join('/')}`, { signal, redirect: 'error' });
      if (!response.ok) throw fail(400, `Could not download ${file.path}. Import the frontend folder instead.`);
      // GitHub tree size is checked first; still cap the actual response.
      const reader = response.body.getReader(), chunks = []; let bytes = 0;
      try {
        while (true) { const part = await reader.read(); if (part.done) break; bytes += part.value.length; if (bytes > HOSTED_LIMITS.fileBytes) throw fail(413, 'GitHub source file exceeds 200 KiB.'); chunks.push(part.value); }
      } finally { await reader.cancel().catch(() => {}); }
      contents.set(file.path, Buffer.concat(chunks).toString('utf8'));
    }));
  }
  return { name: match[2], repoUrl: `https://github.com/${slug}`, files: validateFiles(entries.map(f => ({ path: f.path, content: contents.get(f.path) ?? null }))) };
}
export function createHostedApp(database, { ai = createHostedAi() } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use((req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (!['GET', 'HEAD'].includes(req.method) && req.headers.origin) {
      try { if (new URL(req.headers.origin).host !== req.headers.host) throw new Error(); }
      catch { return res.status(403).json({ error: 'Use this application’s own origin.' }); }
    }
    next();
  });
  app.use(express.json({ limit: HOSTED_LIMITS.bodyBytes }));
  app.use('/api', wrap(async (req, _res, next) => {
    await database.ready;
    req.user = await database.session(token(req));
    next();
  }));
  const cookie = req => ({ httpOnly: true, sameSite: 'lax', secure: req.secure || Boolean(process.env.VERCEL), path: '/', maxAge: sessionAge });
  app.get('/api/auth/session', (req, res) => res.json({ user: req.user, storage: 'libsql', workspace: 'private-user', mode: 'hosted' }));
  for (const action of ['signup', 'login']) app.post(`/api/auth/${action}`, wrap(async (req, res) => {
    await database.limit(`auth:${req.ip}`);
    const user = await database[action](req.body);
    await database.revoke(token(req));
    res.cookie(cookieName, await database.newSession(user), cookie(req));
    res.status(action === 'signup' ? 201 : 200).json({ user });
  }));
  app.post('/api/auth/logout', wrap(async (req, res) => {
    await database.revoke(token(req));
    res.clearCookie(cookieName, { ...cookie(req), maxAge: undefined });
    res.json({ ok: true });
  }));
  app.use('/api', (req, res, next) => req.user ? next() : res.status(401).json({ error: 'Please log in.' }));
  app.get('/api/personal/birthday', birthdayLetter);
  app.get('/api/auth/me', (req, res) => res.json({ user: req.user }));
  app.get('/api/runtime/status', (_req, res) => res.json({ mode: 'hosted', ready: true, checks: [{ id: 'storage', name: 'Private SQLite-compatible storage', ok: true }, { id: 'analysis', name: 'Source analyzer ready · no Docker required', ok: true }], limits: { maxFiles: 500, maxMiB: 2, maxPatches: 5, maxPages: 10, maxAttempts: AI_LIMITS.attempts, maxMinutes: 1 }, ai: ai.status() }));
  async function saveProject(input, owner, previous) {
    const files = validateFiles(input.files);
    const analysis = inspectSources(files, input.directory || '');
    const { selected: _selected, ...inspection } = analysis;
    const project = { ...previous, ...inspection, id: previous?.id || id('project'), name: String(input.name || previous?.name || 'Imported frontend').slice(0, 100), kind: input.kind || previous?.kind || 'import', repoUrl: input.repoUrl || previous?.repoUrl || null, directory: input.directory || '', files, createdAt: previous?.createdAt || new Date().toISOString() };
    await database.put('projects', project, owner);
    return safeProject(project);
  }
  app.post('/api/projects/import', wrap(async (req, res) => {
    await database.limit(`import:${req.user.uid}`, 15, 3600000);
    const input = z.object({ name: z.string().max(100), files: z.array(z.unknown()) }).parse(req.body);
    res.status(201).json(await saveProject(input, req.user.uid));
  }));
  app.get('/api/projects', wrap(async (req, res) => res.json((await database.list('projects', req.user.uid)).map(safeProject))));
  app.post('/api/projects/preflight', wrap(async (req, res) => {
    const input = z.object({ projectId: z.string().optional(), directory: z.string().max(300).optional(), source: z.object({ kind: z.enum(['sample', 'github']), repoUrl: z.string().max(300).optional() }).optional() }).parse(req.body);
    if (input.projectId) {
      const project = await database.get('projects', input.projectId, req.user.uid);
      return res.json(await saveProject({ ...project, directory: input.directory ?? project.directory }, req.user.uid, project));
    }
    await database.limit(`import:${req.user.uid}`, 15, 3600000);
    if (!input.source) throw fail(400, 'Select a project source first.');
    const source = input.source.kind === 'sample' ? { name: 'Orbit demo', files: sampleFiles } : await githubFiles(input.source.repoUrl, input.directory);
    res.json(await saveProject({ ...source, kind: input.source.kind, directory: input.directory }, req.user.uid));
  }));
  app.post('/api/scans', wrap(async (req, res) => {
    const request = LocalScanRequestSchema.parse(req.body);
    if (request.liveUrl) throw fail(400, 'Hosted mode analyzes uploaded source only. Use the local Docker mode for a running website.');
    await database.limit(`scan:${req.user.uid}`, 30, 3600000);
    const project = await database.get('projects', request.projectId, req.user.uid);
    const analysis = inspectSources(project.files, project.directory);
    if (!analysis.supported) throw fail(400, analysis.reason);
    const scanId = id('scan'), startedAt = new Date().toISOString();
    const result = analyzeSources({ files: analysis.selected, scanId, maxPatches: request.maxPatches });
    let assistance = { status: 'disabled', explained: 0, patches: 0 };
    if (request.allowAi) {
      if (ai.status().configured) {
        try {
          await database.limit(`ai:${req.user.uid}`, 20, 3600000);
          assistance = await ai.enhance({ result, files: analysis.selected, maxPatches: request.maxPatches });
        } catch (err) {
          if (err.status !== 429) throw err;
          assistance = { status: 'rate-limited', message: 'The hourly AI limit has been reached. Source analysis completed without AI.', explained: 0, patches: 0 };
        }
      } else assistance = { status: 'not-configured', message: 'Configure a Gemini or Groq key to enable AI assistance.', explained: 0, patches: 0 };
    }
    result.ai = assistance;
    const counts = { critical: 0, high: 0, medium: 0, low: 0, total: result.bugs.length };
    for (const bug of result.bugs) counts[bug.severity]++;
    counts.bySeverity = { critical: counts.critical, high: counts.high, medium: counts.medium, low: counts.low };
    counts.verified = 0;
    const projectKey = `${project.kind}|${project.repoUrl || project.name}|${project.directory}`;
    const previous = (await database.list('scans', req.user.uid)).find(s => s.status === 'completed' && s.projectKey === projectKey);
    const prior = previous ? await database.get('results', previous.id, req.user.uid) : null;
    const checkedFiles = new Set(result.filesAnalyzed);
    const nowPrints = new Set(result.bugs.map(b => b.fingerprint)), beforePrints = new Set((prior?.bugs || []).map(b => b.fingerprint));
    const regression = previous ? { previousScanId: previous.id, new: result.bugs.filter(b => !beforePrints.has(b.fingerprint)), recurring: result.bugs.filter(b => beforePrints.has(b.fingerprint)), resolved: prior.bugs.filter(b => checkedFiles.has(b.location?.file) && !nowPrints.has(b.fingerprint)) } : null;
    const details = ['Inspected uploaded source; no browser was run.', `Located findings directly in source files.${assistance.explained ? ` ${assistance.explained} explanations enhanced by ${assistance.provider}.` : ''}`, `${result.patches.filter(p => p.method === 'rule').length} rule-based and ${result.patches.filter(p => p.method === 'llm').length} AI suggestions. No Git branches created.`, 'Runtime verification unavailable in hosted mode.'];
    const scan = ScanRunSchema.parse({ id: scanId, number: await database.nextScanNumber(req.user.uid), hosted: true, local: false, mode: 'source', projectId: project.id, projectName: project.name, projectKey, projectDirectory: project.directory, adapter: project.adapter, repoUrl: project.repoUrl || 'source://imported', request, status: 'completed', startedAt, finishedAt: new Date().toISOString(), counts, pagesVisited: [], filesAnalyzed: result.filesAnalyzed, analysis: { browser: 'unavailable', audit: 'unavailable', static: 'completed', ai: assistance }, regression, stages: ['explorer', 'localizer', 'patcher', 'verifier'].map((name, index) => ({ name, status: index === 3 ? 'unavailable' : 'done', detail: details[index] })) });
    const events = details.map((message, index) => ({ scanId, agent: ['explorer', 'localizer', 'patcher', 'verifier'][index], message, time: startedAt, level: 'info', sequence: index + 1 }));
    if (request.allowAi) events.push({ scanId, agent: 'orchestrator', message: assistance.status === 'completed' ? `AI assistance used ${assistance.provider}; suggestions remain unverified.` : assistance.message || 'AI assistance was unavailable; source checks completed.', level: 'info', time: new Date().toISOString(), sequence: events.length + 1 });
    await database.put('results', { id: scanId, ...result, events }, req.user.uid);
    await database.put('scans', scan, req.user.uid);
    res.status(201).json(scan);
  }));
  app.get('/api/scans', wrap(async (req, res) => {
    const deleted = req.query.deleted === 'true';
    res.json((await database.list('scans', req.user.uid, { includeDeleted: deleted })).filter(scan => Boolean(scan.deletedAt) === deleted));
  }));
  app.delete('/api/scans/:id', wrap(async (req, res) => database.withLease(`ai:${req.params.id}`, async () => {
    const scan = await database.get('scans', req.params.id, req.user.uid);
    if (['queued', 'running'].includes(scan.status)) throw fail(409, 'Wait for this run to stop before removing it.');
    await database.put('scans', { ...scan, deletedAt: new Date().toISOString() }, req.user.uid);
    res.json({ ok: true });
  })));
  app.post('/api/scans/:id/restore', wrap(async (req, res) => database.withLease(`ai:${req.params.id}`, async () => {
    const scan = await database.get('scans', req.params.id, req.user.uid, { includeDeleted: true });
    await database.put('scans', { ...scan, deletedAt: null }, req.user.uid);
    res.json({ ok: true });
  })));
  app.post('/api/bugs/:id/fix', wrap(async (req, res) => {
    const input = z.object({ scanId: z.string().min(1), allowAi: z.literal(true) }).parse(req.body);
    const scan = await database.get('scans', input.scanId, req.user.uid);
    return database.withLease(`ai:${scan.id}`, async () => {
    const result = await database.get('results', scan.id, req.user.uid);
    const bug = result.bugs.find(b => b.id === req.params.id);
    if (!bug) throw fail(404, 'Finding not found.');
    if (!scan.request.allowAi) throw fail(409, 'AI was not enabled for this scan. Start a new scan with optional AI assistance enabled.');
    if (!ai.status().configured) throw fail(409, 'Configure GEMINI_API_KEY or GROQ_API_KEY to enable AI assistance.');
    const history = result.aiAttempts?.[bug.id] || [];
    const attemptsBefore = history.length;
    const limit = Math.min(scan.request.maxAttempts || 2, AI_LIMITS.attempts);
    if (history.length >= limit) throw fail(409, `The ${limit}-attempt AI suggestion budget for this finding is exhausted.`);
    if (!result.patches.some(p => p.bugId === bug.id) && result.patches.length >= scan.request.maxPatches) throw fail(409, 'This scan’s patch limit has been reached.');
    await database.limit(`ai:${req.user.uid}`, 20, 3600000);
    const project = await database.get('projects', scan.projectId, req.user.uid);
    const files = inspectSources(project.files, scan.projectDirectory).selected;
    const assistance = await ai.enhance({ result, files, maxPatches: scan.request.maxPatches, onlyBugId: bug.id });
    if ((result.aiAttempts?.[bug.id]?.length || 0) === attemptsBefore) {
      (result.aiAttempts ||= {})[bug.id] ||= [];
      result.aiAttempts[bug.id].push({ attempt: attemptsBefore + 1, at: new Date().toISOString(), method: 'llm', outcome: 'unavailable', passed: false, baselineReproduced: false, reason: assistance.message || 'No applicable AI patch was returned.' });
    }
    if (!assistance.patches) {
      const previousPatch = result.patches.find(p => p.bugId === bug.id);
      if (previousPatch) previousPatch.attempts.push(result.aiAttempts[bug.id].at(-1));
    }
    scan.analysis.ai = assistance;
    scan.stages = scan.stages.map(stage => stage.name === 'patcher' ? { ...stage, detail: `${result.patches.length} source suggestions. Runtime verification unavailable.` } : stage);
    result.ai = assistance;
    result.events.push({ scanId: scan.id, agent: 'patcher', message: assistance.patches ? `${bug.key}: AI suggestion generated; review required, no code executed.` : `${bug.key}: ${assistance.message || 'AI did not produce an applicable patch.'}`, time: new Date().toISOString(), sequence: result.events.length + 1, level: 'info' });
    await database.put('results', result, req.user.uid);
    await database.put('scans', scan, req.user.uid);
    res.json({ patch: assistance.patches ? result.patches.find(p => p.bugId === bug.id) : null, message: assistance.patches ? 'AI suggestion generated. Runtime verification has not been performed.' : assistance.message || 'No applicable patch was produced. Review the finding manually.' });
    });
  }));
  app.get('/api/scans/:id', wrap(async (req, res) => res.json(await database.get('scans', req.params.id, req.user.uid))));
  app.get('/api/scans/:id/events', wrap(async (req, res) => res.json((await database.get('results', req.params.id, req.user.uid)).events)));
  app.get('/api/scans/:id/report', wrap(async (req, res) => {
    const scan = await database.get('scans', req.params.id, req.user.uid), result = await database.get('results', scan.id, req.user.uid);
    const report = { version: 2, scan, ...result, regression: scan.regression };
    if (req.query.format === 'html') {
      const escaped = JSON.stringify(report, null, 2).replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' })[c]);
      res.setHeader('Content-Disposition', 'attachment; filename="causix-source-report.html"');
      return res.type('html').send(`<!doctype html><html lang="en"><meta charset="utf-8"><title>Causix source analysis</title><h1>Causix source analysis</h1><p>No browser, build, or runtime verification was executed.</p><pre style="white-space:pre-wrap">${escaped}</pre></html>`);
    }
    res.json(report);
  }));
  for (const kind of ['bugs', 'patches']) app.get(`/api/${kind}`, wrap(async (req, res) => {
    const scanId = z.string().min(1).parse(req.query.scanId);
    const scan = await database.get('scans', scanId, req.user.uid);
    const result = await database.get('results', scanId, req.user.uid);
    res.json({ [kind]: result[kind].map(record => ({ ...record, aiAttempts: result.aiAttempts?.[kind === 'bugs' ? record.id : record.bugId] || [] })), total: result[kind].length, scan });
  }));
  app.get('/api/patches/:id/diff', wrap(async (req, res) => {
    const runs = await database.list('scans', req.user.uid);
    for (const run of runs) {
      const patch = (await database.get('results', run.id, req.user.uid)).patches.find(p => p.id === req.params.id);
      if (patch) { res.setHeader('Content-Disposition', 'attachment; filename="suggested.patch"'); return res.type('text/plain').send(patch.diff); }
    }
    throw fail(404, 'Patch not found.');
  }));
  app.get('/api/regression', wrap(async (req, res) => {
    const scans = await database.list('scans', req.user.uid), scan = req.query.scanId ? await database.get('scans', req.query.scanId, req.user.uid) : scans[0];
    let previous = null;
    if (scan?.regression) {
      try { previous = await database.get('scans', scan.regression.previousScanId, req.user.uid); }
      catch (err) { if (err.status !== 404) throw err; }
    }
    res.json({ scan, previous, ...(scan?.regression || { new: [], recurring: [], resolved: [] }), scans });
  }));
  app.get('/api/github/status', (_req, res) => res.json({ connected: false, configured: false }));
  app.get('/api/settings', (_req, res) => res.json({ guardrails: { maxRequestsPerMinute: 60, maxRetries: AI_LIMITS.attempts, blockDestructive: true, respectRobots: true }, llm: ai.status() }));
  app.post('/api/chat', wrap(async (req, res) => {
    const input = z.object({ message: z.string().trim().min(1).max(2000), snippet: z.string().trim().min(1).max(8000), allowAi: z.literal(true) }).parse(req.body);
    if (!ai.status().configured) throw fail(409, 'Configure GEMINI_API_KEY or GROQ_API_KEY to enable snippet assistance.');
    await database.limit(`ai:${req.user.uid}`, 20, 3600000);
    const answer = await ai.explainSnippet(input);
    if (answer.status !== 'completed') throw fail(503, answer.message);
    res.json({ reply: answer.value, method: 'llm', provider: answer.provider, model: answer.model, verified: false });
  }));
  app.use('/api', (_req, res) => res.status(409).json({ error: 'This action requires local Docker mode. Hosted mode provides source analysis, private history, reports and patch suggestions.' }));
  app.use((err, _req, res, next) => {
    if (res.headersSent) return next(err);
    const status = err instanceof ZodError ? 400 : err.status || 500;
    if (status >= 500) console.error('Hosted request failed:', err.code || err.name);
    res.status(status).json({ error: err instanceof ZodError ? err.issues.map(i => i.message).join(' ') : status >= 500 && status !== 503 ? 'The hosted service could not complete this request. Recheck database configuration and try again.' : err.message });
  });
  return app;
}
let app;
export default function handler(req, res) {
  try {
    app ||= createHostedApp(configuredDatabase());
    const url = new URL(req.url, 'http://localhost');
    if (url.searchParams.has('path')) {
      const route = url.searchParams.get('path');
      url.searchParams.delete('path');
      req.url = `/api/${route}${url.search}`;
    }
    return app(req, res);
  } catch (err) { res.statusCode = err.status || 503; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ error: err.message })); }
}
