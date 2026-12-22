/**
 * The one place that POSTs the Vercel Deploy Hook.
 *
 * WHY IT MATTERS BEYOND "REFRESH THE SEO PAGES"
 * Prerendered pages are a build-time snapshot served from the filesystem, which
 * Vercel resolves BEFORE any rewrite. So once /journal/<slug>.html exists, that
 * file answers the URL, the runtime API predicate
 * (status = 'published' AND published_at IS NOT NULL) is no longer consulted.
 *
 * That makes a rebuild part of TAKEDOWN, not just publication. Unpublishing or
 * deleting a post removes it from the database and from the live SPA, but the
 * static file keeps returning 200 with the full article text in its noscript,
 * the correct title, and a working link preview until the next build. These
 * posts name real venues and towns, so "a client asked us to take it down" has
 * to actually take it down. After a hard delete the static HTML is the only
 * remaining copy of the text, which is the worst version of this.
 *
 * Every caller is therefore expected to trigger a build on REMOVAL as well as
 * on publish. Callers never fail their own request because of this, a hook
 * that is unset or down must not block deleting a post.
 */

import { ownServer } from './_host.js';

/**
 * On our own server (Cloady) a rebuild is the app's redeploy: Cloady builds the
 * image again and the new container's start (hosting/cloady/boot.sh) prerenders
 * the pages from the database. CLOADY_DEPLOY_TOKEN is a token of the scope
 * "deploy" for CLOADY_WORKSPACE / CLOADY_APP (cloady.com/docs/api). Only one
 * host ever asks: on Cloady the Vercel hook is never used, and the other way round.
 */
async function cloadyRedeploy(why: string): Promise<DeployHookResult> {
  const token = (process.env.CLOADY_DEPLOY_TOKEN ?? '').trim();
  const slug = (k: string) => { const v = (process.env[k] ?? '').trim(); return /^[a-z0-9-]{1,63}$/.test(v) ? v : ''; };
  const ws = slug('CLOADY_WORKSPACE'), app = slug('CLOADY_APP');
  if (!/^cldy_[\w-]{8,200}$/.test(token) || !ws || !app) {
    console.log(`[deploy-hook] ${why}: CLOADY_DEPLOY_TOKEN, CLOADY_WORKSPACE or CLOADY_APP not set, no rebuild triggered`);
    return { ok: false, reason: 'unconfigured' };
  }
  try {
    const res = await fetch(`https://cloady.com/api/workspaces/${ws}/apps/${app}/redeploy?env=production`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) {
      console.warn(`[deploy-hook] ${why}: Cloady returned ${res.status}`);
      return { ok: false, reason: 'rejected', status: res.status };
    }
    console.log(`[deploy-hook] ${why}: Cloady redeploy asked`);
    return { ok: true };
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    console.warn(`[deploy-hook] ${why}: Cloady request failed: ${detail}`);
    return { ok: false, reason: 'unreachable', detail };
  }
}

export type DeployHookResult =
  | { ok: true }
  | { ok: false; reason: 'unconfigured' }
  | { ok: false; reason: 'unreachable'; detail: string }
  | { ok: false; reason: 'rejected'; status: number };

/**
 * @param why short label for the log line, e.g. 'journal-delete'. Never
 *            include the hook URL itself, it is a credential.
 */
export async function triggerDeployHook(why: string): Promise<DeployHookResult> {
  if (ownServer()) return cloadyRedeploy(why);
  const url = process.env.VERCEL_DEPLOY_HOOK_URL;
  if (!url) {
    console.log(`[deploy-hook] ${why}: VERCEL_DEPLOY_HOOK_URL not set, no rebuild triggered`);
    return { ok: false, reason: 'unconfigured' };
  }

  try {
    const res = await fetch(url, { method: 'POST' });
    if (!res.ok) {
      console.warn(`[deploy-hook] ${why}: Vercel returned ${res.status}`);
      return { ok: false, reason: 'rejected', status: res.status };
    }
    console.log(`[deploy-hook] ${why}: rebuild triggered`);
    return { ok: true };
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    console.warn(`[deploy-hook] ${why}: request failed: ${detail}`);
    return { ok: false, reason: 'unreachable', detail };
  }
}

/**
 * Fire-and-report variant for handlers whose own success must not depend on the
 * rebuild. Awaited deliberately rather than left floating: a serverless function
 * can be frozen the moment it responds, which would silently drop the request.
 */
export async function triggerDeployHookQuietly(why: string): Promise<void> {
  try {
    await triggerDeployHook(why);
  } catch (err) {
    console.warn(`[deploy-hook] ${why}: unexpected error`, err);
  }
}
