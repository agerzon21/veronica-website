/**
 * The Keys card on Money: every key and secret the site reads, by NAME only
 * (the shared Money standard, Keys). Here on the server, never in src/, so the
 * list does not reach the public bundle; the summary sends it to the super
 * admin only. checkKeys (src/data/money.ts) refuses anything that looks like a
 * value, and scripts/check-money-book.mjs runs it on this list.
 *
 * How to change it:
 *   - A new key: its name, where its value is kept (the Bitwarden note and
 *     field), the day it was made, status 'active'. One that costs money names
 *     its service (a MONEY_PROVIDERS key) and says its budget.
 *   - On its way out: status 'retiring' and `after`. Deleted: the day. Never
 *     remove a line: the months it was live still show it.
 *   - Keys that cost nothing (passwords, webhook and cron secrets) are listed
 *     too; the card puts them after the ones that cost money.
 *
 * When each key was made is not on record (made: null), and neither is the
 * month each one started: liveFrom is the site's first month (April 2025), so
 * a key's spend is its service's figure in every month that service has one.
 */

import {
  keyLiveIn, providerByKey,
  type MoneyKey, type MoneyKeyMonth, type MoneyKeyRow, type MoneyMonthView,
} from '../src/data/money.js';

const VERCEL = "Vercel: the site's production settings";
const FIRST = '2025-04';
const MOVE = 'the move to Cloady is verified and Vercel\'s 30 days as the way back are over';

export const MONEY_KEYS: MoneyKey[] = [
  // Cost money.
  { id: 'openai', provider: 'OpenAI', name: "the assistant's key (name not on record)", what: 'The assistant: replies, summaries, translations, reading photos', env: 'OPENAI_API_KEY', where: VERCEL, made: null, status: 'active', service: 'openai', budgetNote: "Not on record here: the hard limit is on OpenAI's Limits page for the organization that holds this key", liveFrom: FIRST },
  { id: 'resend', provider: 'Resend', name: "the site's sending key (name not on record)", what: 'Emails the site sends: confirmations, contracts, sign in codes', env: 'RESEND_API_KEY', where: VERCEL, made: null, status: 'active', service: 'resend', budgetNote: 'None of its own: the plan it sends under is the Resend line (which team holds vero.photography is not on record)', liveFrom: FIRST },
  { id: 'stripe', provider: 'Stripe', name: "the site's secret key (name not on record)", what: 'Card payments for sessions', env: 'STRIPE_SECRET_KEY', where: VERCEL, made: null, status: 'active', service: 'stripe', budgetNote: 'None: Stripe keeps a fee from each card payment (2.9% + 30 cents), nothing a month', liveFrom: FIRST },
  { id: 'neon', provider: 'Neon', name: 'the database connection', what: 'The database: bookings, contracts, payments, messages', env: 'POSTGRES_URL', where: VERCEL, made: null, status: 'retiring', after: 'the database moves to Cloady and Neon\'s 30 read only days are over', service: 'neon', budgetNote: "Not on record here: Neon's spending limit is on its Billing page", liveFrom: FIRST },
  { id: 'blob', provider: 'Vercel Blob', name: 'the contracts store token', what: 'Saves and reads the signed contracts', env: 'BLOB_READ_WRITE_TOKEN', where: VERCEL, made: null, status: 'retiring', after: MOVE, service: 'vercel-blob', budgetNote: 'None of its own: inside the Vercel bill', liveFrom: '2026-06' },
  { id: 'whatsapp', provider: 'WhatsApp (Meta)', name: 'the WhatsApp access token', what: 'Sends and reads WhatsApp messages in the inbox', env: 'WHATSAPP_ACCESS_TOKEN', where: VERCEL, made: null, status: 'active', spendFrom: 'missing', budgetNote: 'Not on record: whether Meta bills these messages shows in WhatsApp Manager, Billing. No line for it on Money yet' },
  // Read a bill for this page; cost nothing themselves.
  { id: 'openai-admin', provider: 'OpenAI', name: 'the usage reading key', what: "Reads OpenAI's costs for this page (read only)", env: 'OPENAI_ADMIN_KEY', where: VERCEL, made: null, status: 'active' },
  { id: 'vercel-billing', provider: 'Vercel', name: 'the billing reading token', what: "Read Vercel's bill for this page; not read since Dec 22, 2026, when gerz.dev took the Vercel line", env: 'VERCEL_BILLING_TOKEN', where: VERCEL, made: null, status: 'retiring', after: 'nothing: gerz.dev pays and counts Vercel, so this page no longer reads it and it can go with the move' },
  { id: 'improvmx', provider: 'ImprovMX', name: 'the plan reading key', what: "Read ImprovMX's plan for this page; not read since Dec 22, 2026, when gerz.dev took the ImprovMX line", env: 'IMPROVMX_API_KEY', where: VERCEL, made: null, status: 'retiring', after: 'nothing: gerz.dev pays and counts ImprovMX, so this page no longer reads it and it can go with the move' },
  { id: 'elevenlabs', provider: 'ElevenLabs', name: 'the subscription reading key', what: "Reads ElevenLabs' plan for this page", env: 'ELEVENLABS_BILLING_KEY', where: VERCEL, made: null, status: 'active' },
  { id: 'ads', provider: 'Google Ads', name: 'the Ads Script token', what: "Lets the Ads Script post each day's spend to this page", env: 'ADS_TOKEN', where: VERCEL, made: null, status: 'active' },
  // Cost nothing.
  { id: 'google', provider: 'Google', name: 'the Drive service account', what: 'Reads the gallery folders in Google Drive', env: 'GOOGLE_SERVICE_ACCOUNT_JSON', where: VERCEL, made: null, status: 'active' },
  { id: 'stripe-webhook', provider: 'Stripe', name: 'the webhook signing secret', what: 'Proves a payment message comes from Stripe', env: 'STRIPE_WEBHOOK_SECRET', where: VERCEL, made: null, status: 'active' },
  { id: 'resend-webhook', provider: 'Resend', name: 'the webhook signing secret', what: 'Proves a delivery message comes from Resend', env: 'RESEND_WEBHOOK_SECRET', where: VERCEL, made: null, status: 'active' },
  { id: 'instagram', provider: 'Instagram (Meta)', name: 'the Instagram access token', what: 'Reads the Instagram feed and messages', env: 'IG_ACCESS_TOKEN', where: VERCEL, made: null, status: 'active' },
  { id: 'instagram-app', provider: 'Instagram (Meta)', name: 'the app secret', what: 'Proves an Instagram message comes from Meta', env: 'IG_APP_SECRET', where: VERCEL, made: null, status: 'active' },
  { id: 'instagram-verify', provider: 'Instagram (Meta)', name: 'the webhook verify token', what: "Answers Meta's check when the webhook is set up", env: 'IG_WEBHOOK_VERIFY_TOKEN', where: VERCEL, made: null, status: 'active' },
  { id: 'whatsapp-app', provider: 'WhatsApp (Meta)', name: 'the app secret', what: 'Proves a WhatsApp message comes from Meta', env: 'WHATSAPP_APP_SECRET', where: VERCEL, made: null, status: 'active' },
  { id: 'whatsapp-verify', provider: 'WhatsApp (Meta)', name: 'the webhook verify token', what: "Answers Meta's check when the webhook is set up", env: 'WHATSAPP_WEBHOOK_VERIFY_TOKEN', where: VERCEL, made: null, status: 'active' },
  { id: 'inbox', provider: 'The inbox', name: 'the inbound email token', what: 'Lets forwarded email into the inbox', env: 'INBOX_WEBHOOK_TOKEN', where: VERCEL, made: null, status: 'active' },
  { id: 'cron', provider: 'The daily jobs', name: 'the cron secret', what: 'Lets only the scheduler start the daily jobs', env: 'CRON_SECRET', where: VERCEL, made: null, status: 'active' },
  { id: 'contract-audit', provider: 'Contracts', name: 'the audit secret', what: 'Seals the record kept with each signed contract', env: 'CONTRACT_AUDIT_SECRET', where: VERCEL, made: null, status: 'active' },
  { id: 'push', provider: 'Notifications', name: 'the push private key', what: "Signs the admin's phone notifications", env: 'VAPID_PRIVATE_KEY', where: VERCEL, made: null, status: 'active' },
  { id: 'admin-password', provider: 'Admin', name: 'the admin password', what: "Vero's sign in to the admin", env: 'ADMIN_PASSWORD', where: VERCEL, made: null, status: 'active' },
  { id: 'super-password', provider: 'Admin', name: 'the super admin password', what: "Alex's sign in to the admin", env: 'SUPER_ADMIN_PASSWORD', where: VERCEL, made: null, status: 'active' },
  { id: 'deploy-hook', provider: 'Vercel', name: 'the deploy hook', what: 'Rebuilds the site after a gallery change', env: 'VERCEL_DEPLOY_HOOK_URL', where: VERCEL, made: null, status: 'retiring', after: MOVE },
];

const ORDER = { active: 0, retiring: 1, deleted: 2 } as const;

/**
 * Every key, the ones that cost money first, then active, retiring, deleted;
 * each with its service's figure in every month it was live, newest first.
 * `views`: every month's view, any order. `configured`: whether a provider's
 * usage reading has its settings (a key whose service is read by API and has
 * no reading, nor any figure, says what it needs).
 */
export function keyRows(list: MoneyKey[], views: MoneyMonthView[], configured: (provider: string) => boolean, missingEnv: (provider: string) => string[]): MoneyKeyRow[] {
  const costs = (k: MoneyKey) => !!k.service || k.spendFrom === 'missing';
  const rank = (k: MoneyKey) => (costs(k) ? 0 : 10) + ORDER[k.status];
  const sorted = [...views].sort((a, b) => b.month.localeCompare(a.month));
  return list
    .map((key, i) => ({ key, i }))
    .sort((a, b) => rank(a.key) - rank(b.key) || a.i - b.i)
    .map(({ key }): MoneyKeyRow => {
      const budgetUsd = costs(key) ? (key.budgetUsd ?? null) : null;
      const p = key.service ? providerByKey(key.service) : undefined;
      if (!costs(key)) return { key, spend: 'free', budgetUsd, months: [], needs: [] };
      if (key.spendFrom === 'missing') return { key, spend: 'missing', budgetUsd, months: [], needs: p ? missingEnv(p.key) : [] };
      if (!key.liveFrom) return { key, spend: 'waiting', budgetUsd, months: [], needs: [] };
      const months: MoneyKeyMonth[] = [];
      for (const v of sorted) {
        if (!keyLiveIn(key, v.month)) continue;
        const row = v.services.find((s) => s.id === key.service);
        if (!row) continue;
        const other = list.find((o) => o !== key && o.service === key.service && o.spendFrom !== 'missing' && keyLiveIn(o, v.month));
        months.push({ month: v.month, current: v.current, usd: row.usd, basis: row.basis, budgetUsd, sharedWith: other ? `${other.provider} · ${other.name}` : undefined });
      }
      if (p?.source === 'api' && !configured(p.key) && months.every((m) => m.usd === null)) return { key, spend: 'missing', budgetUsd, months: [], needs: missingEnv(p.key) };
      return { key, spend: 'paid', budgetUsd, months, needs: [] };
    });
}
