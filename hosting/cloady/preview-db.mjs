/**
 * vero-preview's database (docs/CLOADY.md, "Previews"): the app's own empty Postgres gets every migration and the
 * stand-in data of preview-seed.sql (made-up clients, a few public portfolio photos). Run by boot.sh before anything
 * else, only when PREVIEW=1. Each start: migrations that are new on the branch are applied; the stand-in data goes in
 * at every start, each part once. Never on any other app: without PREVIEW=1, or with an address that isn't the app's
 * own Postgres, it stops and changes nothing.
 *   node hosting/cloady/preview-db.mjs
 */
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const url = process.env.POSTGRES_URL ?? '';
const stop = (why) => { console.error(`preview-db: ${why} Nothing changed.`); process.exit(1); };
if (!/^(on|1|true|yes)$/i.test(process.env.PREVIEW ?? '')) stop('PREVIEW is not set: this is only for vero-preview.');
let host = '';
try { host = new URL(url).hostname; } catch { stop('POSTGRES_URL is not an address.'); }
if (!['postgres', 'localhost', '127.0.0.1'].includes(host)) stop(`the database is at "${host}", not the app's own Postgres.`);

const db = new pg.Client({ connectionString: url });
await db.connect();
try {
  const has = async (t) => (await db.query('select to_regclass($1) is not null as ok', [`public.${t}`])).rows[0].ok;
  if (!(await has('schema_migrations'))) {
    await db.query(readFileSync(join(ROOT, 'db/migrations/036-schema-migrations.sql'), 'utf8'));
    console.log('preview-db: a new database, the migrations ledger made');
  }
  const up = spawnSync(process.execPath, [join(ROOT, 'scripts/migrate.mjs'), 'up', '--yes'], { env: { ...process.env, DB_DRIVER: 'pg' }, encoding: 'utf8' });
  if (up.status !== 0) stop(`the migrations failed:\n${(up.stdout + up.stderr).slice(-2000)}`);
  console.log(`preview-db: migrations: ${(up.stdout.trim().split('\n').pop() ?? '').replace(/\x1b\[[0-9;]*m/g, '')}`);
  // Every start: each part of the stand-in data goes in once (ON CONFLICT, NOT EXISTS), so photos added to the file arrive with the next build.
  await db.query(readFileSync(join(ROOT, 'hosting/cloady/preview-seed.sql'), 'utf8'));
  const n = (await db.query(`select (select count(*) from gallery_photos)::int as g, (select count(*) from client_portals)::int as c, (select count(*) from reviews)::int as r, (select count(*) from journal_posts)::int as j`)).rows[0];
  console.log(`preview-db: stand-in data: ${n.g} photos, ${n.c} made-up clients, ${n.r} stand-in reviews, ${n.j} journal post`);
} finally { await db.end(); }
