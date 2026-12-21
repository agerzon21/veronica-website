/**
 * Admin: the costs Alex types on the Money page. Super admin only.
 *
 * POST { password, op: 'add',    cost: {...} }           → { success, id }
 * POST { password, op: 'edit',   id, cost: {...} }       → { success }
 * POST { password, op: 'end',    id, how_why, ends?: YYYY-MM-DD } → { success } (default: today, Eastern)
 *   how_why: what happened and how, in a sentence (required). A line that
 *   belongs to no known service then shows as "Cancelled <month>: <how_why>"
 *   in its last month; for a service's price it goes in the changes log.
 * POST { password, op: 'delete', id }                    → { success } (for a typing mistake)
 *
 * cost: { label, vendor?, category, amount, repeats, starts, ends?,
 *         share_percent?, flag?: 'typed' | 'estimated', provider?, note? }
 *
 * Synced rows (flag 'auto') belong to the provider sync and cannot be edited,
 * ended or deleted here: the next sync would only put them back. Every change
 * writes a business_cost_changes row in the same transaction.
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getDb } from '../_db.js';
import { requireAdmin, requireSuper } from '../_admin-auth.js';
import { actorName } from '../_money-history.js';
import { MONEY_GROUPS, providerByKey, type MoneyGroup, type MoneyRepeats } from '../../src/data/money.js';

interface CleanCost {
  label: string;
  vendor: string | null;
  category: MoneyGroup;
  amount: number;
  repeats: MoneyRepeats;
  starts: string;
  ends: string | null;
  share_percent: number;
  flag: 'typed' | 'estimated';
  provider: string | null;
  note: string | null;
}

const isDay = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T12:00:00Z`).toISOString().startsWith(v);
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** The cost as it may be saved, or the reason it may not. */
export function cleanCost(raw: unknown): { ok: true; cost: CleanCost } | { ok: false; error: string } {
  const c = (raw ?? {}) as Record<string, unknown>;
  const label = text(c.label, 120);
  if (!label) return { ok: false, error: 'Name the cost.' };
  const category = c.category as MoneyGroup;
  if (!MONEY_GROUPS.includes(category)) return { ok: false, error: 'Choose a group.' };
  const amount = Number(String(c.amount ?? '').replace(/[$,\s]/g, ''));
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100_000) return { ok: false, error: 'Type what it costs, more than 0.' };
  const repeats = c.repeats as MoneyRepeats;
  if (!['once', 'month', 'year'].includes(repeats)) return { ok: false, error: 'Choose how often it is paid.' };
  if (!isDay(c.starts)) return { ok: false, error: 'Choose the day it started.' };
  const ends = c.ends == null || c.ends === '' ? null : c.ends;
  if (ends !== null && (!isDay(ends) || ends < c.starts)) return { ok: false, error: 'It cannot end before it started.' };
  const share = c.share_percent == null || c.share_percent === '' ? 100 : Number(c.share_percent);
  if (!Number.isInteger(share) || share < 1 || share > 100) return { ok: false, error: 'Our share is a whole percent from 1 to 100.' };
  const flag = c.flag == null || c.flag === '' ? 'typed' : c.flag;
  if (flag !== 'typed' && flag !== 'estimated') return { ok: false, error: 'A typed cost is typed or estimated.' };
  const provider = c.provider == null || c.provider === '' ? null : String(c.provider);
  if (provider !== null && !providerByKey(provider)) return { ok: false, error: 'Unknown service.' };
  return {
    ok: true,
    cost: {
      label,
      vendor: text(c.vendor, 80) || null,
      category,
      amount: Math.round(amount * 100) / 100,
      repeats,
      starts: c.starts,
      ends,
      share_percent: share,
      flag,
      provider,
      note: text(c.note, 500) || null,
    },
  };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  const auth = await requireAdmin(req.body?.password);
  if (!auth.ok) return res.status(auth.status).json({ success: false, error: auth.error });
  const sup = requireSuper(auth.level);
  if (!sup.ok) return res.status(sup.status).json({ success: false, error: sup.error });

  const op = req.body?.op;
  const sql = getDb();
  try {
    const actor = await actorName(sql, auth);

    if (op === 'add') {
      const v = cleanCost(req.body?.cost);
      if (!v.ok) return res.status(400).json({ success: false, error: v.error });
      const c = v.cost;
      const rows = (await sql`
        with c as (
          insert into business_costs (label, vendor, category, amount, repeats, starts, ends, share_percent, flag, provider, note, created_by)
          values (${c.label}, ${c.vendor}, ${c.category}, ${c.amount}, ${c.repeats}, ${c.starts}::date, ${c.ends}::date,
                  ${c.share_percent}, ${c.flag}, ${c.provider}, ${c.note}, ${actor})
          returning id
        )
        insert into business_cost_changes (cost_id, actor, action, detail)
        select id, ${actor}, 'added', ${JSON.stringify({ to: c })}::jsonb from c
        returning cost_id
      `) as Array<{ cost_id: string }>;
      return res.status(200).json({ success: true, id: Number(rows[0].cost_id) });
    }

    const id = Number(req.body?.id);
    if (!Number.isSafeInteger(id) || id <= 0) return res.status(400).json({ success: false, error: 'Which cost?' });
    const [old] = (await sql`
      select id, label, vendor, category, amount::text as amount, repeats, starts::text as starts, ends::text as ends,
             share_percent, flag, provider, note
      from business_costs where id = ${id}
    `) as Array<Record<string, unknown>>;
    if (!old) return res.status(404).json({ success: false, error: 'That cost is gone.' });
    if (old.flag === 'auto') return res.status(409).json({ success: false, error: 'This price comes from the provider and updates itself.' });

    if (op === 'edit') {
      const v = cleanCost(req.body?.cost);
      if (!v.ok) return res.status(400).json({ success: false, error: v.error });
      const c = v.cost;
      await sql.transaction([
        sql`
          update business_costs set label = ${c.label}, vendor = ${c.vendor}, category = ${c.category}, amount = ${c.amount},
            repeats = ${c.repeats}, starts = ${c.starts}::date, ends = ${c.ends}::date, share_percent = ${c.share_percent},
            flag = ${c.flag}, provider = ${c.provider}, note = ${c.note}, updated_at = now()
          where id = ${id} and flag <> 'auto'
        `,
        sql`insert into business_cost_changes (cost_id, actor, action, detail) values (${id}, ${actor}, 'changed', ${JSON.stringify({ from: old, to: c })}::jsonb)`,
      ]);
      return res.status(200).json({ success: true });
    }

    if (op === 'end') {
      const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
      const ends = req.body?.ends == null || req.body?.ends === '' ? today : req.body.ends;
      if (!isDay(ends) || ends < String(old.starts)) return res.status(400).json({ success: false, error: 'It cannot end before it started.' });
      const howWhy = text(req.body?.how_why, 300);
      if (howWhy.length < 3) return res.status(400).json({ success: false, error: 'Say what happened and how, in a sentence.' });
      await sql.transaction([
        sql`update business_costs set ends = ${ends}::date, updated_at = now() where id = ${id} and flag <> 'auto'`,
        sql`insert into business_cost_changes (cost_id, actor, action, detail) values (${id}, ${actor}, 'ended', ${JSON.stringify({ from: old.ends, to: ends, how_why: howWhy })}::jsonb)`,
      ]);
      return res.status(200).json({ success: true });
    }

    if (op === 'delete') {
      await sql.transaction([
        sql`delete from business_costs where id = ${id} and flag <> 'auto'`,
        sql`insert into business_cost_changes (cost_id, actor, action, detail) values (${id}, ${actor}, 'deleted', ${JSON.stringify({ from: old })}::jsonb)`,
      ]);
      return res.status(200).json({ success: true });
    }

    return res.status(400).json({ success: false, error: 'Unknown operation.' });
  } catch (err) {
    console.error('[admin/money-costs]', err instanceof Error ? err.message : String(err));
    return res.status(500).json({ success: false, error: 'Could not save the cost.' });
  }
}
