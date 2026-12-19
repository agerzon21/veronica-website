/**
 * Google Ads' daily spend, posted by the Google Ads Script in Vero's account
 * (docs/google-ads-script.js). Not an admin action: the script cannot sign in.
 *
 * POST /api/admin/ads-report
 *   header  x-ads-token: <ADS_TOKEN>
 *   body    { from: 'YYYY-MM-DD', to: 'YYYY-MM-DD',
 *             rows: [{ day, campaign_id, campaign, cost_micros, clicks, impressions, conversions }] }
 *   → 200 { success, days, rows }
 *
 * Auth: the header is compared in constant time with the ADS_TOKEN env var.
 * No ADS_TOKEN (or one too short to be a secret) refuses with 503, so a
 * missing setting can never mean an open door. A wrong token waits before
 * answering 401, which makes guessing slow.
 *
 * The rows for every day from `from` to `to` are REPLACED in one transaction:
 * Google keeps adjusting recent days for a while, and a campaign with no
 * spend on a day sends no row, so replacing the whole range (not just the
 * rows sent) is what keeps a corrected day right. At most 400 days and 20,000
 * rows per post, and a body over 2 MB is refused.
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { timingSafeEqual, createHash } from 'node:crypto';
import { getDb } from '../_db.js';

const MAX_BYTES = 2_000_000;
const MAX_ROWS = 20_000;
const MAX_DAYS = 400;
const MIN_TOKEN = 24;
const WRONG_DELAY_MS = 800;

const isDay = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T12:00:00Z`).toISOString().startsWith(v);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Constant-time comparison of two strings of any length (hashed first, so the lengths do not leak). */
export function tokenMatches(given: string, expected: string): boolean {
  const a = createHash('sha256').update(given).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b) && given.length === expected.length;
}

interface AdsRow {
  day: string;
  campaign_id: string;
  campaign: string;
  cost: number;
  clicks: number;
  impressions: number;
  conversions: number;
}

const count = (v: unknown) => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) && n >= 0 && n < 1e9 ? Math.round(n) : null;
};

export function cleanRows(raw: unknown, from: string, to: string): { ok: true; rows: AdsRow[] } | { ok: false; error: string } {
  if (!Array.isArray(raw)) return { ok: false, error: 'rows must be a list' };
  if (raw.length > MAX_ROWS) return { ok: false, error: `at most ${MAX_ROWS} rows` };
  const seen = new Set<string>();
  const rows: AdsRow[] = [];
  for (const r of raw as Array<Record<string, unknown>>) {
    if (!r || typeof r !== 'object') return { ok: false, error: 'bad row' };
    if (!isDay(r.day) || r.day < from || r.day > to) return { ok: false, error: 'row day outside from..to' };
    const id = String(r.campaign_id ?? '').trim();
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) return { ok: false, error: 'bad campaign_id' };
    const micros = Number(r.cost_micros ?? 0);
    if (!Number.isFinite(micros) || micros < 0 || micros > 1e13) return { ok: false, error: 'bad cost_micros' };
    const clicks = count(r.clicks);
    const impressions = count(r.impressions);
    const conv = Number(r.conversions ?? 0);
    if (clicks === null || impressions === null || !Number.isFinite(conv) || conv < 0 || conv > 1e9) return { ok: false, error: 'bad numbers' };
    const key = `${r.day}|${id}`;
    if (seen.has(key)) return { ok: false, error: 'duplicate day and campaign' };
    seen.add(key);
    rows.push({
      day: r.day,
      campaign_id: id,
      campaign: String(r.campaign ?? '').replace(/\s+/g, ' ').trim().slice(0, 200),
      cost: Math.round(micros / 1e4) / 100,
      clicks,
      impressions,
      conversions: Math.round(conv * 100) / 100,
    });
  }
  return { ok: true, rows };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  const expected = process.env.ADS_TOKEN?.trim() ?? '';
  if (expected.length < MIN_TOKEN) {
    return res.status(503).json({ success: false, error: 'Ads reports are not set up on this site.' });
  }
  const header = req.headers['x-ads-token'];
  const given = (Array.isArray(header) ? header[0] : header) ?? '';
  if (!given || !tokenMatches(given, expected)) {
    await sleep(WRONG_DELAY_MS);
    return res.status(401).json({ success: false, error: 'Unauthorized' });
  }

  const declared = Number(req.headers['content-length'] ?? 0);
  let size = declared;
  if (!size) {
    try {
      size = Buffer.byteLength(typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? ''));
    } catch {
      size = Infinity;
    }
  }
  if (size > MAX_BYTES) return res.status(413).json({ success: false, error: 'Too large' });

  const body = (typeof req.body === 'string' ? safeParse(req.body) : req.body) as Record<string, unknown> | null;
  if (!body || typeof body !== 'object') return res.status(400).json({ success: false, error: 'JSON body required' });
  const { from, to } = body;
  if (!isDay(from) || !isDay(to) || from > to) return res.status(400).json({ success: false, error: 'from and to must be days, from first' });
  const days = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
  if (days > MAX_DAYS) return res.status(400).json({ success: false, error: `at most ${MAX_DAYS} days` });
  const v = cleanRows(body.rows, from, to);
  if (!v.ok) return res.status(400).json({ success: false, error: v.error });

  try {
    const sql = getDb();
    const json = JSON.stringify(v.rows);
    await sql.transaction([
      sql`delete from ads_days where day between ${from}::date and ${to}::date`,
      sql`
        insert into ads_days (day, campaign_id, campaign, cost, clicks, impressions, conversions, received_at)
        select r.day, r.campaign_id, r.campaign, r.cost, r.clicks, r.impressions, r.conversions, now()
        from jsonb_to_recordset(${json}::jsonb)
          as r(day date, campaign_id text, campaign text, cost numeric, clicks int, impressions int, conversions numeric)
      `,
      // When the last report came in, even one with no spend in it.
      sql`
        insert into system_state (key, value, updated_at) values ('ads_last_report', ${new Date().toISOString()}, now())
        on conflict (key) do update set value = excluded.value, updated_at = now()
      `,
    ]);
    return res.status(200).json({ success: true, days, rows: v.rows.length });
  } catch (err) {
    console.error('[admin/ads-report]', err instanceof Error ? err.message : String(err));
    return res.status(500).json({ success: false, error: 'Could not save the report.' });
  }
}

function safeParse(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}
