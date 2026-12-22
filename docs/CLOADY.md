# vero.photography on Cloady

Branch `cloady/move`. Vercel keeps working exactly as before: nothing here runs on Vercel, and every change to `api/` falls back to today's behavior when the server below is not the one running.

## What runs where

| On Vercel (today) | On our own server (Cloady, Docker) |
|---|---|
| `api/*.ts` as Vercel functions | the same files, through `hosting/cloady/server.ts` (Vercel's `req`/`res` helpers in `shim.ts`, `vercel.json`'s redirects, rewrites and headers in `router.ts`, each function's `maxDuration`, `waitUntil` kept alive) |
| Neon HTTP driver, `neon()` | plain Postgres through `pg` (`api/_pg.mjs`), behind the same `getDb()`; chosen by `DB_DRIVER=pg`, which the server sets |
| Vercel Blob for signed contracts | a folder on the volume (`api/_files.ts`, `FILES_DIR`); old Blob addresses in the database are read from the volume by their pathname, so no row changes |
| Vercel crons (`vercel.json`) | `hosting/cloady/timer.ts`, on only with `TIMER=on`, calling the same paths with `CRON_SECRET` |
| GitHub Action `refresh-instagram.yml` asks Vercel for a build at 06:00 UTC | the timer's `rebuild` job at `TIMER_REBUILD_HOUR` (6), a Cloady redeploy |
| `VERCEL_DEPLOY_HOOK_URL` | `CLOADY_DEPLOY_TOKEN`, `CLOADY_WORKSPACE`, `CLOADY_APP` (`api/_deploy-hook.ts`) |
| the gallery's static photos and the prerendered pages at build time | the same two scripts when the container starts (`hosting/cloady/boot.sh`), because the database lives inside the app and an image is built without it |
| www and http sent to `https://vero.photography` by Vercel's domain settings | `CANONICAL_HOST=vero.photography` |

## The gate: nothing is sent until move day

`OUTBOUND` (compose default `off`, `hosting/cloady/gate.ts`). Closed, the server starts without every key that sends: Resend, Instagram and WhatsApp replies, pushes, OpenAI, Drive, redeploys, Blob, and a live Stripe key (a test key stays). The clock stays off even with `TIMER=on`, and every answer says `X-Robots-Tag: noindex`. The log's first lines say which: `server: the gate is closed: nothing is sent ...` and the names it took out (never a value). So the real app can hold Vero's keys and a copy of her data on its `*.cloady.io` name and still reach nobody. Scripts run by hand in the container (dbcopy, copy-blobs, migrate) are separate processes and keep what they need. On move day `OUTBOUND=on` goes in with `SITE_ENV=production` and `TIMER=on`, in the same step that turns Vercel's crons off.

## Previews: a clickable link for every client request

The app `vero-preview` (Cloady workspace `gerz-dev`, env `preview`) runs a request's branch with **stand-in data only**: its own empty Postgres gets the migrations and `hosting/cloady/preview-seed.sql` when it starts (`PREVIEW=1`, `preview-db.mjs`: 19 of her public portfolio photos (the five the Weddings page names among them), two made-up clients, three stand-in reviews, one stand-in journal post; nothing from her database). With `PREVIEW=1` the gate can never open: the server refuses to start with `OUTBOUND=on` or `SITE_ENV=production`.

For request `<n>` (its branch `req/<n>-<words>` pushed to GitHub):

```sh
node hosting/cloady/preview.mjs <n>          # e.g. 1; --dry-run shows what it would do
```

It makes `preview/req-<n>` = `cloady/move` plus the request's own commits (cherry-picked; a conflict stops it and names the files, nothing pushed), pushes that branch (never `main`), points `vero-preview` at it, waits for the build (about 10 minutes) and prints the address. The hub puts that address on the request (`work.mjs req --id <n> --ready ... --preview <url>`). One request at a time: the next request's preview moves the app on. After move day use `--base origin/main` (the request's branch then needs nothing added).

Check on a phone size before handing the link on: the preview is noindex, Stripe test keys only, no mail.

## Run it on a Mac

```sh
npm ci
POSTGRES_PASSWORD=$(openssl rand -hex 24) docker compose -p vero up --build
# 3000 taken? printf 'services:\n  web:\n    ports: !override ["3130:3000"]\n' > compose.override.yml (git-ignored), then the same line
# then: curl -H 'Host: vero.photography' http://localhost:3130/
```

The database starts empty. Apply the migrations inside the app: `docker compose -p vero exec web node scripts/migrate.mjs` (status), then `up --yes` for a fresh database. The copy from Neon on move day brings the ledger with it.

Without Docker: `npm run build` against a local Postgres (`POSTGRES_URL=... DB_DRIVER=pg`), then `node hosting/cloady/build.mjs` and `POSTGRES_URL=... FILES_DIR=... TRUSTED_IP_HEADER=none node .server/hosting/cloady/server.js`.

## Tests

`TEST_POSTGRES_URL=postgres://...` (a throwaway database with `db/migrations` applied, never the live one), then `npm run test:server`: the type check of `api/` and `hosting/`, the rules of `vercel.json`, Vercel's body parsing, the clock, the file store, the driver against a real Postgres, and the whole server as a visitor, as Stripe (a signed event, a forged one) and as the cron would reach it. `npm run build` stays the full check it is on Vercel.

## The tools for the move

- `node .server/hosting/cloady/dbcopy.js --check | --freeze | --copy | --unfreeze | --reverse` (add `--yes` to change anything): the database from Neon (`SOURCE_DATABASE_URL`, its direct address) into this app's Postgres in one transaction, then every table's rows, every sequence and the migrations ledger compared. `--freeze` makes Neon refuse writes for the copy; `--unfreeze` and `--reverse` are the ways back. Extensions in the public schema (`pg_trgm`) are made again with the copy.
- `node hosting/cloady/copy-blobs.mjs --check | --copy --yes`: every blob to `FILES_DIR/<pathname>`, size and SHA-256 checked, a checksum list kept, then every address in `client_portals.contract_signed_pdf_url` must open a file.

## The apps (Cloady workspace gerz-dev, region use1)

| App | Env | Branch | What it holds |
|---|---|---|---|
| `vero-photography` | production | `cloady/move` (autoUpdate off) | the real site from move day: its Postgres, the `files` volume, her keys (`docs/redesign/cloady/vero-env.sh` in AlexWebsite), the gate closed until then |
| `vero-preview` | preview | `preview/req-<n>` (autoUpdate on) | one client request at a time, stand-in data only |

## Settings that differ from Vercel

`POSTGRES_URL` (the app's own Postgres), `FILES_DIR=/data/files`, `CANONICAL_HOST`, `SITE_ENV=production` on the real app only, `TRUSTED_IP_HEADER` (the header Cloady's proxy sets; the server refuses to start in production without it), `TIMER`, `OUTBOUND` (the gate, `off` until move day), `PREVIEW` (`1` on vero-preview only), the three `CLOADY_*`. Every other setting is the same name and value as on Vercel; `compose.yml` lists them all. `BLOB_READ_WRITE_TOKEN`, `SOURCE_DATABASE_URL` and `REVERSE_DATABASE_URL` are for the move only.
