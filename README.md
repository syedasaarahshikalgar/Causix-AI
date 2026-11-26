# Causix AI

A multi-agent platform that **finds, locates, fixes and verifies** bugs in web apps.

```
Explorer ──▶ Fault Localizer ──▶ Patcher ◀──▶ Verifier      (LangGraph, structured JSON between agents)
 crawl        file + line          diff        sandbox re-test, max 3 retries
```

| Layer | What |
|---|---|
| Frontend | React + Vite + Tailwind + shadcn-style components, Socket.io live feed, Firebase login, voice commands, PDF export |
| Backend | Node + Express + Socket.io, LangGraph orchestrator, Playwright Explorer, ESLint / npm audit / source maps, Octokit |
| Data | MongoDB Atlas (free tier) or an automatic JSON-file fallback |
| AI | Gemini → Groq → Ollama → offline mock, behind one `generate()` function |
| Sandbox | Docker (locked down) when available, otherwise a static preview that never executes repo code |

Everything runs on free tiers. With **no keys at all** the app still works end to end (mock AI, file database, no login).

## Run it on Windows (or macOS / Linux)

1. Install [Node.js 20+](https://nodejs.org) and [Git](https://git-scm.com/download/win). Check with `node -v` and `git --version`.
2. Open a terminal in this folder (the one that contains `package.json`) and run once:
   ```
   npm run setup
   ```
   (installs both apps and downloads Chromium for the Explorer)
3. Copy the env templates (optional, only needed for AI / GitHub / login):
   ```
   copy backend\.env.example backend\.env
   copy frontend\.env.example frontend\.env
   ```
4. Start the two servers in two terminals:
   ```
   npm run backend      # http://localhost:4000
   npm run frontend     # http://localhost:5173
   ```
5. Open http://localhost:5173 → **New scan** → paste a GitHub repo URL (and optionally a live URL).

To try it without a repo of your own, see "Demo repository" below.

## Optional configuration (`backend/.env`)

- **AI**: `GEMINI_API_KEY` (free at aistudio.google.com) and/or `GROQ_API_KEY`. Without them the Patcher still applies its built-in rule fixes (missing alt text, labels, undefined access, leftover `debugger`, `==`).
- **MongoDB**: `MONGODB_URI` from a free Atlas cluster. Empty = `backend/data/db.json`.
- **GitHub**: `GITHUB_TOKEN` (classic token, `repo` scope) lets Causix clone private repos and open **draft** PRs on `causix/fix-…` branches. Webhooks: point GitHub at `/api/github/webhook` with the secret from `GITHUB_WEBHOOK_SECRET`.
- **Login**: create a Firebase project, enable Google / Email sign-in, set `FIREBASE_PROJECT_ID` (backend) and the `VITE_FIREBASE_*` values (frontend).
- **Sandbox**: install Docker Desktop and set nothing (`VERIFY_MODE=auto`). Without Docker, verification uses the static preview; bugs that need a live backend (failed API calls, broken routes) are then reported as *inconclusive* rather than falsely "fixed".

## Safety guardrails (enforced in code)

- robots.txt respected; non-GET/HEAD requests aborted in the browser; requests-per-minute cap.
- Untrusted repos run only inside the locked-down Docker sandbox (no capabilities, 512 MB, 1 CPU, loopback port) or are not executed at all.
- Patcher ↔ Verifier retries capped (default 3, max 3). Fix PRs are always drafts. Webhooks ignore `causix/` branches (no loops).
- A patch is "verified" only if the original bug no longer reproduces **and** no new JS error appears on that page.

## Tests

```
npm test            # pipeline test + API / Socket.io test against a seeded buggy shop (backend/test/sample-app)
```

The sample shop contains a crash, a failing API, a 404 link, a broken image, a missing alt, an unlabeled field and static lint problems. The test asserts they are found, localized, and that three are fixed and verified.

## Demo repository

`backend/test/sample-app` is the seeded app. Push it to a GitHub repo of your own (or `git init` it locally and set `ALLOW_LOCAL_REPOS=true`, then use a `file:///…` URL) to see a full run.

## Deploy (free)

- **Frontend**: Vercel, root `frontend`, env `VITE_API_URL=https://<your-backend>`; `vercel.json` handles SPA routing.
- **Backend**: Render / Railway / Fly using the root `Dockerfile`; set `CLIENT_ORIGIN` to the Vercel URL and `PUBLIC_API_URL` to the backend URL. Free hosts have no Docker-in-Docker, so verification runs in static mode there.

## Project layout

```
shared/     zod schemas shared by agents and API
backend/    src/{agents,graph,sandbox,github,llm}, api.js, server.js, scripts/ (tests)
frontend/   src/{pages,components,lib}
```
