# Orbit Pass — Causix presentation app

A separate, deliberately imperfect campus-events website. Three small HTML pages, CSS, JavaScript, and a local SVG. No npm install, database, model key, API, external image, or build step is needed.

## Import and demonstrate

1. Start Docker and Causix (`npm run dev` from the Causix root), then create a local account or log in.
2. In **New Scan → Local folder → Choose folder**, select **this `demo-app` folder**, not the whole Causix repository.
3. Leave **Project subdirectory** and **Running website URL** empty. Click **Inspect project**; it should be supported as Static JavaScript.
4. Keep **5 pages**, **3 patches**, **2 attempts**, and **AI off**. Launch the scan.
5. Follow the agents in the run’s **Overview**, then open **Findings**. Look for the booking crash, the missing image alt text, and the unnamed campus-code field.
6. Open the booking exception → **Inspect patch**. Explain the change from `booking.total` to `booking?.total` and show baseline reproduction plus branch verification.
7. Click **Test this fixed version**. In the new run’s Overview, show the booking crash absent and the other issues recurring. This tests one independent branch; it does not combine all three patches.
8. Return to **Scan History** to show both runs. Download a report from the Findings tab if desired.

The scan starts its own Docker preview. There is no second server command to run. You can also open `index.html` directly in a browser to show the app’s design; relative links and local assets work without a web server. The broken booking is intentional.

## Known defects for the presenter

| Defect                                     | Where                                       | Expected handling                                                                             |
| ------------------------------------------ | ------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Reading `.total` from an undefined booking | `scripts/booking.js` on `booking.html`      | Rule patch adds optional chaining; the existing zero-total fallback and code button then work |
| Hero poster missing alt text               | `index.html`                                | Rule patch adds image alt text; review automatically generated wording                        |
| Campus-code input has no accessible label  | `booking.html`                              | Rule patch adds an accessible label                                                           |
| Link points to missing speakers page       | `index.html` → `speakers.html`              | Real broken-link finding; manual review                                                       |
| Schedule artwork does not exist            | `index.html` → `assets/campus-schedule.svg` | Real broken-image finding; manual review                                                      |

The first three are designed for Causix’s default three-patch budget. Additional accessibility findings or repeated asset findings can occur; use actual evidence rather than memorizing a total. Each patch is independently verified and original files stay unchanged. This app does not process payments or create real bookings.

## Validated result

A real local Docker scan with AI disabled produced **7 findings and 3 verified patches**. Verification reproduced each original failure before checking the fix. The home page is reachable at both `/` and `/index.html`, so the crawler can report four visited URLs for these three HTML pages and repeat the home-page image findings.

## Files

- `index.html`: landing page and poster.
- `events.html`: event listing with functioning category filters.
- `booking.html`: deliberately broken booking summary and campus-code field.
- `scripts/booking.js`: source-localization and repair demonstration.
- `scripts/events.js`: working filter interaction.
- `styles.css`, `assets/midnight-sessions.svg`: all styling and artwork, kept local.

Keep the intentional defects in this folder for repeatable presentations. Use Causix’s managed fixed branches for before/after demonstrations.
