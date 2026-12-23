/**
 * Admin: what the business made, spent and kept (the Money page, and the
 * strip at the top of Today).
 *
 * POST { password, month? } → 200 MoneySummary (src/data/money.ts)
 *
 * month: "YYYY-MM", the month to open by service (the picker, ?month= in the
 * address). Default this month. A finished month that was closed is read
 * from its frozen rows only (api/_money-months.ts).
 *
 * Both admins: Vero sees the same numbers as Alex. Only the super admin gets
 * the cost rows for editing (`costs`) and the names of the env vars a
 * provider still needs. The sums and their rules are in api/_money.ts.
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getDb } from '../_db.js';
import { requireAdmin } from '../_admin-auth.js';
import { buildSummary, easternMonth, loadMoneyInput } from '../_money.js';
import { loadCloses, loadEndNotes, monthBook, monthTotals, monthView, type MonthContext } from '../_money-months.js';
import { providerConfigured, readSyncState } from '../_money-sync.js';
import { MONEY_KEYS, keyRows } from '../_money-keys.js';
import {
  MONEY_CHANGES, MONEY_PROVIDERS, costCounts, providerByKey, shiftMonth,
  type MoneyCostRow, type MoneyHistory, type MoneyProviderStatus, type MoneyRepeats, type MoneySummary,
} from '../../src/data/money.js';

/** The changes log: the services list's own status changes, and every price typed, changed or ended on the page. */
async function loadHistory(sql: ReturnType<typeof getDb>, costs: MoneyCostRow[]): Promise<MoneyHistory> {
  const rows = (await sql`
    select cost_id, at, action, detail from business_cost_changes order by at desc limit 300
  `) as Array<{ cost_id: string; at: string; action: string; detail: Record<string, unknown> | null }>;
  const num = (v: unknown) => (v == null || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null);
  const changes: MoneyHistory['changes'] = MONEY_CHANGES.map((c) => ({
    day: c.day, service: providerByKey(c.service)?.name ?? c.service, what: c.what, before: null, after: null, per: null,
  }));
  for (const r of rows) {
    const d = r.detail ?? {};
    const from = (d.from ?? null) as Record<string, unknown> | null;
    const to = (d.to ?? null) as Record<string, unknown> | null;
    const cost = costs.find((c) => c.id === Number(r.cost_id));
    const label = String((to && typeof to === 'object' ? to.label : null) ?? (from && typeof from === 'object' ? from.label : null) ?? cost?.label ?? `#${r.cost_id}`);
    const service = providerByKey(String((to as Record<string, unknown> | null)?.provider ?? cost?.provider ?? ''))?.name ?? label;
    const day = new Date(r.at).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
    const per = ((to as Record<string, unknown> | null)?.repeats ?? (from as Record<string, unknown> | null)?.repeats ?? cost?.repeats ?? null) as MoneyRepeats | null;
    if (r.action === 'added') changes.push({ day, service, what: `Price added: ${label}`, before: null, after: num(to?.amount), per });
    else if (r.action === 'changed') changes.push({ day, service, what: `Price changed: ${label}`, before: num(from?.amount), after: num(to?.amount), per });
    else if (r.action === 'ended') {
      const why = typeof d.how_why === 'string' && d.how_why ? `. ${d.how_why}` : '';
      changes.push({ day, service, what: `Ended ${String(d.to ?? '')}: ${cost?.label ?? label}${why}`, before: cost ? cost.amount : null, after: null, per: cost?.repeats ?? null });
    } else if (r.action === 'deleted') changes.push({ day, service, what: `Deleted as a typing mistake: ${label}`, before: num(from?.amount), after: null, per });
  }
  changes.sort((a, b) => b.day.localeCompare(a.day));
  // Every price each service has had, newest first. Synced monthly bills are
  // months, not prices: they show in their months instead.
  const typed = costs.filter((c) => c.flag !== 'auto');
  const groups = new Map<string, MoneyHistory['prices'][number]>();
  for (const c of typed.sort((a, b) => b.starts.localeCompare(a.starts))) {
    const key = c.provider ?? `cost:${c.id}`;
    const g = groups.get(key) ?? { service: key, name: providerByKey(c.provider)?.name ?? c.label, rows: [] };
    g.rows.push({ id: c.id, label: c.label, amount: c.amount, repeats: c.repeats, starts: c.starts, ends: c.ends, share_percent: c.share_percent, flag: c.flag, note: c.note });
    groups.set(key, g);
  }
  return { changes: changes.slice(0, 200), prices: [...groups.values()] };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  const auth = await requireAdmin(req.body?.password);
  if (!auth.ok) return res.status(auth.status).json({ success: false, error: auth.error });
  const isSuper = auth.level === 'super';

  try {
    const sql = getDb();
    const now = new Date();
    const month = easternMonth(now);
    const today = now.toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
    const [input, sync, closes, endNotes] = await Promise.all([loadMoneyInput(sql, month), readSyncState(sql), loadCloses(sql), loadEndNotes(sql)]);
    const base = buildSummary(input, today);
    const ctx: MonthContext = { input, today, endNotes };
    const book = monthBook(ctx);
    const asked = typeof req.body?.month === 'string' ? req.body.month : '';
    const chosen = book.months.includes(asked) ? asked : month;
    const history = await loadHistory(sql, input.costs);

    // A provider is priced when a price of it runs now or ran in the last
    // three months, or when its own API says the plan is free.
    const recent = [shiftMonth(month, -2), shiftMonth(month, -1), month];
    const isPriced = (key: string) =>
      !!sync[key]?.free ||
      input.costs.some((c) => c.provider === key && (recent.some((m) => costCounts(c, m)) || (c.repeats === 'year' && (!c.ends || c.ends.slice(0, 7) >= month))));

    // Where prices come from: the services that have a price of their own.
    // Not one inside another bill (Blob), nor one not started (Cloady before the move),
    // nor one gerz.dev pays and counts (Vercel, ImprovMX).
    const priceable = MONEY_PROVIDERS.filter((p) => p.startMonth !== null && p.includedIn === undefined && p.paidBy === undefined && p.status !== 'cancelled');
    const providers: MoneyProviderStatus[] = priceable.map((p) => {
      const s = sync[p.key];
      const missingEnv = p.env.filter((k) => !process.env[k]?.trim());
      let state: MoneyProviderStatus['state'];
      let at: string | null = null;
      if (p.source === 'typed') state = 'typed';
      else if (p.source === 'records') state = 'connected';
      else if (p.source === 'script') {
        at = input.adsLastReport;
        state = missingEnv.length ? 'not_connected' : at ? 'connected' : 'waiting';
      } else {
        state = providerConfigured(p.key) ? 'connected' : 'not_connected';
        at = state === 'connected' ? (s?.at ?? null) : null;
      }
      return {
        key: p.key,
        name: p.name,
        group: p.group,
        source: p.source,
        state,
        needs: isSuper ? missingEnv : [],
        at,
        error: p.source === 'api' && state === 'connected' && s && !s.ok ? s.error : null,
        note: p.source === 'api' && state === 'connected' ? (s?.note ?? null) : null,
        priced: p.plan && p.free === undefined ? isPriced(p.key) : true,
      };
    });

    const body: MoneySummary = {
      ...base,
      success: true,
      providers,
      missing: priceable.filter((p) => p.plan && p.free === undefined && !isPriced(p.key)).map((p) => ({ key: p.key, name: p.name, group: p.group })),
      adsLastReport: input.adsLastReport,
      canEdit: isSuper,
      ...(isSuper ? { costs: input.costs } : {}),
      firstMonth: book.firstMonth,
      months: monthTotals(book, ctx, closes.rows),
      view: monthView(chosen, book, ctx, closes.rows),
      closesReady: closes.ready,
      history,
      // Names and places only, never a value; still, only the super admin sees them.
      ...(isSuper
        ? {
            keys: keyRows(
              MONEY_KEYS,
              book.months.map((m) => monthView(m, book, ctx, closes.rows)),
              providerConfigured,
              (key) => (providerByKey(key)?.env ?? []).filter((k) => !process.env[k]?.trim()),
            ),
          }
        : {}),
    };
    return res.status(200).json(body);
  } catch (err) {
    console.error('[admin/money-summary]', err instanceof Error ? err.message : String(err));
    return res.status(500).json({ success: false, error: 'Could not load the money summary.' });
  }
}
