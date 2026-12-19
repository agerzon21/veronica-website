/**
 * Admin: what the business made, spent and kept (the Money page, and the
 * strip at the top of Today).
 *
 * POST { password } → 200 MoneySummary (src/data/money.ts)
 *
 * Both admins: Vero sees the same numbers as Alex. Only the super admin gets
 * the cost rows for editing (`costs`) and the names of the env vars a
 * provider still needs. The sums and their rules are in api/_money.ts.
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getDb } from '../_db.js';
import { requireAdmin } from '../_admin-auth.js';
import { buildSummary, easternMonth, loadMoneyInput } from '../_money.js';
import { providerConfigured, readSyncState } from '../_money-sync.js';
import { MONEY_PROVIDERS, costCounts, shiftMonth, type MoneyProviderStatus, type MoneySummary } from '../../src/data/money.js';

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
    const [input, sync] = await Promise.all([loadMoneyInput(sql, month), readSyncState(sql)]);
    const base = buildSummary(input, today);

    // A provider is priced when a price of it runs now or ran in the last
    // three months, or when its own API says the plan is free.
    const recent = [shiftMonth(month, -2), shiftMonth(month, -1), month];
    const isPriced = (key: string) =>
      !!sync[key]?.free ||
      input.costs.some((c) => c.provider === key && (recent.some((m) => costCounts(c, m)) || (c.repeats === 'year' && (!c.ends || c.ends.slice(0, 7) >= month))));

    const providers: MoneyProviderStatus[] = MONEY_PROVIDERS.map((p) => {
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
        priced: p.plan ? isPriced(p.key) : true,
      };
    });

    const body: MoneySummary = {
      ...base,
      success: true,
      providers,
      missing: MONEY_PROVIDERS.filter((p) => p.plan && !isPriced(p.key)).map((p) => ({ key: p.key, name: p.name, group: p.group })),
      adsLastReport: input.adsLastReport,
      canEdit: isSuper,
      ...(isSuper ? { costs: input.costs } : {}),
    };
    return res.status(200).json(body);
  } catch (err) {
    console.error('[admin/money-summary]', err instanceof Error ? err.message : String(err));
    return res.status(500).json({ success: false, error: 'Could not load the money summary.' });
  }
}
