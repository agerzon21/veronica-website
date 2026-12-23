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

/**
 * Where a service stands (docs: gerz.dev's MONEY-STANDARD.md, section 1.2).
 *   active     used and paid for, staying.
 *   moving     still used and paid, on its way out; `replacedBy` says to what.
 *   cancelled  stopped; `endMonth` is its last month. It shows, greyed, in that
 *              month and in none after. A service is never deleted: past months
 *              need it.
 */
export const MONEY_STATUSES = ['active', 'moving', 'cancelled'] as const;
export type MoneyStatus = (typeof MONEY_STATUSES)[number];

/** How a month's figure is known, from surest to least sure. */
export const MONEY_BASES = ['bill', 'bill+estimate', 'plan', 'counted', 'estimate', 'included', 'free', 'paid-by'] as const;
export type MoneyBasis = (typeof MONEY_BASES)[number];

export interface MoneyProvider {
  /** Stable: closed months refer to it. Never renamed. */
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
  /** What it does for the business, in one line (English, like every note here). */
  what: string;
  status: MoneyStatus;
  /** The month it became 'moving'; before it, the service was simply active. */
  movingFrom?: string;
  /** Only when cancelled: its last month, "YYYY-MM". */
  endMonth?: string;
  /** What takes over: another provider's key. */
  replacedBy?: string;
  /** Required when moving or cancelled: what happened and how, in a sentence. */
  howWhy?: string;
  /** The first month it can cost anything, "YYYY-MM". Unset: from the first month on file. null: not started, nothing runs there yet. */
  startMonth?: string | null;
  /** Its own billing or usage page, for the "Open" button. https only. */
  link: string;
  /** The name on that button when it differs from `name` ("Open Namecheap"). */
  linkName?: string;
  /** A free plan: $0, and how we know. */
  free?: string;
  /** Paid for inside another service's bill (that provider's key): $0 on its own line. */
  includedIn?: string;
  /** How we know it costs nothing extra there. */
  includedNote?: string;
  /**
   * Paid and counted by another business, never here: the line shows $0 with
   * "Paid by gerz.dev" and nothing typed or synced for it counts in a total.
   * Only 'gerz.dev' (Alex, Dec 22, 2026: the Vercel Pro team and ImprovMX).
   */
  paidBy?: 'gerz.dev';
  /** Required with paidBy: what it covers and who decided, in a sentence. */
  paidByNote?: string;
}

/**
 * Every service the business pays for, or uses inside someone else's plan, in
 * the order the page lists them. Statuses change HERE, in a reviewed commit,
 * with a line in MONEY_CHANGES. Checked by scripts/check-money-book.mjs.
 */
export const MONEY_PROVIDERS: MoneyProvider[] = [
  { key: 'google-ads', name: 'Google Ads', group: 'ads', source: 'script', env: ['ADS_TOKEN'], plan: false, usage: true,
    what: 'Search ads that bring enquiries', status: 'active', link: 'https://ads.google.com/aw/billing/summary' },
  { key: 'vercel', name: 'Vercel', group: 'hosting', source: 'api', env: ['VERCEL_BILLING_TOKEN', 'VERCEL_TEAM_ID'], plan: true, usage: true,
    what: 'Hosting: the website, its functions and the daily jobs (Pro team plan)', status: 'moving', movingFrom: '2026-12', replacedBy: 'cloady',
    howWhy: 'Still serves vero.photography. Since Dec 22 a locked copy of the site runs on Cloady beside it; the switch waits on the keys, a yes to the data copy and the DNS change at Namecheap. Vercel then stays 30 days as the way back, and this line ends with that month.',
    paidBy: 'gerz.dev',
    paidByNote: "Paid by gerz.dev: the Pro team's $20 a month covers every site in it, this one included, and gerz.dev counts it once on its own Money page (Alex, Dec 22, 2026). Not counted here.",
    link: 'https://vercel.com/dashboard' },
  // Neon's API reports usage, not dollars: the plan price stays typed.
  { key: 'neon', name: 'Neon', group: 'hosting', source: 'typed', env: [], plan: true, usage: false,
    what: 'The database: bookings, contracts, payments, messages', status: 'moving', movingFrom: '2026-12', replacedBy: 'cloady',
    howWhy: 'The database moves to Postgres on Cloady with the website (a short write freeze, a copy and a check). The empty Postgres on Cloady is ready since Dec 22. Neon then stays read-only for 30 days as the way back, and is cancelled after that.',
    link: 'https://console.neon.tech/app/billing' },
  { key: 'vercel-blob', name: 'Vercel Blob', group: 'hosting', source: 'typed', env: [], plan: false, usage: false,
    what: 'The store for signed contracts', status: 'moving', movingFrom: '2026-12', replacedBy: 'cloady', startMonth: '2026-06',
    howWhy: 'The signed contracts move to a Cloady volume with the website, each one checked against its fingerprint after the copy. Blob stays 30 days as the way back.',
    includedIn: 'vercel', includedNote: 'Part of the Vercel bill (its usage), not billed on its own. In use since June 2026, when signed contracts moved here from Google Drive.',
    link: 'https://vercel.com/dashboard/stores' },
  // Cloady takes over Vercel, Neon and Blob. The two apps run there since
  // Dec 22 in gerz.dev's internal workspace, which Cloady bills at $0. If it
  // ever bills, end `free` and type the price.
  { key: 'cloady', name: 'Cloady', group: 'hosting', source: 'typed', env: [], plan: true, usage: false,
    what: 'Hosting, database and contract storage after the move from Vercel, Neon and Vercel Blob (apps vero-photography and vero-preview)', status: 'active', startMonth: '2026-12',
    free: "Cloady's own billing for the gerz-dev workspace that holds both apps, read Dec 22, 2026: internal, free, no card, $0.00 this month and next. List price if that changed: about $15 a month (Medium).",
    link: 'https://cloady.com' },
  { key: 'resend', name: 'Resend', group: 'email', source: 'typed', env: [], plan: true, usage: false,
    what: 'Emails the site sends: confirmations, contracts, sign-in codes', status: 'active', link: 'https://resend.com/settings/billing' },
  { key: 'improvmx', name: 'ImprovMX', group: 'email', source: 'api', env: ['IMPROVMX_API_KEY'], plan: true, usage: false,
    what: 'Mail to the vero.photography addresses, forwarded on', status: 'active',
    paidBy: 'gerz.dev',
    paidByNote: 'Paid by gerz.dev: one $9 a month plan forwards mail for all of its domains, this one included, and gerz.dev counts it once on its own Money page (Alex, Dec 22, 2026). Not counted here.',
    link: 'https://app.improvmx.com/' },
  { key: 'google-workspace', name: 'Google Workspace', group: 'email', source: 'typed', env: [], plan: true, usage: false,
    what: 'Mailbox and Google Drive for the galleries', status: 'active', link: 'https://admin.google.com/ac/billing/subscriptions' },
  // Namecheap's API only answers whitelisted IPs, which Vercel does not have.
  { key: 'domain', name: 'vero.photography (Namecheap)', group: 'domains', source: 'typed', env: [], plan: true, usage: false,
    what: 'The domain name', status: 'active', link: 'https://ap.www.namecheap.com/domains/list/', linkName: 'Namecheap' },
  { key: 'openai', name: 'OpenAI (assistant)', group: 'ai', source: 'api', env: ['OPENAI_ADMIN_KEY'], plan: false, usage: true,
    what: 'The assistant: replies, summaries, translations', status: 'active', link: 'https://platform.openai.com/usage' },
  { key: 'elevenlabs', name: 'ElevenLabs', group: 'ai', source: 'api', env: ['ELEVENLABS_BILLING_KEY'], plan: true, usage: false, share: 50,
    what: 'Voices for films, shared with gerz.dev', status: 'active', link: 'https://elevenlabs.io/app/subscription' },
  { key: 'uptimerobot', name: 'UptimeRobot', group: 'software', source: 'typed', env: [], plan: true, usage: false,
    what: 'Checks the site is up, around the clock', status: 'active', link: 'https://dashboard.uptimerobot.com/' },
  { key: 'bitwarden', name: 'Bitwarden', group: 'software', source: 'typed', env: [], plan: true, usage: false,
    what: 'Passwords and keys', status: 'active', link: 'https://vault.bitwarden.com/' },
  { key: 'stripe', name: 'Stripe card fees', group: 'fees', source: 'records', env: [], plan: false, usage: true,
    what: 'What Stripe keeps from each card payment', status: 'active', link: 'https://dashboard.stripe.com/payments', linkName: 'Stripe' },
];

/**
 * What we pay now, and what we used to pay: every status change of a service
 * above, by day. Price changes are logged by the page itself
 * (business_cost_changes). Newest last; the page shows them newest first.
 */
export interface MoneyChange {
  day: string;
  service: string;
  what: string;
}

export const MONEY_CHANGES: MoneyChange[] = [
  { day: '2026-12-21', service: 'vercel', what: 'Marked moving to Cloady. Nothing changes yet: the site runs here until the move.' },
  { day: '2026-12-21', service: 'neon', what: 'Marked moving to Cloady, with the website.' },
  { day: '2026-12-21', service: 'vercel-blob', what: 'Listed on its own (inside the Vercel bill) and marked moving to Cloady.' },
  { day: '2026-12-21', service: 'cloady', what: 'Listed. Nothing runs there yet; it starts counting the month the move starts.' },
  { day: '2026-12-22', service: 'cloady', what: 'The site and its database run on Cloady (apps vero-photography and vero-preview), locked until the switch: free, $0.' },
  { day: '2026-12-22', service: 'vercel', what: 'Still serves the site; a locked copy runs on Cloady beside it until the DNS switch.' },
  { day: '2026-12-22', service: 'vercel', what: 'Paid by gerz.dev: the Pro team plan is counted once, on gerz.dev\'s Money page, and no longer here.' },
  { day: '2026-12-22', service: 'improvmx', what: 'Paid by gerz.dev: the one plan for every domain is counted once, on gerz.dev\'s Money page, and no longer here.' },
];

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const DAY_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/**
 * Why the services list is not valid, or [] when it is. The rules of the
 * standard: every service states its status; a cancelled one has its last
 * month and says what happened; a moving one says how and names what takes
 * over; what takes over is on the list; links are https.
 */
export function checkServices(list: MoneyProvider[] = MONEY_PROVIDERS, changes: MoneyChange[] = MONEY_CHANGES): string[] {
  const bad: string[] = [];
  const keys = new Set<string>();
  for (const p of list) {
    if (keys.has(p.key)) bad.push(`${p.key}: listed twice`);
    keys.add(p.key);
  }
  for (const p of list) {
    if (!MONEY_STATUSES.includes(p.status)) bad.push(`${p.key}: no status`);
    if (!p.what?.trim()) bad.push(`${p.key}: says nothing about what it does`);
    if (!/^https:\/\/[^\s]+$/.test(p.link ?? '')) bad.push(`${p.key}: link is not https`);
    if (p.startMonth && !MONTH_RE.test(p.startMonth)) bad.push(`${p.key}: startMonth is not YYYY-MM`);
    if (p.status === 'cancelled') {
      if (!p.endMonth || !MONTH_RE.test(p.endMonth)) bad.push(`${p.key}: cancelled without endMonth`);
      if (!p.howWhy?.trim()) bad.push(`${p.key}: cancelled without howWhy`);
    } else if (p.endMonth) bad.push(`${p.key}: endMonth on a service that is not cancelled`);
    if (p.status === 'moving') {
      if (!p.howWhy?.trim()) bad.push(`${p.key}: moving without howWhy`);
      if (!p.replacedBy) bad.push(`${p.key}: moving without replacedBy`);
      if (p.movingFrom && !MONTH_RE.test(p.movingFrom)) bad.push(`${p.key}: movingFrom is not YYYY-MM`);
    }
    if (p.replacedBy !== undefined && (!keys.has(p.replacedBy) || p.replacedBy === p.key)) bad.push(`${p.key}: replacedBy names an unknown service (${p.replacedBy})`);
    if (p.includedIn !== undefined && !keys.has(p.includedIn)) bad.push(`${p.key}: includedIn names an unknown service (${p.includedIn})`);
    if (p.free !== undefined && !p.free.trim()) bad.push(`${p.key}: free without how we know`);
    if (p.paidBy !== undefined) {
      if (p.paidBy !== 'gerz.dev') bad.push(`${p.key}: paidBy names someone other than gerz.dev`);
      if (!p.paidByNote?.trim()) bad.push(`${p.key}: paidBy without paidByNote`);
      if (p.free !== undefined || p.includedIn !== undefined) bad.push(`${p.key}: paidBy with free or includedIn`);
    } else if (p.paidByNote !== undefined) bad.push(`${p.key}: paidByNote without paidBy`);
  }
  for (const c of changes) {
    if (!DAY_RE.test(c.day)) bad.push(`change ${c.day}: not a day`);
    if (!keys.has(c.service)) bad.push(`change ${c.day}: unknown service ${c.service}`);
    if (!c.what.trim()) bad.push(`change ${c.day} ${c.service}: says nothing`);
  }
  return bad;
}

/** Is a service in a month's list? From its start month; a cancelled one through its last month only; one not started, never. */
export function serviceShownIn(p: MoneyProvider, m: string, firstMonth: string): boolean {
  if (p.startMonth === null) return false;
  if ((p.startMonth ?? firstMonth) > m) return false;
  return p.status !== 'cancelled' || m <= (p.endMonth as string);
}

/** Its status in a month: cancelled only in its last month (it ran before); moving from the month it started moving. */
export function serviceStatusIn(p: MoneyProvider, m: string): MoneyStatus {
  if (p.status === 'cancelled') return m === p.endMonth ? 'cancelled' : 'active';
  if (p.status === 'moving') return !p.movingFrom || m >= p.movingFrom ? 'moving' : 'active';
  return 'active';
}

export const providerByKey = (key: string | null | undefined): MoneyProvider | undefined =>
  key ? MONEY_PROVIDERS.find((p) => p.key === key) : undefined;

/** Paid and counted by gerz.dev, never here: its typed or synced prices count in no total. */
export const paidElsewhere = (key: string | null | undefined): boolean => providerByKey(key)?.paidBy !== undefined;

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
  /** Fees: the part Stripe reported (the rest is the standard price, estimated). */
  known?: number;
  /** Where the figure comes from: what the sync said, or the note typed with the price. */
  note?: string | null;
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
  /** The first month on file (the first payment, price or ad day), "YYYY-MM". */
  firstMonth: string;
  /** Every month from the first, newest first: the picker and the chart. */
  months: MoneyMonthTotal[];
  /** The month asked for (?month=), by service. */
  view: MoneyMonthView;
  /** False while migration 065 has not run: no month can be closed yet. */
  closesReady: boolean;
  /** What we pay now, and what we used to pay. */
  history: MoneyHistory;
  /** Every key and secret the site uses, by name only (api/_money-keys.ts). Super only. */
  keys?: MoneyKeyRow[];
}

/** One month in the picker and the chart. */
export interface MoneyMonthTotal {
  month: string;
  /** What went out: the whole month once it is over, so far for this one. */
  out: number;
  /** The part of `out` from a bill, a plan price or our own records. */
  known: number;
  made: number;
  current: boolean;
  /** Frozen in money_closes. */
  closed: boolean;
}

/** One service in one month (MONEY-STANDARD.md 2.6). */
export interface MoneyServiceRow {
  /** A provider key, or "cost:<id>" for a typed line that belongs to no known service. */
  id: string;
  name: string;
  what: string | null;
  group: MoneyGroup;
  status: MoneyStatus;
  howWhy: string | null;
  /** The name of what takes over. */
  replacedBy: string | null;
  link: string | null;
  /** The name on the Open button. */
  linkName: string | null;
  /** What it came to (so far, this month). null: no price on file yet, not counted. */
  usd: number | null;
  knownUsd: number;
  /** This month only: where it is heading. */
  monthEndUsd: number | null;
  basis: MoneyBasis | null;
  estimated: boolean;
  /** Where the figure comes from, in a sentence (English). */
  source: string;
  /** The prices and bills under it (a month not closed yet). */
  lines: MoneyLine[];
  /** A closed line corrected later: what the month first closed at. */
  was?: { usd: number; basis: MoneyBasis; closedAt: string };
  /** Listed, but nothing runs there yet (Cloady before the move). */
  notStarted?: boolean;
  /** Paid and counted by another business (basis 'paid-by'): who. */
  paidBy?: string;
}

export interface MoneyMonthView {
  month: string;
  current: boolean;
  /** When it was frozen; null for this month, or a finished month not closed yet. */
  closedAt: string | null;
  services: MoneyServiceRow[];
  out: number;
  known: number;
  /** This month: where it is heading. */
  monthEnd: number | null;
  revenue: MoneyRevenue;
  profit: number;
}

export interface MoneyHistoryChange {
  day: string;
  service: string;
  what: string;
  before: number | null;
  after: number | null;
  per: MoneyRepeats | null;
}

export interface MoneyHistory {
  changes: MoneyHistoryChange[];
  /** Every price each service has had, newest first. */
  prices: { service: string; name: string; rows: Array<Pick<MoneyCostRow, 'id' | 'label' | 'amount' | 'repeats' | 'starts' | 'ends' | 'share_percent' | 'flag' | 'note'>> }[];
}

// ── Keys ────────────────────────────────────────────────────────────

/**
 * A key or secret the site uses, for the Keys card (the shared Money
 * standard, Keys). Only its name and where it is kept, never its value:
 * checkKeys refuses anything that looks like one. The list itself is
 * api/_money-keys.ts, on the server, so it never reaches the public bundle.
 */
export const KEY_STATUSES = ['active', 'retiring', 'deleted'] as const;
export type KeyStatus = (typeof KEY_STATUSES)[number];

export interface MoneyKey {
  id: string;
  /** Whose key it is: "OpenAI", "Stripe". */
  provider: string;
  /** The key's own name at the provider, or its field in the vault. Never the value. */
  name: string;
  /** What it does here, in one line (English). */
  what: string;
  /** The setting the code reads it from. */
  env?: string;
  /** Where its value is kept. */
  where: string;
  /** Its field in that note, when known. */
  field?: string;
  /** "YYYY-MM-DD"; null when there is no record. */
  made: string | null;
  status: KeyStatus;
  /** Retiring: after what it is deleted. */
  after?: string;
  /** Deleted: the day. */
  deletedOn?: string;
  /** The provider key (MONEY_PROVIDERS) whose month figure is this key's spend. */
  service?: string;
  /** missing: it costs money, but its spend can't be read without a usage key (or there is no bill line yet). */
  spendFrom?: 'book' | 'missing';
  /** A monthly limit set at the provider; null or unset when it has none of its own. */
  budgetUsd?: number | null;
  /** What the budget is (required when it costs money, even "none of its own"). */
  budgetNote?: string;
  /** "YYYY-MM": the months the live site used it. No liveFrom: not in use by the live site yet. */
  liveFrom?: string;
  liveUntil?: string;
}

export interface MoneyKeyMonth {
  month: string;
  current: boolean;
  /** The service's figure that month (so far, this month); null when no price is on file. */
  usd: number | null;
  basis: MoneyBasis | null;
  budgetUsd: number | null;
  /** Another key of the same service the live site also used that month: the figure is theirs together. */
  sharedWith?: string;
}

export interface MoneyKeyRow {
  key: MoneyKey;
  /** paid: a service with a figure; free: costs nothing; missing: costs money, spend not readable yet; waiting: not live yet. */
  spend: 'paid' | 'free' | 'missing' | 'waiting';
  budgetUsd: number | null;
  /** Newest first. */
  months: MoneyKeyMonth[];
  /** The settings the usage reading still needs (missing only). */
  needs: string[];
}

/** Strings that look like a secret's value: an OpenAI, Resend or Stripe key, a long hex or base64 run, a connection string. */
export const looksLikeValue = (s: string): boolean =>
  /\bsk-[A-Za-z0-9_-]{16,}|\bre_[A-Za-z0-9_]{16,}|\b[sr]k_(live|test)_[A-Za-z0-9]{8,}|\bwhsec_[A-Za-z0-9]{8,}|\b[A-Fa-f0-9]{32,}\b|[A-Za-z0-9+/_-]{40,}|\b[a-z]+:\/\/[^\s]*@/.test(s);

/** Why the keys list is not valid, or [] when it is. `services`: the provider keys a key may name. */
export function checkKeys(list: MoneyKey[], services: string[] = MONEY_PROVIDERS.map((p) => p.key)): string[] {
  const bad: string[] = [];
  if (new Set(list.map((k) => k.id)).size !== list.length) bad.push('a key id is listed twice');
  for (const k of list) {
    const at = `${k.id}:`;
    if (Object.values(k).some((v) => typeof v === 'string' && looksLikeValue(v))) bad.push(`${at} looks like a value; only its name and where it is kept go here`);
    if (!k.provider?.trim() || !k.name?.trim() || !k.what?.trim() || !k.where?.trim()) bad.push(`${at} provider, name, what and where are all needed`);
    if (k.env !== undefined && !/^[A-Z][A-Z0-9_]*$/.test(k.env)) bad.push(`${at} env is not a setting name`);
    if (k.made !== null && !DAY_RE.test(k.made)) bad.push(`${at} made is not YYYY-MM-DD`);
    if (!KEY_STATUSES.includes(k.status)) bad.push(`${at} no status`);
    if (k.service && !services.includes(k.service)) bad.push(`${at} unknown service ${k.service}`);
    const costs = !!k.service || k.spendFrom === 'missing';
    if (costs && !k.budgetNote?.trim()) bad.push(`${at} a key that costs money says its budget (budgetNote)`);
    if (!costs && (k.budgetUsd != null || k.budgetNote)) bad.push(`${at} a key that costs nothing has no budget`);
    if (k.status === 'retiring' && !k.after?.trim()) bad.push(`${at} retiring without after`);
    if ((k.status === 'deleted') !== !!k.deletedOn) bad.push(`${at} deletedOn goes with status deleted, and only with it`);
    if (k.deletedOn && !DAY_RE.test(k.deletedOn)) bad.push(`${at} deletedOn is not YYYY-MM-DD`);
    if (k.liveFrom && !MONTH_RE.test(k.liveFrom)) bad.push(`${at} liveFrom is not YYYY-MM`);
    if (k.liveUntil && (!k.liveFrom || !MONTH_RE.test(k.liveUntil) || k.liveUntil < k.liveFrom)) bad.push(`${at} liveUntil needs a liveFrom on or before it`);
  }
  return bad;
}

/** Was the key in use by the live site in that month? */
export const keyLiveIn = (k: MoneyKey, m: string): boolean => !!(k.liveFrom && k.liveFrom <= m && (!k.liveUntil || m <= k.liveUntil));

/** The share of the budget used; null without a budget or a figure. */
export const keyUsedShare = (usd: number | null, budgetUsd: number | null): number | null =>
  budgetUsd == null || usd == null ? null : budgetUsd > 0 ? usd / budgetUsd : usd > 0 ? Infinity : 0;
