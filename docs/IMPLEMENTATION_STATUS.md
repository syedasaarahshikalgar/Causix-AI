# Local workspace implementation status

The five approved milestones are implemented in the default local runtime. The full pipeline remains local; the separate lightweight Vercel source-analysis mode is documented in DEPLOYMENT.md.

| Milestone                             | Delivered                                                                                                                                                  | Validation                                                                                                                                                                  |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Real browser scans                 | Sample, folder snapshot, public GitHub preflight; real creation, events, cancellation, findings and screenshots                                            | Browser-launched sample: 11 findings; browser public MDN import/scan: 1 accessibility finding; folder picker accepted Vite fixture                                          |
| 2. Trusted execution and localization | Static/Vite Docker adapters, resource limits, anonymous public package checks, lint, axe, maps and audit availability                                      | Docker integration asserts read-only root, non-root user, memory and loopback binding; Vite crash maps to src/main.js                                                       |
| 3. Fixes and verification             | Canonical LangGraph, validated handoffs, independent branches, actual diffs, baseline reproduction, bounded retry and cleanup                              | Sample: 3 verified branches; controlled new-error rejection, retry exhaustion at 3, malformed model response rejection, non-reproducing baseline inconclusive               |
| 4. Saved evidence and regression      | Persistent records/events/screenshots, historical scans, test-fixed-branch, regression, JSON/HTML/PDF/patch downloads; optional snippet and draft PR tools | Actual browser fixed-branch follow-up: cart crash absent, 10 recurring, one newly exposed API request; restart retained records; PDF downloaded and rendered for inspection |
| 5. Interface                          | Overview, New scan, Live monitor, Findings, Fix lab, History/regression, Settings; Light/Dark/System; responsive layout and reduced motion                 | Browser desktop/mobile checks in both themes, folder chooser, filters, evidence modal, diff/verification, theme persistence; no browser console errors at completion        |

## Commands validated

- `npm run setup`: completed, both dependency audits reported zero vulnerabilities; all readiness checks passed.
- `npm test`: local checks, cloud compatibility, original backend/API/auth/localizer/patcher tests and frontend voice tests passed.
- `npm run test:local`: nine focused checks passed, including missing prerequisites/stopped daemon, size limits, invalid locks, regression coverage and baseline verification.
- `npm run test:local:integration`: passed with Docker, including sample fixes/regression, import sanitation, actual container cancellation/cleanup, recovery, retries and malformed model output.
- `npm run test:worker:vite`: passed Docker-only install/build, source-map localization, rebuilt fix verification and original-source preservation.
- `npm run build`: passed.
- Duplicate `npm run dev`: exited cleanly with an actionable occupied-port message; one normal startup uses no separate HMR port.

The optional real Gemini/Groq/Ollama services and GitHub draft publishing were not exercised against external accounts. Retry and malformed-response scenarios use a controlled local Ollama-compatible test endpoint. No PR was published. Automated browser acceptance was performed through the app controls; the repository integration tests exercise the same API and engine.

Source support stays intentionally restricted. An independent Vite package may have at most 50 direct dependencies and 500 locked packages; anonymous public npm availability is checked before installation. Unsupported builds, failed audits and unavailable verification remain visible rather than being presented as clean results. The first image download and package/repository network operations need connectivity.

## SQLite accounts and entry experience

The default local UI now opens with Log in / Create account and a scroll-through product introduction. Signup collects name, email, password and confirmation; passwords require at least 10 characters. SQLite stores account records and revocable 12-hour sessions, while existing scan JSON records remain intact. Scan data is scoped to the signed-in account. Unowned legacy records remain on disk and are hidden. Previous local accounts migrate automatically.

The API, screenshots and live events require a valid session. Vite file access is restricted to frontend files. Signup confirmation, duplicate email handling, salted password storage, login failure, session persistence/expiry/revocation, legacy-account migration, API protection, cross-origin rejection, anonymous socket rejection and rate limiting are covered by tests. Browser checks exercised signup, confirmation errors, incorrect/correct login, reload persistence, logout, mobile sizing and the interactive source → finding → verified-diff tour. A separate temporary workspace was used for browser test accounts.

Validation: full `npm test`, authenticated `npm run test:local:integration`, and the production frontend build passed. Node.js 22.13+ supplies SQLite directly; no database server or new database npm package is required.

## Account privacy and Vercel source-analysis mode

All local project/scan/finding/patch queries are scoped to the authenticated account at the store boundary. Reports, screenshots, event replay and Socket.io delivery enforce that ownership. Unowned legacy records remain on disk but are hidden. The workspace resets when account identity changes.

Launch now performs inspection automatically if it has not already completed, and explains missing readiness or source selection. Hosted mode uses one Vercel project with same-origin API functions, persistent Turso/libSQL accounts and history, bounded JSON source uploads, HTML parsing, ESLint rules, patch suggestions and exports. It never executes source or calls suggestions runtime-verified. The previous cloud workflow stays available separately.

Validated: full npm test, local Docker integration (sample/patch/regression/cancellation/recovery/retries), six hosted analyzer/API/GitHub tests, Vercel production build and browser acceptance with an actual demo-app folder import. The folder produced four source findings and one unverified suggestion. Browser account switching showed an empty history for the second user. Remote Turso credentials and an actual Vercel deployment were not exercised.
