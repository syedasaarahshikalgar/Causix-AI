# Deployment is deferred

The current application is a local workspace: run `npm run setup`, start Docker, then `npm run dev`. Frontend, API and events share one loopback address. See README.md.

The previous Vercel API, GitHub Actions worker, cloud UI modules and root vercel.json remain as reference for future deployment work. They are not the default runtime. The current local UI depends on persistent files, live Socket.io events and a Docker engine; those capabilities are not supplied by a Vercel function. Do not deploy the current local entry point with the retained cloud configuration and expect the local workflow to function.

A later deployment phase must explicitly reconnect a hosted UI/API to an isolated asynchronous worker, authentication, durable storage and event transport, and then validate that experience. No separate hosting setup or cloud credentials are needed for the current milestones.
