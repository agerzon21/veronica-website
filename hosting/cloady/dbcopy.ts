/**
 * The move of Vero's database from Neon to the Postgres inside the Cloady app (docs/CLOADY.md). A port of gerz.dev's server/dbcopy.ts,
 * the tool that moved gerz.dev, with the same steps and checks; Vero's timer is switched by TIMER (server.ts), so there is no "live" mark.
 * Runs inside the web container, where both databases can be reached and no address ever reaches a Mac:
 *   node .server/hosting/cloady/dbcopy.js <step> [--yes]
 * Steps, in the order of the move day:
 *   --check       reads both sides and changes nothing: tables, rows, the migrations applied, whether the source is frozen
 *   --freeze      the source (SOURCE_DATABASE_URL, Neon's direct address) refuses every write from now on: ALTER DATABASE ... SET default_transaction_read_only = on,
 *                 then the other sessions of its role end, so none of them keeps writing on an old connection. Checked with a fresh connection.
 *   --copy        pg_dump of the source's public schema, then in ONE transaction on the target (POSTGRES_URL): the old schema goes, the copy comes in.
 *                 Then every table's row count, every sequence against its column's largest value, and the migrations ledger are compared on both sides.
 *                 Any difference stops with exit 1. Refuses while TIMER is on here (this app would be live, and its writes would be thrown away).
 *   --unfreeze    the source takes writes again (way back R1); its other sessions end, so none stays read-only.
 *   --reverse     way back after real writes (R2): with TIMER off here, this app's database is copied into REVERSE_DATABASE_URL (a NEW Neon branch, never the
 *                 frozen source), the same way and with the same comparison, and that branch is made writable.
 * Every step prints table names, counts and words only: never an address, a user name or a password. pg_dump, pg_restore and psql get the addresses in their
 * environment, never on their command line (where `ps` shows them), and what they say comes back with every secret taken out.
 * The dump lies in a private temporary folder for the time of the copy only. Without --yes, --freeze, --copy, --reverse and --unfreeze say what they would do and stop.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Readable } from 'node:stream';
import { StringDecoder } from 'node:string_decoder';
import type { Client as PgClient } from 'pg';
import { tls } from '../../api/_pg.mjs';

/** A host in the app's own network: compose's service names have no dots. */
const internal = (host: string) => /^[a-z][a-z0-9-]{0,62}$/i.test(host) && host !== 'localhost';
/** Whether this app's clock runs, which means it is the live site (server.ts). */
const timerOn = () => /^(on|1|true|yes)$/i.test(env('TIMER'));

const env = (k: string) => (process.env[k] ?? '').trim();
type Side = 'source' | 'target' | 'reverse';
const URLS: Record<Side, string> = { source: 'SOURCE_DATABASE_URL', target: 'POSTGRES_URL', reverse: 'REVERSE_DATABASE_URL' };
const NAMES: Record<Side, string> = { source: 'the source (Neon)', target: 'this app\'s database', reverse: 'the rollback branch' };
export class Stop extends Error {}

/** Every secret this tool knows, longest first, so none of them reaches the screen. */
function secrets(): string[] {
  const out: string[] = [];
  for (const k of Object.values(URLS)) {
    const v = env(k); if (!v) continue; out.push(v);
    try { const u = new URL(v); out.push(u.password, decodeURIComponent(u.password), u.username, decodeURIComponent(u.username), u.hostname); } catch { /* not an address */ }
  }
  return out.filter((s) => s.length >= 4).sort((a, b) => b.length - a.length);
}
export const scrub = (text: string) => secrets().reduce((t, s) => t.split(s).join('***'), text).replace(/postgres(ql)?:\/\/\S+/gi, 'postgres://***').slice(0, 400);

/** The address of a side, or a stop that names the setting (never its value). */
function address(side: Side): string {
  const v = env(URLS[side]);
  if (!v) throw new Stop(`${URLS[side]} is not set, so ${NAMES[side]} can't be reached.`);
  if (!/^postgres(ql)?:\/\//.test(v)) throw new Stop(`${URLS[side]} is not a postgres:// address.`);
  if (side !== 'target' && /-pooler\./.test(v)) throw new Stop(`${URLS[side]} is Neon's pooled address. The copy needs the direct one (Connection pooling off).`);
  return v;
}
/** The same encryption rules as api/_pg.mjs: the target may have its own certificate (DATABASE_CA); Neon's sides use the system's authorities. */
function clientConfig(side: Side, url: string) {
  if (side === 'target') return tls(url);
  return { connectionString: url.replace(/([?&]sslmode=)(prefer|require|verify-ca)\b/, '$1verify-full') };
}
async function connect(side: Side): Promise<PgClient> {
  const { default: pg } = await import('pg');
  const c = new pg.Client({ ...clientConfig(side, address(side)), connectionTimeoutMillis: 20_000, application_name: 'vero dbcopy' });
  c.on('error', () => { /* a session that ends is noticed by the next statement */ });
  await c.connect().catch((e) => { throw new Stop(`${NAMES[side]} doesn't answer: ${scrub(e.message)}`); });
  // This session may write even on a frozen database: --unfreeze needs it. Every other session follows the database's default.
  await c.query('SET default_transaction_read_only = off');
  await c.query(`SET statement_timeout = '15min'`);
  return c;
}
async function using<T>(side: Side, work: (c: PgClient) => Promise<T>): Promise<T> {
  const c = await connect(side);
  try { return await work(c); } finally { await c.end().catch(() => {}); }
}

/** The settings for pg_dump, pg_restore and psql: the address in the environment, never on a command line. */
function pgEnv(side: Side, dir: string): Record<string, string> {
  const u = new URL(address(side)), p = u.searchParams, mode = p.get('sslmode') ?? '', ca = (process.env.DATABASE_CA ?? '').replace(/\\n/g, '\n').trim();
  const out: Record<string, string> = { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: dir, PGHOST: decodeURIComponent(u.hostname), PGPORT: u.port || '5432', PGUSER: decodeURIComponent(u.username), PGPASSWORD: decodeURIComponent(u.password), PGDATABASE: decodeURIComponent(u.pathname.slice(1)), PGCONNECT_TIMEOUT: '20', PGAPPNAME: 'vero dbcopy', PGOPTIONS: '-c default_transaction_read_only=off' };
  if (side === 'target' && ca) { writeFileSync(join(dir, 'ca.pem'), ca, { mode: 0o600 }); Object.assign(out, { PGSSLROOTCERT: join(dir, 'ca.pem'), PGSSLMODE: internal(u.hostname) ? 'verify-ca' : 'verify-full' }); }
  else if (/^(prefer|require|verify-ca|verify-full)$/.test(mode)) Object.assign(out, { PGSSLMODE: 'verify-full', PGSSLROOTCERT: 'system' });
  else if (mode) out.PGSSLMODE = mode;
  if (p.get('channel_binding')) out.PGCHANNELBINDING = p.get('channel_binding')!;
  if (p.get('options')) out.PGOPTIONS = `${p.get('options')} ${out.PGOPTIONS}`;
  return out;
}
/** pg_dump, pg_restore and psql from PG_BIN when set (tests, a Mac), else from PATH (the image has Postgres 18's). */
const bin = (name: string) => (env('PG_BIN') ? join(env('PG_BIN'), name) : name);
/** Runs a Postgres program; resolves with its exit code and the end of what it said, secrets taken out. stdin/stdout may be piped between two of them. */
function run(name: string, args: string[], pgenv: Record<string, string>, io: { stdin?: NodeJS.ReadableStream; stdout?: 'pipe' | number } = {}) {
  const child = spawn(bin(name), args, { env: pgenv, stdio: [io.stdin ? 'pipe' : 'ignore', io.stdout ?? 'ignore', 'pipe'] });
  if (io.stdin) { child.stdin!.on('error', () => { /* the program ended first: its exit code says why */ }); io.stdin.on('error', () => child.stdin!.destroy()); io.stdin.pipe(child.stdin!); }
  let said = ''; child.stderr!.on('data', (b: Buffer) => { said = (said + b.toString()).slice(-4000); });
  const done = new Promise<{ code: number; said: string }>((ok) => {
    child.on('error', (e: NodeJS.ErrnoException) => ok({ code: -1, said: e.code === 'ENOENT' ? `${name} is not installed` : e.message }));
    child.on('close', (code) => ok({ code: code ?? -1, said: scrub(said.trim().split('\n').slice(-3).join(' ')) }));
  });
  return { child, done };
}

/* ---------- reading a side ---------- */
type Shape = { tables: Map<string, number>; sequences: { name: string; table: string; column: string; last: number; max: number }[]; schema: string | null; frozen: boolean; version: number };
const ident = (s: string) => `"${s.replace(/"/g, '""')}"`;
async function shape(c: PgClient): Promise<Shape> {
  const names = (await c.query(`SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`)).rows.map((r) => r.tablename as string);
  const tables = new Map<string, number>();
  for (const t of names) tables.set(t, Number((await c.query(`SELECT count(*)::bigint AS n FROM public.${ident(t)}`)).rows[0].n));
  // Every sequence that belongs to a column (serial, identity): its next value must lie above every id already there.
  const seqs = (await c.query(`SELECT s.relname AS name, t.relname AS tbl, a.attname AS col
      FROM pg_class s JOIN pg_depend d ON d.objid = s.oid AND d.classid = 'pg_class'::regclass AND d.refclassid = 'pg_class'::regclass
      JOIN pg_class t ON t.oid = d.refobjid JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = d.refobjsubid
      JOIN pg_namespace n ON n.oid = s.relnamespace WHERE s.relkind = 'S' AND n.nspname = 'public' ORDER BY 1`)).rows;
  const sequences: Shape['sequences'] = [];
  for (const r of seqs) {
    const last = (await c.query(`SELECT COALESCE(last_value, 0)::bigint AS v FROM pg_sequences WHERE schemaname = 'public' AND sequencename = $1`, [r.name])).rows[0]?.v;
    const max = (await c.query(`SELECT COALESCE(max(${ident(r.col)}), 0)::bigint AS v FROM public.${ident(r.tbl)}`)).rows[0].v;
    sequences.push({ name: r.name, table: r.tbl, column: r.col, last: Number(last ?? 0), max: Number(max) });
  }
  // The migrations applied (scripts/migrate.mjs's ledger): both sides must be at the same one.
  const schema = tables.has('schema_migrations') ? ((await c.query(`SELECT count(*) || ' migrations, the last ' || COALESCE(max(filename), 'none') AS v FROM schema_migrations`)).rows[0].v as string) : null;
  const frozen = (await c.query(`SELECT EXISTS (SELECT 1 FROM pg_db_role_setting s JOIN pg_database d ON d.oid = s.setdatabase WHERE d.datname = current_database() AND s.setrole = 0 AND 'default_transaction_read_only=on' = ANY (s.setconfig)) AS f`)).rows[0].f === true;
  const version = Number((await c.query(`SHOW server_version_num`)).rows[0].server_version_num);
  return { tables, sequences, schema, frozen, version };
}
const rows = (s: Shape) => [...s.tables.values()].reduce((a, b) => a + b, 0);

/** The differences between two sides, in words; none means the copy is whole. */
export function compare(from: Shape, to: Shape): string[] {
  const out: string[] = [];
  for (const [t, n] of from.tables) {
    const m = to.tables.get(t);
    if (m === undefined) out.push(`${t}: missing on the copy`); else if (n !== m) out.push(`${t}: ${n} rows, ${m} on the copy`);
  }
  for (const t of to.tables.keys()) if (!from.tables.has(t)) out.push(`${t}: only on the copy`);
  for (const q of to.sequences) if (q.last < q.max) out.push(`sequence ${q.name}: next value ${q.last + 1}, but ${q.table}.${q.column} already reaches ${q.max}`);
  if ((from.schema ?? '') !== (to.schema ?? '')) out.push(`migrations: ${from.schema ?? 'none'} on the source, ${to.schema ?? 'none'} on the copy`);
  return out;
}
function table(from: Shape, to: Shape | null) {
  const w = Math.max(10, ...[...from.tables.keys()].map((t) => t.length));
  const lines = [...from.tables].map(([t, n]) => `  ${t.padEnd(w)} ${String(n).padStart(9)}${to ? `  ${String(to.tables.get(t) ?? '-').padStart(9)}` : ''}`);
  return [`  ${'table'.padEnd(w)} ${'from'.padStart(9)}${to ? `  ${'copy'.padStart(9)}` : ''}`, ...lines, `  ${'(all)'.padEnd(w)} ${String(rows(from)).padStart(9)}${to ? `  ${String(rows(to)).padStart(9)}` : ''}`].join('\n');
}

/* ---------- the steps ---------- */
const say = (s: string) => console.log(`dbcopy: ${s}`);
/** Ends every other session of this role on this database: none keeps writing (freeze) or stays read-only (unfreeze) on an old connection. */
async function endOthers(c: PgClient) {
  const r = await c.query(`SELECT count(*) FILTER (WHERE pg_terminate_backend(pid)) AS n FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid() AND usename = current_user`);
  return Number(r.rows[0].n);
}
/** Whether a brand-new session of the side starts read-only, which is what every other client gets. */
async function freshIsReadOnly(side: Side): Promise<boolean> {
  const { default: pg } = await import('pg');
  const c = new pg.Client({ ...clientConfig(side, address(side)), connectionTimeoutMillis: 20_000, application_name: 'vero dbcopy check' });
  c.on('error', () => {});
  await c.connect();
  try { return (await c.query('SHOW default_transaction_read_only')).rows[0].default_transaction_read_only === 'on'; } finally { await c.end().catch(() => {}); }
}

async function freeze(side: Side, on: boolean) {
  await using(side, async (c) => {
    const db = (await c.query('SELECT current_database() AS d')).rows[0].d as string;
    await c.query(on ? `ALTER DATABASE ${ident(db)} SET default_transaction_read_only = on` : `ALTER DATABASE ${ident(db)} RESET default_transaction_read_only`);
    const ended = await endOthers(c);
    say(`${NAMES[side]} ${on ? 'is frozen: it refuses every write' : 'takes writes again'}; ${ended} other session${ended === 1 ? '' : 's'} ended.`);
  });
  const ro = await freshIsReadOnly(side);
  if (ro !== on) throw new Stop(`a new session of ${NAMES[side]} is still ${ro ? 'read-only' : 'writable'}. Stopping.`);
  say(`checked with a new session: ${on ? 'read-only' : 'writable'}.`);
}

/** Copies `from` into `to`: dump to a private file, then one transaction that empties `to`'s public schema and loads the copy. */
async function copy(from: Side, to: Side) {
  const dir = mkdtempSync(join(tmpdir(), 'vero-dbcopy-')), file = join(dir, 'copy.dump');
  try {
    const started = Date.now();
    const dump = run('pg_dump', ['--format=custom', '--compress=6', '--schema=public', '--no-owner', '--no-privileges', '--lock-wait-timeout=30000', `--file=${file}`], pgEnv(from, dir));
    const d = await dump.done;
    if (d.code !== 0) throw new Stop(`pg_dump of ${NAMES[from]} stopped (${d.code}): ${d.said || 'no reason given'}`);
    say(`dump of ${NAMES[from]}: ${(statSync(file).size / 1e6).toFixed(1)} MB in ${Math.round((Date.now() - started) / 1000)} s.`);
    const version = await using(to, async (c) => Number((await c.query('SHOW server_version_num')).rows[0].server_version_num));
    // Extensions in the public schema (Vero: pg_trgm, for the inbox search) are not in a dump of that schema, and dropping the schema drops them:
    // each is made again right after the schema, before the indexes that use it.
    const extensions = await using(from, async (c) => (await c.query(`SELECT e.extname AS x FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace WHERE n.nspname = 'public' ORDER BY 1`)).rows.map((r) => r.x as string));
    // One script, one transaction: the old public schema goes and the copy comes in, or nothing changes at all.
    // BEGIN here, and COMMIT only once pg_restore has ended well: a dump that breaks off half way ends psql's input without COMMIT, and Postgres rolls it all back.
    // ON_ERROR_STOP stops at the first error, which rolls it back too. Servers before 17 (Neon may run 16) don't know transaction_timeout, which pg_dump 18 sets.
    const restore = run('pg_restore', ['--no-owner', '--no-acl', '--file=-', file], pgEnv(from, dir), { stdout: 'pipe' });
    const older = version < 170000, out = restore.child.stdout!;
    const script = async function* () {
      // The dump of `--schema=public` makes the schema itself again (CREATE SCHEMA public), owned by whoever loads it.
      yield Buffer.from(`BEGIN;\nSET LOCAL lock_timeout = '60s';\nDROP SCHEMA IF EXISTS public CASCADE;\n`);
      // Whole lines, decoded as UTF-8 without splitting a character, so only the lines named here can change.
      const more = extensions.map((x) => `CREATE EXTENSION IF NOT EXISTS ${ident(x)} WITH SCHEMA public;`).join('\n');
      const edit = (t: string) => { let u = more ? t.replace(/^CREATE SCHEMA public;$/m, `CREATE SCHEMA public;\n${more}`) : t; if (older) u = u.replace(/^SET transaction_timeout = 0;$/gm, ''); return u; };
      const text = new StringDecoder('utf8'); let rest = '';
      for await (const chunk of out) { const s = rest + text.write(chunk as Buffer), cut = s.lastIndexOf('\n') + 1; rest = s.slice(cut); if (cut) yield Buffer.from(edit(s.slice(0, cut))); }
      rest += text.end(); if (rest) yield Buffer.from(edit(rest));
      const r = await restore.done;
      if (r.code !== 0) throw new Error('pg_restore broke off'); // no COMMIT: nothing of it stays
      yield Buffer.from(`\nCOMMIT;\n`);
    };
    const load = run('psql', ['--no-psqlrc', '--quiet', '--set=ON_ERROR_STOP=1', '--file=-'], pgEnv(to, dir), { stdin: Readable.from(script()) });
    const [r, l] = await Promise.all([restore.done, load.done]);
    if (r.code !== 0) throw new Stop(`pg_restore stopped (${r.code}): ${r.said || 'no reason given'}. ${NAMES[to]} is unchanged.`);
    if (l.code !== 0) throw new Stop(`loading into ${NAMES[to]} stopped (${l.code}): ${l.said || 'no reason given'}. Nothing changed there (one transaction).`);
    say(`loaded into ${NAMES[to]} in one transaction, ${Math.round((Date.now() - started) / 1000)} s in all.`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
async function verify(from: Side, to: Side): Promise<void> {
  const [a, b] = [await using(from, shape), await using(to, shape)];
  console.log(table(a, b));
  const diff = compare(a, b);
  if (diff.length) {
    for (const x of diff) say(`DIFFERENT: ${x}`);
    throw new Stop(`the copy differs from ${NAMES[from]} in ${diff.length} place${diff.length === 1 ? '' : 's'}.${from === 'source' && !a.frozen ? ' The source is not frozen, so the live site may have written since the dump (a drill): that is expected there, and never on the move day.' : ''}`);
  }
  say(`SAME: ${a.tables.size} tables, ${rows(a)} rows, ${b.sequences.length} sequences above their largest id, ${a.schema ?? 'no migrations ledger'}.`);
}

export async function main(argv: string[]): Promise<number> {
  const step = argv.find((a) => /^--(check|freeze|copy|unfreeze|reverse)$/.test(a)), yes = argv.includes('--yes');
  if (!step) { console.log('use: node .server/hosting/cloady/dbcopy.js --check | --freeze | --copy | --unfreeze | --reverse   (add --yes to change anything)'); return 2; }
  const ask = (what: string) => { if (!yes) { say(`would ${what}. Nothing changed: run it again with --yes.`); return false; } return true; };
  try {
    switch (step) {
      case '--check': {
        const t = await using('target', shape);
        if (env(URLS.source)) {
          const s = await using('source', shape);
          console.log(table(s, t));
          say(`source: ${s.frozen ? 'frozen' : 'takes writes'}, Postgres ${Math.floor(s.version / 10000)}, ${s.schema ?? 'no migrations ledger'}. Target: Postgres ${Math.floor(t.version / 10000)}, ${t.schema ?? 'no migrations ledger'}, timer ${timerOn() ? 'ON (live here)' : 'off'}.`);
          const diff = compare(s, t); say(diff.length ? `${diff.length} difference${diff.length === 1 ? '' : 's'} (expected before the copy).` : 'no difference.');
        } else { console.log(table(t, null)); say(`no SOURCE_DATABASE_URL. Target: ${t.schema ?? 'no migrations ledger'}, timer ${timerOn() ? 'ON (live here)' : 'off'}.`); }
        return 0;
      }
      case '--freeze': if (!ask('freeze the source: from then on it refuses every write, the live site\'s too')) return 1; await freeze('source', true); return 0;
      case '--unfreeze': if (!ask('let the source take writes again')) return 1; await freeze('source', false); return 0;
      case '--copy': {
        if (timerOn()) throw new Stop('TIMER is on here, so this app is the live site: a copy would throw away its writes. Turn the timer off (TIMER=off, redeploy) first if that is really meant.');
        const t = await using('target', shape);
        const s = await using('source', shape);
        say(s.frozen ? 'the source is frozen.' : 'the source is NOT frozen: a drill. Writes after the dump are not in the copy.');
        if (!ask(`replace this app's database (${t.tables.size} tables, ${rows(t)} rows) with a copy of the source (${s.tables.size} tables, ${rows(s)} rows)`)) return 1;
        await copy('source', 'target');
        await verify('source', 'target');
        return 0;
      }
      case '--reverse': {
        const back = address('reverse');
        if (env(URLS.source) && sameDb(back, address('source'))) throw new Stop('REVERSE_DATABASE_URL is the frozen source itself. Make a NEW Neon branch and give its address.');
        if (timerOn()) throw new Stop('TIMER is on here: turn it off (TIMER=off, redeploy) before the way back, so nothing writes here during the copy.');
        if (!ask('copy this app\'s database into the rollback branch, replacing what is there')) return 1;
        await copy('target', 'reverse');
        await verify('target', 'reverse');
        // A branch of the frozen database inherits the freeze; the site on Vercel must be able to write there.
        await using('reverse', async (c) => { const db = (await c.query('SELECT current_database() AS d')).rows[0].d as string; await c.query(`ALTER DATABASE ${ident(db)} RESET default_transaction_read_only`); });
        if (await freshIsReadOnly('reverse')) throw new Stop('the rollback branch is still read-only.');
        say('the rollback branch takes writes. Next: point Vercel\'s POSTGRES_URL at it, then DNS back (docs/CLOADY.md, R2).');
        return 0;
      }
    }
    return 2;
  } catch (e) {
    say(`STOPPED: ${e instanceof Stop ? e.message : scrub(String((e as Error)?.message ?? e))}`);
    return 1;
  }
}
/** Same server and database, whatever the user, password or settings. */
function sameDb(a: string, b: string) { try { const x = new URL(a), y = new URL(b); return x.hostname.replace(/-pooler\./, '.') === y.hostname.replace(/-pooler\./, '.') && (x.port || '5432') === (y.port || '5432') && x.pathname === y.pathname; } catch { return false; } }

// Only when started as a program (`node .server/hosting/cloady/dbcopy.js`), never when the build or a test imports it.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const [k, v] of Object.entries(process.env)) if (v === '') delete process.env[k]; // compose passes unset settings as empty text, as server.ts says
  void main(process.argv.slice(2)).then((code) => process.exit(code));
}
