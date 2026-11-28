# Orbit Pass: manual GitHub upload and demo guide

This guide puts the `demo-app` website into its own **public GitHub repository**, then shows how to scan it in Causix. Everything on GitHub can be done in your browser. Publishing a live website with GitHub Pages is an optional last step.

## 1. Create a public repository

1. Sign in to [GitHub](https://github.com).
2. Open [Create a new repository](https://github.com/new).
3. Under **Owner**, select your personal account.
4. Enter **orbit-pass-demo** as the repository name.
5. Optionally enter a description: `A small campus events app for demonstrating Causix.`
6. Set visibility to **Public**. This allows Causix to download the source without a GitHub token.
7. Leave **Add README** off; this demo already has one. Leave the other initialization options at their defaults.
8. Click **Create repository**.

You should now see an empty repository. Keep this browser tab open. These steps follow [GitHub's repository creation guide](https://docs.github.com/en/repositories/creating-and-managing-repositories/creating-a-new-repository).

## 2. Upload the demo files manually

1. In the empty repository, click **uploading an existing file**. If the repository already contains files, use **Add file → Upload files** instead.
2. Open Finder and navigate to your Causix project, then open **demo-app**.
3. Press **⌘A** to select everything **inside** `demo-app`.
4. Drag the selected files **and the `assets` and `scripts` folders** into GitHub's upload area. Wait for the uploads to finish.
5. Enter the commit message **Add Orbit Pass demo app**. A commit is a saved version of your files.
6. If offered a branch choice, select the current/default branch, normally **main**.
7. Save using the final **Commit changes** or **Propose changes** button shown by GitHub. If it requires a new branch, create the proposed pull request and merge it into `main` before continuing.

GitHub supports dragging files and folders into its upload interface; see [the official upload guide](https://docs.github.com/en/repositories/working-with-files/managing-files/adding-a-file-to-a-repository).

Upload the folder's **contents**, rather than the entire Causix project or a ZIP file. Your repository's **Code** tab should show:

```text
orbit-pass-demo/
├── assets/
│   └── midnight-sessions.svg
├── scripts/
│   ├── booking.js
│   └── events.js
├── booking.html
├── DEPLOY_GUIDE.md
├── events.html
├── index.html
├── README.md
└── styles.css
```

Keep the existing filenames and folder structure. In particular, `index.html` should appear directly in the repository root. Upload only the demo's files; do not include credentials or `.env` files from another project.

## 3. Confirm that the repository is public

1. Check for the **Public** label beside the repository name.
2. Copy its address. It should look like:

   ```text
   https://github.com/YOUR-USERNAME/orbit-pass-demo
   ```

3. Open that address in a private/incognito browser window without signing in. You should be able to see the file list and open `index.html` as source code.

Replace `YOUR-USERNAME` with your actual GitHub username. The repository URL above is the address to give Causix; a public website is not required.

## 4. Scan the GitHub repository in Causix

1. Start Docker Desktop and wait for its engine to be running.
2. Open a terminal in the **Causix project root**, not inside `demo-app`, and run:

   ```sh
   npm run dev
   ```

   On a machine that has not been set up yet, run `npm run setup` first.

3. Open [Causix locally](http://127.0.0.1:5173). Create a local account once, or log in with your existing account.
4. Choose **New Scan → Public GitHub**.
5. Paste your repository URL.
6. Leave **Project subdirectory** empty when `index.html` is at the repository root.
7. Leave **Running website URL** empty. Causix will create its own Docker preview.
8. Click **Inspect project**. Expect a supported **Static JavaScript** project.
9. Keep **5 pages**, **3 patches**, **2 attempts**, and **AI disabled**.
10. Click **Launch local investigation**.

No GitHub token or AI key is required for this public-repository demo.

## 5. Present the results

1. **Overview:** watch the agents and live activity.
2. **Findings:** open the booking exception, `Cannot read properties of undefined (reading 'total')`.
3. **Inspect patch → Fixes:** show `booking.total` changing to `booking?.total`, its managed branch, and verification evidence.
4. **Test this fixed version:** let the follow-up scan finish, then show the regression results in its Overview.
5. **Scan History:** show the original and follow-up runs.

The demo was tested locally with **7 findings and 3 verified patches**. Counts can vary with tool versions and coverage. Other intentional defects include missing image alt text, an unnamed input, a broken speakers link, and missing schedule artwork. Keep these defects for the first scan so there is something to demonstrate. Each fix branch contains one independent fix; testing one branch does not combine all patches.

## 6. Optional: publish the demo website with GitHub Pages

Skip this section if you only need to demonstrate repository scanning.

1. In your `orbit-pass-demo` repository, open **Settings → Pages**.
2. Under **Build and deployment**, set **Source** to **Deploy from a branch**.
3. Select **main** (or your default branch) and **/(root)**, then save.
4. Wait for publication. GitHub notes that changes can take up to 10 minutes to appear.
5. Open the URL shown on the Pages settings screen, usually:

   ```text
   https://YOUR-USERNAME.github.io/orbit-pass-demo/
   ```

The app uses relative asset and navigation paths, so it can live under this repository path. Its booking crash and missing content remain intentional until repaired. GitHub Pages hosts this static demo; Causix itself continues to run locally. See [GitHub's Pages setup guide](https://docs.github.com/en/pages/quickstart).

For the repeatable Causix presentation, continue using the **repository URL** and leave the optional live URL empty.

## Troubleshooting

| What you see                                        | What to do                                                                                                                                   |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| GitHub shows only a ZIP file                        | Upload the extracted files and directories instead.                                                                                          |
| GitHub shows a top-level `demo-app` folder          | Set Causix's **Project subdirectory** to `demo-app`. For Pages publishing from the root, upload the contents at the repository root instead. |
| The repository is not accessible without signing in | Confirm you created it as **Public** and copied the correct URL.                                                                             |
| Causix cannot access the repository                 | Open the URL yourself, check internet connectivity, and retry after any GitHub rate limit clears.                                            |
| Preflight does not find the frontend                | Check that `index.html` is at the selected project root and that all uploads were saved to the default branch.                               |
| Docker engine is unavailable                        | Start Docker Desktop, wait for its engine, then use Causix's **Recheck** action.                                                             |
| The booking total stays at “Loading…”               | This is the deliberate JavaScript defect. Scan it and inspect the proposed fix.                                                              |
| A speaker page or schedule image is missing         | These are intentional broken-link and broken-image findings.                                                                                 |
| Pages shows a 404                                   | Check the publishing branch, `/(root)` setting, and root `index.html`; wait for the Pages deployment to finish.                              |

To update the demo later, use **Add file → Upload files** again, upload the changed files with the same paths, and save a new commit. Start a new Causix scan to investigate the updated source.
