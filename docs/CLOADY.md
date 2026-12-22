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

## Run it on a Mac

```sh
npm ci
POSTGRES_PASSWORD=$(openssl rand -hex 24) WEB_PORT=3130 docker compose -p vero up --build
# then: curl -H 'Host: vero.photography' http://localhost:3130/
```

The database starts empty. Apply the migrations inside the app: `docker compose -p vero exec web node scripts/migrate.mjs` (status), then `up --yes` for a fresh database. The copy from Neon on move day brings the ledger with it.

Without Docker: `npm run build` against a local Postgres (`POSTGRES_URL=... DB_DRIVER=pg`), then `node hosting/cloady/build.mjs` and `POSTGRES_URL=... FILES_DIR=... TRUSTED_IP_HEADER=none node .server/hosting/cloady/server.js`.

## Tests

`TEST_POSTGRES_URL=postgres://...` (a throwaway database with `db/migrations` applied, never the live one), then `npm run test:server`: the type check of `api/` and `hosting/`, the rules of `vercel.json`, Vercel's body parsing, the clock, the file store, the driver against a real Postgres, and the whole server as a visitor, as Stripe (a signed event, a forged one) and as the cron would reach it. `npm run build` stays the full check it is on Vercel.

## The tools for the move

- `node .server/hosting/cloady/dbcopy.js --check | --freeze | --copy | --unfreeze | --reverse` (add `--yes` to change anything): the database from Neon (`SOURCE_DATABASE_URL`, its direct address) into this app's Postgres in one transaction, then every table's rows, every sequence and the migrations ledger compared. `--freeze` makes Neon refuse writes for the copy; `--unfreeze` and `--reverse` are the ways back. Extensions in the public schema (`pg_trgm`) are made again with the copy.
- `node hosting/cloady/copy-blobs.mjs --check | --copy --yes`: every blob to `FILES_DIR/<pathname>`, size and SHA-256 checked, a checksum list kept, then every address in `client_portals.contract_signed_pdf_url` must open a file.

## Settings that differ from Vercel

`POSTGRES_URL` (the app's own Postgres), `FILES_DIR=/data/files`, `CANONICAL_HOST`, `SITE_ENV=production` on the real app only, `TRUSTED_IP_HEADER` (the header Cloady's proxy sets; the server refuses to start in production without it), `TIMER`, the three `CLOADY_*`. Every other setting is the same name and value as on Vercel; `compose.yml` lists them all. `BLOB_READ_WRITE_TOKEN`, `SOURCE_DATABASE_URL` and `REVERSE_DATABASE_URL` are for the move only.
