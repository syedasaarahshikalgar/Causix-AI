# Deploy Causix on Vercel Hobby

The React frontend and the `/api` backend deploy together as **one Vercel project**. There is no separate backend host, Docker worker, GitHub Actions runner, or AI API key in this deployment.

## What the hosted version does

- Sign up and log in using salted scrypt passwords and revocable HttpOnly sessions.
- Analyze the bundled sample, a selected frontend folder, or a small public GitHub repository.
- Run ESLint source rules and HTML checks for missing referenced files and accessibility markup.
- Show file/line locations, private scan history, source regression comparisons, suggested diffs and JSON/HTML/PDF/patch downloads.
- Keep accounts and reports in persistent SQLite-compatible storage using Turso/libSQL.

**Hosted analysis does not execute uploaded code.** It does not install dependencies, build a target app, crawl a running website, capture screenshots, audit installed dependencies, create Git branches, or verify runtime fixes. Suggested patches require review. Run the local Docker version for those checks.

## 1. Create persistent storage

Create a Turso account and database using the dashboard at https://turso.tech. Choose its free plan if it is available for your account and suitable for your usage. Copy the database URL and a database authentication token. No CLI is required.

Vercel Functions cannot use the project's local SQLite file as durable shared storage. Turso is the storage service; the frontend and API still live in one Vercel deployment. The server creates its `hosted_*` tables automatically. Your local SQLite accounts and scans are not uploaded or migrated.

## 2. Import the project in Vercel

1. Upload/push this Causix repository to your GitHub account.
2. In Vercel choose **Add New → Project**, then import that repository.
3. Leave **Root Directory** at the repository root, not `frontend`.
4. Use **Other** for Framework Preset. `vercel.json` supplies installation, build and output settings.
5. Add these environment variables to Production and Preview as needed:

   | Variable | Value |
   | --- | --- |
   | `TURSO_DATABASE_URL` | Database URL copied from Turso, usually `libsql://…turso.io` |
   | `TURSO_AUTH_TOKEN` | Database authentication token |

6. Use Node.js 22.13+ (Node 24 is suitable), then choose **Deploy**.
7. Open the resulting Vercel URL and create a new account. Select **Bundled sample → Analyze source** to check the installation.

Do not put the token in frontend code or a variable beginning with `VITE_`. Do not commit `.env`, SQLite files, source snapshots, or user records. If environment values change, redeploy.

The configured build command is `npm run build:vercel`, which selects the hosted interface. `/api/*` routes go to `api/index.js`; other routes serve the React app. API responses are never cached. A missing database configuration produces an explicit setup message.

## 3. Upload and demo your folder

1. Log in, select **Local folder**, then choose `demo-app`.
2. Leave Project subdirectory empty when the folder itself is the frontend root.
3. Choose **Analyze source**. Inspection runs automatically; you can also inspect separately.
4. Open Findings, then Fixes for a reviewable source suggestion where available.
5. Open Scan History. Only this account's runs appear. Sign in with another account to demonstrate the separation.

Hosted imports accept **500 files, 2 MiB of text source, 200 KiB per text file**, with a 3.5 MB serialized request cap below Vercel's default request limit. Binary assets are included as filenames for reference checking; their bytes are not uploaded. Dependencies, build output, Git metadata, databases and known secret files are excluded. Do not upload secrets embedded in ordinary source files.

Public GitHub import has the same source limits plus a maximum of 80 downloaded text files and an 18-second download budget. It uses GitHub's anonymous API and can encounter public rate limits. Import a downloaded frontend folder if that happens. A frontend subdirectory may be selected before inspection.

## 4. Test the hosted experience locally

```bash
npm ci
npm ci --prefix frontend
npm run dev:hosted
```

Open the address printed in the terminal. This uses the same hosted API and source analyzer with a separate local development SQLite database at `backend/data/hosted-preview.sqlite`. Docker and Chromium are unnecessary. This preview does not connect to the production Turso database.

If another Causix server is running, stop it with Control+C, or use:

```bash
CAUSIX_DEV_PORT=5174 npm run dev:hosted
```

Use `npm run dev` for the full local Docker scanner. After backend changes, stop and restart that command; frontend changes hot reload.

## Checks and practical limits

```bash
npm test
npm run build:vercel
```

The function has a 60-second budget and completes analysis before responding; no background jobs or WebSocket server are required. Scan/report refresh uses normal HTTP. Hobby and Turso free plans have quotas; this configuration is designed for small student demos, not unlimited usage. Review current quotas before inviting many users.

Troubleshooting:

- **Account setup message:** configure both Turso variables, ensure the token can write tables, and redeploy.
- **Folder cannot launch locally:** restart `npm run dev` to load the updated backend; check Docker readiness, or choose `npm run dev:hosted` for source-only analysis.
- **Unsupported project:** select a small standalone frontend instead of an entire backend or workspace repository.
- **Upload too large:** select the frontend folder and remove large generated/source files.
- **No screenshots or verified fixes on Vercel:** these require the full local Docker scanner; source suggestions are intentionally unverified.
- **Old local scans absent after login:** older records without account ownership remain preserved on disk but are hidden, rather than exposed to every account.

Official references: [Vercel function limits](https://vercel.com/docs/functions/limitations), [Turso + Vercel](https://docs.turso.tech/integrations/vercel).

The older optional GitHub Actions deployment is retained for reference in `docs/LEGACY_ACTIONS_DEPLOYMENT.md`; it is not used by this configuration.
