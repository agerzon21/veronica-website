/**
 * vero.photography as one Node server, for a host that runs containers (Cloady, Docker). Vercel never loads this file.
 * Started by boot.sh as `node .server/hosting/cloady/server.js` in the folder with dist/ and vercel.json.
 *
 * It does what Vercel does for the site, read from vercel.json at start so one file stays the truth for both hosts:
 * http to https and www to the bare name (Vercel's domain settings), trailingSlash, redirects, files before rewrites,
 * rewrites (with their conditions), every matching header rule, and /api/<name> to api/<name>.ts through Vercel's
 * request and response helpers (shim.ts), each with its maxDuration. waitUntil() from @vercel/functions works through the
 * same hook Vercel offers, and work it holds is finished before a SIGTERM ends the process. The crons run in timer.ts.
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { basename, extname, join, normalize, resolve } from 'node:path';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';
import { functionName, mergedQuery, redirectFor, rewriteFor, ruled, rules, type Config } from './router.js';
import { addHelpers, ApiError, MAX_BODY } from './shim.js';
import { cronJobs, makeTimer, type Job } from './timer.js';
import { applyGate } from './gate.js';

// compose.yml passes every setting, the unset ones as empty text. Empty counts as unset, as on Vercel.
for (const [k, v] of Object.entries(process.env)) if (v === '') delete process.env[k];
// Before any function loads: api/_host.ts, api/_db.ts (plain Postgres) and api/_files.ts (the volume) read these.
process.env.VERO_SERVER = '1';
process.env.DB_DRIVER ||= 'pg';
// The gate (gate.ts), before any function loads and reads a key: closed until move day, for good on a preview.
const GATE = applyGate(process.env);
if (GATE.stop) { console.error(`server: ${GATE.stop}`); process.exit(1); }
console.log(GATE.open ? 'server: the gate is open (OUTBOUND=on): mail, replies, pushes and cards go out.'
  : `server: the gate is closed${GATE.preview ? ' (a preview)' : ''}: nothing is sent, the clock is off, every answer is noindex.${GATE.dropped.length ? ` Off here: ${GATE.dropped.join(', ')}.` : ''}`);
const ROOT = resolve(process.env.SITE_ROOT ?? process.cwd()), DIST = join(ROOT, 'dist'), PORT = Number(process.env.PORT) || 3000;
const PRODUCTION = process.env.SITE_ENV === 'production';
if (!(process.env.POSTGRES_URL ?? '').trim()) { console.error('server: POSTGRES_URL is not set. Stopping.'); process.exit(1); }
if (!process.env.FILES_DIR) console.warn('server: FILES_DIR is not set, so signed contracts can be neither saved nor read.');
// Without it every caller counts as the proxy's address, and one stranger could use up everybody's sign-in limits.
// TRUSTED_IP_HEADER=none says on purpose that the connection's address is the caller's (no proxy in front).
const IP_HEADER = (process.env.TRUSTED_IP_HEADER ?? '').trim().toLowerCase(), IP_HOPS = Math.max(1, Number(process.env.TRUSTED_IP_HOPS) || 1);
if (!IP_HEADER) {
  if (PRODUCTION) { console.error("server: TRUSTED_IP_HEADER is not set. Set it to the header the host's proxy sets and overwrites (or none). Stopping."); process.exit(1); }
  console.warn("server: TRUSTED_IP_HEADER is not set, so every caller counts as the proxy's address.");
}

const config: Config = JSON.parse(readFileSync(join(ROOT, 'vercel.json'), 'utf8'));
const R = rules(config);
const { FUNCTIONS } = await import('./functions.js');
const NAMES = new Set(Object.keys(FUNCTIONS));
/** Seconds each function may take (vercel.json `functions`); Vercel's default for the rest. */
const maxSeconds = (name: string) => config.functions?.[`api/${name}.ts`]?.maxDuration ?? 300;

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.mjs': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/vnd.microsoft.icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.pdf': 'application/pdf', '.webmanifest': 'application/manifest+json; charset=utf-8', '.map': 'application/json', '.csv': 'text/csv; charset=utf-8' };
const SMALL = /^(text\/|application\/(javascript|json|xml|manifest\+json)|image\/svg)/;
type File = { full: string; size: number; mtime: number };
/** A file of dist/, or null. Never anything outside it. */
function file(path: string): File | null {
  let name: string; try { name = decodeURIComponent(path); } catch { return null; }
  if (name.includes('\0') || name.split('/').some((p) => p === '..')) return null;
  const full = normalize(join(DIST, name === '/' ? '/index.html' : name));
  if (!full.startsWith(DIST + '/')) return null;
  try { const s = statSync(full); return s.isFile() ? { full, size: s.size, mtime: s.mtimeMs } : null; } catch { return null; }
}
/** Packed copies of text files, kept while their file is unchanged, up to 64 MB in all. */
const packed = new Map<string, { mtime: number; br: Buffer; gz: Buffer }>(); let packedBytes = 0;
function pack(f: File) {
  const was = packed.get(f.full); if (was?.mtime === f.mtime) return was;
  const raw = readFileSync(f.full), p = { mtime: f.mtime, br: brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 6, [constants.BROTLI_PARAM_SIZE_HINT]: raw.length } }), gz: gzipSync(raw, { level: 7 }) };
  if (was) packedBytes -= was.br.length + was.gz.length;
  if (packedBytes + p.br.length + p.gz.length > 64e6) { packed.clear(); packedBytes = 0; }
  packed.set(f.full, p); packedBytes += p.br.length + p.gz.length; return p;
}
/** What every answer carries here as on Vercel's domains. */
const always = (req: IncomingMessage): Record<string, string> => ({ 'strict-transport-security': 'max-age=63072000', ...(!GATE.open || away(req) ? { 'x-robots-tag': 'noindex' } : {}) });
/** A file as Vercel answers it: open to every origin, inline, the header rules of the address asked for. */
function serve(req: IncomingMessage, res: ServerResponse, path: string, f: File, status = 200) {
  const type = TYPES[extname(f.full).toLowerCase()] ?? 'application/octet-stream', etag = `W/"${f.size.toString(16)}-${Math.floor(f.mtime).toString(16)}"`;
  const h: Record<string, string> = { 'content-type': type, 'cache-control': 'public, max-age=0, must-revalidate', etag, 'accept-ranges': 'bytes', 'access-control-allow-origin': '*', 'content-disposition': `inline; filename="${basename(f.full)}"`, ...always(req), ...ruled(R, path) };
  if (status === 200 && req.headers['if-none-match'] === etag) { res.writeHead(304, h); res.end(); return; }
  const accepts = String(req.headers['accept-encoding'] ?? ''), small = SMALL.test(type) && f.size > 1024 && f.size < 8e6;
  if (small && /\b(br|gzip)\b/.test(accepts)) {
    const p = pack(f), br = /\bbr\b/.test(accepts), body = br ? p.br : p.gz;
    res.writeHead(status, { ...h, 'content-encoding': br ? 'br' : 'gzip', 'content-length': String(body.length), vary: 'accept-encoding' }); res.end(req.method === 'HEAD' ? undefined : body); return;
  }
  const range = status === 200 && /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ''));
  if (range && (range[1] || range[2])) {
    const start = range[1] ? Number(range[1]) : Math.max(0, f.size - Number(range[2])), end = range[1] && range[2] ? Math.min(Number(range[2]), f.size - 1) : f.size - 1;
    if (start > end || start >= f.size) { res.writeHead(416, { ...h, 'content-range': `bytes */${f.size}` }); res.end(); return; }
    res.writeHead(206, { ...h, 'content-range': `bytes ${start}-${end}/${f.size}`, 'content-length': String(end - start + 1) });
    if (req.method === 'HEAD') res.end(); else createReadStream(f.full, { start, end }).pipe(res); return;
  }
  res.writeHead(status, { ...h, 'content-length': String(f.size) });
  if (req.method === 'HEAD') res.end(); else createReadStream(f.full).pipe(res);
}
const plain = (req: IncomingMessage, res: ServerResponse, status: number, text: string, more: Record<string, string> = {}) => { res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8', ...always(req), ...more }); res.end(text); };
const moved = (req: IncomingMessage, res: ServerResponse, status: number, to: string) => { res.writeHead(status, { 'content-type': 'text/plain', 'cache-control': 'public, max-age=0, must-revalidate', location: to, ...always(req), ...(status === 308 ? { refresh: `0;url=${to}` } : {}) }); res.end('Redirecting...\n'); };

/**
 * CANONICAL_HOST (vero.photography): the one name that serves pages. For names under that domain this server does what
 * Vercel's domain settings did: http to https on the same name, then www (or any other name under it) to the bare name.
 * Every other name (Cloady's *.cloady.io for the tests, localhost, the health check's) is served as it is, with noindex.
 */
const CANON = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test((process.env.CANONICAL_HOST ?? '').trim().toLowerCase()) ? process.env.CANONICAL_HOST!.trim().toLowerCase() : '';
const hostOf = (req: IncomingMessage) => String(req.headers.host ?? '').toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '');
const ours = (host: string) => !!CANON && /^[a-z0-9.-]+$/.test(host) && (host === CANON || host.endsWith(`.${CANON}`));
function away(req: IncomingMessage) { return !!CANON && !ours(hostOf(req)); }
function elsewhere(req: IncomingMessage, url: URL): string | null {
  const host = hostOf(req);
  if (!ours(host)) return null;
  const rest = `${url.pathname}${url.search}`;
  if (req.headers['x-forwarded-proto'] === 'http') return `https://${host}${rest}`;
  return host === CANON ? null : `https://${CANON}${rest}`;
}

/** The caller's address, from the one header the host's proxy sets (its last TRUSTED_IP_HOPS entry), else the connection's. */
function callerIp(req: IncomingMessage): string {
  const sock = (req.socket.remoteAddress ?? 'unknown').replace(/^::ffff:/, '');
  if (!IP_HEADER || IP_HEADER === 'none') return sock;
  const raw = req.headers[IP_HEADER];
  const parts = (Array.isArray(raw) ? raw.join(',') : raw ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return parts.length >= IP_HOPS ? parts[parts.length - IP_HOPS] : sock;
}

/** Waits for work that answers don't wait for: the hook @vercel/functions' waitUntil() looks for, as on Vercel. */
const pending = new Set<Promise<unknown>>();
(globalThis as unknown as Record<symbol, unknown>)[Symbol.for('@vercel/request-context')] = { get: () => ({ waitUntil: (p: Promise<unknown>) => { const w = Promise.resolve(p).catch((e) => console.error('server: work after the answer failed:', (e as Error)?.message ?? e)); pending.add(w); void w.finally(() => pending.delete(w)); } }) };

async function readAll(req: IncomingMessage): Promise<Buffer | 'too big'> {
  const chunks: Buffer[] = []; let size = 0;
  for await (const c of req) { size += (c as Buffer).length; if (size > MAX_BODY) return 'too big'; chunks.push(c as Buffer); }
  return Buffer.concat(chunks);
}

async function callFunction(req: IncomingMessage, res: ServerResponse, url: URL, name: string, query: URLSearchParams) {
  const fn = FUNCTIONS[name];
  // As Vercel's edge does: the caller's address in the headers the functions read, never what a visitor sent under those names.
  const ip = callerIp(req);
  req.headers['x-forwarded-for'] = ip; req.headers['x-real-ip'] = ip;
  req.headers['x-forwarded-host'] = String(req.headers.host ?? '');
  req.headers['x-forwarded-proto'] = req.headers['x-forwarded-proto'] === 'http' ? 'http' : 'https';
  req.url = `${url.pathname}${query.size ? `?${query}` : ''}`;
  let body: Buffer | null = null;
  if (fn.config?.api?.bodyParser !== false) {
    const got = req.method === 'GET' || req.method === 'HEAD' ? Buffer.alloc(0) : await readAll(req);
    // The rest of that body is never read, so the connection can't carry another request: it is closed once the answer is out.
    if (got === 'too big') { const sock = req.socket; res.on('finish', () => sock?.destroy()); plain(req, res, 413, 'Request Entity Too Large\n\nFUNCTION_PAYLOAD_TOO_LARGE\n', { connection: 'close' }); return; }
    body = got;
  }
  for (const [k, v] of Object.entries({ ...always(req), ...ruled(R, url.pathname) })) res.setHeader(k, v);
  if (!res.hasHeader('cache-control')) res.setHeader('cache-control', 'public, max-age=0, must-revalidate');
  const { req: rq, res: rs } = addHelpers(req, res, query, body);
  const limit = setTimeout(() => {
    console.error(`server: /api/${name} ran past its ${maxSeconds(name)} s`);
    if (!res.headersSent) plain(req, res, 504, 'An error occurred with your deployment\n\nFUNCTION_INVOCATION_TIMEOUT\n'); else res.destroy();
  }, maxSeconds(name) * 1000);
  res.on('close', () => clearTimeout(limit));
  try { await fn.default(rq as never, rs as never); }
  catch (e) {
    if (e instanceof ApiError) { if (!res.headersSent) plain(req, res, e.statusCode, e.message); return; }
    console.error(`server: /api/${name} failed:`, (e as Error)?.stack ?? e);
    if (!res.headersSent) plain(req, res, 500, 'A server error has occurred\n\nFUNCTION_INVOCATION_FAILED\n'); else res.end();
  }
}

async function route(req: IncomingMessage, res: ServerResponse) {
  // Glued on, never resolved against a base: a request for //evil.com stays a path on this site.
  let url: URL; try { url = new URL(`http://localhost/${(req.url ?? '/').replace(/^\/+/, '')}`); } catch { plain(req, res, 400, 'Bad Request'); return; }
  const path = url.pathname;
  if (path === '/_health') { plain(req, res, 200, 'ok', { 'cache-control': 'no-store' }); return; }
  const to = elsewhere(req, url); if (to) { moved(req, res, 308, to); return; }
  if (/\/\//.test((req.url ?? '/').split('?')[0])) { moved(req, res, 308, `/${path.replace(/\/{2,}/g, '/').replace(/^\/+/, '')}${url.search}`); return; }
  if (R.trailingSlash === false && path.length > 1 && path.endsWith('/')) { moved(req, res, 308, `/${path.replace(/^\/+|\/+$/g, '')}${url.search}`); return; }
  const r = redirectFor(R, path); if (r) { moved(req, res, r.status, r.to); return; }
  // Files and functions first, as Vercel's file system comes before its rewrites.
  const direct = functionName(path, NAMES); if (direct) { await callFunction(req, res, url, direct, url.searchParams); return; }
  if (!path.startsWith('/api/')) { const f = file(path); if (f) { if (req.method !== 'GET' && req.method !== 'HEAD') plain(req, res, 405, 'Method Not Allowed'); else serve(req, res, path, f); return; } }
  const w = rewriteFor(R, url, req.headers);
  if (w) {
    const fn = functionName(w.path, NAMES);
    if (fn) { await callFunction(req, res, url, fn, mergedQuery(url.searchParams, w.query)); return; }
    const f = file(w.path);
    if (f) { if (req.method !== 'GET' && req.method !== 'HEAD') plain(req, res, 405, 'Method Not Allowed'); else serve(req, res, path, f); return; }
  }
  const nf = file('/404.html');
  if (nf) serve(req, res, path, nf, 404); else plain(req, res, 404, 'The page could not be found\n\nNOT_FOUND\n');
}

const server = createServer((req, res) => { route(req, res).catch((e) => { console.error('server: route failed:', (e as Error)?.stack ?? e); if (!res.headersSent) plain(req, res, 500, 'Internal Server Error'); else res.destroy(); }); });
server.headersTimeout = 20_000; server.requestTimeout = 120_000; server.keepAliveTimeout = 65_000;

// The crons (timer.ts), on only with TIMER=on, and calling this server itself as Vercel's cron would.
let timer: ReturnType<typeof makeTimer> | null = null;
if (/^(on|1|true|yes)$/i.test(process.env.TIMER ?? '')) {
  if (!process.env.CRON_SECRET) console.error('server: TIMER=on but CRON_SECRET is not set, so the crons would be refused. The clock stays off.');
  else {
    const call = async (p: string) => {
      const r = await fetch(`http://127.0.0.1:${PORT}${p}`, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}`, 'user-agent': 'vercel-cron/1.0 (own server)' }, signal: AbortSignal.timeout(10 * 60_000) });
      if (!r.ok) throw new Error(`${p} answered ${r.status}`);
    };
    const jobs: Job[] = cronJobs(config.crons ?? [], call);
    const rebuildHour = Number(process.env.TIMER_REBUILD_HOUR ?? 6);
    if (Number.isInteger(rebuildHour) && rebuildHour >= 0 && rebuildHour < 24) {
      jobs.push({ name: 'rebuild', minute: 0, hour: rebuildHour, run: async () => { const { triggerDeployHook } = await import('../../api/_deploy-hook.js'); const r = await triggerDeployHook('daily-instagram-refresh'); if (!r.ok) throw new Error(`rebuild: ${r.reason}`); } });
    }
    timer = makeTimer(jobs, join(process.env.FILES_DIR || join(ROOT, '.data'), '.timer.json'));
    console.log(`server: the clock is on: ${jobs.map((j) => `${j.name} ${String(j.hour).padStart(2, '0')}:${String(j.minute).padStart(2, '0')} UTC`).join(', ')}`);
  }
}

server.listen(PORT, () => { console.log(`server: vero.photography on port ${PORT}${CANON ? ` (${CANON})` : ''}`); timer?.start(); });

let stopping = false;
async function stop(signal: string) {
  if (stopping) return; stopping = true;
  console.log(`server: ${signal}, finishing what is under way`);
  server.close();
  const left = setTimeout(() => { console.error('server: still busy after 25 s, stopping anyway'); process.exit(1); }, 25_000);
  await Promise.allSettled([timer?.stop(), ...pending]);
  clearTimeout(left);
  process.exit(0);
}
process.on('SIGTERM', () => void stop('SIGTERM'));
process.on('SIGINT', () => void stop('SIGINT'));
