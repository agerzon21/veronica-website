// Our own server's parts, without a server: vercel.json's rules, Vercel's helpers, the clock, the file store, the
// Postgres driver's text. Runs on the built files: `npm run test:server` (hosting/cloady/build.mjs first).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const S = join(ROOT, '.server');
const { pattern, rules, redirectFor, rewriteFor, ruled, functionName, mergedQuery, daily, fill } = await import(join(S, 'hosting/cloady/router.js'));
const { parseBody, queryObject, cookies, weakEtag, ApiError } = await import(join(S, 'hosting/cloady/shim.js'));
const { slotOf, cronJobs, makeTimer } = await import(join(S, 'hosting/cloady/timer.js'));
const { applyGate, SENDING_KEYS } = await import(join(S, 'hosting/cloady/gate.js'));
const { compose, tls } = await import(join(ROOT, 'api/_pg.mjs'));
const config = JSON.parse(readFileSync(join(ROOT, 'vercel.json'), 'utf8'));
const R = rules(config);
const u = (p) => new URL(`http://x${p}`);

test('patterns: named groups, groups with their own pattern, regex groups, wildcards', () => {
  assert.ok(pattern('/api/portal/:action').test('/api/portal/login'));
  assert.ok(!pattern('/api/portal/:action').test('/api/portal/a/b'));
  const cat = pattern('/gallery/:category(portraits|weddings)');
  assert.equal(cat.exec('/gallery/weddings').groups.category, 'weddings');
  assert.ok(!cat.test('/gallery/aerial'));
  assert.ok(pattern('/((?!assets/).*)').test('/anything/here'));
  assert.ok(!pattern('/((?!assets/).*)').test('/assets/x.js'));
  assert.ok(pattern('/(.*).html').test('/about.html'));
  assert.ok(pattern('/contact/:path*').test('/contact'));
  assert.ok(pattern('/contact/:path*').test('/contact/a/b'));
  assert.equal(fill('/photo/:category/:photoId.html', { category: 'family', photoId: 'x-y' }), '/photo/family/x-y.html');
});

test("vercel.json's redirects and rewrites land where Vercel sends them", () => {
  assert.deepEqual(redirectFor(R, '/portraits'), { to: '/gallery/portraits', status: 308 });
  assert.equal(redirectFor(R, '/gallery'), null);
  const w = (p) => { const r = rewriteFor(R, u(p), {}); return r && `${r.path}${r.query.size ? `?${r.query}` : ''}`; };
  assert.equal(w('/api/portal/login'), '/api/portal?action=login');
  assert.equal(w('/api/admin/today'), '/api/admin?action=today');
  assert.equal(w('/api/cron/gallery-sync'), '/api/cron?job=gallery-sync');
  assert.equal(w('/api/inbox/stripe-webhook'), '/api/inbox?action=stripe-webhook');
  assert.equal(w('/gallery/portraits'), '/gallery/portraits.html');
  assert.equal(w('/photo/family/sunset'), '/photo/family/sunset.html');
  assert.equal(w('/journal/a-post'), '/journal/a-post.html');
  assert.equal(w('/about'), '/about.html');
  assert.equal(w('/some/app/route'), '/index.html');
  assert.equal(w('/assets/missing.js'), null);
});

test('the destination wins for its own keys; the visitor keeps the rest', () => {
  const q = mergedQuery(new URLSearchParams('action=evil&x=1&x=2'), new URLSearchParams('action=login'));
  assert.deepEqual(queryObject(q), { action: 'login', x: ['1', '2'] });
});

test('header rules: every matching one, a later one wins, keys in lower case', () => {
  assert.equal(ruled(R, '/assets/app.js')['cache-control'], 'public, max-age=31536000, immutable');
  assert.match(ruled(R, '/admin')['x-robots-tag'], /noindex/);
  assert.match(ruled(R, '/portal/x')['x-robots-tag'], /noindex/);
  assert.equal(ruled(R, '/about')['cache-control'], 'no-cache, must-revalidate');
});

test('every function in api/ is served, and only those', () => {
  const onDisk = readdirSync(join(ROOT, 'api')).filter((f) => f.endsWith('.ts') && !f.startsWith('_') && !f.endsWith('.d.ts')).map((f) => f.slice(0, -3)).sort();
  const listed = readFileSync(join(ROOT, 'hosting/cloady/functions.ts'), 'utf8');
  for (const n of onDisk) assert.ok(listed.includes(`'../../api/${n}.js'`), `functions.ts misses api/${n}.ts`);
  assert.equal((listed.match(/from '\.\.\/\.\.\/api\//g) ?? []).length, onDisk.length, 'functions.ts lists a function api/ no longer has');
  const names = new Set(onDisk);
  assert.equal(functionName('/api/portal', names), 'portal');
  assert.equal(functionName('/api/_db', names), null);
  assert.equal(functionName('/api/portal/x', names), null);
  for (const k of Object.keys(config.functions ?? {})) assert.ok(names.has(k.replace(/^api\/|\.ts$/g, '')), `vercel.json names ${k}, which is not a function`);
});

test("bodies as Vercel parses them, and Vercel's own 400 for broken JSON", () => {
  assert.deepEqual(parseBody(Buffer.from('{"a":1}'), 'application/json; charset=utf-8'), { a: 1 });
  assert.deepEqual(parseBody(Buffer.from(''), 'application/json'), {});
  assert.throws(() => parseBody(Buffer.from('{'), 'application/json'), (e) => e instanceof ApiError && e.statusCode === 400 && e.message === 'Invalid JSON');
  assert.deepEqual({ ...parseBody(Buffer.from('a=1&b=x%20y'), 'application/x-www-form-urlencoded') }, { a: '1', b: 'x y' });
  assert.equal(parseBody(Buffer.from('hi'), 'text/plain'), 'hi');
  assert.ok(Buffer.isBuffer(parseBody(Buffer.from('x'), 'application/octet-stream')));
  assert.equal(parseBody(Buffer.from('x'), 'multipart/form-data; boundary=z'), undefined);
});

test('cookies and ETags', () => {
  assert.deepEqual(cookies('a=1; b="two"; c=%20x; a=again'), { a: '1', b: 'two', c: ' x' });
  assert.deepEqual(cookies(undefined), {});
  assert.match(weakEtag(Buffer.from('hello')), /^W\/"5-[A-Za-z0-9+/]{27}"$/);
});

test("the clock: vercel.json's crons, a slot once, a missed one within 6 hours", async () => {
  assert.deepEqual(daily('0 12 * * *'), { minute: 0, hour: 12 });
  assert.equal(daily('*/30 * * * *'), null);
  assert.throws(() => cronJobs([{ path: '/x', schedule: '*/5 * * * *' }], async () => {}), /can't keep/);
  const job = { minute: 0, hour: 2 };
  assert.equal(slotOf(job, new Date('2027-01-05T01:59:00Z')), null);
  assert.equal(slotOf(job, new Date('2027-01-05T02:00:00Z')), '2027-01-05T02:00');
  assert.equal(slotOf(job, new Date('2027-01-05T07:59:00Z')), '2027-01-05T02:00');
  assert.equal(slotOf(job, new Date('2027-01-05T08:01:00Z')), null);
  assert.equal(slotOf({ minute: 0, hour: 23 }, new Date('2027-01-06T01:00:00Z')), '2027-01-05T23:00');
  const dir = mkdtempSync(join(tmpdir(), 'vero-timer-')), state = join(dir, '.timer.json');
  try {
    let runs = 0;
    const calls = [];
    const jobs = cronJobs(config.crons, async (p) => { calls.push(p); });
    const t = makeTimer([...jobs, { name: 'count', minute: 0, hour: 12, run: async () => { runs++; } }], state, { log() {}, error() {} });
    await t.look(new Date('2027-01-05T12:30:00Z'));
    await t.look(new Date('2027-01-05T12:31:00Z'));
    assert.equal(runs, 1);
    assert.deepEqual(calls, ['/api/cron/instagram-check']);
    // A restart remembers the slot.
    const again = makeTimer([{ name: 'count', minute: 0, hour: 12, run: async () => { runs++; } }], state, { log() {}, error() {} });
    await again.look(new Date('2027-01-05T13:00:00Z'));
    assert.equal(runs, 1);
    await again.look(new Date('2027-01-06T12:00:00Z'));
    assert.equal(runs, 2);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the Postgres driver: placeholders in order, values never in the text', () => {
  const parts = (s, ...v) => compose(s, v);
  assert.deepEqual(parts`select * from t where a = ${1} and b = ${"x'; drop table t;--"}`, { text: 'select * from t where a = $1 and b = $2', params: [1, "x'; drop table t;--"] });
  assert.deepEqual(parts`select 1`, { text: 'select 1', params: [] });
  assert.equal(tls('postgres://u:p@db.neon.tech/x?sslmode=require', '').connectionString, 'postgres://u:p@db.neon.tech/x?sslmode=verify-full');
  assert.equal(tls('postgres://u:p@postgres:5432/vero?sslmode=disable', '').connectionString, 'postgres://u:p@postgres:5432/vero?sslmode=disable');
  assert.throws(() => tls('postgres://u@h/x', 'not a pem'), /PEM/);
});

test('the file store: a volume, Blob addresses read from it by their pathname, nothing outside it', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'vero-files-'));
  const was = process.env.FILES_DIR;
  process.env.FILES_DIR = dir;
  try {
    const { putPrivate, getPrivate, volumePath, filesReady } = await import(join(S, 'api/_files.js'));
    assert.ok(filesReady());
    const address = await putPrivate('contracts/Contract, Dana Reyes, 2027-01-05.pdf', Buffer.from('%PDF-1.7 test'), 'application/pdf');
    assert.match(address, /^volume:contracts\/Contract%2C%20Dana%20Reyes%2C%202027-01-05-[\w-]{20}\.pdf$/);
    const got = await getPrivate(address);
    assert.equal(got.statusCode, 200);
    assert.equal(Buffer.from(await new Response(got.stream).arrayBuffer()).toString(), '%PDF-1.7 test');
    // An address Blob gave out before the move, copied by copy-blobs.mjs to the same pathname.
    const blob = 'https://abc123.private.blob.vercel-storage.com/contracts/Contract%2C%20Luc%C3%ADa%20P%C3%A9rez%2C%202026-11-02-XyZ.pdf';
    assert.equal(volumePath(blob, dir), join(dir, 'contracts', 'Contract, Lucía Pérez, 2026-11-02-XyZ.pdf'));
    assert.equal((await getPrivate(blob)).statusCode, 404);
    for (const bad of ['volume:../etc/passwd', 'volume:%2e%2e/x', 'volume:/abs', 'volume:a//b', 'volume:a%00b', 'https://evil.example/contracts/x.pdf', 'http://abc.private.blob.vercel-storage.com/x.pdf', 'https://abc.private.blob.vercel-storage.com/..%2F..%2Fx']) {
      assert.equal(volumePath(bad, dir), null, bad);
    }
    assert.ok(!existsSync(join(dir, '..', 'x')));
  } finally {
    if (was === undefined) delete process.env.FILES_DIR; else process.env.FILES_DIR = was;
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the Postgres driver against a real database: lazy queries, one transaction, nothing kept when one fails', { skip: !process.env.TEST_POSTGRES_URL && 'TEST_POSTGRES_URL is not set' }, async () => {
  const { pgSql } = await import(join(ROOT, 'api/_pg.mjs'));
  const sql = pgSql(process.env.TEST_POSTGRES_URL);
  try {
    // A temp table lives in one session; the pool may hand out another, so a real table, dropped at the end.
    await sql`CREATE TABLE IF NOT EXISTS vero_driver_test (id int PRIMARY KEY, name text, at timestamptz, n bigint, j jsonb)`;
    await sql`DELETE FROM vero_driver_test`;
    let ran = false;
    const q = sql`INSERT INTO vero_driver_test VALUES (1, ${'Dana Reyes'}, now(), 9007199254740993, ${JSON.stringify({ a: 1 })})`;
    assert.equal(ran, false);
    await q; ran = true;
    const [row] = await sql`SELECT * FROM vero_driver_test WHERE name = ${'Dana Reyes'}`;
    assert.ok(row.at instanceof Date, 'timestamptz as a Date, as neon() gives it');
    assert.equal(row.n, '9007199254740993', 'bigint as text, as neon() gives it');
    assert.deepEqual(row.j, { a: 1 });
    const out = await sql.transaction([sql`INSERT INTO vero_driver_test (id, name) VALUES (2, ${'Lucía Pérez'}) RETURNING id`, sql`SELECT count(*)::int AS n FROM vero_driver_test`]);
    assert.deepEqual(out, [[{ id: 2 }], [{ n: 2 }]]);
    await assert.rejects(sql.transaction([sql`INSERT INTO vero_driver_test (id) VALUES (3)`, sql`INSERT INTO vero_driver_test (id) VALUES (1)`]));
    assert.deepEqual(await sql`SELECT id FROM vero_driver_test ORDER BY id`, [{ id: 1 }, { id: 2 }], 'the failed transaction left nothing');
    assert.deepEqual(await sql.query('SELECT $1::text AS x', ['y']), [{ x: 'y' }]);
  } finally {
    await sql`DROP TABLE IF EXISTS vero_driver_test`;
    await sql.end();
  }
});

test('the gate: closed unless OUTBOUND=on, and a preview never opens it', () => {
  const all = Object.fromEntries(SENDING_KEYS.map((k) => [k, 'x'.repeat(20)]));
  let env = { ...all, STRIPE_SECRET_KEY: 'sk_live_abc', STRIPE_WEBHOOK_SECRET: 'whsec_x', TIMER: 'on', SITE_ORIGIN: 'https://vero.photography' };
  let g = applyGate(env);
  assert.equal(g.open, false);
  for (const k of SENDING_KEYS) assert.equal(env[k], undefined, k);
  assert.equal(env.STRIPE_SECRET_KEY, undefined, 'a live card key is off');
  assert.equal(env.STRIPE_WEBHOOK_SECRET, 'whsec_x', 'checking signatures sends nothing');
  assert.equal(env.TIMER, 'off');
  assert.equal(env.SITE_ORIGIN, 'https://vero.photography');
  assert.ok(g.dropped.includes('RESEND_API_KEY') && g.dropped.includes('TIMER'));
  env = { STRIPE_SECRET_KEY: 'sk_test_abc', PREVIEW: '1' }; g = applyGate(env);
  assert.equal(env.STRIPE_SECRET_KEY, 'sk_test_abc', 'a test card key stays'); assert.equal(g.preview, true); assert.equal(g.stop, undefined);
  env = { ...all, OUTBOUND: 'on', TIMER: 'on' }; g = applyGate(env);
  assert.equal(g.open, true); assert.equal(env.RESEND_API_KEY, 'x'.repeat(20)); assert.equal(env.TIMER, 'on');
  assert.match(applyGate({ PREVIEW: '1', OUTBOUND: 'on' }).stop, /never sends/);
  assert.match(applyGate({ PREVIEW: '1', SITE_ENV: 'production' }).stop, /never the real site/);
});
