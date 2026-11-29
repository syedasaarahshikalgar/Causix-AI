// Explorer agent: crawls a running app with Playwright like a QA tester
// and reports bugs as structured JSON.
//
// Checks:
// - JavaScript exceptions
// - Console errors
// - Failed network/API calls
// - Broken links and images
// - Basic accessibility
//
// Guardrails:
// - robots.txt
// - Read-only requests
// - Requests-per-minute limit

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { chromium } from "playwright";

import { config } from "../config.js";
import { newId } from "../store.js";
import { emitAgent } from "../events.js";

import {
  isDestructive,
  parseRobots,
  robotsAllows,
  createRateLimiter,
} from "../guardrails.js";

const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

const fingerprint = (type, page, title) =>
  crypto
    .createHash("sha1")
    .update(`${type}|${page}|${title}`)
    .digest("hex")
    .slice(0, 16);

/**
 * explore({
 *   scanId,
 *   url,
 *   scope,
 *   pathPrefix,
 *   maxPages,
 *   onlyPaths?,
 *   quiet?
 * }) -> { bugs, pagesVisited }
 *
 * onlyPaths + quiet are used by the Verifier
 * to re-run checks on a single page.
 */

export async function explore({
  scanId,
  url,
  scope = "full",
  pathPrefix,
  maxPages = 25,
  onlyPaths,
  quiet = false,
}) {
  const say = (msg, level = "info") =>
    !quiet && emitAgent(scanId, "explorer", msg, level);

  const origin = new URL(url).origin;

  const bugs = [];
  const seen = new Set();
  const visited = [];
  const probed = new Map();
  const queued = new Set();

  const rate = createRateLimiter();

  const shotsDir = path.join(config.dataDir, "screenshots");

  if (!quiet) {
    fs.mkdirSync(shotsDir, { recursive: true });
  }

  // --------------------------------------------------
  // CHROMIUM LAUNCH - UPDATED
  // --------------------------------------------------

  let browser;

  try {
    const defaultPath = chromium.executablePath();

    console.log("[Explorer] Playwright Chromium path:", defaultPath);

    console.log(
      "[Explorer] Chromium executable exists:",
      fs.existsSync(defaultPath),
    );

    // Let Playwright automatically select its
    // installed Chromium browser.

    browser = await chromium.launch({
      headless: true,
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
      ],
    });

    console.log("[Explorer] Chromium launched successfully!");

    say("Chromium browser launched successfully");
  } catch (err) {
    console.error("[Explorer] Chromium launch failed:", err);

    throw new Error(
      `Could not start Chromium: ${err.message}. ` +
        "Check that Playwright and its Chromium browser " +
        "are installed in the same runtime environment.",
    );
  }

  // --------------------------------------------------
  // BROWSER CONTEXT
  // --------------------------------------------------

  try {
    const context = await browser.newContext({
      viewport: {
        width: 1280,
        height: 800,
      },
      userAgent: "CausixBot/1.0 (automated QA crawler)",
    });

    // --------------------------------------------------
    // ROBOTS.TXT
    // --------------------------------------------------

    let robots = [];

    if (config.guardrails.respectRobots) {
      try {
        const r = await context.request.get(`${origin}/robots.txt`, {
          timeout: 5000,
        });

        if (r.ok()) {
          robots = parseRobots(await r.text());
        }

        if (robots.length) {
          say(`robots.txt found: ${robots.length} rule(s) will be respected`);
        }
      } catch {
        // No robots.txt available.
      }
    }

    // --------------------------------------------------
    // DESTRUCTIVE REQUEST GUARDRAIL
    // --------------------------------------------------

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

    // --------------------------------------------------
    // URL SCOPE
    // --------------------------------------------------

    const pathname = (p) => (p.startsWith("/") ? p : `/${p}`);

    const allowedByScope = (u) => {
      const p = new URL(u).pathname;

      if (onlyPaths) {
        return onlyPaths.includes(p);
      }

      if (scope === "single") {
        return false;
      }

      if (scope === "prefix") {
        return p.startsWith(pathname(pathPrefix || "/"));
      }

      return true;
    };

    const norm = (u) => {
      const x = new URL(u);

      x.hash = "";

      return x.href;
    };

    // --------------------------------------------------
    // CRAWLER INITIALIZATION
    // --------------------------------------------------

    const start = norm(url);

    const queue = [
      {
        url: start,
        from: null,
      },
    ];

    queued.add(start);

    // --------------------------------------------------
    // MAIN CRAWLING LOOP
    // --------------------------------------------------

    while (queue.length && visited.length < maxPages) {
      const { url: pageUrl, from } = queue.shift();

      const pagePath = new URL(pageUrl).pathname;

      await rate();

      say(`visiting ${pagePath}`);

      const page = await context.newPage();

      const pageBugs = [];
      const badImages = new Set();

      // ------------------------------------------------
      // BUG REPORTING
      // ------------------------------------------------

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

        if (seen.has(bug.fingerprint)) {
          return;
        }

        seen.add(bug.fingerprint);

        bugs.push(bug);

        pageBugs.push(bug);

        say(`found ${bug.severity} bug: ${bug.title}`, "error");
      };

      // ------------------------------------------------
      // CONSOLE ERRORS
      // ------------------------------------------------

      page.on("console", (msg) => {
        if (msg.type() !== "error") {
          return;
        }

        const text = msg.text();

        if (/Failed to load resource/i.test(text)) {
          return;
        }

        const loc = msg.location();

        add({
          type: "console-error",

          severity: "high",

          title: `Console error: ${clip(text, 90)}`,

          description: `The page logged an error to the browser console: ${text}`,

          stack: loc?.url
            ? `at ${loc.url}:${loc.lineNumber + 1}:${loc.columnNumber + 1}`
            : null,
        });
      });

      // ------------------------------------------------
      // JAVASCRIPT EXCEPTIONS
      // ------------------------------------------------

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

      // ------------------------------------------------
      // FAILED HTTP RESPONSES
      // ------------------------------------------------

      page.on("response", (resp) => {
        const status = resp.status();

        if (status < 400) {
          return;
        }

        const req = resp.request();

        const u = new URL(resp.url());

        if (u.origin !== origin || req.resourceType() === "document") {
          return;
        }

        if (req.resourceType() === "image") {
          badImages.add(u.pathname);

          return;
        }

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
        });
      });

      // ------------------------------------------------
      // FAILED NETWORK REQUESTS
      // ------------------------------------------------

      page.on("requestfailed", (req) => {
        const u = new URL(req.url());

        const err = req.failure()?.errorText ?? "";

        if (u.origin !== origin || /ABORTED|BLOCKED/i.test(err)) {
          return;
        }

        if (req.resourceType() === "image") {
          badImages.add(u.pathname);

          return;
        }

        add({
          type: "failed-request",

          severity: "medium",

          title: `${req.method()} ${u.pathname} failed: ${err}`,

          description: `The request ${req.method()} ${u.pathname} could not complete (${err}).`,
        });
      });

      // ------------------------------------------------
      // OPEN PAGE
      // ------------------------------------------------

      try {
        const resp = await page.goto(pageUrl, {
          waitUntil: "load",
          timeout: 20000,
        });

        if (resp && resp.status() >= 400) {
          throw new Error(`HTTP ${resp.status()}`);
        }

        await page
          .waitForLoadState("networkidle", {
            timeout: 3000,
          })
          .catch(() => {});

        await page.waitForTimeout(150);
      } catch (err) {
        await page.close();

        if (pageUrl === start) {
          throw new Error(
            `Could not open ${pageUrl}: ${err.message.split("\n")[0]}`,
          );
        }

        say(
          `could not open ${pagePath}: ${err.message.split("\n")[0]}`,
          "error",
        );

        continue;
      }

      visited.push(pageUrl);

      // ------------------------------------------------
      // BROKEN IMAGES
      // ------------------------------------------------

      for (const src of badImages) {
        add({
          type: "broken-image",

          severity: "medium",

          title: `Broken image: ${src}`,

          description: `The image ${src} failed to load on ${pagePath}.`,
        });
      }

      // ------------------------------------------------
      // DOM ACCESSIBILITY INSPECTION
      // ------------------------------------------------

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

      // ------------------------------------------------
      // MISSING IMAGE ALT TEXT
      // ------------------------------------------------

      for (const i of dom.noAlt) {
        add({
          type: "accessibility",

          severity: "low",

          title: `Image missing alt text: ${i.src}`,

          description: `An <img> on ${pagePath} has no alt attribute, so screen readers cannot describe it.`,

          domSnapshot: i.html,
        });
      }

      // ------------------------------------------------
      // MISSING FORM LABELS
      // ------------------------------------------------

      for (const f of dom.noLabel) {
        add({
          type: "accessibility",

          severity: "medium",

          title: `Form field has no label: ${f.hint}`,

          description: `A form field on ${pagePath} has no <label>, aria-label or title, so assistive technology cannot name it.`,

          domSnapshot: f.html,
        });
      }

      // ------------------------------------------------
      // BROKEN LINKS AND INTERNAL CRAWLING
      // ------------------------------------------------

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
        ) {
          continue;
        }

        target.hash = "";

        const href = target.href;

        if (href === pageUrl || probed.has(href)) {
          continue;
        }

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

        // BROKEN LINK DETECTION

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

          queue.push({
            url: href,

            from: pagePath,
          });
        }
      }

      // ------------------------------------------------
      // SCREENSHOTS
      // ------------------------------------------------

      if (!quiet && pageBugs.length) {
        const file = `${scanId}_${visited.length}.png`;

        try {
          await page.screenshot({
            path: path.join(shotsDir, file),
          });

          for (const b of pageBugs) {
            b.screenshot = `/screenshots/${file}`;
          }
        } catch {
          // Screenshot is best effort.
        }
      }

      await page.close();
    }
  } finally {
    // Always close browser, even if crawling fails.

    if (browser) {
      await browser.close();
    }
  }

  // --------------------------------------------------
  // COMPLETION
  // --------------------------------------------------

  say(
    `crawl complete: ${visited.length} page(s), ${bugs.length} issue(s)`,
    "ok",
  );

  return {
    bugs,
    pagesVisited: visited,
  };
}
