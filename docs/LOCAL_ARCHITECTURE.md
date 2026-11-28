# Local architecture

`cloud/dev.mjs` retains its filename for compatibility but boots `backend/src/local/runtime.js`. Express, React/Vite middleware, Socket.io, screenshot serving and optional integrations share one loopback HTTP server. The retained serverless implementation is outside this path.

The browser imports a sanitized source snapshot and obtains a persisted project id. Preflight inspects source without installation. `LocalScanRequestSchema` validates that id, optional live URL, scope and budgets. Readiness is rechecked before accepting a scan. Only one local investigation may run.

`orchestration/pipeline.js` is the canonical LangGraph. Prepare copies source into a managed Git baseline, starts a trusted Docker preview and hands the target to Explorer. Explorer emits validated findings and screenshots. Localizer adds source positions, confidence, method, explanations, lint and sandbox audit results. Patcher validates an independent diff before writing it on a managed branch. Verifier reproduces baseline evidence, rebuilds patched source in Docker and returns a validated verdict. Failed checks return to Patcher within the request and global retry ceilings (at most three). Inconclusive results never count as verified.

Reusable implementations live in `agents/`. Old `backend/src/agents/` and `backend/src/graph/pipeline.js` exports delegate to these modules; `orchestration/legacy.js` preserves older test/script contracts. The default local API requires project ids and excludes legacy repository execution routes.

Shared contracts in `shared/schemas.js` cover requests, scan state, findings, localized findings, patches, verdicts, regression summaries, events and stage handoffs. Socket.io streams records and stages; persisted sequenced activity is replayed on reconnect through the events API. The local FileStore reuses existing records, and startup marks unfinished runs interrupted and cleans their labeled sandboxes.

Docker adapters apply CPU, memory, PID, startup and execution budgets. Source and trusted scripts are read-only mounts, previews bind loopback, install scripts are disabled, and repository Dockerfiles are ignored. Abort signals close Chromium and child processes, remove containers and preserve partial evidence. Shutdown waits for cleanup and flushes local records.

Reports distinguish patch verification from later observed absence. Regression only compares matching project identities and scopes and only resolves runtime findings on revisited pages. The Test fixed version action registers a copy of a managed patch branch under the original project identity and starts a detection-only scan.

## Local account access

The local runtime initializes `backend/src/local/accounts.js` before exposing scan APIs. SQLite stores account names, normalized unique emails, salted scrypt password hashes and hashed, expiring session tokens in `backend/data/accounts.sqlite`. The HTTP session cookie is HttpOnly and SameSite=Lax; the loopback origin guard protects mutation requests. Login, signup (including password confirmation), session lookup and logout use `/api/auth/*`. Local legacy accounts migrate into SQLite with their existing password-hash parameters. Account access is shared-workspace access on this computer; scan records, project copies and optional integrations remain shared.

All scan/report/settings APIs, screenshot files and Socket.io connections require a session. Logout revokes the token and disconnects its live feeds; expiry is also checked for connected sockets. The development server restricts Vite filesystem access to the frontend directory so backend records cannot be read using `/@fs/` paths. SQLite database files are excluded from source imports. The frontend gates the workspace behind the account page and keeps authentication tokens out of localStorage. Scan JSON records and screenshots are preserved.

Node.js 22.13+ is required for the built-in `node:sqlite` module without a runtime flag; there is no native npm database add-on or separate database service to install.
