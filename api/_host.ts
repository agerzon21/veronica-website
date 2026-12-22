/**
 * Where these functions run. Vercel sets VERCEL=1. Our own Node server
 * (hosting/cloady/server.ts: Cloady, Docker) sets VERO_SERVER=1 before it
 * loads anything, and with it DB_DRIVER=pg and FILES_DIR.
 *
 * Underscore-prefixed filename so Vercel does not expose it as an HTTP route.
 */
export const ownServer = (): boolean => process.env.VERO_SERVER === '1';
