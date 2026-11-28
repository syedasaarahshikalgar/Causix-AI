# Why the complete Causix application was not deployed on Vercel

Causix does more than check code. Its complete version starts a project in Docker, opens it in a test browser, finds problems, and checks whether a suggested fix works.

Think of Vercel as the place that hosts our website. Causix also needs a temporary computer to run and test each uploaded project. Hosting the website alone does not provide our existing Docker testing setup.

## 1. The complete online version needs extra resources and may become expensive

Vercel can host our interface and lightweight code-analysis API together on its free plan. However, our current Vercel version does not run uploaded applications, take browser screenshots, or verify fixes by executing them.

Running those features online would require an execution service, such as Vercel Sandbox, and changes to connect it to Causix. We would also need somewhere to save accounts, reports, and screenshots.

Vercel Sandbox currently includes a limited free allowance. Therefore, it would be incorrect to say that Vercel always requires an expensive paid plan. A small demonstration might fit within the allowance. However, repeated builds, browser tests, and patch checks consume that allowance. When a Hobby quota is exhausted, new sandboxes are paused until it resets; continuing sooner requires an upgrade.

For students with a strict zero-cost budget, this makes the complete online version harder to plan and maintain. Paid usage could become expensive for the team, depending on how often people scan projects. We have not measured the cost of a complete hosted scan.

## 2. Other options are not practical for the current project scope

These alternatives are technically possible, but each adds work or requirements beyond the current local setup:

| Option | Why it was not selected |
| --- | --- |
| GitHub Actions | Requires workflow integration and credentials. Scans can wait in a queue. Folder uploads need storage for transfer, and private code needs careful handling. |
| A separate cloud server | Requires another service to set up, secure, monitor, and maintain. Free offers have limits; a suitable server may cost money. |
| A student's laptop connected to the hosted app | The laptop, internet connection, and Docker must remain running whenever someone wants a scan. It also needs a job connection between the website and laptop. |
| Source analysis only on Vercel | Fits the existing hosted implementation, but cannot demonstrate the complete browser-testing and verified-fix workflow. |

For this college project, the decision is to keep the complete demonstration local. This avoids introducing additional cloud services and lets the team use the Docker testing workflow already built into the project. The computer still needs the required software and enough resources to run the tests.

## How to run the complete demonstration

Start Docker, then run:

```bash
npm run dev
```

Open the address printed in the terminal. The interface and backend run together, and supported projects are tested using the local Docker setup.

To preview the simpler source-analysis version intended for Vercel, run:

```bash
npm run dev:hosted
```

## References

Platform details checked on 28 November 2026. Free allowances and pricing can change.

- [Vercel Sandbox: running uploaded code in isolation](https://vercel.com/docs/sandbox)
- [Vercel Sandbox free allowances, pricing, and quotas](https://vercel.com/docs/sandbox/pricing)
- [GitHub Actions billing and free usage](https://docs.github.com/en/actions/concepts/billing-and-usage)
