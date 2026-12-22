/**
 * Shared Postgres client.
 *
 * getDb() returns a tagged-template SQL function. Use it like:
 *   const sql = getDb();
 *   const rows = await sql`select * from client_galleries where password = ${pwd}`;
 *
 * Parameters interpolated via ${} are bound as Postgres parameters, no
 * injection risk, no manual escaping needed.
 *
 * Two drivers behind the same function, chosen once per process:
 *   - Vercel (the default): the Neon serverless HTTP driver, neon().
 *   - A host with its own Postgres (Cloady, Docker; DB_DRIVER=pg, set by
 *     hosting/cloady/server.ts): plain Postgres through pg, _pg.mjs. The Neon
 *     HTTP driver only talks to Neon's own proxy, so it can't reach a plain
 *     Postgres.
 * Both read POSTGRES_URL.
 *
 * Underscore-prefixed filename so Vercel does not expose it as an HTTP route.
 */

import { neon } from '@neondatabase/serverless';
import { pgSql, type Sql } from './_pg.mjs';

export type { Sql };

let cached: Sql | null = null;

export function getDb(): Sql {
  if (cached) return cached;
  const url = process.env.POSTGRES_URL;
  if (!url) {
    throw new Error(
      'POSTGRES_URL env var is missing. Check the host\'s environment variables (Vercel project Settings, or the Cloady app).',
    );
  }
  cached = process.env.DB_DRIVER === 'pg' ? pgSql(url) : (neon(url) as unknown as Sql);
  return cached;
}
