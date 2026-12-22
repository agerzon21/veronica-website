/**
 * Plain Postgres behind the same tagged template as the Neon HTTP driver, for a host that runs a
 * long-lived Node server next to its own Postgres (Cloady, Docker). api/_db.ts picks it when
 * DB_DRIVER=pg; on Vercel nothing changes and neon() stays.
 *
 * What the code uses of neon(), and what this gives back the same way:
 *   sql`select ... ${value}`      a lazy query: it runs when awaited, values bound as $1, $2, ...
 *   sql.transaction([q1, q2])     the queries in one BEGIN ... COMMIT, an array of row arrays back
 *   sql.query(text, params)       a plain query with its own placeholders
 * Rows come back as objects with the same types as neon() (both use the pg-types defaults).
 *
 * Plain JavaScript so the build scripts (prerender-photos.mjs, build-gallery-statics.mjs) can use it
 * too; the types are in _pg.d.mts. Underscore name, so Vercel never makes it a function.
 */
import pg from 'pg';

/**
 * How the connection is encrypted. An address with sslmode=disable (the Postgres inside the app,
 * reached only over the app's own network) stays plain. Without DATABASE_CA, any sslmode that
 * encrypts is checked fully, which a real certificate (Neon's) passes. With DATABASE_CA (the PEM of
 * the database's own certificate, such as a self-signed one), it is checked against that one only,
 * and the name too unless the host is a service name inside the app (no dots).
 */
export function tls(url, ca = process.env.DATABASE_CA ?? '') {
  const pem = String(ca).replace(/\\n/g, '\n').trim();
  if (!pem) return { connectionString: url.replace(/([?&]sslmode=)(prefer|require|verify-ca)\b/, '$1verify-full') };
  if (!/^-----BEGIN CERTIFICATE-----[\s\S]+-----END CERTIFICATE-----$/.test(pem)) throw new Error('DATABASE_CA is not a PEM certificate');
  const u = new URL(url);
  u.searchParams.delete('sslmode');
  u.searchParams.delete('sslrootcert');
  const inside = /^[a-z][a-z0-9-]{0,62}$/i.test(u.hostname) && u.hostname !== 'localhost';
  return { connectionString: u.toString(), ssl: { ca: pem, rejectUnauthorized: true, ...(inside && { checkServerIdentity: () => undefined }) } };
}

/** The text with $1, $2, ... for a tagged template's parts. */
export function compose(strings, values) {
  let text = strings[0];
  for (let i = 1; i < strings.length; i++) text += `$${i}${strings[i]}`;
  return { text, params: values };
}

const ISOLATION = { ReadUncommitted: 'READ UNCOMMITTED', ReadCommitted: 'READ COMMITTED', RepeatableRead: 'REPEATABLE READ', Serializable: 'SERIALIZABLE' };

/**
 * @param {string} url a postgres:// address
 * @param {{ max?: number }} [options]
 */
export function pgSql(url, options = {}) {
  const pool = new pg.Pool({ ...tls(url), max: options.max ?? 5, connectionTimeoutMillis: 10_000, idleTimeoutMillis: 30_000, allowExitOnIdle: true });
  // A resting connection the database closed must not end the whole process.
  pool.on('error', (e) => console.error('[db] a resting connection was closed:', e.message));
  const run = (text, params, client = pool) => client.query(text, params).then((r) => r.rows);

  /** A query that runs once, the first time somebody waits for it, as neon()'s does. */
  const lazy = (text, params) => {
    let started = null;
    const go = () => (started ??= run(text, params));
    return {
      text, params, [Symbol.toStringTag]: 'SqlQuery',
      then: (ok, bad) => go().then(ok, bad),
      catch: (bad) => go().catch(bad),
      finally: (f) => go().finally(f),
    };
  };
  const sql = (strings, ...values) => { const { text, params } = compose(strings, values); return lazy(text, params); };
  sql.query = (text, params = []) => run(text, params);
  /** Every query in one transaction, in order. Nothing of it stays when one fails. */
  sql.transaction = async (queries, opts = {}) => {
    if (!Array.isArray(queries)) throw new Error('sql.transaction takes an array of queries here');
    for (const q of queries) if (!q || typeof q.text !== 'string') throw new Error('sql.transaction: each item must be a sql`...` query');
    const c = await pool.connect();
    let broken;
    try {
      const level = ISOLATION[opts.isolationLevel] ?? '';
      await c.query(`BEGIN${level ? ` ISOLATION LEVEL ${level}` : ''}${opts.readOnly ? ' READ ONLY' : ''}`);
      const out = [];
      for (const q of queries) out.push(await run(q.text, q.params, c));
      await c.query('COMMIT');
      return out;
    } catch (e) {
      await c.query('ROLLBACK').catch((x) => { broken = x; });
      throw e;
    } finally { c.release(broken); }
  };
  sql.end = () => pool.end();
  return sql;
}
