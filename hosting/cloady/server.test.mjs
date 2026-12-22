// The whole server against a real Postgres, as a visitor and as Stripe and the cron would reach it.
// Needs a built site (dist/, `npm run build`) and TEST_POSTGRES_URL: a throwaway database with db/migrations applied,
// never the live one. Without either it is skipped. `npm run test:server`.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DB = process.env.TEST_POSTGRES_URL ?? '';
const skip = !DB ? 'TEST_POSTGRES_URL is not set' : !existsSync(join(ROOT, 'dist', 'index.html')) ? 'no dist/ (npm run build first)' : /neon\.tech|vero\.photography/.test(DB) ? 'TEST_POSTGRES_URL looks like a real database' : false;
const SECRET = 'whsec_test_only_0123456789', CRON = 'cron-test-only-0123456789';
let child, base, files, log = '';

const freePort = () => new Promise((ok) => { const s = createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
/** One request with node:http, which (unlike fetch) sends the Host header we name. */
const get = (path, headers = {}, init = {}) => new Promise((ok, bad) => {
  const u = new URL(base);
  const body = init.body === undefined ? null : Buffer.from(init.body);
  const req = request({ agent: false, host: u.hostname, port: u.port, path, method: init.method ?? 'GET', headers: { host: 'vero.photography', ...(body ? { 'content-length': body.length } : {}), ...headers } }, (res) => {
    const chunks = [];
    res.on('data', (c) => chunks.push(c));
    res.on('end', () => {
      const buf = Buffer.concat(chunks);
      ok({ status: res.statusCode, headers: { get: (k) => { const v = res.headers[k.toLowerCase()]; return v === undefined ? null : Array.isArray(v) ? v.join(', ') : v; } }, text: async () => buf.toString(), json: async () => JSON.parse(buf.toString()) });
    });
  });
  req.on('error', bad); // after an answer this changes nothing
  req.end(body ?? undefined);
});

before(async () => {
  if (skip) return;
  files = mkdtempSync(join(tmpdir(), 'vero-server-'));
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, ['.server/hosting/cloady/server.js'], {
    cwd: ROOT,
    env: { PATH: process.env.PATH, PORT: String(port), POSTGRES_URL: DB, FILES_DIR: files, CANONICAL_HOST: 'vero.photography', TRUSTED_IP_HEADER: 'x-forwarded-for', STRIPE_WEBHOOK_SECRET: SECRET, CRON_SECRET: CRON, TZ: 'UTC', OUTBOUND: 'on' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (d) => { log += d; }); child.stderr.on('data', (d) => { log += d; });
  for (let i = 0; i < 100; i++) { try { if ((await fetch(`${base}/_health`)).ok) return; } catch { /* not yet */ } await new Promise((r) => setTimeout(r, 100)); }
  throw new Error(`the server did not start:\n${log}`);
});
after(async () => {
  if (process.env.SHOW_SERVER_LOG) console.log(log);
  if (child) { child.kill('SIGTERM'); await new Promise((r) => child.once('exit', r)); }
  if (files) rmSync(files, { recursive: true, force: true });
});

test('pages, redirects and the names Vercel sent elsewhere', { skip }, async () => {
  for (const p of ['/', '/about', '/gallery', '/journal', '/privacy', '/contact']) {
    const r = await get(p);
    assert.equal(r.status, 200, p);
    assert.match(r.headers.get('content-type'), /text\/html/);
    assert.equal(r.headers.get('strict-transport-security'), 'max-age=63072000');
    assert.equal(r.headers.get('x-robots-tag'), null, p);
  }
  assert.equal((await get('/about')).headers.get('cache-control'), 'no-cache, must-revalidate');
  assert.equal((await get('/about')).headers.get('content-disposition'), 'inline; filename="about.html"', "Vercel names the file it serves");
  let r = await get('/portraits'); assert.equal(r.status, 308); assert.equal(r.headers.get('location'), '/gallery/portraits');
  r = await get('/about/'); assert.equal(r.status, 308); assert.equal(r.headers.get('location'), '/about');
  r = await get('/journal?x=1', { host: 'www.vero.photography' }); assert.equal(r.status, 308); assert.equal(r.headers.get('location'), 'https://vero.photography/journal?x=1');
  r = await get('/about', { 'x-forwarded-proto': 'http' }); assert.equal(r.status, 308); assert.equal(r.headers.get('location'), 'https://vero.photography/about');
  r = await get('//evil.example/x'); assert.equal(r.status, 308); assert.equal(r.headers.get('location'), '/evil.example/x');
  r = await get('/', { host: 'vero-test.cloady.io' }); assert.equal(r.status, 200); assert.equal(r.headers.get('x-robots-tag'), 'noindex');
  r = await get('/assets/not-there.js'); assert.equal(r.status, 404);
  r = await get('/admin'); assert.match(r.headers.get('x-robots-tag'), /noindex/);
  r = await get('/../../etc/passwd'); assert.notEqual(await r.text(), '', 'answers something'); assert.ok(!(await (await get('/%2e%2e/%2e%2e/etc/passwd')).text()).includes('root:x:0:0'), 'no file outside dist/');
  r = await get('/', { 'accept-encoding': 'br' }); assert.equal(r.headers.get('content-encoding'), 'br');
  r = await get('/about', {}, { method: 'HEAD' }); assert.equal(r.status, 200); assert.equal(await r.text(), '');
});

test('functions read the database through plain Postgres', { skip }, async () => {
  const r = await get('/api/reviews');
  assert.equal(r.status, 200);
  assert.equal((await r.json()).success, true);
  const g = await get('/api/gallery/list?category=portraits');
  assert.equal(g.status, 200);
  const login = await get('/api/portal/login', { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.9' }, { method: 'POST', body: JSON.stringify({ email: 'dana.reyes@example.com', password: 'not-a-password' }) });
  assert.ok([400, 401, 404].includes(login.status), `portal login answered ${login.status}`);
});

test("broken JSON gets Vercel's own 400; a body over 4.5 MB gets 413", { skip }, async () => {
  const r = await get('/api/subscribe', { 'content-type': 'application/json' }, { method: 'POST', body: '{"email":' });
  assert.equal(r.status, 400);
  assert.equal(await r.text(), 'Invalid JSON');
  const big = await get('/api/contact', { 'content-type': 'application/json' }, { method: 'POST', body: 'x'.repeat(4_600_000) });
  assert.equal(big.status, 413);
});

test("Stripe's webhook gets the exact bytes Stripe signed", { skip }, async () => {
  const body = JSON.stringify({ id: 'evt_test_1', type: 'customer.created', created: Math.floor(Date.now() / 1000), data: { object: { id: 'cus_test' } }, livemode: false });
  const t = Math.floor(Date.now() / 1000);
  const sig = createHmac('sha256', SECRET).update(`${t}.${body}`).digest('hex');
  const ok = await get('/api/inbox/stripe-webhook', { 'content-type': 'application/json', 'stripe-signature': `t=${t},v1=${sig}` }, { method: 'POST', body });
  assert.ok(ok.status >= 200 && ok.status < 300, `a signed event answered ${ok.status}: ${await ok.text()}`);
  const forged = await get('/api/inbox/stripe-webhook', { 'content-type': 'application/json', 'stripe-signature': `t=${t},v1=${sig}` }, { method: 'POST', body: body.replace('cus_test', 'cus_evil') });
  assert.equal(forged.status, 400);
});

test('the cron path takes only the secret, as on Vercel', { skip }, async () => {
  assert.equal((await get('/api/cron/gallery-sync')).status, 401);
  assert.equal((await get('/api/cron/gallery-sync', { authorization: 'Bearer wrong' })).status, 401);
  assert.equal((await get('/api/cron/no-such-job', { authorization: `Bearer ${CRON}` })).status, 404);
});

/** A second server with the gate closed, as on vero-preview and on vero-photography before move day. */
async function closedServer(extra) {
  const port = await freePort(); let out = '';
  const c = spawn(process.execPath, ['.server/hosting/cloady/server.js'], { cwd: ROOT, env: { PATH: process.env.PATH, PORT: String(port), POSTGRES_URL: DB, FILES_DIR: files, CANONICAL_HOST: 'vero.photography', TRUSTED_IP_HEADER: 'x-forwarded-for', TZ: 'UTC', ...extra }, stdio: ['ignore', 'pipe', 'pipe'] });
  c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { out += d; });
  const exited = new Promise((r) => c.once('exit', r));
  for (let i = 0; i < 100; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/_health`)).ok) return { c, port, out: () => out, exited }; } catch { /* not yet */ } if (c.exitCode !== null) return { c, port, out: () => out, exited, code: c.exitCode }; await new Promise((r) => setTimeout(r, 100)); }
  c.kill('SIGTERM'); throw new Error(`no start:\n${out}`);
}

test('gate closed: every answer noindex, the sending keys and the clock off; a preview refuses to send', { skip }, async () => {
  const s = await closedServer({ PREVIEW: '1', RESEND_API_KEY: 're_' + 'x'.repeat(30), STRIPE_SECRET_KEY: 'sk_live_' + 'x'.repeat(20), TIMER: 'on', CRON_SECRET: CRON });
  try {
    const r = await new Promise((ok, bad) => { const q = request({ agent: false, host: '127.0.0.1', port: s.port, path: '/', headers: { host: 'vero.photography' } }, (res) => { res.resume(); res.on('end', () => ok(res)); }); q.on('error', bad); q.end(); });
    assert.equal(r.statusCode, 200); assert.equal(r.headers['x-robots-tag'], 'noindex');
    assert.match(s.out(), /gate is closed \(a preview\)/); assert.match(s.out(), /Off here: RESEND_API_KEY, STRIPE_SECRET_KEY, TIMER\./);
    assert.doesNotMatch(s.out(), /the clock is on/); assert.doesNotMatch(s.out(), /re_x{30}|sk_live_x/);
  } finally { s.c.kill('SIGTERM'); await s.exited; }
  const bad = await closedServer({ PREVIEW: '1', OUTBOUND: 'on' });
  assert.equal(bad.code ?? await bad.exited, 1); assert.match(bad.out(), /a preview never sends/);
});

test('SIGTERM ends the server cleanly', { skip }, async () => {
  child.kill('SIGTERM');
  const code = await new Promise((r) => child.once('exit', r));
  assert.equal(code, 0, log);
  child = null;
});
