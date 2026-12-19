/**
 * The Money page's vocabulary, shared by the API (api/_money.ts,
 * api/_money-sync.ts) and the admin (src/components/AdminMoney.tsx).
 *
 * The groups are the same eight, with the same names, as gerz.dev's Money
 * page, so the two businesses read alike. The providers are the services the
 * business is known to pay for; each says where its price comes from:
 *   api      the provider's own billing API, synced daily (api/_money-sync.ts),
 *            once its env vars exist. Until then, a typed price is the fallback.
 *   script   Google Ads: the Ads Script posts the daily spend to ads-report.
 *   records  our own records (Stripe's fees, from payment_entries).
 *   typed    no usable billing API: Alex types the price on the page.
 *
 * No relative imports here on purpose: api/ reaches this file, and an
 * extensionless import would take the whole admin API down.
 */

export const MONEY_GROUPS = ['ads', 'hosting', 'email', 'domains', 'ai', 'software', 'fees', 'other'] as const;
export type MoneyGroup = (typeof MONEY_GROUPS)[number];

export type MoneyFlag = 'auto' | 'typed' | 'estimated';
export type MoneyRepeats = 'once' | 'month' | 'year';

export type ProviderSource = 'api' | 'script' | 'records' | 'typed';

export interface MoneyProvider {
  key: string;
  name: string;
  group: MoneyGroup;
  source: ProviderSource;
  /** Env vars the sync needs. Empty for typed providers. Names only, never values. */
  env: string[];
  /** A fixed plan with a price to know. False for pure usage (Ads, fees, OpenAI). */
  plan: boolean;
  /** The bill swings with use: next month is the average of the last three. */
  usage: boolean;
  /** Our share of a bill shared with gerz.dev, as a percent. */
  share?: number;
}

export const MONEY_PROVIDERS: MoneyProvider[] = [
  { key: 'google-ads', name: 'Google Ads', group: 'ads', source: 'script', env: ['ADS_TOKEN'], plan: false, usage: true },
  { key: 'vercel', name: 'Vercel', group: 'hosting', source: 'api', env: ['VERCEL_BILLING_TOKEN', 'VERCEL_TEAM_ID'], plan: true, usage: true },
  // Neon's API reports usage, not dollars: the plan price stays typed.
  { key: 'neon', name: 'Neon', group: 'hosting', source: 'typed', env: [], plan: true, usage: false },
  { key: 'resend', name: 'Resend', group: 'email', source: 'typed', env: [], plan: true, usage: false },
  { key: 'improvmx', name: 'ImprovMX', group: 'email', source: 'api', env: ['IMPROVMX_API_KEY'], plan: true, usage: false },
  { key: 'google-workspace', name: 'Google Workspace', group: 'email', source: 'typed', env: [], plan: true, usage: false },
  // Namecheap's API only answers whitelisted IPs, which Vercel does not have.
  { key: 'domain', name: 'vero.photography (Namecheap)', group: 'domains', source: 'typed', env: [], plan: true, usage: false },
  { key: 'openai', name: 'OpenAI (assistant)', group: 'ai', source: 'api', env: ['OPENAI_ADMIN_KEY'], plan: false, usage: true },
  { key: 'elevenlabs', name: 'ElevenLabs', group: 'ai', source: 'api', env: ['ELEVENLABS_BILLING_KEY'], plan: true, usage: false, share: 50 },
  { key: 'uptimerobot', name: 'UptimeRobot', group: 'software', source: 'typed', env: [], plan: true, usage: false },
  { key: 'bitwarden', name: 'Bitwarden', group: 'software', source: 'typed', env: [], plan: true, usage: false },
  { key: 'stripe', name: 'Stripe card fees', group: 'fees', source: 'records', env: [], plan: false, usage: true },
];

export const providerByKey = (key: string | null | undefined): MoneyProvider | undefined =>
  key ? MONEY_PROVIDERS.find((p) => p.key === key) : undefined;

/** Stripe's standard US card price, used only where Stripe did not report what it kept. */
export const CARD_FEE = { percent: 2.9, cents: 30 };

/** "YYYY-MM" n months from m. */
export function shiftMonth(m: string, n: number): string {
  const d = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

/**
 * Does a cost count in month m ("YYYY-MM")? The same rule as gerz.dev's
 * counts(): monthly lines every month they run, yearly ones in the month they
 * renew, once in their own month.
 */
export function costCounts(c: { repeats: MoneyRepeats; starts: string; ends: string | null }, m: string): boolean {
  const s = c.starts.slice(0, 7);
  const e = c.ends ? c.ends.slice(0, 7) : null;
  if (s > m || (e !== null && e < m)) return false;
  if (c.repeats === 'month') return true;
  if (c.repeats === 'once') return s === m;
  return s.slice(5) === m.slice(5);
}

/** The next renewal day (YYYY-MM-DD) of a yearly cost, on or after today. */
export function nextRenewal(starts: string, today: string): string {
  const md = starts.slice(5, 10);
  const y = Number(today.slice(0, 4));
  const thisYear = `${y}-${md}`;
  return thisYear >= today ? thisYear : `${y + 1}-${md}`;
}

/** Our share of a price, to the cent. */
export const shareOf = (amount: number, percent: number): number => Math.round(amount * percent) / 100;

// ── What money-summary returns ──────────────────────────────────────

export interface MoneyLine {
  /** "cost:<id>", "ads", "fees". */
  key: string;
  label: string;
  vendor: string | null;
  group: MoneyGroup;
  flag: MoneyFlag;
  /** What we pay: our share. */
  amount: number;
  /** The full bill when it is shared, else null. */
  full: number | null;
  share: number;
  kind: 'cost' | 'ads' | 'fees';
  repeats?: MoneyRepeats;
  provider?: string | null;
  costId?: number;
  /** Ads: clicks in the period. Fees: payments Stripe reported a fee for, and payments it was estimated for. */
  clicks?: number;
  reported?: number;
  guessed?: number;
}

export interface MoneyGroupTotal {
  group: MoneyGroup;
  total: number;
  lines: MoneyLine[];
}

export interface MoneyRevenue {
  /** Payments for sessions, without the sales tax in them. */
  payments: number;
  /** Refunds, as a negative number. */
  refunds: number;
  tips: number;
  /** Sales tax collected for Pennsylvania: not ours, so not in `made`. */
  salesTax: number;
  made: number;
}

export interface MoneyPeriod {
  key: 'month' | 'last' | 'year';
  /** First and last month in it, "YYYY-MM". */
  from: string;
  to: string;
  revenue: MoneyRevenue;
  spent: number;
  profit: number;
  /** True when any line in it is estimated. */
  estimated: boolean;
  groups: MoneyGroupTotal[];
}

export interface MoneyProviderStatus {
  key: string;
  name: string;
  group: MoneyGroup;
  source: ProviderSource;
  state: 'connected' | 'not_connected' | 'typed' | 'waiting';
  /** Env vars still missing (super only; empty for Vero). */
  needs: string[];
  /** Last sync or report, ISO. */
  at: string | null;
  /** The last sync's error, short. */
  error: string | null;
  /** What the provider said (plan name, next charge), short. */
  note: string | null;
  /** A price is on file for it (typed or synced) or the plan is free. */
  priced: boolean;
}

export interface MoneyCostRow {
  id: number;
  label: string;
  vendor: string | null;
  category: MoneyGroup;
  amount: number;
  repeats: MoneyRepeats;
  starts: string;
  ends: string | null;
  share_percent: number;
  flag: MoneyFlag;
  provider: string | null;
  synced_at: string | null;
  sync_note: string | null;
  note: string | null;
}

export interface MoneySummary {
  success: true;
  /** This month, Eastern, "YYYY-MM". */
  month: string;
  today: string;
  periods: { month: MoneyPeriod; last: MoneyPeriod; year: MoneyPeriod };
  series: { month: string; made: number; spent: number }[];
  next: { month: string; spent: number; estimated: boolean; lines: MoneyLine[] };
  providers: MoneyProviderStatus[];
  /** Known services with a plan and no price yet. */
  missing: { key: string; name: string; group: MoneyGroup }[];
  adsLastReport: string | null;
  canEdit: boolean;
  /** The cost rows, for the edit form. Super only. */
  costs?: MoneyCostRow[];
}
