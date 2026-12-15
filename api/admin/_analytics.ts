/**
 * Admin: how the website is doing. Menu, Analytics. Both admin levels.
 *
 * POST { password, days: 7 | 28 | 90 | 365 }
 *   → 200 { success, days, traffic: {state, data?}, search: {state, data?}, business, setup? }
 *
 * Three sources, each allowed to be missing on its own: Google Analytics for
 * who visits, Search Console for what they typed into Google, and our own
 * database for inquiries and bookings. The last one needs no setup, so the
 * page is useful before anybody has connected anything.
 *
 * Reads only, apart from remembering the Analytics property id.
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getDb } from '../_db.js';
import { envBackedEmails, requireAdmin } from '../_admin-auth.js';
import { searchTraffic, serviceAccount, siteTraffic } from '../_google-analytics.js';

const RANGES = [7, 28, 90, 365];

interface BusinessRow {
  inquiries: number;
  inquiries_before: number;
  dms: number;
  dms_before: number;
  booked: number;
  booked_before: number;
  booked_value: string | number;
  booked_value_before: string | number;
}

async function business(days: number) {
  const sql = getDb();
  const own = envBackedEmails();
  // Alex tests the live form, and one company sends the same card-reader pitch
  // through it every few weeks. Neither is an inquiry. A person who submits
  // twice is one inquiry.
  const inquiries = (await sql`
    WITH real AS (
      SELECT LOWER(email) AS email, shoot_type, MIN(created_at) AS at
      FROM contact_submissions
      WHERE NOT (LOWER(email) = ANY(${own}::text[]))
        AND email !~* '@(gerz\\.dev|neptolab\\.com|vero\\.photography)$'
        AND email !~* '^test'
        AND name !~* '(gerzon|\\mtest)'
        AND COALESCE(message, '') !~* '^\\s*(this is a )?test(ing)?\\M'
        AND COALESCE(message, '') !~* 'credit card processing'
      GROUP BY 1, 2
    )
    SELECT shoot_type, (at >= NOW() - make_interval(days => ${days})) AS current, COUNT(*)::int AS n
    FROM real
    WHERE at >= NOW() - make_interval(days => ${days * 2})
    GROUP BY 1, 2
  `) as { shoot_type: string | null; current: boolean; n: number }[];

  const rows = (await sql`
    WITH dm AS (
      SELECT created_at AS at FROM conversations
      WHERE platform <> 'email' AND is_promotional IS NOT TRUE AND is_personal IS NOT TRUE
    ),
    booked AS (
      -- A signed contract is the booking. A gallery-only record has no
      -- contract, so the day it was entered stands in for it.
      SELECT COALESCE(contract_signed_at, CASE WHEN mode = 'simple' THEN created_at END) AS at,
             contract_total_amount AS amount
      FROM client_portals
      WHERE complimentary IS NOT TRUE AND COALESCE(contract_total_amount, 0) > 0
    )
    SELECT
      (SELECT COUNT(*)::int FROM dm WHERE at >= NOW() - make_interval(days => ${days})) AS dms,
      (SELECT COUNT(*)::int FROM dm WHERE at < NOW() - make_interval(days => ${days}) AND at >= NOW() - make_interval(days => ${days * 2})) AS dms_before,
      (SELECT COUNT(*)::int FROM booked WHERE at >= NOW() - make_interval(days => ${days})) AS booked,
      (SELECT COUNT(*)::int FROM booked WHERE at < NOW() - make_interval(days => ${days}) AND at >= NOW() - make_interval(days => ${days * 2})) AS booked_before,
      (SELECT COALESCE(SUM(amount), 0) FROM booked WHERE at >= NOW() - make_interval(days => ${days})) AS booked_value,
      (SELECT COALESCE(SUM(amount), 0) FROM booked WHERE at < NOW() - make_interval(days => ${days}) AND at >= NOW() - make_interval(days => ${days * 2})) AS booked_value_before
  `) as BusinessRow[];
  const b = rows[0];

  const sum = (current: boolean) => inquiries.filter((r) => r.current === current).reduce((n, r) => n + r.n, 0);
  return {
    inquiries: sum(true),
    inquiriesBefore: sum(false),
    byType: inquiries
      .filter((r) => r.current)
      .map((r) => ({ name: r.shoot_type ?? '', value: r.n }))
      .sort((x, y) => y.value - x.value),
    dms: b.dms,
    dmsBefore: b.dms_before,
    booked: b.booked,
    bookedBefore: b.booked_before,
    bookedValue: Number(b.booked_value),
    bookedValueBefore: Number(b.booked_value_before),
  };
}

const isoDay = (daysAgo: number) =>
  new Date(Date.now() - daysAgo * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  const auth = await requireAdmin(req.body?.password);
  if (!auth.ok) return res.status(auth.status).json({ success: false, error: auth.error });

  const asked = Number(req.body?.days);
  const days = RANGES.includes(asked) ? asked : 28;

  try {
    const [traffic, search, own] = await Promise.all([
      siteTraffic(days),
      searchTraffic(isoDay(days - 1), isoDay(0)),
      business(days),
    ]);
    const connected = traffic.state === 'ok' && search.state === 'ok';
    return res.status(200).json({
      success: true,
      days,
      traffic,
      search,
      business: own,
      // Only the person who can act on it is told which account to let in.
      ...(!connected && auth.level === 'super' ? { setup: serviceAccount() } : {}),
    });
  } catch (err) {
    console.error('[admin/analytics] handler failed:', err);
    return res.status(500).json({ success: false, error: 'Server error' });
  }
}
