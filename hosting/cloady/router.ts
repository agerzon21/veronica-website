/**
 * vercel.json read as Vercel reads it, for our own server (server.ts). One file stays the truth for both hosts.
 * Pure functions only, so the tests (router.test.mjs) can check every rule without a server.
 */

export type Cond = { type?: string; key: string; value?: string };
export type Rule = { re: RegExp; has?: Cond[]; missing?: Cond[]; to?: string; headers?: { key: string; value: string }[]; permanent?: boolean };
export type Config = {
  trailingSlash?: boolean;
  redirects?: { source: string; destination: string; permanent?: boolean }[];
  rewrites?: { source: string; destination: string; has?: Cond[]; missing?: Cond[] }[];
  headers?: { source: string; headers: { key: string; value: string }[] }[];
  functions?: Record<string, { maxDuration?: number }>;
  crons?: { path: string; schedule: string }[];
};

/**
 * A vercel.json source (path-to-regexp) as a RegExp: `:name`, `:name*`, `:name(a|b)` (a named group with its own pattern),
 * and plain regex groups in brackets, kept as they are.
 */
export function pattern(src: string): RegExp {
  let re = '';
  const group = (from: number): number => {
    let depth = 0, j = from;
    for (; j < src.length; j++) {
      if (src[j] === '\\') { j++; continue; }
      if (src[j] === '(') depth++;
      else if (src[j] === ')' && --depth === 0) break;
    }
    return j;
  };
  for (let i = 0; i < src.length;) {
    const c = src[i];
    if (c === '(') { const j = group(i); re += src.slice(i, j + 1); i = j + 1; continue; }
    const m = c === ':' ? /^:(\w+)/.exec(src.slice(i)) : null;
    if (m) {
      i += m[0].length;
      let inner: string | null = null;
      if (src[i] === '(') { const j = group(i); inner = src.slice(i + 1, j); i = j + 1; }
      const mod = /[*+?]/.test(src[i] ?? '') ? src[i++] : '';
      const many = mod === '*' || mod === '+';
      const g = `(?<${m[1]}>${inner ?? (many ? '.+' : '[^/]+')})`;
      if (mod === '*' || mod === '?') { if (re.endsWith('/')) re = re.slice(0, -1); re += `(?:/${g})?`; } else re += g;
      continue;
    }
    re += c.replace(/[.+*?^${}|[\]\\]/g, '\\$&');
    i++;
  }
  return new RegExp(`^${re}$`);
}

export type Rules = { redirects: Rule[]; rewrites: Rule[]; headers: Rule[]; trailingSlash?: boolean };
export function rules(config: Config): Rules {
  return {
    redirects: (config.redirects ?? []).map((r) => ({ re: pattern(r.source), to: r.destination, permanent: !!r.permanent })),
    rewrites: (config.rewrites ?? []).map((r) => ({ re: pattern(r.source), has: r.has, missing: r.missing, to: r.destination })),
    headers: (config.headers ?? []).map((r) => ({ re: pattern(r.source), headers: r.headers })),
    trailingSlash: config.trailingSlash,
  };
}

/** A destination with the source's named groups put in (`:name`, `:name*`). */
export const fill = (to: string, groups: Record<string, string | undefined>): string => to.replace(/:(\w+)\*?/g, (_, n) => groups[n] ?? '');

/** A rewrite's condition: a query value (the default), a header or a cookie. With `value`, it must be that. */
export function holds(c: Cond, url: URL, headers: Record<string, string | string[] | undefined>): boolean {
  if (c.type === 'cookie') {
    const v = String(headers.cookie ?? '').split(/;\s*/).find((x) => x.indexOf('=') > 0 && x.slice(0, x.indexOf('=')) === c.key)?.slice(c.key.length + 1);
    return v !== undefined && (c.value === undefined || v === c.value);
  }
  if (c.type === 'header') {
    const h = headers[c.key.toLowerCase()];
    const v = Array.isArray(h) ? h[h.length - 1] : h;
    return v !== undefined && (c.value === undefined || v === c.value);
  }
  const all = url.searchParams.getAll(c.key);
  return all.length > 0 && (c.value === undefined || all[all.length - 1] === c.value);
}

/** Every header rule whose source matches the path the visitor asked for, in order; a later one wins. Keys in lower case. */
export function ruled(r: Rules, path: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const x of r.headers) if (x.re.test(path)) for (const h of x.headers!) out[h.key.toLowerCase()] = h.value;
  return out;
}

/** The first redirect for a path, or null. */
export function redirectFor(r: Rules, path: string): { to: string; status: 307 | 308 } | null {
  for (const x of r.redirects) {
    const m = x.re.exec(path);
    if (m) return { to: fill(x.to!, m.groups ?? {}), status: x.permanent ? 308 : 307 };
  }
  return null;
}

/** The first rewrite whose source and conditions match: its destination path and the query it adds. */
export function rewriteFor(r: Rules, url: URL, headers: Record<string, string | string[] | undefined>): { path: string; query: URLSearchParams } | null {
  for (const x of r.rewrites) {
    const m = x.re.exec(url.pathname);
    if (!m) continue;
    if (x.has && !x.has.every((c) => holds(c, url, headers))) continue;
    if (x.missing && x.missing.some((c) => holds(c, url, headers))) continue;
    const to = fill(x.to!, m.groups ?? {});
    const q = to.indexOf('?');
    return { path: q < 0 ? to : to.slice(0, q), query: new URLSearchParams(q < 0 ? '' : to.slice(q + 1)) };
  }
  return null;
}

/** The function an /api path names (api/<name>.ts), or null. Only one segment, as Vercel's files are. */
export function functionName(path: string, names: ReadonlySet<string>): string | null {
  const m = /^\/api\/([\w-]+)$/.exec(path);
  return m && names.has(m[1]) ? m[1] : null;
}

/**
 * The query a function sees, as Vercel builds it for a rewrite: the visitor's own values first, then what the
 * destination adds (the destination wins for the same key, as `?action=:action` must).
 */
export function mergedQuery(asked: URLSearchParams, added: URLSearchParams): URLSearchParams {
  const out = new URLSearchParams(asked);
  for (const k of new Set(added.keys())) { out.delete(k); for (const v of added.getAll(k)) out.append(k, v); }
  return out;
}

/** A daily cron line ("M H * * *") as its minute and hour in UTC, or null for any other shape. */
export function daily(schedule: string): { minute: number; hour: number } | null {
  const m = /^(\d{1,2}) (\d{1,2}) \* \* \*$/.exec(schedule.trim());
  if (!m) return null;
  const minute = Number(m[1]), hour = Number(m[2]);
  return minute < 60 && hour < 24 ? { minute, hour } : null;
}
