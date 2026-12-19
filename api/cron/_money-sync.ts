/**
 * Cron: prices from the providers' billing APIs into the Money page
 * (api/_money-sync.ts). No vercel.json entry: both cron slots are taken, so
 * it is chained daily after instagram-check, and runnable from the panel.
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { runGuarded, type CronTrigger } from './_guard.js';
import { syncProviders } from '../_money-sync.js';

export const CRON_META = {
  name: 'money-sync',
  path: '/api/cron/money-sync',
  schedule: 'chained daily after instagram-check',
  description:
    'Reads what Vercel, OpenAI, ElevenLabs and ImprovMX bill, for the Money page. A provider without its key is skipped; "0 ran" is the answer until a key is added.',
} as const;

export async function runMoneySync() {
  const r = await syncProviders();
  return { ran: r.ran.length, skipped: r.skipped.length, failed: r.failed };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const trigger = (req.query?.trigger as CronTrigger) ?? 'schedule';
  const outcome = await runGuarded({ ...CRON_META, trigger }, () => runMoneySync());
  return res.status(200).json(outcome);
}
