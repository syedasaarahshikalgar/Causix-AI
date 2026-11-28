// Explorer agent: crawls a running app with Playwright like a QA tester and reports bugs as structured JSON.
// Checks: JS exceptions, console errors, failed network/API calls, broken links and images, basic accessibility.
// Guardrails (enforced in code): robots.txt, read-only requests only, requests-per-minute limit.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { chromium } from "playwright";
import { config } from "../backend/src/config.js";
import { newId } from "../backend/src/store.js";
import { emitAgent } from "../backend/src/events.js";
import {
  isDestructive,
  parseRobots,
  robotsAllows,
  createRateLimiter,
} from "../backend/src/guardrails.js";

const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const fingerprint = (type, page, title) =>
  crypto
    .createHash("sha1")
    .update(`${type}|${page}|${title}`)
    .digest("hex")
    .slice(0, 16);

/**
 * explore({ scanId, url, scope, pathPrefix, maxPages, onlyPaths?, quiet? }) -> { bugs, pagesVisited }
 * `onlyPaths` + `quiet` are used by the Verifier to re-run the same checks on a single page.
 */
export async function explore({
  scanId,
  url,
  scope = "full",
  pathPrefix,
  maxPages = 25,
  onlyPaths,
  quiet = false,
  accessibilityEngine = "basic",
  signal,
  onFinding,
}) {
  signal?.throwIfAborted();
  const say = (msg, level = "info") =>
    !quiet && emitAgent(scanId, "explorer", msg, level);
  const origin = new URL(url).origin;
  const bugs = [];
  const seen = new Set();
  const visited = [];
  const probed = new Map(); // url -> status, so each link is checked once
  const queued = new Set();
  const rate = createRateLimiter();
  const shotsDir = path.join(config.dataDir, "screenshots");
  if (!quiet) fs.mkdirSync(shotsDir, { recursive: true });

  let browser;
  const deliveries = [];
  const abort = () => {
    void browser?.close().catch(() => {});
  };
  try {
    browser = await chromium.launch({
      executablePath: config.chromiumPath,
      args: ["--no-sandbox"],
    });
  } catch (err) {
    throw new Error(
      `Could not start Chromium (${err.message.split("\n")[0]}). Run "npx playwright install chromium" once, or set CHROMIUM_PATH.`,
    );
  }
  signal?.addEventListener("abort", abort, { once: true });

  try {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      userAgent: "CausixBot/1.0 (automated QA crawler)",
    });

    let robots = [];
    if (config.guardrails.respectRobots) {
      try {
        const r = await context.request.get(`${origin}/robots.txt`, {
          timeout: 5000,
        });
        if (r.ok()) robots = parseRobots(await r.text());
        if (robots.length)
          say(`robots.txt found: ${robots.length} rule(s) will be respected`);
      } catch {
        /* no robots.txt */
      }
    }

    // Destructive-action guardrail: anything that is not a read is aborted before it leaves the browser.
    await context.route("**/*", (route) => {
      const req = route.request();
      if (isDestructive(req.method())) {
        say(
          `blocked ${req.method()} ${new URL(req.url()).pathname} (destructive requests are disabled)`,
          "info",
        );
        return route.abort("blockedbyclient");
      }
      return route.continue();
    });

    const allowedByScope = (u) => {
      const p = new URL(u).pathname;
      if (onlyPaths) return onlyPaths.includes(p);
      if (scope === "single") return false;
      if (scope === "prefix") return p.startsWith(pathname(pathPrefix || "/"));
      return true;
    };
    const pathname = (p) => (p.startsWith("/") ? p : `/${p}`);
    const norm = (u) => {
      const x = new URL(u);
      x.hash = "";
      return x.href;
    };

    const start = norm(url);
    const queue = [{ url: start, from: null }];
    queued.add(start);

    while (queue.length && visited.length < maxPages) {
      signal?.throwIfAborted();
      const { url: pageUrl, from } = queue.shift();
      const pagePath = new URL(pageUrl).pathname;
      await rate();
      say(`visiting ${pagePath}`);

      const page = await context.newPage();
      const pageBugs = [];
      const badImages = new Set();
      const add = (b) => {
        const bug = {
          id: newId("bug"),
          scanId,
          source: "runtime",
          status: "open",
          page: pagePath,
          stack: null,
          domSnapshot: null,
          screenshot: null,
          detectedAt: new Date().toISOString(),
          ...b,
        };
        bug.fingerprint = fingerprint(bug.type, bug.page, bug.title);
        if (seen.has(bug.fingerprint)) return;
        seen.add(bug.fingerprint);
        bugs.push(bug);
        pageBugs.push(bug);
        if (onFinding) deliveries.push(Promise.resolve(onFinding(bug)));
        say(`found ${bug.severity} bug: ${bug.title}`, "error");
      };

      page.on("console", (msg) => {
        if (msg.type() !== "error") return;
        const text = msg.text();
        if (/Failed to load resource/i.test(text)) return; // reported precisely as a failed request / broken image
        const loc = msg.location();
        add({
          type: "console-error",
          severity: "high",
          title: `Console error: ${clip(text, 90)}`,
          description: `The page logged an error to the browser console: ${text}`,
          consoleLogs: [text.slice(0, 2000)],
          stack: loc?.url
            ? `at ${loc.url}:${loc.lineNumber + 1}:${loc.columnNumber + 1}`
            : null,
        });
      });
      page.on("pageerror", (err) => {
        const critical = ["TypeError", "ReferenceError", "RangeError"].includes(
          err.name,
        );
        add({
          type: "uncaught-exception",
          severity: critical ? "critical" : "high",
          title: `${err.name}: ${clip(err.message, 110)}`,
          description: `An uncaught ${err.name} was thrown on ${pagePath}: ${err.message}`,
          stack: err.stack ?? null,
        });
      });
      page.on("response", (resp) => {
        const status = resp.status();
        if (status < 400) return;
        const req = resp.request();
        const u = new URL(resp.url());
        if (u.origin !== origin || req.resourceType() === "document") return;
        if (req.resourceType() === "image")
          return void badImages.add(u.pathname);
        const critical = status >= 500;
        add({
          type: "failed-request",
          severity: critical
            ? "critical"
            : ["fetch", "xhr", "script"].includes(req.resourceType())
              ? "high"
              : "medium",
          title: `${req.method()} ${u.pathname} returned ${status}`,
          description: `The ${req.resourceType()} request ${req.method()} ${u.pathname} failed with HTTP ${status} while loading ${pagePath}.`,
          networkLogs: [
            {
              method: req.method(),
              path: u.pathname,
              status,
              resource: req.resourceType(),
            },
          ],
        });
      });
      page.on("requestfailed", (req) => {
        const u = new URL(req.url());
        const err = req.failure()?.errorText ?? "";
        if (u.origin !== origin || /ABORTED|BLOCKED/i.test(err)) return;
        if (req.resourceType() === "image")
          return void badImages.add(u.pathname);
        add({
          type: "failed-request",
          severity: "medium",
          title: `${req.method()} ${u.pathname} failed: ${err}`,
          description: `The request ${req.method()} ${u.pathname} could not complete (${err}).`,
        });
      });

      try {
        const resp = await page.goto(pageUrl, {
          waitUntil: "load",
          timeout: 20000,
        });
        if (resp && resp.status() >= 400)
          throw new Error(`HTTP ${resp.status()}`);
        await page
          .waitForLoadState("networkidle", { timeout: 3000 })
          .catch(() => {});
        await page.waitForTimeout(150);
      } catch (err) {
        await page.close();
        if (pageUrl === start)
          throw new Error(
            `Could not open ${pageUrl}: ${err.message.split("\n")[0]}`,
          );
        say(
          `could not open ${pagePath}: ${err.message.split("\n")[0]}`,
          "error",
        );
        continue;
      }
      visited.push(pageUrl);

      for (const src of badImages)
        add({
          type: "broken-image",
          severity: "medium",
          title: `Broken image: ${src}`,
          description: `The image ${src} failed to load on ${pagePath}.`,
        });

      const dom = await page.evaluate(() => {
        const field = (el) => {
          const labelled =
            el.closest("label") ||
            (el.id &&
              document.querySelector(`label[for="${CSS.escape(el.id)}"]`));
          return (
            !labelled &&
            !el.getAttribute("aria-label") &&
            !el.getAttribute("aria-labelledby") &&
            !el.getAttribute("title")
          );
        };
        return {
          noAlt: [...document.images]
            .filter((i) => !i.hasAttribute("alt"))
            .map((i) => ({
              src: i.getAttribute("src") ?? "",
              html: i.outerHTML.slice(0, 220),
            })),
          noLabel: [...document.querySelectorAll("input, select, textarea")]
            .filter(
              (el) =>
                !["hidden", "submit", "button", "reset", "image"].includes(
                  el.type,
                ) && field(el),
            )
            .map((el) => ({
              hint: el.getAttribute("placeholder") || el.name || el.type,
              html: el.outerHTML.slice(0, 220),
            })),
          links: [...document.querySelectorAll("a[href]")].map((a) => ({
            href: a.href,
            html: a.outerHTML.slice(0, 220),
          })),
        };
      });

      for (const i of dom.noAlt)
        add({
          type: "accessibility",
          severity: "low",
          title: `Image missing alt text: ${i.src}`,
          description: `An <img> on ${pagePath} has no alt attribute, so screen readers cannot describe it.`,
          domSnapshot: i.html,
        });
      for (const f of dom.noLabel)
        add({
          type: "accessibility",
          severity: "medium",
          title: `Form field has no label: ${f.hint}`,
          description: `A form field on ${pagePath} has no <label>, aria-label or title, so assistive technology cannot name it.`,
          domSnapshot: f.html,
        });

      if (accessibilityEngine === "axe") {
        const { default: AxeBuilder } = await import("@axe-core/playwright");
        // Keep the existing fixable alt/label checks; axe adds complementary rules.
        // A failure is surfaced to the caller instead of silently claiming coverage.
        const result = await new AxeBuilder({ page })
          .withRules([
            "button-name",
            "link-name",
            "html-has-lang",
            "document-title",
            "color-contrast",
          ])
          .analyze();
        for (const violation of result.violations) {
          const node = violation.nodes[0];
          add({
            type: "accessibility",
            severity: ["critical", "serious"].includes(violation.impact)
              ? "medium"
              : "low",
            title: `axe ${violation.id}: ${violation.help}`,
            description: `${violation.description} ${violation.nodes.length} affected element(s). ${violation.helpUrl}`,
            domSnapshot: node?.html?.slice(0, 500) ?? null,
            accessibilityRule: violation.id,
            affectedElements: violation.nodes
              .slice(0, 5)
              .map((n) => ({ target: n.target, summary: n.failureSummary })),
          });
        }
      }

      for (const link of dom.links) {
        let target;
        try {
          target = new URL(link.href);
        } catch {
          continue;
        }
        if (
          !["http:", "https:"].includes(target.protocol) ||
          target.origin !== origin
        )
          continue;
        target.hash = "";
        const href = target.href;
        if (href === pageUrl || probed.has(href)) continue;
        if (!robotsAllows(robots, target.pathname)) {
          probed.set(href, "robots");
          say(`skipping ${target.pathname} (disallowed by robots.txt)`);
          continue;
        }
        await rate();
        let status = 0;
        let html = false;
        try {
          const r = await context.request.get(href, { timeout: 10000 });
          status = r.status();
          html = (r.headers()["content-type"] ?? "").includes("text/html");
        } catch {
          status = 0;
        }
        probed.set(href, status);
        if (status === 0 || status >= 400) {
          add({
            type: "broken-link",
            severity: status >= 500 || status === 0 ? "high" : "medium",
            title: `Broken link: ${target.pathname}`,
            description: `A link on ${pagePath} points to ${target.pathname}, which ${status ? `returns HTTP ${status}` : "could not be reached"}.`,
            domSnapshot: link.html,
          });
        } else if (html && !queued.has(href) && allowedByScope(href)) {
          queued.add(href);
          queue.push({ url: href, from: pagePath });
        }
      }

      if (!quiet && pageBugs.length) {
        const snapshot = (await page.content().catch(() => "")).slice(0, 6000);
        for (const b of pageBugs) if (!b.domSnapshot) b.domSnapshot = snapshot;
        const file = `${scanId}_${visited.length}.png`;
        try {
          await page.screenshot({ path: path.join(shotsDir, file) });
          for (const b of pageBugs) b.screenshot = `/screenshots/${file}`;
        } catch {
          /* screenshot is best effort */
        }
      }
      await page.close();
    }
  } finally {
    signal?.removeEventListener("abort", abort);
    await browser.close();
    await Promise.all(deliveries);
  }

  signal?.throwIfAborted();

  say(
    `crawl complete: ${visited.length} page(s), ${bugs.length} issue(s)`,
    "ok",
  );
  return { bugs, pagesVisited: visited };
}
