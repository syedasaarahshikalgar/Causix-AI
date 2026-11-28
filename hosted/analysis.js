import crypto from 'node:crypto';
import path from 'node:path';
import { Linter } from 'eslint';
import globals from 'globals';
import { parse } from 'parse5';
import { createPatch } from 'diff';
import { z } from 'zod';
import { BugSchema } from '../shared/schemas.js';

export const HOSTED_LIMITS = { maxFiles: 500, textBytes: 2 * 1024 * 1024, fileBytes: 200 * 1024, bodyBytes: 3500000 };
const ignored = /^(?:node_modules|\.git|dist|build|coverage|\.next|\.vercel|\.ssh|\.aws|\.cache|\.idea|__pycache__)$/i;
export function safePath(value) {
  return typeof value === 'string' && value.length <= 300 && !value.startsWith('/') && !value.includes('\\') && ![...value].some(c => c.charCodeAt(0) < 32) && value.split('/').every(p => p && p !== '.' && p !== '..' && !ignored.test(p) && !/^\.(?:env|npmrc|yarnrc)/i.test(p) && !/^(?:credentials\.json|secrets\.json|id_rsa|id_ed25519|\.netrc|\.git-credentials)$/i.test(p) && !/\.(?:pem|key|p12|pfx|sqlite3?|db)(?:-(?:wal|shm))?$/i.test(p));
}
const File = z.object({ path: z.string().refine(safePath, 'Unsafe or excluded source path.'), content: z.string().max(HOSTED_LIMITS.fileBytes).nullable() });
export function validateFiles(input) {
  const files = z.array(File).min(1).max(HOSTED_LIMITS.maxFiles).parse(input);
  if (new Set(files.map(f => f.path)).size !== files.length) throw Object.assign(new Error('Duplicate source paths are not allowed.'), { status: 400 });
  let bytes = 0;
  for (const file of files) {
    const size = Buffer.byteLength(file.content || '');
    if (size > HOSTED_LIMITS.fileBytes) throw Object.assign(new Error(`Source file ${file.path} exceeds 200 KiB.`), { status: 413 });
    bytes += size;
  }
  if (bytes > HOSTED_LIMITS.textBytes) throw Object.assign(new Error('Choose a smaller frontend: hosted analysis accepts up to 2 MiB of text source.'), { status: 413 });
  return files;
}
export const textSource = p => /\.(?:html?|css|[cm]?jsx?|json)$/i.test(p) && !/(?:^|\/)(?:package-lock|npm-shrinkwrap)\.json$/.test(p);
export function inspectSources(files, directory = '') {
  if (directory && !safePath(directory)) throw Object.assign(new Error('Choose a relative frontend directory without parent or secret folders.'), { status: 400 });
  const prefix = directory ? `${directory.replace(/\/$/, '')}/` : '';
  const selected = files.filter(f => f.path.startsWith(prefix)).map(f => ({ ...f, path: f.path.slice(prefix.length) }));
  const candidates = [...new Set(files.filter(f => /\/(?:package\.json|index\.html)$/.test(f.path)).map(f => path.posix.dirname(f.path)))].slice(0, 12);
  let pkg;
  try { pkg = JSON.parse(selected.find(f => f.path === 'package.json')?.content || '{}'); }
  catch { return { supported: false, reason: 'package.json is not valid JSON.', candidates }; }
  const packageShape = z.object({ dependencies: z.record(z.string(), z.string()).optional(), devDependencies: z.record(z.string(), z.string()).optional() }).passthrough();
  if (!packageShape.safeParse(pkg).success) return { supported: false, reason: 'package.json must be an object with dependency names mapped to version strings.', candidates };
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  const unsupported = ['next', 'nuxt', '@sveltejs/kit', 'express', 'fastify', 'koa', '@nestjs/core'].find(n => deps[n]);
  let reason;
  if (!selected.length) reason = 'No files were found in this project directory.';
  else if (unsupported) reason = `${unsupported} projects are outside this frontend analyzer. Select a standalone frontend subdirectory.`;
  else if (pkg.workspaces || Object.values(deps).some(v => /^(?:workspace:|file:|link:)/.test(v))) reason = 'Select an independent frontend without workspace dependencies.';
  else if (!selected.some(f => /\.(html?|jsx?|mjs|css)$/i.test(f.path) && f.content !== null)) reason = 'No supported HTML, CSS, JavaScript or JSX source was found.';
  return { supported: !reason, reason, adapter: deps.vite ? 'vite' : 'static', candidates, fileCount: selected.length, bytes: selected.reduce((n, f) => n + Buffer.byteLength(f.content || ''), 0), note: 'Source analysis only: no builds, browser execution, screenshots, dependency audit, or runtime-verified fixes.', selected };
}
const sha = value => crypto.createHash('sha256').update(value).digest('hex').slice(0, 24);
const linter = new Linter();
const guardWindowRead = {
  meta: { type: 'suggestion', fixable: 'code', schema: [] },
  create(context) {
    return { MemberExpression(node) {
      if (node.computed || node.optional || node.object.type !== 'Identifier') return;
      if ((node.parent.type === 'AssignmentExpression' && node.parent.left === node) || ['UpdateExpression', 'NewExpression', 'TaggedTemplateExpression'].includes(node.parent.type)) return;
      let scope = context.sourceCode.getScope(node), variable;
      while (scope && !variable) { variable = scope.set.get(node.object.name); scope = scope.upper; }
      const init = variable?.defs?.[0]?.node?.init;
      if (init?.type !== 'MemberExpression' || init.object.type !== 'Identifier' || init.object.name !== 'window') return;
      // Reassigned values need actual control/data-flow analysis, so leave them alone.
      if (variable.references.some(reference => reference.isWrite() && !reference.init)) return;
      context.report({ node, message: 'This value comes from window and may be absent. Consider optional chaining or an explicit guard; confirm the intended behavior.', fix: fixer => fixer.insertTextAfter(node.object, '?') });
    } };
  },
};
export function analyzeSources({ files, scanId, maxPatches = 3 }) {
  const bugs = [], patches = [], now = new Date().toISOString();
  const existing = new Set(files.map(f => f.path));
  const add = (file, line, type, title, description, severity = 'medium', fix) => {
    if (bugs.length >= 150) return;
    const fingerprint = sha(`${file.path}|${line}|${type}|${title}`);
    const id = `bug_${scanId}_${bugs.length + 1}`;
    const bug = BugSchema.parse({ id, key: `BUG-${bugs.length + 1}`, scanId, source: 'static', type, severity, title, description, page: /\.html?$/.test(file.path) ? `/${file.path}` : null, status: fix && patches.length < maxPatches ? 'patch-drafted' : 'localized', detectedAt: now, fingerprint, location: { file: file.path, line, method: 'static-analysis', confidence: 'high' }, rootCause: 'Rule-based source analysis. This finding has not been reproduced in a running browser.', screenshot: null });
    bugs.push(bug);
    if (fix && patches.length < maxPatches) {
      patches.push({ id: `patch_${id}`, scanId, bugId: id, bugKey: bug.key, title: bug.title, file: file.path, diff: createPatch(file.path, file.content, fix, 'original', 'suggested'), status: 'needs-review', method: 'rule', explanation: 'Deterministic source suggestion; review before applying.', reason: 'Runtime verification is unavailable in hosted source-analysis mode. No branch or commit was created.', createdAt: now, originalCode: file.content.slice(0, 10000), patchedCode: fix.slice(0, 10000), codeTruncated: file.content.length > 10000 || fix.length > 10000, attempts: [{ attempt: 1, at: now, outcome: 'unavailable', passed: false, baselineReproduced: false, reason: 'No browser or build was executed.' }] });
    }
  };
  for (const file of files) {
    if (file.content === null) continue;
    if (/\.[cm]?jsx?$/.test(file.path)) {
      const config = { languageOptions: { ecmaVersion: 'latest', sourceType: file.path.endsWith('.cjs') ? 'commonjs' : 'module', parserOptions: { ecmaFeatures: { jsx: true } }, globals: { ...globals.browser, ...globals.es2021 } }, plugins: { causix: { rules: { 'guard-window-read': guardWindowRead } } }, rules: { 'no-undef': 'error', 'no-unreachable': 'error', 'no-debugger': 'warn', 'no-constant-condition': 'warn', 'no-dupe-keys': 'error', 'valid-typeof': 'error', 'causix/guard-window-read': 'warn' } };
      for (const msg of linter.verify(file.content, config)) {
        const fixed = msg.fix ? file.content.slice(0, msg.fix.range[0]) + msg.fix.text + file.content.slice(msg.fix.range[1]) : null;
        add(file, msg.line || 1, 'static-eslint', msg.ruleId ? `ESLint: ${msg.ruleId}` : 'JavaScript syntax error', msg.message, msg.severity === 2 ? 'high' : 'low', fixed);
      }
    }
    if (!/\.html?$/.test(file.path)) continue;
    const doc = parse(file.content, { sourceCodeLocationInfo: true });
    const walk = node => {
      const attrs = Object.fromEntries((node.attrs || []).map(a => [a.name, a.value]));
      const loc = node.sourceCodeLocation;
      const line = loc?.startLine || 1;
      const contents = n => (n.value || '') + (n.childNodes || []).map(contents).join('');
      if (node.tagName === 'html' && !attrs.lang) add(file, line, 'accessibility', 'Document language is missing', 'Add the correct lang attribute to the html element.');
      if (node.tagName === 'img' && !Object.hasOwn(attrs, 'alt')) add(file, line, 'accessibility', 'Image alternative text is missing', 'Describe this image using alt text, or use alt="" only if it is decorative.');
      if (node.tagName === 'button' && !contents(node).trim() && !attrs['aria-label'] && !attrs['aria-labelledby']) add(file, line, 'accessibility', 'Button has no accessible name in source', 'Give this button visible text or a meaningful aria-label. A runtime check may reveal a name added by JavaScript.');
      if (node.tagName === 'a' && attrs.target === '_blank' && !/(?:^|\s)noopener(?:\s|$)/.test(attrs.rel || '') && loc?.startTag) {
        const start = loc.startTag.startOffset, end = loc.startTag.endOffset;
        const original = file.content.slice(start, end);
        const replacement = Object.hasOwn(attrs, 'rel') ? original.replace(/\brel\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/i, () => `rel="${attrs.rel ? `${attrs.rel.replace(/[&"<>]/g, c => ({ '&': '&amp;', '"': '&quot;', '<': '&lt;', '>': '&gt;' })[c])} ` : ''}noopener"`) : original.replace(/>$/, ' rel="noopener">');
        const fixed = file.content.slice(0, start) + replacement + file.content.slice(end);
        add(file, line, 'static-eslint', 'Make new-tab isolation explicit', 'Add rel="noopener" for explicit isolation on links opening a new tab. Modern browsers often provide this implicitly.', 'low', fixed);
      }
      const attribute = node.tagName === 'a' || node.tagName === 'link' ? 'href' : ['img','script','source','video','audio'].includes(node.tagName) ? 'src' : null;
      const value = attribute && attrs[attribute];
      if (value && !/^(?:[a-z][\w+.-]*:|\/\/|#|\?|\{)/i.test(value)) {
        let relative;
        try { relative = decodeURIComponent(value.split(/[?#]/)[0]); } catch { relative = ''; }
        const resolved = relative.startsWith('/') ? path.posix.normalize(relative.slice(1)) : path.posix.join(path.posix.dirname(file.path), relative);
        const candidates = [resolved, `${resolved}/index.html`, `public/${resolved}`];
        // Extensionless routes can be handled by a client router; do not call them broken.
        if (relative && path.posix.extname(resolved) && !candidates.some(p => existing.has(p))) add(file, line, node.tagName === 'img' ? 'broken-image' : 'broken-link', `Referenced file is missing: ${value.slice(0, 100)}`, `No matching file was included for ${value}. Check the path or any build-time transformation.`, 'medium');
      }
      for (const child of node.childNodes || []) walk(child);
      if (node.content) walk(node.content);
    };
    walk(doc);
  }
  return { bugs, patches, filesAnalyzed: files.filter(f => f.content !== null && /\.(?:html?|[cm]?jsx?|css)$/.test(f.path)).map(f => f.path) };
}
