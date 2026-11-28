# Demonstrating Causix locally

## Before presenting

Run `npm run setup` once. Start Docker Desktop, then `npm run dev` from the repository root. Open http://127.0.0.1:5173 and check the **Readiness and settings** gear in the toolbar. Leave the terminal running. The first scan downloads a Docker image; run a rehearsal with internet before presenting. Choose Light or Dark in the toolbar; System follows your computer.

Create a local account or log in before presenting. No external account, AI key, GitHub Actions job, or cloud deployment is involved. The sample contains intentional defects; findings and patches are actual execution results.

## Five-minute browser walkthrough

1. **New Scan**: explain that Causix takes source plus an optional matching website. It focuses on small frontends to fit a college project and local compute budget.
2. **New scan → Sample → Inspect project**: show supported static source and limits. Keep five pages, three patches, two attempts, and AI off. Launch.
3. **Run Overview**: follow Explorer's page visits, Fault Localizer's source matches and lint, Patcher's small rule changes, and Verifier's baseline/patch checks. The sample normally visits three pages. Unsupported fixes are logged for manual review.
4. **Findings tab**: filter to Critical. Open the cart exception, "Cannot read properties of undefined (reading 'total')". Show the screenshot, stack, `src/cart.js` location, confidence and rule-based explanation.
5. **Inspect patch → Fixes tab**: compare `cart.total` with `cart?.total`, review its managed branch and verification evidence. Explain that preventing this crash does not implement missing business logic or repair the sample's absent APIs. The original source is unchanged.
6. **Test this fixed version**: this starts a detection-only scan of that one patch branch. Watch it finish, then open the new run’s **Overview**. Show the cart crash resolved and other defects recurring. A newly visible failed cart-sync request can appear because execution now continues past the former crash; total findings need not decrease.
7. Download a PDF, HTML, JSON or patch. Reopen a historical scan to demonstrate persistence. Switch theme to finish.

Allow a few minutes for the first run. Results can vary with timing and tool versions; explain evidence rather than memorizing counts. Current sample tests assert real findings and three verified patches. Every patch branch contains one independent fix.

## Demonstrating your own project

Choose **Local folder**, pick its source folder, inspect it and launch. Causix imports a sanitized copy; it does not edit that folder. For a standalone React/Vite app, include package.json, package-lock.json, index.html and source files. Select its frontend subdirectory if necessary. Installation and build occur inside Docker. Alternatively enter a public GitHub URL and inspect it. A running website URL is optional and must correspond to the selected source revision.

A Next.js app, backend, private package, oversized project or unresolved workspace should produce a clear unsupported message. This is an intentional scope boundary.

## Troubleshooting live

- **Docker daemon unavailable**: start Docker Desktop, wait for its engine, click Recheck.
- **Chromium missing**: stop the server, run `npx playwright install chromium`, restart.
- **Port occupied**: use the already running window or Ctrl+C in its terminal. Use `CAUSIX_DEV_PORT=5174 npm run dev` if another application owns the port.
- **Build failed**: read the live activity and scan error. Confirm this is an independently buildable Vite package with a lockfile and dist output. Native dependencies requiring install scripts are unsupported.
- **Cancel**: use Cancel scan in the run’s Overview. Start a new scan after cleanup; never restart by deleting your original source.
- **AI unavailable**: leave AI disabled. The complete sample workflow uses deterministic rules.

Stop the development server with Ctrl+C after the presentation. Records and reports remain saved for the next startup.

The main navigation has two entries: **New Scan** and **Scan History**. History contains project names, run numbers, status, findings, severity counts, and verified-fix counts. Click a row to open its **Overview**, **Findings**, and **Fixes** tabs. Readiness and optional integrations are available from the toolbar gear.
