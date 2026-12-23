/**
 * What the business made and spent, month by month: the sums behind the Money
 * page and the strip on Today (api/admin/_money-summary.ts).
 *
 * MADE is payment_entries, by the same rules as the sales tax report
 * (api/admin/_sales-tax-report.ts): succeeded rows only; card-fee discounts
 * and courtesy credits are bookkeeping, not money (isNotMoneyReceived); free
 * bookings are left out; refunds are negative rows and reduce the month they
 * land in; a card payment is dated by its Eastern day, a typed one by its UTC
 * day. The sales tax inside a payment is shown on its own and NOT counted as
 * made: it belongs to Pennsylvania. Tips are their own line.
 *
 * SPENT is three things:
 *   - business_costs rows (typed, synced or estimated), counted like gerz.dev:
 *     monthly every month they run, yearly in their renewal month, once in
 *     their month, times share_percent. A provider's synced ('auto') rows in a
 *     month replace its typed rows for that month: the bill wins.
 *   - Google Ads, from ads_days (what the Ads Script reported).
 *   - Stripe's fees: fee_amount where Stripe reported it, else the standard
 *     2.9% + 30 cents of the payment, flagged estimated. A refund changes
 *     nothing: Stripe keeps its fee.
 *
 * buildSummary is pure (no database), so the sums can be tested exactly.
 */

import type { getDb } from './_db.js';
import { isNotMoneyReceived } from '../src/data/payment-handles.js';
import { saleAndTaxOf, salesTaxModeOf } from '../src/data/sales-tax.js';
import {
  CARD_FEE, MONEY_GROUPS, MONEY_PROVIDERS, costCounts, paidElsewhere, providerByKey, shareOf, shiftMonth,
  type MoneyCostRow, type MoneyFlag, type MoneyGroup, type MoneyGroupTotal, type MoneyLine,
  type MoneyPeriod, type MoneyRevenue, type MoneySummary,
} from '../src/data/money.js';

type Sql = ReturnType<typeof getDb>;

export interface PaymentRow {
  amount: string;
  kind: string | null;
  status: string | null;
  source: string | null;
  method: string | null;
  day: string;
  complimentary: boolean | null;
  sales_tax: string | null;
  fee_amount: string | null;
  processor_payment_id: string | null;
}

export interface AdsMonthRow {
  m: string;
  cost: string;
  clicks: number;
}

export interface MoneyInput {
  month: string;
  costs: MoneyCostRow[];
  ads: AdsMonthRow[];
  payments: PaymentRow[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const EMPTY_REVENUE = (): MoneyRevenue => ({ payments: 0, refunds: 0, tips: 0, salesTax: 0, made: 0 });

/** The standard card price of one payment, to the cent. */
export const estimatedCardFee = (amount: number) => round2((amount * CARD_FEE.percent) / 100 + CARD_FEE.cents / 100);

/** A card payment that Stripe charged a fee on (refund and dispute rows carry none). */
const isCardCharge = (p: PaymentRow) =>
  p.source === 'stripe' && (p.status ?? 'succeeded') === 'succeeded' && !!p.processor_payment_id?.startsWith('pi_') && parseFloat(p.amount) > 0;

export function revenueByMonth(payments: PaymentRow[]): Map<string, MoneyRevenue> {
  const out = new Map<string, MoneyRevenue>();
  for (const p of payments) {
    if ((p.status ?? 'succeeded') !== 'succeeded') continue;
    if (isNotMoneyReceived(p.method)) continue;
    if (p.complimentary === true) continue;
    const amount = parseFloat(p.amount);
    if (!Number.isFinite(amount) || amount === 0) continue;
    const m = p.day.slice(0, 7);
    const r = out.get(m) ?? EMPTY_REVENUE();
    if ((p.kind ?? 'payment') === 'tip') {
      r.tips = round2(r.tips + amount);
    } else {
      // What is kept is the payment minus the tax in it: for an 'added'
      // booking that is the sale, for an 'absorbed' one the 6% comes out of
      // the price, for an exempt one it is all of it.
      const { tax } = saleAndTaxOf(amount, salesTaxModeOf(p.sales_tax));
      const kept = round2(amount - tax);
      if (amount > 0) r.payments = round2(r.payments + kept);
      else r.refunds = round2(r.refunds + kept);
      r.salesTax = round2(r.salesTax + tax);
    }
    r.made = round2(r.payments + r.refunds + r.tips);
    out.set(m, r);
  }
  return out;
}

/** Stripe's fees per month: what it reported, and what was estimated. */
export function feesByMonth(payments: PaymentRow[]): Map<string, { told: number; reported: number; guessedAmount: number; guessed: number }> {
  const out = new Map<string, { told: number; reported: number; guessedAmount: number; guessed: number }>();
  for (const p of payments) {
    if (!isCardCharge(p)) continue;
    const m = p.day.slice(0, 7);
    const f = out.get(m) ?? { told: 0, reported: 0, guessedAmount: 0, guessed: 0 };
    const fee = p.fee_amount == null ? null : parseFloat(p.fee_amount);
    if (fee !== null && Number.isFinite(fee)) {
      f.told = round2(f.told + fee);
      f.reported += 1;
    } else {
      f.guessedAmount = round2(f.guessedAmount + estimatedCardFee(parseFloat(p.amount)));
      f.guessed += 1;
    }
    out.set(m, f);
  }
  return out;
}

/** Months in which a provider has synced rows: those replace its typed rows. */
function autoMonths(costs: MoneyCostRow[], months: string[]): Set<string> {
  const s = new Set<string>();
  for (const c of costs) {
    if (c.flag !== 'auto' || !c.provider) continue;
    for (const m of months) if (costCounts(c, m)) s.add(`${c.provider}|${m}`);
  }
  return s;
}

function costLine(c: MoneyCostRow): MoneyLine {
  const amount = shareOf(c.amount, c.share_percent);
  return {
    key: `cost:${c.id}`,
    label: c.label,
    vendor: c.vendor,
    group: c.category,
    flag: c.flag,
    amount,
    full: c.share_percent < 100 ? c.amount : null,
    share: c.share_percent,
    kind: 'cost',
    repeats: c.repeats,
    provider: c.provider,
    costId: c.id,
    note: c.flag === 'auto' ? c.sync_note : c.note,
  };
}

/** Every expense line of one month. */
export function linesOf(m: string, input: MoneyInput, auto: Set<string>, fees: ReturnType<typeof feesByMonth>, ads: Map<string, AdsMonthRow>): MoneyLine[] {
  const lines: MoneyLine[] = [];
  for (const c of input.costs) {
    if (!costCounts(c, m)) continue;
    // Paid and counted by gerz.dev (Vercel, ImprovMX): never in a total here.
    if (paidElsewhere(c.provider)) continue;
    if (c.flag !== 'auto' && c.provider && auto.has(`${c.provider}|${m}`)) continue;
    lines.push(costLine(c));
  }
  const a = ads.get(m);
  const adCost = a ? round2(parseFloat(a.cost)) : 0;
  if (a && adCost > 0) {
    lines.push({ key: 'ads', label: 'Google Ads', vendor: 'Google', group: 'ads', flag: 'auto', amount: adCost, full: null, share: 100, kind: 'ads', provider: 'google-ads', clicks: Number(a.clicks) || 0 });
  }
  const f = fees.get(m);
  if (f && f.reported + f.guessed > 0) {
    lines.push({
      key: 'fees', label: 'Stripe card fees', vendor: 'Stripe', group: 'fees', flag: f.guessed > 0 ? 'estimated' : 'auto',
      amount: round2(f.told + f.guessedAmount), full: null, share: 100, kind: 'fees', provider: 'stripe', reported: f.reported, guessed: f.guessed, known: f.told,
    });
  }
  return lines;
}

const FLAG_RANK: Record<MoneyFlag, number> = { auto: 0, typed: 1, estimated: 2 };

/** Lines of several months merged by key, grouped in the page's order. */
export function groupLines(lines: MoneyLine[]): MoneyGroupTotal[] {
  const merged = new Map<string, MoneyLine>();
  for (const l of lines) {
    const had = merged.get(l.key);
    if (!had) {
      merged.set(l.key, { ...l });
      continue;
    }
    had.amount = round2(had.amount + l.amount);
    if (l.full !== null) had.full = round2((had.full ?? 0) + l.full);
    if (FLAG_RANK[l.flag] > FLAG_RANK[had.flag]) had.flag = l.flag;
    if (l.clicks !== undefined) had.clicks = (had.clicks ?? 0) + l.clicks;
    if (l.reported !== undefined) had.reported = (had.reported ?? 0) + l.reported;
    if (l.guessed !== undefined) had.guessed = (had.guessed ?? 0) + l.guessed;
    if (l.known !== undefined) had.known = round2((had.known ?? 0) + l.known);
  }
  const out: MoneyGroupTotal[] = [];
  for (const g of MONEY_GROUPS) {
    const ls = [...merged.values()].filter((l) => l.group === g).sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label));
    if (ls.length) out.push({ group: g, total: round2(ls.reduce((t, l) => t + l.amount, 0)), lines: ls });
  }
  return out;
}

export function buildSummary(input: MoneyInput, today: string): Omit<MoneySummary, 'providers' | 'missing' | 'adsLastReport' | 'canEdit' | 'costs' | 'firstMonth' | 'months' | 'view' | 'closesReady' | 'history'> {
  const now = input.month;
  const series12: string[] = [];
  for (let i = 11; i >= 0; i--) series12.push(shiftMonth(now, -i));
  const yearMonths: string[] = [];
  for (let m = `${now.slice(0, 4)}-01`; m <= now; m = shiftMonth(m, 1)) yearMonths.push(m);
  const next = shiftMonth(now, 1);
  const all = [...new Set([...series12, ...yearMonths, next])];

  const revenue = revenueByMonth(input.payments);
  const fees = feesByMonth(input.payments);
  const ads = new Map(input.ads.map((r) => [r.m, r]));
  const auto = autoMonths(input.costs, all);
  const monthLines = new Map(all.map((m) => [m, linesOf(m, input, auto, fees, ads)]));

  const period = (key: MoneyPeriod['key'], months: string[]): MoneyPeriod => {
    const r = EMPTY_REVENUE();
    for (const m of months) {
      const x = revenue.get(m);
      if (!x) continue;
      r.payments = round2(r.payments + x.payments);
      r.refunds = round2(r.refunds + x.refunds);
      r.tips = round2(r.tips + x.tips);
      r.salesTax = round2(r.salesTax + x.salesTax);
    }
    r.made = round2(r.payments + r.refunds + r.tips);
    const lines = months.flatMap((m) => monthLines.get(m) ?? []);
    const groups = groupLines(lines);
    const spent = round2(groups.reduce((t, g) => t + g.total, 0));
    return { key, from: months[0], to: months[months.length - 1], revenue: r, spent, profit: round2(r.made - spent), estimated: lines.some((l) => l.flag === 'estimated'), groups };
  };

  const series = series12.map((m) => ({
    month: m,
    made: revenue.get(m)?.made ?? 0,
    spent: round2((monthLines.get(m) ?? []).reduce((t, l) => t + l.amount, 0)),
  }));

  // Next month, like gerz.dev: the prices that run then, and for what swings
  // with use, the average of the last three whole months, flagged estimated.
  const whole = series12.filter((m) => m < now).slice(-3);
  const usageProviders = new Set(MONEY_PROVIDERS.filter((p) => p.usage).map((p) => p.key));
  /** Lines that swing with use: Ads, card fees, and synced monthly bills of usage providers (Vercel, OpenAI). */
  const usageKey = (l: MoneyLine): string | null =>
    l.kind !== 'cost' ? l.key : l.flag === 'auto' && l.provider && usageProviders.has(l.provider) ? `usage:${l.provider}` : null;
  const usageLines = new Map<string, MoneyLine>();
  for (const m of whole) for (const l of monthLines.get(m) ?? []) { const k = usageKey(l); if (k && !usageLines.has(k)) usageLines.set(k, l); }
  const syncedUsage = new Set([...usageLines.values()].filter((l) => l.kind === 'cost').map((l) => l.provider as string));
  // Prices that run next month. A provider whose bills are synced is forecast
  // from them, so its typed price is not counted on top.
  const aheadFiltered: MoneyLine[] = (monthLines.get(next) ?? []).filter(
    (l) => l.kind === 'cost' && usageKey(l) === null && !(l.flag !== 'auto' && l.provider && syncedUsage.has(l.provider)),
  );
  const sumOf = (m: string, k: string) => (monthLines.get(m) ?? []).filter((x) => usageKey(x) === k).reduce((t, x) => t + x.amount, 0);
  for (const [k, l] of usageLines) {
    // Ads and card fees: a month with none really cost nothing, so it counts
    // as 0. A synced bill: a month before the sync began is unknown, not
    // free, so only the months with a bill are averaged.
    const billed = l.kind === 'cost' ? whole.filter((m) => sumOf(m, k) > 0) : whole;
    const amount = billed.length ? round2(billed.reduce((t, m) => t + sumOf(m, k), 0) / billed.length) : 0;
    if (amount <= 0) continue;
    const p = providerByKey(l.provider);
    aheadFiltered.push({ ...l, key: k, label: l.kind === 'cost' && p ? p.name : l.label, amount, full: null, flag: 'estimated', costId: undefined, clicks: undefined, reported: undefined, guessed: undefined, known: undefined });
  }
  aheadFiltered.sort((a, b) => MONEY_GROUPS.indexOf(a.group) - MONEY_GROUPS.indexOf(b.group) || b.amount - a.amount);

  return {
    success: true,
    month: now,
    today,
    periods: {
      month: period('month', [now]),
      last: period('last', [shiftMonth(now, -1)]),
      year: period('year', yearMonths),
    },
    series,
    next: {
      month: next,
      spent: round2(aheadFiltered.reduce((t, l) => t + l.amount, 0)),
      estimated: aheadFiltered.some((l) => l.flag === 'estimated'),
      lines: aheadFiltered,
    },
  };
}

// ── Loading ─────────────────────────────────────────────────────────

export const easternMonth = (now = new Date()) => now.toLocaleDateString('en-CA', { timeZone: 'America/New_York' }).slice(0, 7);

const toCost = (r: Record<string, unknown>): MoneyCostRow => ({
  id: Number(r.id),
  label: String(r.label),
  vendor: (r.vendor as string | null) ?? null,
  category: r.category as MoneyGroup,
  amount: parseFloat(String(r.amount)),
  repeats: r.repeats as MoneyCostRow['repeats'],
  starts: String(r.starts),
  ends: (r.ends as string | null) ?? null,
  share_percent: Number(r.share_percent),
  flag: r.flag as MoneyFlag,
  provider: (r.provider as string | null) ?? null,
  synced_at: r.synced_at ? new Date(r.synced_at as string).toISOString() : null,
  sync_note: (r.sync_note as string | null) ?? null,
  note: (r.note as string | null) ?? null,
});

export async function loadCosts(sql: Sql): Promise<MoneyCostRow[]> {
  const rows = (await sql`
    select id, label, vendor, category, amount::text as amount, repeats, starts::text as starts, ends::text as ends,
           share_percent, flag, provider, synced_at, sync_note, note
    from business_costs order by starts, id
  `) as Record<string, unknown>[];
  return rows.map(toCost);
}

/**
 * Everything buildSummary needs. By default every month on file: the month
 * picker reaches back to the first one, and a business this size has a few
 * hundred payments, not millions.
 */
export async function loadMoneyInput(sql: Sql, month: string, since = '2000-01-01'): Promise<MoneyInput & { adsLastReport: string | null }> {
  const [costs, ads, last, payments] = await Promise.all([
    loadCosts(sql),
    sql`
      select to_char(day, 'YYYY-MM') as m, sum(cost)::text as cost, sum(clicks)::int as clicks
      from ads_days where day >= ${since}::date group by 1
    ` as unknown as Promise<AdsMonthRow[]>,
    sql`
      select coalesce((select value::timestamptz from system_state where key = 'ads_last_report'), (select max(received_at) from ads_days)) as at
    ` as unknown as Promise<Array<{ at: string | null }>>,
    sql`
      select pe.amount::text as amount, pe.kind, pe.status, pe.source, pe.method,
             (case when coalesce(pe.source, 'manual') = 'stripe'
                   then (pe.paid_at at time zone 'America/New_York')::date
                   else (pe.paid_at at time zone 'UTC')::date end)::text as day,
             cp.complimentary, cp.sales_tax, pe.fee_amount::text as fee_amount, pe.processor_payment_id
      from payment_entries pe
      join client_portals cp on cp.id = pe.client_portal_id
      where pe.paid_at >= (${since}::date - interval '1 day')
    ` as unknown as Promise<PaymentRow[]>,
  ]);
  return {
    month,
    costs,
    ads,
    payments,
    adsLastReport: last[0]?.at ? new Date(last[0].at).toISOString() : null,
  };
}
