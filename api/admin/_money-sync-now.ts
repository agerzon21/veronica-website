/**
 * Admin: "Sync now" on the Money page. Super admin only.
 *
 * POST { password } → 200 { success, ran, skipped, failed }
 *
 * Runs the same provider sync as the daily job (api/_money-sync.ts). Each
 * provider without its env vars is skipped; one that fails is reported by
 * key, with its short reason on the page, and the others still run.
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAdmin, requireSuper } from '../_admin-auth.js';
import { syncProviders } from '../_money-sync.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  const auth = await requireAdmin(req.body?.password);
  if (!auth.ok) return res.status(auth.status).json({ success: false, error: auth.error });
  const sup = requireSuper(auth.level);
  if (!sup.ok) return res.status(sup.status).json({ success: false, error: sup.error });
  try {
    const { ran, skipped, failed } = await syncProviders();
    return res.status(200).json({ success: true, ran, skipped, failed });
  } catch (err) {
    console.error('[admin/money-sync-now]', err instanceof Error ? err.message : String(err));
    return res.status(500).json({ success: false, error: 'The sync did not run.' });
  }
}
