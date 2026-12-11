# The worker on Railway

The app stays on Vercel. A small worker on Railway does the background work, because Vercel bills a function's CPU while it runs and does not keep a server
running between requests. The worker is `scripts/copy-worker.ts`: the app's own scheduler run with plain Node, no Next and no build.

- copy trading: followed traders are looked at every two seconds, and at once when Hyperliquid reports one of their fills;
- the wallet checks, every minute: price-driven rules alert with the app closed;
- the demo perps keeper, every minute: stops, take-profits, liquidations and funding on the devnet program.

## Railway settings

- Source: this repo, branch `main`. No build command.
- Start command: `node --experimental-transform-types scripts/copy-worker.ts` (transform, not strip: the generated program client uses enums).
- Node 22: set the variable `RAILPACK_NODE_VERSION=22`. Node 26 removed `--experimental-transform-types` and can't run the enums, so the worker
  crash-loops on it with "bad option".
- Variables, the same values as on Vercel:
  - `DATABASE_URL` (the same database), `AGENT_KEY_SECRET`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `NEXT_PUBLIC_SITE_URL`: copy trading;
  - `HELIUS_API_KEY` and/or `ALCHEMY_API_KEY`: wallet checks;
  - `PAPER_RELAYER_SEED`, `PAPER_PRICE_SIGNER_SEED`: demo keeper.
  A job whose keys are missing is skipped; the start line in the logs names it.
- One replica. Two would follow the same traders and could place the same copy twice.

## Crons

With the worker running, turn off the outside cron jobs (cron-job.org) that call `/api/cron/copy` and `/api/cron/check`. To be sure a cron left on does nothing,
set `JOBS_ON_WORKER=1` on Vercel.
