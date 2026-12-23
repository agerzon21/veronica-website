#!/usr/bin/env node
/**
 * Close the finished months of the Money page by hand: the same work the daily
 * money-sync job does after its provider sync (api/_money-months.ts
 * closeMonths), for when the job has not run yet.
 *
 *   npm run money:close              # READ ONLY: prints what it would freeze
 *   npm run money:close -- --yes     # writes it
 *
 * Flags:
 *   --yes        required to write. No prompt, on purpose (scripts/migrate.mjs).
 *   --url-env=X  read the connection string from env var X. Default order is
 *                POSTGRES_URL_LOCAL, then POSTGRES_URL.
 *
 * The connection string in .env.local points at the LIVE database. Writing
 * there needs Alex's OK. Idempotent: running it twice writes nothing the
 * second time. Needs migration 065.
 */
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { neon } from '@neondatabase/serverless';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TMP = join(ROOT, 'node_modules', `.money-close-${process.pid}`);
const argv = process.argv.slice(2);
const YES = argv.includes('--yes');
const urlEnv = argv.find((a) => a.startsWith('--url-env='))?.slice('--url-env='.length);

for (const name of ['.env.local', '.env']) {
  const p = join(ROOT, name);
  if (!existsSync(p)) continue;
  for (const line of readFileSync(p, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
}
const order = urlEnv ? [urlEnv] : ['POSTGRES_URL_LOCAL', 'POSTGRES_URL'];
const via = order.find((k) => process.env[k]);
if (!via) {
  console.error(`No connection string. Looked at: ${order.join(', ')}.`);
  process.exit(1);
}
const host = (() => { try { const u = new URL(process.env[via]); return `${u.hostname}${u.pathname}`; } catch { return '(unparseable)'; } })();

const port = (rel) => {
  const out = join(TMP, rel.replace(/\.ts$/, '.js'));
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, ts.transpileModule(readFileSync(join(ROOT, rel), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText);
};

try {
  mkdirSync(TMP, { recursive: true });
  writeFileSync(join(TMP, 'package.json'), '{"type":"module"}');
  for (const f of ['src/data/money.ts', 'src/data/payment-handles.ts', 'src/data/sales-tax.ts', 'api/_money.ts', 'api/_money-months.ts']) port(f);
  const { loadMoneyInput, easternMonth } = await import(join(TMP, 'api/_money.js'));
  const B = await import(join(TMP, 'api/_money-months.js'));

  const sql = neon(process.env[via]);
  console.log(`Database: ${host} (from ${via})${YES ? '' : '. READ ONLY: add --yes to write.'}`);
  const now = new Date();
  const today = now.toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
  const [input, endNotes, closes] = await Promise.all([loadMoneyInput(sql, easternMonth(now)), B.loadEndNotes(sql), B.loadCloses(sql)]);
  if (!closes.ready) {
    console.error('money_closes is missing: run migration 065 first (node scripts/migrate.mjs).');
    process.exit(1);
  }
  const ctx = { input, today, endNotes };
  const todo = B.closesToWrite(B.finishedLines(B.monthBook(ctx), ctx), closes.rows);
  if (!todo.length) console.log('Nothing to close: every finished month is frozen.');
  for (const r of todo) console.log(`  ${r.month}  ${r.serviceId.padEnd(18)} rev ${r.revision}  $${r.usd.toFixed(2)}  ${r.basis}${r.estimated ? ' (estimated)' : ''}  ${r.status}`);
  if (YES && todo.length) {
    const out = await B.closeMonths(sql, ctx);
    console.log(`Wrote ${out.written} line(s).`);
  }
} finally {
  rmSync(TMP, { recursive: true, force: true });
}
