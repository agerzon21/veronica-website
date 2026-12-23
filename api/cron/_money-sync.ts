/**
 * Cron: prices from the providers' billing APIs into the Money page
 * (api/_money-sync.ts), then the finished months closed and frozen
 * (api/_money-months.ts closeMonths), so a month closes on the bills the sync
 * just read. No vercel.json entry: both cron slots are taken, so it is
 * chained daily after instagram-check, and runnable from the panel (Run now
 * is also the way to close months by hand).
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { runGuarded, type CronTrigger } from './_guard.js';
import { syncProviders } from '../_money-sync.js';
import { getDb } from '../_db.js';
import { easternMonth, loadMoneyInput } from '../_money.js';
import { closeMonths, loadEndNotes } from '../_money-months.js';

export const CRON_META = {
  name: 'money-sync',
  path: '/api/cron/money-sync',
  schedule: 'chained daily after instagram-check',
  description:
    'Reads what OpenAI and ElevenLabs bill, for the Money page (Vercel and ImprovMX are paid and counted by gerz.dev, so not read), then closes every finished month (frozen; an estimate later known gets a new revision). A provider without its key is skipped; "0 ran" is the answer until a key is added. "closes: not ready" means migration 065 has not run.',
} as const;

export async function runMoneySync() {
  const r = await syncProviders();
  const sql = getDb();
  const now = new Date();
  const today = now.toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
  const [input, endNotes] = await Promise.all([loadMoneyInput(sql, easternMonth(now)), loadEndNotes(sql)]);
  const c = await closeMonths(sql, { input, today, endNotes });
  return { ran: r.ran.length, skipped: r.skipped.length, failed: r.failed, closes: c.ready ? c.written : 'not ready' };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const trigger = (req.query?.trigger as CronTrigger) ?? 'schedule';
  const outcome = await runGuarded({ ...CRON_META, trigger }, () => runMoneySync());
  return res.status(200).json(outcome);
}
