# Causix AI — Agent QA Console (frontend)

Frontend UI for the AI-powered multi-agent web testing & debugging suite, built on the
stack from the project brief:

- **React + Vite**
- **Tailwind CSS v4** (via `@tailwindcss/vite`, no separate PostCSS config needed)
- **shadcn/ui-style components** — hand-rolled in `src/components/ui/` using the same
  patterns shadcn generates (`class-variance-authority`, `clsx` + `tailwind-merge` via
  a `cn()` helper, Radix-free so there's nothing extra to install), so they can be
  swapped for real shadcn CLI output later with no visual change.
- **react-router-dom** for the 12 screens
- **lucide-react** for icons

Currently wired to mock data in `src/data/mock.js` — swap that for real API/Socket.io
calls to your Express backend as those endpoints come online.

## Run it

```bash
npm install
npm run dev
```

## Build it

```bash
npm run build
```

## Structure

```
src/
  components/
    ui/          shadcn-style primitives: Button, Card, Badge, Input, Select, Switch, Tabs, Table
    Sidebar.jsx
    Topbar.jsx       search + voice mic (Web Speech API hook point) + avatar
    PipelineRail.jsx the signature 4-agent status rail (Explorer→Localizer→Patcher→Verifier)
    Chatbot.jsx      persistent floating widget, feature #10 from the brief
    Layout.jsx       wraps every route: Sidebar + Topbar + Chatbot + page content
  pages/             one file per screen (Dashboard, Launcher, Monitor, Explorer,
                     BugDetail, Fixer, GithubPanel, Regression, History, Settings)
  data/mock.js       mock bug objects, run history, pipeline + terminal feed data
  lib/utils.js       cn() helper
```

## Design tokens

Defined in `src/index.css` under `@theme` (Tailwind v4's CSS-based config):
dark ops-console palette (`--color-void`, `--color-panel`, `--color-signal`,
`--color-pass`, `--color-warn`, `--color-crit`), plus three font roles —
Space Grotesk (display), Inter (body), JetBrains Mono (data/code/logs).

## Wiring to the real backend

- `Monitor.jsx` → replace `terminalLines` mock with a Socket.io client subscription.
- `PipelineRail` → feed `nodes` from orchestrator run-state instead of `mock.pipeline`.
- `Explorer.jsx` / `BugDetail.jsx` → fetch from MongoDB-backed API routes.
- `Topbar.jsx`'s `toggleMic` → call the actual Web Speech API `SpeechRecognition` and
  route the transcript to your command handler.
- `GithubPanel.jsx` → wire switches to real webhook/OAuth settings via Octokit.
