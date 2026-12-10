/**
 * Admin: archive or unarchive a booking (migration 059).
 *
 * Archiving HIDES a booking from the Clients list, into the folded group at
 * the bottom, and changes nothing else: payments, contract, gallery, messages
 * and the client's own portal are untouched. Alex, 2026-12-10: "it shouldn't
 * delete it, it should hide it." Delete stays super-admin only; this is open
 * to Vero (admin) because it is fully reversible.
 *
 * POST { password, id, archived: boolean }
 *   → 200 { success, archived_at }
 *   → 400 missing id / archived
 *   → 404 no such booking
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getDb } from '../_db.js';
import { requireAdmin } from '../_admin-auth.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  const auth = await requireAdmin(req.body?.password);
  if (!auth.ok) return res.status(auth.status).json({ success: false, error: auth.error });

  const id = typeof req.body?.id === 'string' ? req.body.id.trim() : '';
  const archived = req.body?.archived;
  if (!id || typeof archived !== 'boolean') {
    return res.status(400).json({ success: false, error: 'id and archived are required' });
  }

  try {
    const rows = (await getDb()`
      UPDATE client_portals
      SET archived_at = ${archived ? new Date().toISOString() : null}
      WHERE id = ${id}
      RETURNING archived_at
    `) as Array<{ archived_at: string | null }>;
    if (rows.length === 0) return res.status(404).json({ success: false, error: 'Booking not found' });
    return res.status(200).json({ success: true, archived_at: rows[0].archived_at });
  } catch (err) {
    console.error('[admin/portal-archive] handler failed:', err);
    return res.status(500).json({ success: false, error: 'Server error' });
  }
}
