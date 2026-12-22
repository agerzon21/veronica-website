/**
 * What @vercel/node adds to Node's request and response, so api/*.ts runs here unchanged:
 * req.query, req.cookies, req.body (parsed by content type), res.status(), res.json(), res.send(), res.redirect().
 * Written after @vercel/node 5's own helpers (dist/dev-server.mjs: getBodyParser, send, json), with Node's own modules only.
 * A function whose module says `config.api.bodyParser = false` (api/inbox.ts: the signed webhooks) gets the request
 * stream untouched, so raw-body reads the exact bytes that were signed.
 */
import { createHash } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { parse as parseQS } from 'node:querystring';

export class ApiError extends Error {
  constructor(readonly statusCode: number, message: string) { super(message); }
}

/** Vercel's limit for a function's request body. */
export const MAX_BODY = 4_500_000;

const typeOf = (contentType: string | undefined) => (contentType ?? 'text/plain').split(';')[0].trim().toLowerCase() || 'text/plain';

/** As Vercel parses a body: JSON (400 when broken), form fields, text, raw bytes for octet-stream, nothing for any other type. */
export function parseBody(body: Buffer, contentType: string | undefined): unknown {
  const type = typeOf(contentType);
  if (type === 'application/json') {
    const s = body.toString();
    try { return s ? JSON.parse(s) : {}; } catch { throw new ApiError(400, 'Invalid JSON'); }
  }
  if (type === 'application/octet-stream') return body;
  if (type === 'application/x-www-form-urlencoded') return parseQS(body.toString());
  if (type === 'text/plain') return body.toString();
  return undefined;
}

/** A query as Vercel gives it: a key given more than once becomes an array. */
export function queryObject(q: URLSearchParams): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  q.forEach((v, k) => { const was = out[k]; out[k] = was === undefined ? v : Array.isArray(was) ? [...was, v] : [was, v]; });
  return out;
}

export function cookies(header: string | string[] | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (Array.isArray(header) ? header.join(';') : header ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i <= 0) continue;
    const k = part.slice(0, i).trim();
    if (!k || k in out) continue;
    let v = part.slice(i + 1).trim();
    if (v.startsWith('"') && v.endsWith('"')) v = v.slice(1, -1);
    try { out[k] = decodeURIComponent(v); } catch { out[k] = v; }
  }
  return out;
}

/** A weak ETag as the `etag` package makes it: W/"<length in hex>-<27 characters of the SHA-1 in base64>". */
export const weakEtag = (b: Buffer) => `W/"${b.length.toString(16)}-${createHash('sha1').update(b).digest('base64').slice(0, 27)}"`;

function lazy(target: object, prop: string, get: () => unknown) {
  Object.defineProperty(target, prop, {
    configurable: true, enumerable: true,
    get: () => { const value = get(); Object.defineProperty(target, prop, { configurable: true, enumerable: true, writable: true, value }); return value; },
    set: (value) => Object.defineProperty(target, prop, { configurable: true, enumerable: true, writable: true, value }),
  });
}

function withCharset(type: string) {
  const [base, ...params] = type.split(';').map((s) => s.trim());
  return [base, ...params.filter((p) => !/^charset=/i.test(p)), 'charset=utf-8'].join('; ');
}

export function send(req: IncomingMessage, res: ServerResponse, body: unknown): ServerResponse {
  let chunk: unknown = body;
  if (chunk === null) chunk = '';
  else if (typeof chunk === 'boolean' || typeof chunk === 'number' || (typeof chunk === 'object' && !Buffer.isBuffer(chunk))) return json(req, res, chunk);
  if (typeof chunk === 'string' && !res.getHeader('content-type')) res.setHeader('content-type', 'text/html');
  if (Buffer.isBuffer(chunk) && !res.getHeader('content-type')) res.setHeader('content-type', 'application/octet-stream');
  let buf: Buffer | undefined;
  if (typeof chunk === 'string') {
    const t = res.getHeader('content-type');
    if (typeof t === 'string') res.setHeader('content-type', withCharset(t));
    buf = Buffer.from(chunk, 'utf8');
  } else if (Buffer.isBuffer(chunk)) buf = chunk;
  if (buf) {
    res.setHeader('content-length', buf.length);
    if (!res.getHeader('etag')) res.setHeader('etag', weakEtag(buf));
  }
  if (res.statusCode === 204 || res.statusCode === 304) { res.removeHeader('content-type'); res.removeHeader('content-length'); res.removeHeader('transfer-encoding'); buf = undefined; }
  if (req.method === 'HEAD' || !buf) res.end(); else res.end(buf);
  return res;
}

export function json(req: IncomingMessage, res: ServerResponse, value: unknown): ServerResponse {
  if (!res.getHeader('content-type')) res.setHeader('content-type', 'application/json; charset=utf-8');
  return send(req, res, JSON.stringify(value));
}

export type Helped = { req: IncomingMessage & Record<string, unknown>; res: ServerResponse & Record<string, unknown> };

/**
 * Adds Vercel's helpers. `body` is the request's bytes, already read (or null for a function that reads the stream itself).
 */
export function addHelpers(req: IncomingMessage, res: ServerResponse, query: URLSearchParams, body: Buffer | null): Helped {
  const rq = req as IncomingMessage & Record<string, unknown>, rs = res as ServerResponse & Record<string, unknown>;
  lazy(rq, 'cookies', () => cookies(req.headers.cookie));
  lazy(rq, 'query', () => queryObject(query));
  if (body !== null) {
    const contentType = req.headers['content-type'];
    lazy(rq, 'body', () => (contentType === undefined ? '' : parseBody(body, contentType))); // no type: Vercel reads it as empty text
  }
  rs.status = (code: number) => { res.statusCode = code; return res; };
  rs.send = (b: unknown) => send(req, res, b);
  rs.json = (b: unknown) => json(req, res, b);
  rs.redirect = (a: number | string, b?: string) => {
    const [code, to] = typeof a === 'string' ? [307, a] : [a, b];
    if (typeof code !== 'number' || typeof to !== 'string') throw new Error('Invalid redirect arguments');
    res.writeHead(code, { Location: to }).end();
    return res;
  };
  return { req: rq, res: rs };
}
