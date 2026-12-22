#!/usr/bin/env node
/**
 * A clickable preview of one client request on Cloady (docs/CLOADY.md, "Previews"):
 *   node hosting/cloady/preview.mjs <request number | branch>  [--app vero-preview] [--base origin/cloady/move] [--dry-run]
 *
 * 1. Finds the request's branch on GitHub (origin/req/<n>-<words>, or the branch named).
 * 2. Makes preview/req-<n> = the base (cloady/move until move day, main after it) plus the request's own commits
 *    (cherry-picked, in order), in a throwaway worktree. A conflict stops it: nothing is pushed, the files are named.
 * 3. Pushes preview/req-<n> (never main), points the app vero-preview at it, and waits for the deploy.
 * 4. Prints the preview's address: that is the link for the request's "Ready for you to approve".
 *
 * vero-preview has its own Postgres with stand-in data only (PREVIEW=1: preview-db.mjs) and the gate closed for good
 * (gate.ts): nothing is sent, every page is noindex. One request at a time: building the next request moves the app on.
 * The Cloady token is the Cloady CLI's (~/.config/cloady/config.json) and is never printed. Only the calls listed in ALLOWED
 * are made, so this can never reach DNS, domains, billing or another app.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2), flag = (f) => args.includes(f), opt = (f, d) => { const i = args.indexOf(f); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const which = args.find((a, i) => !a.startsWith('--') && !['--app', '--base'].includes(args[i - 1]));
const die = (s, code = 1) => { console.error(`preview: ${s}`); process.exit(code); };
if (!which) die('use: node hosting/cloady/preview.mjs <request number | branch> [--app vero-preview] [--base origin/cloady/move] [--dry-run]');
const APP = opt('--app', 'vero-preview'), WS = 'gerz-dev', ENV = 'preview', BASE = opt('--base', 'origin/cloady/move'), DRY = flag('--dry-run');
if (!/^vero-preview(-[a-z0-9-]+)?$/.test(APP)) die('the app must be vero-preview (or vero-preview-<something>): never the real site.');

const REPO = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
const git = (...a) => execFileSync('git', ['-C', REPO, ...a], { encoding: 'utf8', maxBuffer: 1 << 28 }).trim();

// 1. The request's branch.
git('fetch', '-q', 'origin');
const remote = git('branch', '-r', '--format=%(refname:short)').split('\n').map((s) => s.trim());
const n = /^\d+$/.test(which) ? which : (/^(?:origin\/)?req\/(\d+)\b/.exec(which) ?? [])[1];
if (!n) die(`"${which}" is neither a request number nor a req/<n>-... branch.`);
const found = /^\d+$/.test(which) ? remote.filter((b) => b === `origin/req/${n}` || b.startsWith(`origin/req/${n}-`)) : remote.filter((b) => b === `origin/${which.replace(/^origin\//, '')}`);
if (found.length !== 1) die(found.length ? `more than one branch for request ${n}: ${found.join(', ')}. Name one.` : `no branch origin/req/${n}-... on GitHub. Push the request's branch first.`);
const REQ = found[0], PREVIEW = `preview/req-${n}`;
if (!remote.includes(BASE)) die(`the base ${BASE} is not on GitHub.`);
const commits = git('rev-list', '--reverse', '--no-merges', `origin/main..${REQ}`).split('\n').filter(Boolean);
if (!commits.length) die(`${REQ} has no commits beyond main.`);
console.log(`preview: ${REQ} (${commits.length} commit${commits.length > 1 ? 's' : ''}) on ${BASE}`);

// 2. preview/req-<n> in a throwaway worktree.
const wt = mkdtempSync(join(tmpdir(), 'vero-preview-'));
let sha;
try {
  git('worktree', 'add', '-q', '--detach', wt, BASE);
  // The same base and the same request give the same commit, so building it again pushes nothing new.
  const when = git('log', '-1', '--format=%cI', REQ);
  const inWt = (...a) => execFileSync('git', ['-C', wt, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, GIT_COMMITTER_NAME: 'preview', GIT_COMMITTER_EMAIL: 'preview@gerz.dev', GIT_COMMITTER_DATE: when } }).trim();
  try { inWt('cherry-pick', '-x', ...commits); }
  catch {
    const files = (() => { try { return inWt('diff', '--name-only', '--diff-filter=U'); } catch { return ''; } })();
    try { inWt('cherry-pick', '--abort'); } catch { /* nothing to abort */ }
    die(`the request does not apply on ${BASE} by itself. Conflicts in:\n  ${files.split('\n').join('\n  ') || '(see git)'}\nResolve them on a branch ${PREVIEW} by hand (only what conflicts), push it, and run this with --base origin/${PREVIEW}... or ask the request's agent. Nothing was pushed.`, 2);
  }
  sha = inWt('rev-parse', 'HEAD');
  if (DRY) console.log(`preview: (dry run) would push ${sha.slice(0, 7)} to ${PREVIEW}`);
  else { inWt('push', '-q', '--force', 'origin', `HEAD:refs/heads/${PREVIEW}`); console.log(`preview: pushed ${sha.slice(0, 7)} to ${PREVIEW}`); }
} finally {
  try { git('worktree', 'remove', '--force', wt); } catch { rmSync(wt, { recursive: true, force: true }); }
}

// 3. Cloady: point the app at the branch and wait for the deploy.
const ROOT = 'https://cloady.com', A = `/api/workspaces/${WS}/apps/${APP}`;
const ALLOWED = [['GET', `/api/workspaces/${WS}`], ['PATCH', A], ['GET', `${A}/deploys/active`], ['GET', `${A}/services`], ['POST', `${A}/deploy`]];
const token = (() => { try { return JSON.parse(readFileSync(join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'cloady', 'config.json'), 'utf8')).token; } catch { return ''; } })();
if (!token) die('no Cloady token: sign in with the Cloady CLI first (~/.config/cloady/config.json).');
async function api(method, path, body) {
  if (!ALLOWED.some(([m, p]) => m === method && p === path)) die(`refused ${method} ${path}: not a preview step`);
  if (method === 'PATCH' && JSON.stringify(Object.keys(body)) !== '["branch"]') die('refused: a preview changes only the branch');
  const u = new URL(ROOT + path); if (path !== `/api/workspaces/${WS}`) u.searchParams.set('env', ENV);
  if (DRY && method !== 'GET') { console.log(`preview: (dry run) ${method} ${path} ${JSON.stringify(body)}`); return {}; }
  const r = await fetch(u, { method, headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(60_000) }).catch((e) => ({ ok: false, status: 0, text: async () => e.message }));
  const text = await r.text();
  if (!r.ok) die(`${method} ${path}: ${r.status} ${text.split(token).join('[hidden]').slice(0, 300)}`);
  return text ? JSON.parse(text) : {};
}
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms)), started = Date.now();
const app = ((await api('GET', `/api/workspaces/${WS}`)).workspace?.services ?? []).find((x) => x.slug === APP && x.env === ENV);
if (!app) die(`there is no app ${APP} (${ENV}) in ${WS}. docs/CLOADY.md says how it was made.`);
const branchNow = app.source?.branch;
if (branchNow !== PREVIEW) { await api('PATCH', A, { branch: PREVIEW }); console.log(`preview: ${APP} now follows ${PREVIEW} (was ${branchNow ?? '?'})`); }
if (DRY) process.exit(0);
let d = null, asked = branchNow !== PREVIEW;
const now = (await api('GET', `${A}/deploys/active`)).deploy;
const already = now?.sha === sha && ['live', 'deployed'].includes(now.status);
for (let i = 0; i < 180 && !already; i++) {
  d = (await api('GET', `${A}/deploys/active`)).deploy;
  const ours = d && d.sha?.startsWith(sha.slice(0, 7));
  if (ours && ['live', 'deployed', 'failed'].includes(d.status)) break;
  if (!ours && !asked && i === 9) { await api('POST', `${A}/deploy`, { sha, author: 'preview', commitMsg: `${PREVIEW}: ${REQ}` }); asked = true; }
  await sleep(10_000);
}
if (already) { d = now; console.log(`preview: ${sha.slice(0, 7)} is live there already`); }
if (!d || !d.sha?.startsWith(sha.slice(0, 7)) || !['live', 'deployed'].includes(d.status)) die(`the deploy is ${d?.status ?? 'not seen'} after 30 minutes. Build log: streamDeployLogs ${APP} (env preview) deploy ${d?.id ?? '?'}.`);
const url = ((await api('GET', `${A}/services`)).services ?? []).flatMap((s) => s.endpoints ?? []).find((e) => e.component === 'web')?.url;
if (!url) die('live, but no address found: getWorkspace gerz-dev shows it.');
// The container makes its pages on start (boot.sh): the address answers once that is done.
for (let i = 0; i < 30; i++) { const r = await fetch(url, { signal: AbortSignal.timeout(20_000) }).catch(() => null); if (r?.ok) break; await sleep(10_000); }
console.log(`preview: live in ${Math.round((Date.now() - started) / 60_000)} min: ${url}`);
console.log(`preview: for the hub: node docs/redesign/tools/work.mjs req --id ${n} --ready ... --preview ${url}`);
