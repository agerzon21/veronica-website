/**
 * The signed contracts from Vercel Blob to the volume (docs/CLOADY.md, move day). Runs inside the web container:
 *   node hosting/cloady/copy-blobs.mjs --check          reads both sides, changes nothing
 *   node hosting/cloady/copy-blobs.mjs --copy [--yes]   copies every blob that is missing or different here
 * Each blob goes to FILES_DIR/<its pathname>, which is where api/_files.ts reads a Blob address from, so no row in the
 * database changes and the old addresses keep working. Every file is checked twice: its size against Blob's list, and the
 * SHA-256 of what was downloaded against the file read back from the volume. The list of names and checksums is kept as
 * FILES_DIR/blob-copy.sha256 (sha256sum's format, `sha256sum -c` checks it). Then every address the database holds
 * (client_portals.contract_signed_pdf_url) must open a file here.
 * Needs BLOB_READ_WRITE_TOKEN (read only of it: list and get; nothing in Blob is changed or deleted), FILES_DIR and
 * POSTGRES_URL. Prints names, counts and sizes only, never a token or an address of the database.
 */
import { list, get } from '@vercel/blob';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { volumePath } = await import(join(ROOT, '.server', 'api', '_files.js'));
const { pgSql } = await import(join(ROOT, 'api', '_pg.mjs'));
const say = (s) => console.log(`copy-blobs: ${s}`);
const sha = (b) => createHash('sha256').update(b).digest('hex');
const stop = (s) => { say(`STOPPED: ${s}`); process.exit(1); };

const args = process.argv.slice(2), mode = args.includes('--copy') ? 'copy' : args.includes('--check') ? 'check' : null, yes = args.includes('--yes');
if (!mode) { console.log('use: node hosting/cloady/copy-blobs.mjs --check | --copy [--yes]'); process.exit(2); }
const token = (process.env.BLOB_READ_WRITE_TOKEN ?? '').trim(), dir = (process.env.FILES_DIR ?? '').trim();
if (!token) stop('BLOB_READ_WRITE_TOKEN is not set, so Blob cannot be read.');
if (!dir) stop('FILES_DIR is not set.');

/** Every blob of the store, page by page. */
async function all() {
  const out = [];
  let cursor;
  do { const page = await list({ token, cursor, limit: 1000 }); out.push(...page.blobs); cursor = page.hasMore ? page.cursor : undefined; } while (cursor);
  return out;
}
async function bytesOf(url) {
  const b = await get(url, { access: 'private', token });
  if (!b || b.statusCode !== 200 || !b.stream) throw new Error(`Blob answered ${b?.statusCode ?? 'nothing'}`);
  return Buffer.from(await new Response(b.stream).arrayBuffer());
}

const blobs = await all();
say(`Blob holds ${blobs.length} file${blobs.length === 1 ? '' : 's'}, ${(blobs.reduce((a, b) => a + b.size, 0) / 1e6).toFixed(2)} MB.`);
const plan = blobs.map((b) => { const full = volumePath(b.url, dir); return { b, full, here: !!full && existsSync(full) && readFileSync(full).length === b.size }; });
const unsafe = plan.filter((p) => !p.full);
if (unsafe.length) stop(`${unsafe.length} blob name${unsafe.length === 1 ? '' : 's'} can't be a file name on the volume (for one: ${unsafe[0].b.pathname.slice(0, 60)}).`);
const todo = plan.filter((p) => !p.here);
say(`${plan.length - todo.length} already here with the same size, ${todo.length} to copy.`);

if (mode === 'copy') {
  if (!yes) { say(`would copy ${todo.length} file${todo.length === 1 ? '' : 's'} to the volume. Nothing changed: run it again with --yes.`); process.exit(1); }
  for (const p of todo) {
    const body = await bytesOf(p.b.url);
    if (body.length !== p.b.size) stop(`${p.b.pathname}: ${body.length} bytes downloaded, Blob lists ${p.b.size}.`);
    mkdirSync(dirname(p.full), { recursive: true });
    writeFileSync(`${p.full}.part`, body, { mode: 0o600 });
    renameSync(`${p.full}.part`, p.full);
    if (sha(readFileSync(p.full)) !== sha(body)) stop(`${p.b.pathname}: the file on the volume differs from what was downloaded.`);
  }
  say(`copied ${todo.length}.`);
}

// The checksums of everything here, against Blob's bytes for every file (a --check reads them all again).
const lines = [];
let differ = 0, missing = 0;
for (const p of plan) {
  if (!existsSync(p.full)) { missing++; continue; }
  const local = sha(readFileSync(p.full));
  if (mode === 'check' && local !== sha(await bytesOf(p.b.url))) { differ++; say(`DIFFERENT: ${p.b.pathname}`); }
  lines.push(`${local}  ${p.full.slice(dir.length + 1)}`);
}
if (mode === 'copy') { writeFileSync(join(dir, 'blob-copy.sha256'), `${lines.join('\n')}\n`); say(`checksums of ${lines.length} files in blob-copy.sha256.`); }

// Every address the database keeps must open a file here.
const sql = pgSql(process.env.POSTGRES_URL ?? stop('POSTGRES_URL is not set.'));
const rows = await sql`SELECT contract_signed_pdf_url AS u FROM client_portals WHERE contract_signed_pdf_url IS NOT NULL`;
const lost = rows.filter((r) => { const f = volumePath(r.u, dir); return !f || !existsSync(f); });
await sql.end();
say(`the database keeps ${rows.length} contract address${rows.length === 1 ? '' : 'es'}; ${rows.length - lost.length} open a file here, ${lost.length} don't.`);
if (missing || differ || lost.length) stop(`${missing} not copied yet, ${differ} different, ${lost.length} address${lost.length === 1 ? '' : 'es'} without a file.`);
say('SAME: every blob is here with the same bytes, and every address in the database opens its file.');
