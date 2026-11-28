# Causix AI

A local testing and debugging workspace for small web projects. Start one server, choose source code in the browser, and watch **Explorer → Fault Localizer → Patcher → Verifier** investigate real defects. LangGraph coordinates the stages and bounded patch retries.

## Start locally

Install **Node.js 22.13+**, **Git**, and **Docker Desktop** (or Docker Engine on Linux). Start Docker and wait until its engine is running.

From this repository's root:

```sh
npm run setup
npm run dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). `setup` installs both application packages and Playwright Chromium. Run it once, then use `npm run dev` normally. React, the API, live events, and screenshots share this address. Create a local account with your name, email, and a password (at least 10 characters), or log in with an existing account. Accounts and login sessions use SQLite automatically; no database server, cloud account, GitHub token, or AI key is required.

Open the **Readiness and settings** gear in the toolbar if a prerequisite is missing. A stopped Docker daemon is reported before launch; start Docker and click **Recheck**. The first scan downloads the trusted `node:22-alpine` image, so an internet connection is needed initially. Vite dependency installation and public repository imports also need internet.

If the address is occupied, open the existing Causix window or stop that process with Ctrl+C in its terminal. To choose another port:

```sh
CAUSIX_DEV_PORT=5174 npm run dev
```

Ctrl+C stops the server, browser work, and active sandbox containers. Unfinished records are marked interrupted after restart. Frontend edits reload automatically; restart `npm run dev` after backend changes. Each successful local startup (`npm run dev` or `npm run dev:hosted`) invalidates previous login sessions, so reopening the app shows the login page. Accounts and scan history are preserved.

## Browser workflow

1. **New scan** → choose **Sample**, **Local folder**, or **Public GitHub repository**.
2. Import/inspect the source. Select a frontend subdirectory when needed. An optional running website URL must belong to that source; website-only scans are excluded.
3. Launch to open that run’s **Overview** and follow live agent activity. Open its **Findings** tab for screenshots, console/network evidence, source locations, confidence, and explanations.
4. In the run’s **Fixes** tab, review each actual diff, independent branch, and baseline/patch verification history.
5. Click **Test this fixed version** on a verified patch. Open its **Overview** to compare new, recurring, and resolved findings. **Scan History** lists all runs with summary numbers; click a run to reopen its Overview, Findings, and Fixes.

For a separate folder-import demonstration, use [Orbit Pass in demo-app](demo-app/README.md): a small campus-events website with deliberate defects and no dependencies. Select only `demo-app` in the folder picker.

See [the presenter walkthrough](docs/LOCAL_DEMO.md). The app opens with a login / create-account page and an interactive product walkthrough. After signing in, it starts on **New Scan**. The only primary navigation entries are **New Scan** and **Scan History**.

## Supported projects and limits

- Small static HTML/CSS/JavaScript sites, including the bundled intentionally defective storefront.
- Single-package React/Vite frontends with npm, `package-lock.json`, a `vite build` script accepting `--sourcemap`, and `dist/index.html` output (at most 50 direct dependencies / 500 locked packages).
- A selected frontend directory inside a larger repository, if it is independently buildable.

Next.js/SSR, backend-dependent applications, unresolved workspaces, private packages, authenticated flows, custom Docker startup, and arbitrary framework servers are outside this version. Preflight rejects recognizable unsupported stacks. Some backend dependencies cannot be inferred statically; a static preview reports failed API requests rather than emulating a server.

Defaults: **5 pages, 3 generated patches, 2 attempts per patch**. Maximums: **10 pages, 5 patches, 3 attempts**, one active scan and a **10-minute** execution budget. Source snapshots are limited to **2,000 files / 50 MiB**; folder uploads additionally limit individual files to 5 MiB. Dependencies, Git metadata, generated output, common secret files, and symlinks are excluded. Import the intended frontend folder when a repository is too large. Original user files remain unchanged.

## Execution and verification

Target dependency installation, Vite builds, dependency auditing, and preview servers run inside trusted Docker adapters. Repository Dockerfiles are never started. Containers use a read-only root, a non-root user, CPU/memory/process/time limits, and loopback-only preview ports. npm lifecycle install scripts are disabled. Browsing uses local Playwright Chromium; static analysis runs on the sanitized source snapshot. Docker provides a practical execution boundary; use source you are authorized to test.

Playwright checks exceptions, console errors, requests, links and assets; axe-core checks selected accessibility rules. ESLint adds JavaScript findings, source maps trace Vite errors to original files, and npm audit distinguishes unavailable results from clean results. Automatic fixes are deliberately narrow. Unsupported issues remain available for manual review.

Each patch lives on a separate managed Git branch. Verification first reproduces the original failure against baseline source, then rebuilds and checks the patch. Results distinguish verified, failed, unavailable, and inconclusive outcomes. **Verified on a branch** differs from **absent in a later scan**. Regression compares matching project/scope/page budgets and never treats an unchecked page as resolved. Patches are independent, not cumulative; review intended behavior and combined changes before applying them.

## Persistence and exports

Accounts and revocable 12-hour sessions are stored in `backend/data/accounts.sqlite`; passwords are salted scrypt hashes and session tokens are kept in HttpOnly cookies (only token hashes are stored in SQLite). Existing local accounts are imported automatically. Scans, imports, findings, reports, screenshots and live events are private to the signed-in account. Older records without ownership remain on disk but are hidden; they are never assigned to a new account automatically. Click your profile at the bottom of the navigation, then **Log out**, to end your session.

Scan records remain in the existing local JSON store. Local records, imports, screenshots, and event history live under `backend/data/`; managed source and patch branches live under `backend/workspace/`. Existing owned local records are reused. Unowned legacy scan records are preserved but hidden for privacy. Do not delete these directories if you want to retain history. JSON, HTML, PDF, and unified patch downloads are available in the browser. Reopening the app restores saved investigations and activity.

## Optional integrations

Copy `.env.example` to `.env` only for optional configuration, then restart. Gemini, Groq, and Ollama remain supported through the existing provider abstraction. AI assistance is opt-in per scan and explanations identify rules versus model output. The separate snippet tool needs a configured provider. Model names can be overridden for your available provider. Local sample scanning needs none of these services.

GitHub connection and explicit draft PR creation are optional. Public source imports need no token. Scans never automatically publish a PR, mark it ready, or merge changes. The Vercel source-analysis deployment is documented in [DEPLOYMENT.md](DEPLOYMENT.md); the older GitHub Actions implementation remains available for reference.

## Development checks

```sh
npm test                       # local contracts + cloud compatibility + backend/API + frontend tests
npm run test:local:integration # Docker: sample, fixes, regressions, imports, cancellation, persistence
npm run test:worker:vite       # Docker: Vite build, source maps, rebuilt fix verification
npm run build                 # production frontend build
```

Docker tests need a running engine and Chromium. `CAUSIX_NETWORK_TESTS=true npm run test:local:integration` also checks a live public GitHub import. The CLI `npm run scan` is optional; normal users perform scans in the browser.

```text
frontend/src/local/        Browser workspace and themes
backend/src/local/         Same-origin API, readiness, imports and preflight
backend/src/               Persistence, events, optional integrations, compatibility APIs
agents/                    Reusable Explorer, Localizer, Patcher, Verifier, regression
orchestration/             Canonical local LangGraph and retained legacy compatibility
shared/                    Zod stage/request/event contracts
infrastructure/docker/     Trusted static/Vite adapters and sandbox lifecycle
tests/fixtures/           Small documented defective applications
```

See [implementation and validation status](docs/IMPLEMENTATION_STATUS.md), [architecture notes](docs/LOCAL_ARCHITECTURE.md) and [open-source dependencies](OPEN_SOURCE.md).

## One-project Vercel deployment

See [DEPLOYMENT.md](DEPLOYMENT.md) for the Vercel Hobby configuration. The frontend and API deploy together. Hosted mode uses Turso/libSQL for persistent private accounts and history, and performs lightweight source analysis without executing uploaded code. Optional Gemini/Groq assistance provides explanations, source suggestions and snippet help when enabled. Browser scans, Docker builds and runtime fix verification remain local.

Use `npm run dev:hosted` to preview the hosted mode locally without Docker; it has its own development SQLite database. Use `npm run build:vercel` to build its UI.

In **Scan History**, use the trash button to move a stopped run to **Recently deleted**. This hides its findings, reports, screenshots and fixes until you restore it. Only the owning account can remove or restore the run; active runs must be stopped first. The stored run is retained for recovery. Restart the development server after backend changes.
