/**
 * The Money page month by month, and the frozen month closes
 * (gerz.dev's docs/redesign/MONEY-STANDARD.md, the standard every project's
 * Money tab follows).
 *
 * A month is a list of SERVICES (src/data/money.ts MONEY_PROVIDERS, plus a
 * typed line that belongs to no known service, as "cost:<id>"), each with
 * what it came to, how that is known (the basis), and its status that month.
 *
 * CLOSES. When a month is over, its service lines are frozen in money_closes
 * (migration 065): one row per service per month. Later changes (a price
 * typed again, an edited estimate, a services list that moved on) never move
 * a closed month; the page reads closed months from those rows only. One
 * correction is allowed, and only one way: a line that was estimated gets a
 * NEW revision once the figure is known (a synced bill, Stripe's own fee).
 * A known line is never rewritten. A service typed in late for a closed month
 * gets its revision 1 the same way. A month nobody has closed yet (the job has
 * not run, or migration 065 has not) is worked out live and says so.
 *
 * Everything above loadCloses is pure, so scripts/check-money-book.mjs can
 * pin the rules exactly.
 */

import type { getDb } from './_db.js';
import { feesByMonth, linesOf, revenueByMonth, type AdsMonthRow, type MoneyInput } from './_money.js';
import {
  MONEY_PROVIDERS, costCounts, providerByKey, serviceShownIn, serviceStatusIn, shiftMonth,
  type MoneyBasis, type MoneyLine, type MoneyMonthTotal, type MoneyMonthView, type MoneyProvider,
  type MoneyRevenue, type MoneyServiceRow, type MoneyStatus,
} from '../src/data/money.js';

type Sql = ReturnType<typeof getDb>;

const round2 = (n: number) => Math.round(n * 100) / 100;
const EMPTY_REVENUE = (): MoneyRevenue => ({ payments: 0, refunds: 0, tips: 0, salesTax: 0, made: 0 });

/** One frozen line of a finished month (money_closes). A correction is a new revision, never an UPDATE. */
export interface CloseRow {
  month: string;
  serviceId: string;
  revision: number;
  serviceName: string;
  usd: number;
  knownUsd: number;
  basis: MoneyBasis;
  estimated: boolean;
  status: MoneyStatus;
  source: string;
  closedAt: string;
}
export type CloseLine = Omit<CloseRow, 'revision' | 'closedAt'>;

export interface MonthContext {
  input: MoneyInput;
  /** Eastern day, "YYYY-MM-DD". */
  today: string;
  /** What happened, for each ended typed cost (from its 'ended' change). */
  endNotes: Map<number, string>;
  /** The services list; the real one unless a test passes its own. */
  services?: MoneyProvider[];
}

/** The first month on file: the first payment, price or ad day. This month when there is nothing. */
export function firstMonthOf(input: MoneyInput, today: string): string {
  const months = [
    today.slice(0, 7),
    ...input.payments.map((p) => p.day.slice(0, 7)),
    ...input.costs.map((c) => c.starts.slice(0, 7)),
    ...input.ads.map((a) => a.m),
  ].filter((m) => /^\d{4}-\d{2}$/.test(m));
  return months.sort()[0];
}

/** Every month from the first through this one, oldest first. */
export function monthsFrom(first: string, current: string): string[] {
  const out: string[] = [];
  for (let m = first; m <= current; m = shiftMonth(m, 1)) out.push(m);
  return out;
}

const daysIn = (m: string) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).getUTCDate();

/** Which service a line belongs to. */
export function serviceIdOf(l: MoneyLine, services: MoneyProvider[] = MONEY_PROVIDERS): string {
  if (l.kind === 'ads') return 'google-ads';
  if (l.kind === 'fees') return 'stripe';
  return l.provider && services.some((p) => p.key === l.provider) ? l.provider : `cost:${l.costId}`;
}

/** How one line is known. */
function basisOfLine(l: MoneyLine): MoneyBasis {
  if (l.kind === 'ads') return 'bill';
  if (l.kind === 'fees') return !l.guessed ? 'counted' : l.reported ? 'bill+estimate' : 'estimate';
  if (l.flag === 'auto') return 'bill';
  return l.flag === 'estimated' ? 'estimate' : 'plan';
}

const knownOfLine = (l: MoneyLine) => (l.kind === 'fees' ? (l.known ?? 0) : l.flag === 'estimated' ? 0 : l.amount);

/** Several lines' bases as one: the same one, or a known part with an estimate on top. */
function combineBasis(bases: MoneyBasis[], usd: number, known: number): MoneyBasis {
  const set = new Set(bases);
  if (set.size === 1) return bases[0];
  if (known > 0 && usd > known + 0.004) return 'bill+estimate';
  if (known <= 0) return 'estimate';
  return set.has('bill') ? 'bill' : set.has('counted') ? 'counted' : 'plan';
}

const money = (n: number) => `$${n.toFixed(2)}`;
const PER: Record<string, string> = { month: 'a month', year: 'a year', once: 'once' };

/** Where a line's figure comes from, in a sentence. Frozen with a close, so English, like every note on this page. */
function sourceOfLine(l: MoneyLine, name: string): string {
  if (l.kind === 'ads') return `Spend as the Google Ads script reported it${l.clicks !== undefined ? `, ${l.clicks} click${l.clicks === 1 ? '' : 's'}` : ''}`;
  if (l.kind === 'fees') {
    const parts: string[] = [];
    if (l.reported) parts.push(`Stripe reported the fee on ${l.reported} payment${l.reported === 1 ? '' : 's'}`);
    if (l.guessed) parts.push(`2.9% + 30¢ estimated on ${l.guessed} payment${l.guessed === 1 ? '' : 's'} Stripe has not reported yet`);
    return parts.join('; ');
  }
  const share = l.full !== null ? `, our ${l.share}% of ${money(l.full)}` : '';
  if (l.flag === 'auto') return `From ${name}'s own billing, synced${l.note ? `: ${l.note}` : ''}`;
  const per = l.repeats ? ` ${PER[l.repeats]}` : '';
  const head = l.flag === 'estimated' ? `Estimate typed by hand: ${money(l.full ?? l.amount)}${per}` : `Price typed from the bill or price list: ${money(l.full ?? l.amount)}${per}`;
  return `${head}${share}${l.note ? `. ${l.note}` : ''}`;
}

/** Does this line swing with use (so this month's figure so far is not where it ends)? */
const swings = (l: MoneyLine, services: MoneyProvider[]) =>
  l.kind !== 'cost' || (l.flag === 'auto' && !!services.find((p) => p.key === l.provider)?.usage);

const ORDER_CANCELLED_LAST = (services: MoneyProvider[]) => (a: MoneyServiceRow, b: MoneyServiceRow) => {
  const c = Number(a.status === 'cancelled') - Number(b.status === 'cancelled');
  if (c) return c;
  const ia = services.findIndex((p) => p.key === a.id);
  const ib = services.findIndex((p) => p.key === b.id);
  return (ia < 0 ? services.length : ia) - (ib < 0 ? services.length : ib) || a.name.localeCompare(b.name);
};

/**
 * One month's services, worked out from what is on file now. `current`: this
 * month, which also lists the services still waiting for a price, and the
 * ones not started yet (Cloady before the move), so nothing used goes unseen.
 */
export function serviceRows(m: string, lines: MoneyLine[], ctx: MonthContext, firstMonth: string): MoneyServiceRow[] {
  const services = ctx.services ?? MONEY_PROVIDERS;
  const current = m === ctx.today.slice(0, 7);
  const elapsed = Number(ctx.today.slice(8, 10));
  const scale = current ? daysIn(m) / Math.max(1, elapsed) : 1;
  const byId = new Map<string, MoneyLine[]>();
  for (const l of lines) {
    const id = serviceIdOf(l, services);
    byId.set(id, [...(byId.get(id) ?? []), l]);
  }
  const nameOf = (key: string | undefined) => (key ? (services.find((p) => p.key === key)?.name ?? key) : null);

  const fromLines = (id: string, ls: MoneyLine[], base: Omit<MoneyServiceRow, 'usd' | 'knownUsd' | 'monthEndUsd' | 'basis' | 'estimated' | 'source' | 'lines'>): MoneyServiceRow => {
    const usd = round2(ls.reduce((t, l) => t + l.amount, 0));
    const known = round2(Math.min(usd, ls.reduce((t, l) => t + knownOfLine(l), 0)));
    const end = current ? round2(ls.reduce((t, l) => t + (swings(l, services) ? l.amount * scale : l.amount), 0)) : null;
    return {
      ...base,
      usd,
      knownUsd: known,
      monthEndUsd: end,
      basis: combineBasis(ls.map(basisOfLine), usd, known),
      estimated: usd > known + 0.004,
      source: ls.map((l) => sourceOfLine(l, base.name)).filter(Boolean).join('. '),
      lines: ls,
    };
  };

  const rows: MoneyServiceRow[] = [];
  for (const p of services) {
    const ls = byId.get(p.key) ?? [];
    const shown = serviceShownIn(p, m, firstMonth);
    const status = serviceStatusIn(p, m);
    const base = {
      id: p.key, name: p.name, what: p.what, group: p.group, status,
      howWhy: status === 'active' ? null : (p.howWhy ?? null),
      replacedBy: status === 'moving' ? nameOf(p.replacedBy) : null,
      link: p.link,
      linkName: p.linkName ?? p.name,
    };
    // A price on file that charges in another month (a yearly renewal).
    const running = current
      ? ctx.input.costs.filter((c) => c.provider === p.key && c.flag !== 'auto' && c.repeats === 'year' && c.starts.slice(0, 7) <= m && (!c.ends || c.ends.slice(0, 7) >= m))
      : [];
    if (shown && p.paidBy !== undefined) {
      // Paid and counted by gerz.dev: $0 here, whatever is on file for it.
      rows.push({ ...base, usd: 0, knownUsd: 0, monthEndUsd: current ? 0 : null, basis: 'paid-by', estimated: false, source: p.paidByNote ?? `Paid by ${p.paidBy}`, lines: [], paidBy: p.paidBy });
    } else if (p.paidBy !== undefined) continue;
    else if (ls.length) rows.push(fromLines(p.key, ls, base));
    else if (shown && (p.free !== undefined || p.includedIn !== undefined)) {
      const free = p.free !== undefined;
      rows.push({
        ...base, usd: 0, knownUsd: 0, monthEndUsd: current ? 0 : null, basis: free ? 'free' : 'included', estimated: false,
        source: free ? (p.free as string) : (p.includedNote ?? `Inside the ${nameOf(p.includedIn)} bill`), lines: [],
      });
    } else if (running.length) {
      const c = running[running.length - 1];
      const charged = new Date(`${c.starts}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });
      rows.push({
        ...base, usd: 0, knownUsd: 0, monthEndUsd: 0, basis: c.flag === 'estimated' ? 'estimate' : 'plan', estimated: false, lines: [],
        source: `Nothing charged this month: ${money(c.amount)} a year${c.share_percent < 100 ? `, our ${c.share_percent}%` : ''}, charged on ${charged} each year`,
      });
    } else if (current && shown && p.plan) {
      rows.push({ ...base, usd: null, knownUsd: 0, monthEndUsd: null, basis: null, estimated: false, source: '', lines: [] });
    } else if (current && p.startMonth === null) {
      const takesOver = services.filter((x) => x.replacedBy === p.key).map((x) => x.name);
      rows.push({
        ...base, usd: null, knownUsd: 0, monthEndUsd: null, basis: null, estimated: false, lines: [], notStarted: true,
        source: takesOver.length ? `Takes over from ${takesOver.join(', ')} when the move starts` : '',
      });
    }
  }
  // Typed lines that belong to no known service: each its own service. One
  // that was ended is cancelled in its last month, with what happened.
  for (const [id, ls] of byId) {
    if (!id.startsWith('cost:')) continue;
    const c = ctx.input.costs.find((x) => `cost:${x.id}` === id);
    const ended = !!c?.ends && c.repeats !== 'once' && c.ends.slice(0, 7) === m;
    rows.push(fromLines(id, ls, {
      id, name: ls[0].label, what: ls[0].vendor && ls[0].vendor !== ls[0].label ? ls[0].vendor : null, group: ls[0].group,
      status: ended ? 'cancelled' : 'active', howWhy: ended ? (ctx.endNotes.get(c!.id) ?? null) : null, replacedBy: null, link: null, linkName: null,
    }));
  }
  return rows.sort(ORDER_CANCELLED_LAST(services));
}

/** A month's lines as they would be frozen now: only what has a figure. */
export function closeLinesOf(m: string, rows: MoneyServiceRow[]): CloseLine[] {
  return rows
    .filter((r) => r.usd !== null && !r.notStarted && r.basis !== null)
    .map((r) => ({
      month: m,
      serviceId: r.id,
      serviceName: r.name,
      usd: r.usd as number,
      knownUsd: Math.min(r.knownUsd, r.usd as number),
      basis: r.basis as MoneyBasis,
      estimated: r.estimated,
      status: r.status,
      source: r.source.slice(0, 1000),
    }));
}

/** The newest revision of each line by month and service, and the first one (what the month closed at). */
export function latestCloses(rows: CloseRow[]): Map<string, Map<string, { latest: CloseRow; first: CloseRow }>> {
  const out = new Map<string, Map<string, { latest: CloseRow; first: CloseRow }>>();
  for (const r of rows) {
    const month = out.get(r.month) ?? new Map<string, { latest: CloseRow; first: CloseRow }>();
    out.set(r.month, month);
    const had = month.get(r.serviceId);
    if (!had) month.set(r.serviceId, { latest: r, first: r });
    else month.set(r.serviceId, { latest: r.revision > had.latest.revision ? r : had.latest, first: r.revision < had.first.revision ? r : had.first });
  }
  return out;
}

/**
 * What to write. `finished`: every month before this one, its lines as they
 * would be frozen now. A month's service with no close yet gets revision 1
 * (a whole month, or one typed in late); an estimated line now known gets the
 * next revision. Known lines are never rewritten. Pure; writing the result
 * twice writes nothing the second time.
 */
export function closesToWrite(finished: Map<string, CloseLine[]>, existing: CloseRow[]): Array<CloseLine & { revision: number }> {
  const closed = latestCloses(existing);
  const out: Array<CloseLine & { revision: number }> = [];
  for (const [m, lines] of finished) {
    const had = closed.get(m);
    for (const line of lines) {
      const prev = had?.get(line.serviceId)?.latest;
      if (!prev) out.push({ ...line, revision: 1 });
      else if (prev.estimated && !line.estimated && (Math.abs(prev.usd - line.usd) >= 0.005 || prev.basis !== line.basis)) {
        out.push({ ...line, revision: prev.revision + 1 });
      }
    }
  }
  return out;
}

/** A finished month as it was frozen, or null when nothing of it was closed. Links and what-it-does come from the list as it is now. */
export function closedServiceRows(m: string, rows: CloseRow[], ctx: MonthContext): { rows: MoneyServiceRow[]; closedAt: string } | null {
  const services = ctx.services ?? MONEY_PROVIDERS;
  const lines = latestCloses(rows.filter((r) => r.month === m)).get(m);
  if (!lines?.size) return null;
  const out = [...lines.values()].map(({ latest: r, first }): MoneyServiceRow => {
    const p = services.find((x) => x.key === r.serviceId);
    const costId = r.serviceId.startsWith('cost:') ? Number(r.serviceId.slice(5)) : null;
    const cost = costId !== null ? ctx.input.costs.find((c) => c.id === costId) : undefined;
    return {
      id: r.serviceId,
      name: r.serviceName,
      what: p?.what ?? null,
      group: p?.group ?? cost?.category ?? 'other',
      status: r.status,
      howWhy: r.status === 'active' ? null : (p?.howWhy ?? (costId !== null ? (ctx.endNotes.get(costId) ?? null) : null)),
      replacedBy: r.status === 'moving' && p?.replacedBy ? (providerByKey(p.replacedBy)?.name ?? p.replacedBy) : null,
      link: p?.link ?? null,
      linkName: p ? (p.linkName ?? p.name) : null,
      usd: r.usd,
      knownUsd: r.knownUsd,
      monthEndUsd: null,
      basis: r.basis,
      estimated: r.estimated,
      source: r.source,
      lines: [],
      ...(r.basis === 'paid-by' ? { paidBy: p?.paidBy ?? 'gerz.dev' } : {}),
      was: first.revision !== r.revision ? { usd: first.usd, basis: first.basis, closedAt: first.closedAt } : undefined,
    };
  });
  return { rows: out.sort(ORDER_CANCELLED_LAST(services)), closedAt: [...lines.values()].map((l) => l.first.closedAt).sort()[0] };
}

export interface MonthBook {
  firstMonth: string;
  months: string[];
  lines: Map<string, MoneyLine[]>;
  revenue: Map<string, MoneyRevenue>;
}

/** Every month's lines and money in, from what is on file now. */
export function monthBook(ctx: MonthContext): MonthBook {
  const current = ctx.today.slice(0, 7);
  const firstMonth = firstMonthOf(ctx.input, ctx.today);
  const months = monthsFrom(firstMonth, current);
  const fees = feesByMonth(ctx.input.payments);
  const ads = new Map<string, AdsMonthRow>(ctx.input.ads.map((r) => [r.m, r]));
  // A provider's synced rows in a month replace its typed rows there (api/_money.ts).
  const auto = new Set<string>();
  for (const c of ctx.input.costs) {
    if (c.flag !== 'auto' || !c.provider) continue;
    for (const m of months) if (costCounts(c, m)) auto.add(`${c.provider}|${m}`);
  }
  const lines = new Map(months.map((m) => [m, linesOf(m, ctx.input, auto, fees, ads)]));
  return { firstMonth, months, lines, revenue: revenueByMonth(ctx.input.payments) };
}

/** What every finished month would freeze as now. */
export function finishedLines(book: MonthBook, ctx: MonthContext): Map<string, CloseLine[]> {
  const current = ctx.today.slice(0, 7);
  const out = new Map<string, CloseLine[]>();
  for (const m of book.months) {
    if (m >= current) continue;
    const lines = closeLinesOf(m, serviceRows(m, book.lines.get(m) ?? [], ctx, book.firstMonth));
    if (lines.length) out.set(m, lines);
  }
  return out;
}

/** One month for the page: a closed month from its frozen rows, anything else worked out now. */
export function monthView(m: string, book: MonthBook, ctx: MonthContext, closes: CloseRow[]): MoneyMonthView {
  const current = m === ctx.today.slice(0, 7);
  const closed = current ? null : closedServiceRows(m, closes, ctx);
  const services = closed?.rows ?? serviceRows(m, book.lines.get(m) ?? [], ctx, book.firstMonth);
  const counted = services.filter((s) => s.usd !== null);
  const out = round2(counted.reduce((t, s) => t + (s.usd as number), 0));
  const known = round2(counted.reduce((t, s) => t + s.knownUsd, 0));
  const revenue = book.revenue.get(m) ?? EMPTY_REVENUE();
  return {
    month: m,
    current,
    closedAt: closed?.closedAt ?? null,
    services,
    out,
    known,
    monthEnd: current ? round2(counted.reduce((t, s) => t + (s.monthEndUsd ?? s.usd ?? 0), 0)) : null,
    revenue,
    profit: round2(revenue.made - out),
  };
}

/** Every month's totals, newest first: the picker and the chart. */
export function monthTotals(book: MonthBook, ctx: MonthContext, closes: CloseRow[]): MoneyMonthTotal[] {
  return book.months
    .map((m) => {
      const v = monthView(m, book, ctx, closes);
      return { month: m, out: v.out, known: v.known, made: v.revenue.made, current: v.current, closed: v.closedAt !== null };
    })
    .reverse();
}

// ── The database ────────────────────────────────────────────────────

/** Postgres: the table is not there (migration 065 not run yet). */
const isMissingTable = (err: unknown) => (err as { code?: string } | null)?.code === '42P01' || /money_closes.*does not exist/i.test(String((err as Error)?.message ?? err));

/** The closes on file. `ready` is false while the table is missing: the page then works every month out and says so. */
export async function loadCloses(sql: Sql): Promise<{ ready: boolean; rows: CloseRow[] }> {
  try {
    const rows = (await sql`
      select month, service_id, revision, service_name, usd::text as usd, known_usd::text as known_usd, basis, estimated, status, source, closed_at
      from money_closes order by month, service_id, revision
    `) as Record<string, unknown>[];
    return {
      ready: true,
      rows: rows.map((r) => ({
        month: String(r.month),
        serviceId: String(r.service_id),
        revision: Number(r.revision),
        serviceName: String(r.service_name),
        usd: parseFloat(String(r.usd)),
        knownUsd: parseFloat(String(r.known_usd)),
        basis: r.basis as MoneyBasis,
        estimated: r.estimated === true,
        status: r.status as MoneyStatus,
        source: String(r.source ?? ''),
        closedAt: new Date(r.closed_at as string).toISOString(),
      })),
    };
  } catch (err) {
    if (isMissingTable(err)) return { ready: false, rows: [] };
    throw err;
  }
}

/** What happened, for every ended typed cost: the reason typed with its End. */
export async function loadEndNotes(sql: Sql): Promise<Map<number, string>> {
  const rows = (await sql`
    select distinct on (cost_id) cost_id, detail->>'how_why' as how_why
    from business_cost_changes where action = 'ended' order by cost_id, at desc
  `) as Array<{ cost_id: string; how_why: string | null }>;
  return new Map(rows.filter((r) => r.how_why).map((r) => [Number(r.cost_id), r.how_why as string]));
}

/**
 * Close every finished month that needs it (the daily job, after the provider
 * sync, and Run now in Crons). Idempotent: ON CONFLICT DO NOTHING, and
 * closesToWrite only ever asks for new revisions.
 */
export async function closeMonths(sql: Sql, ctx: Omit<MonthContext, 'services'>): Promise<{ ready: boolean; written: number }> {
  const closes = await loadCloses(sql);
  if (!closes.ready) return { ready: false, written: 0 };
  const book = monthBook(ctx);
  const todo = closesToWrite(finishedLines(book, ctx), closes.rows);
  for (const r of todo) {
    await sql`
      insert into money_closes (month, service_id, revision, service_name, usd, known_usd, basis, estimated, status, source)
      values (${r.month}, ${r.serviceId}, ${r.revision}, ${r.serviceName}, ${r.usd}, ${r.knownUsd}, ${r.basis}, ${r.estimated}, ${r.status}, ${r.source})
      on conflict (month, service_id, revision) do nothing
    `;
  }
  return { ready: true, written: todo.length };
}
