# Causix browser workspace

Run the complete application from the repository root with `npm run setup` once, then `npm run dev`. Open http://127.0.0.1:5173. Start Docker before launching investigations. Do not start separate frontend/backend development servers for the normal workflow.

`src/local/Workspace.jsx` is the current entry point. It uses the same-origin local API and Socket.io, persisted scan records, and semantic Light/Dark/System themes. Historical UI and cloud modules are retained for compatibility/reference. Frontend edits hot reload; restart the root server for backend changes.

See the root README and docs/LOCAL_DEMO.md for supported projects and presentation instructions. Run `npm run build` at the root to check the production frontend bundle.

The initial account page and scroll-through product tour live in `src/local/auth/`. Local account/session APIs use SQLite in `backend/src/local/accounts.js`; scan data stays in the existing store. Use Node.js 22.13 or newer.
