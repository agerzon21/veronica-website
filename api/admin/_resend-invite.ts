/**
 * Admin: regenerate the setup token and email a fresh invite to the
 * client. Used when the original email got lost / went to spam / the
 * token expired.
 *
 * POST { password, id }
 *   → 200 { success }
 *   → 401 on bad admin password
 *   → 404 if portal not found
 *   → 409 if portal is not full-mode (no invite makes sense)
 *   → 409 if client already finished onboarding (has password)
 *
 * Why we block resending once they've finished setup: at that point
 * they don't need an invite, they need a password reset, which is a
 * separate path (admin can override the password via portal-update).
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { randomBytes } from 'node:crypto';
import { getDb } from '../_db.js';
import { requireAdmin } from '../_admin-auth.js';
import { sendEmail } from '../_auto-reply.js';
import { buildInviteHtml, buildInviteText } from '../_portal-emails.js';
import { greetingName } from '../../src/data/client-greeting.js';

function generateToken(): string {
  return randomBytes(32).toString('hex');
}

type Row = {
  id: string;
  mode: 'simple' | 'full';
  client_display_name: string | null;
  partner_1_first_name: string | null;
  client_email: string | null;
  client_password_hash: string | null;
};

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  const auth = await requireAdmin(req.body?.password);
  if (!auth.ok) return res.status(auth.status).json({ success: false, error: auth.error });

  const id = typeof req.body?.id === 'string' ? req.body.id.trim() : '';
  if (!id) return res.status(400).json({ success: false, error: 'id required' });

  try {
    const sql = getDb();
    const rows = (await sql`
      select id, mode, client_display_name, partner_1_first_name, client_email, client_password_hash
      from client_portals where id = ${id} limit 1
    `) as Row[];
    if (rows.length === 0) return res.status(404).json({ success: false, error: 'Portal not found' });
    const portal = rows[0];
    if (portal.mode !== 'full' || !portal.client_email) {
      return res.status(409).json({ success: false, error: 'This portal does not use the invite flow.' });
    }
    // Check BOTH: an activated client has a hash and (usually) no plaintext.
    // Testing only the legacy column would let this re-invite someone who has
    // already set their password, invalidating their working login.
    if (portal.client_password_hash) {
      return res.status(409).json({
        success: false,
        error: 'Client has already set a password. Use the password-override option instead.',
      });
    }

    const newToken = generateToken();
    const newExpiry = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
    await sql`
      update client_portals
      set setup_token = ${newToken},
          setup_token_expires_at = ${newExpiry},
          updated_at = now()
      where id = ${id}
    `;

    // Hoisted out of the try so the id is still in scope at the response.
    let sentId: string | null = null;
    try {
      const siteOrigin =
        process.env.SITE_ORIGIN ||
        (req.headers.host ? `https://${req.headers.host}` : 'https://vero.photography');
      const inviteUrl = `${siteOrigin}/portal/welcome?token=${newToken}`;
      const sent = await sendEmail({
        to: portal.client_email,
        subject: 'Your client portal is ready, from Vero Photography',
        text: buildInviteText(greetingName(portal.client_display_name, portal.partner_1_first_name), inviteUrl),
        html: buildInviteHtml(greetingName(portal.client_display_name, portal.partner_1_first_name), inviteUrl),
      });
      sentId = sent?.id ?? null;
      if (sentId) {
        try {
          await sql`
            UPDATE client_portals
            SET invite_email_id = ${sentId}, invite_sent_at = NOW()
            WHERE id = ${id}
          `;
        } catch (e) {
          console.error('[resend-invite] could not record invite email id', e);
        }
      }
    } catch (err) {
      console.error('[admin/resend-invite] email send failed:', err);
      return res.status(500).json({ success: false, error: 'Token was regenerated, but the email failed to send. Try again.' });
    }

    // Return the Resend id so the admin UI can poll /api/email-status and show
    // a real Delivered state on a retry, exactly as it does on first create.
    return res.status(200).json({ success: true, invite_email_id: sentId });
  } catch (err) {
    console.error('[admin/resend-invite] handler failed:', err);
    return res.status(500).json({ success: false, error: 'Server error' });
  }
}
