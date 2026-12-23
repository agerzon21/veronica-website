/**
 * Prices from the providers themselves, so the Money page is a record and not
 * a guess. One function per provider; each runs only when its env vars exist
 * (src/data/money.ts lists them) and is read-only at the provider. What it
 * finds is written to business_costs as 'auto' rows, one per provider per
 * month (external_id "<provider>:<YYYY-MM>"), so a daily run updates instead
 * of adding. A month with synced rows replaces that provider's typed price
 * for the month (api/_money.ts): the typed price is only the fallback.
 *
 * Runs daily, chained after instagram-check (api/cron/_money-sync.ts), and
 * from the super admin's "Sync now" (api/admin/_money-sync-now.ts). Each
 * provider's last result is kept in system_state under 'money_sync', and a
 * provider that fails never stops the others or the page.
 *
 * Keys are never logged and never stored; an error keeps only the HTTP status
 * or a short reason, never a response body (it can echo the request).
 *
 * Not here, on purpose:
 *   vercel, improvmx  paid and counted by gerz.dev (src/data/money.ts paidBy):
 *               their syncs stay for the day that changes, but do not run.
 *   google-ads  the Ads Script posts to ads-report (api/admin/_ads-report.ts).
 *   stripe      fees come from payment_entries.fee_amount (api/_money.ts).
 *   neon        its API reports usage, not dollars: the plan stays typed.
 *   resend, namecheap, uptimerobot, bitwarden, google workspace: no usable
 *               billing API (Namecheap only answers whitelisted IPs), typed.
 */

import { getDb } from './_db.js';
import { MONEY_PROVIDERS, providerByKey, shiftMonth, type MoneyGroup } from '../src/data/money.js';

type Sql = ReturnType<typeof getDb>;

export const SYNC_STATE_KEY = 'money_sync';

export interface ProviderSyncState {
  at: string;
  ok: boolean;
  /** Short: an HTTP status or a reason. */
  error: string | null;
  /** What the provider said: plan, next charge. */
  note: string | null;
  /** The provider says the plan costs nothing. */
  free?: boolean;
  wrote?: number;
}

export type SyncState = Record<string, ProviderSyncState>;

/** A month (or a charge) as a provider billed it, normalised. */
export interface SyncedLine {
  month: string;
  amount: number;
  note?: string | null;
}

interface SyncResult {
  lines: SyncedLine[];
  /** Months the provider answered for: a month in here with no line had nothing to pay, so an old row is removed. */
  months: string[];
  note?: string | null;
  free?: boolean;
}

const TIMEOUT_MS = 15_000;
const env = (k: string) => process.env[k]?.trim() || '';
export const providerConfigured = (key: string) => {
  const p = providerByKey(key);
  return !!p && p.source === 'api' && p.env.every((k) => env(k));
};

class SyncError extends Error {}

async function getJson(url: string, headers: Record<string, string>): Promise<unknown> {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new SyncError(`HTTP ${res.status}`);
  return res.json();
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const monthsBetween = (from: string, to: string) => {
  const out: string[] = [];
  for (let m = from; m <= to; m = shiftMonth(m, 1)) out.push(m);
  return out;
};
const utcMonth = (d = new Date()) => d.toISOString().slice(0, 7);
const num = (v: unknown) => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''));
  return Number.isFinite(n) ? n : 0;
};

// ── Vercel ──────────────────────────────────────────────────────────
// GET https://api.vercel.com/v1/billing/charges?teamId=&from=&to=
// Bearer VERCEL_BILLING_TOKEN, team VERCEL_TEAM_ID. Answers JSONL, one FOCUS
// row per line: BilledCost, BillingCurrency, ChargePeriodStart /
// BillingPeriodStart, ServiceName, ChargeCategory ('Purchase' for the Pro
// seat). At most a year per request. Summed per month into one line.
async function syncVercel(): Promise<SyncResult> {
  const to = utcMonth();
  const from = shiftMonth(to, -2);
  const url =
    `https://api.vercel.com/v1/billing/charges?teamId=${encodeURIComponent(env('VERCEL_TEAM_ID'))}` +
    `&from=${encodeURIComponent(`${from}-01T00:00:00.000Z`)}&to=${encodeURIComponent(new Date().toISOString())}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${env('VERCEL_BILLING_TOKEN')}` }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new SyncError(`HTTP ${res.status}`);
  const text = await res.text();
  const byMonth = new Map<string, number>();
  let rows = 0;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    let row: Record<string, unknown>;
    try {
      row = JSON.parse(line) as Record<string, unknown>;
    } catch {
      continue;
    }
    rows += 1;
    const currency = String(row.BillingCurrency ?? 'USD');
    if (currency !== 'USD') continue;
    const start = String(row.ChargePeriodStart ?? row.BillingPeriodStart ?? '');
    if (!/^\d{4}-\d{2}/.test(start)) continue;
    const m = start.slice(0, 7);
    byMonth.set(m, (byMonth.get(m) ?? 0) + num(row.BilledCost));
  }
  // A Pro team always has its seat: an answer with no rows at all means the
  // request or the format is wrong, and must not wipe the months it covers.
  if (rows === 0) throw new SyncError('no billing rows');
  return { months: monthsBetween(from, to), lines: [...byMonth].map(([month, amount]) => ({ month, amount: round2(amount) })) };
}

// ── OpenAI ──────────────────────────────────────────────────────────
// GET https://api.openai.com/v1/organization/costs?start_time=<unix>
//   &bucket_width=1d&limit=180  (Bearer OPENAI_ADMIN_KEY, an admin key:
// read-only, not the assistant's OPENAI_API_KEY). data[] buckets with
// start_time and results[].amount.value in USD; has_more / next_page pages.
async function syncOpenAi(): Promise<SyncResult> {
  const to = utcMonth();
  const from = shiftMonth(to, -2);
  const start = Math.floor(Date.parse(`${from}-01T00:00:00Z`) / 1000);
  const byMonth = new Map<string, number>();
  let page: string | null = null;
  for (let i = 0; i < 5; i++) {
    const url: string =
      `https://api.openai.com/v1/organization/costs?start_time=${start}&bucket_width=1d&limit=180` + (page ? `&page=${encodeURIComponent(page)}` : '');
    const body = (await getJson(url, { Authorization: `Bearer ${env('OPENAI_ADMIN_KEY')}` })) as {
      data?: Array<{ start_time?: number; results?: Array<{ amount?: { value?: unknown; currency?: string } }> }>;
      has_more?: boolean;
      next_page?: string | null;
    };
    if (!Array.isArray(body.data)) throw new SyncError('unexpected answer');
    for (const b of body.data) {
      if (typeof b.start_time !== 'number') continue;
      const m = new Date(b.start_time * 1000).toISOString().slice(0, 7);
      for (const r of b.results ?? []) {
        if ((r.amount?.currency ?? 'usd').toLowerCase() !== 'usd') continue;
        byMonth.set(m, (byMonth.get(m) ?? 0) + num(r.amount?.value));
      }
    }
    if (!body.has_more || !body.next_page) break;
    page = body.next_page;
  }
  return { months: monthsBetween(from, to), lines: [...byMonth].map(([month, amount]) => ({ month, amount: round2(amount) })) };
}

// ── ElevenLabs ──────────────────────────────────────────────────────
// GET https://api.elevenlabs.io/v1/user/subscription (xi-api-key
// ELEVENLABS_BILLING_KEY). tier, status, currency, billing_period,
// next_invoice { amount_due_cents, next_payment_attempt_unix } (can be null).
// The next charge is written into the month it will land in, so the page
// forecasts it; months already paid stay as Alex typed them. Shared with
// gerz.dev: the row carries share_percent 50.
async function syncElevenLabs(): Promise<SyncResult> {
  const body = (await getJson('https://api.elevenlabs.io/v1/user/subscription', { 'xi-api-key': env('ELEVENLABS_BILLING_KEY') })) as {
    tier?: string;
    status?: string;
    currency?: string;
    billing_period?: string;
    next_invoice?: { amount_due_cents?: unknown; next_payment_attempt_unix?: unknown } | null;
  };
  const tier = body.tier ? String(body.tier).slice(0, 40) : null;
  const inv = body.next_invoice;
  const when = num(inv?.next_payment_attempt_unix);
  const cents = num(inv?.amount_due_cents);
  const usd = (body.currency ?? 'usd').toLowerCase() === 'usd';
  if (!inv || !when || !usd) return { lines: [], months: [], note: [tier, body.status].filter(Boolean).join(', ') || null, free: tier === 'free' };
  const day = new Date(when * 1000).toISOString().slice(0, 10);
  const note = [tier, `next charge ${day}`].filter(Boolean).join(', ');
  return { months: [day.slice(0, 7)], lines: cents > 0 ? [{ month: day.slice(0, 7), amount: round2(cents / 100), note }] : [], note, free: tier === 'free' };
}

// ── ImprovMX ────────────────────────────────────────────────────────
// GET https://api.improvmx.com/v4/account, Basic auth "api":IMPROVMX_API_KEY.
// account.plan { name, price, ... }, billing_cycle, renews_at or renew_date:
// the docs show both shapes, so both are read. The price is written into the
// month it renews in.
async function syncImprovMx(): Promise<SyncResult> {
  const auth = Buffer.from(`api:${env('IMPROVMX_API_KEY')}`).toString('base64');
  const body = (await getJson('https://api.improvmx.com/v4/account', { Authorization: `Basic ${auth}` })) as Record<string, unknown>;
  const account = (body.account ?? body) as Record<string, unknown>;
  const plan = (account.plan ?? {}) as Record<string, unknown>;
  const name = plan.name ? String(plan.name).slice(0, 40) : null;
  // Dollars, as the docs show it. A mail forwarder over $500 means the field
  // is not what it looks like (cents, say): refuse rather than write it.
  const price = num(plan.price ?? account.price);
  if (price > 500) throw new SyncError('price looks wrong');
  const cycle = String(account.billing_cycle ?? plan.billing_cycle ?? plan.interval ?? '').toLowerCase();
  const renewRaw = account.renews_at ?? account.renew_date ?? plan.renews_at ?? plan.renew_date;
  const renew = typeof renewRaw === 'number' ? new Date(renewRaw * (renewRaw < 1e12 ? 1000 : 1)).toISOString() : String(renewRaw ?? '');
  const day = /^\d{4}-\d{2}-\d{2}/.test(renew) ? renew.slice(0, 10) : null;
  const note = [name, cycle || null, day ? `renews ${day}` : null].filter(Boolean).join(', ') || null;
  if (price <= 0) return { lines: [], months: day ? [day.slice(0, 7)] : [], note, free: true };
  const month = day ? day.slice(0, 7) : utcMonth();
  return { months: [month], lines: [{ month, amount: round2(price), note }], note };
}

const SYNCS: Record<string, () => Promise<SyncResult>> = {
  vercel: syncVercel,
  openai: syncOpenAi,
  elevenlabs: syncElevenLabs,
  improvmx: syncImprovMx,
};

export async function readSyncState(sql: Sql): Promise<SyncState> {
  try {
    const [row] = (await sql`select value from system_state where key = ${SYNC_STATE_KEY}`) as Array<{ value: string | null }>;
    return row?.value ? (JSON.parse(row.value) as SyncState) : {};
  } catch {
    return {};
  }
}

/** Write one provider's lines: upsert the months it billed, remove months it answered for with nothing to pay. */
async function writeLines(sql: Sql, key: string, r: SyncResult): Promise<number> {
  const p = providerByKey(key)!;
  const group: MoneyGroup = p.group;
  const share = p.share ?? 100;
  let wrote = 0;
  const billed = new Set<string>();
  for (const l of r.lines) {
    if (!(l.amount > 0) || l.amount > 100_000) continue;
    billed.add(l.month);
    await sql`
      insert into business_costs (label, vendor, category, amount, repeats, starts, share_percent, flag, provider, external_id, synced_at, sync_note, created_by)
      values (${p.name}, ${p.name}, ${group}, ${l.amount}, 'once', ${`${l.month}-01`}::date, ${share}, 'auto', ${key}, ${`${key}:${l.month}`}, now(), ${l.note ?? r.note ?? null}, 'sync')
      on conflict (provider, external_id) where external_id is not null
      do update set amount = excluded.amount, sync_note = excluded.sync_note, synced_at = now(), updated_at = now()
    `;
    wrote += 1;
  }
  for (const m of r.months) {
    if (billed.has(m)) continue;
    await sql`delete from business_costs where provider = ${key} and external_id = ${`${key}:${m}`} and flag = 'auto'`;
  }
  return wrote;
}

/**
 * Sync every configured provider. Never throws: each provider's outcome is
 * recorded, and one failing leaves the others and the old rows alone.
 */
export async function syncProviders(only?: string): Promise<{ ran: string[]; skipped: string[]; failed: string[]; state: SyncState }> {
  const sql = getDb();
  const state = await readSyncState(sql);
  const ran: string[] = [];
  const skipped: string[] = [];
  const failed: string[] = [];
  for (const p of MONEY_PROVIDERS) {
    const fn = SYNCS[p.key];
    if (!fn || (only && only !== p.key)) continue;
    // Paid and counted by gerz.dev (Vercel, ImprovMX): nothing to read for this page.
    if (!providerConfigured(p.key) || p.paidBy !== undefined) {
      skipped.push(p.key);
      continue;
    }
    const at = new Date().toISOString();
    try {
      const r = await fn();
      const wrote = await writeLines(sql, p.key, r);
      state[p.key] = { at, ok: true, error: null, note: r.note ?? null, free: r.free ?? false, wrote };
      ran.push(p.key);
    } catch (err) {
      const reason = err instanceof SyncError ? err.message : err instanceof Error && err.name === 'TimeoutError' ? 'timed out' : 'failed';
      console.error(`[money-sync] ${p.key}: ${reason}`);
      state[p.key] = { ...(state[p.key] ?? { note: null }), at, ok: false, error: reason };
      failed.push(p.key);
    }
  }
  await sql`
    insert into system_state (key, value, updated_at) values (${SYNC_STATE_KEY}, ${JSON.stringify(state)}, now())
    on conflict (key) do update set value = excluded.value, updated_at = now()
  `;
  return { ran, skipped, failed, state };
}
