/**
 * The Money page's month rules: statuses, frozen closes, and the services list.
 *
 * WHAT IS PINNED HERE (gerz.dev's MONEY-STANDARD.md, section 6, the checks
 * every project's Money tab must have):
 *   - a cancelled service shows in its last month as cancelled, and is gone after;
 *   - a moving one keeps counting;
 *   - a $0 plan reads "free";
 *   - closing a month twice writes nothing;
 *   - a changed estimate (or a changed price) never moves a closed month;
 *   - a whole-month bill corrects an estimated close as revision 2;
 *   - a line typed in late for a closed month gets its revision 1;
 *   - the services list refuses a cancelled service without its last month or
 *     what happened, a moving one without how, and an unknown replacement;
 *   - the real list: every service states its status, Cloady is on it, every
 *     moving service names what replaces it;
 *   - a service gerz.dev pays (Vercel, ImprovMX) shows $0 "paid by gerz.dev"
 *     and counts in no total, whatever is typed or synced for it;
 *   - a missing money_closes table (migration 065 not run) breaks nothing;
 *   - no long dashes in the words this page shows.
 *
 * Runs the shipped modules (transpiled, no database), so a rename breaks this
 * loudly rather than leaving a green suite over code that moved.
 *
 * Run: node scripts/check-money-book.mjs
 */
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TMP = join(ROOT, 'node_modules', `.money-book-check-${process.pid}`);

let pass = 0, fail = 0;
const check = (n, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  ok ? pass++ : fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n.padEnd(66)}${ok ? '' : ` got ${JSON.stringify(got)} want ${JSON.stringify(want)}`}`);
};

const port = (rel) => {
  const out = join(TMP, rel.replace(/\.ts$/, '.js'));
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, ts.transpileModule(readFileSync(join(ROOT, rel), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText);
};

try {
  mkdirSync(TMP, { recursive: true });
  writeFileSync(join(TMP, 'package.json'), '{"type":"module"}');
  for (const f of ['src/data/money.ts', 'src/data/payment-handles.ts', 'src/data/sales-tax.ts', 'api/_money.ts', 'api/_money-months.ts', 'api/_money-keys.ts']) port(f);
  const M = await import(join(TMP, 'src/data/money.js'));
  const B = await import(join(TMP, 'api/_money-months.js'));
  const K = await import(join(TMP, 'api/_money-keys.js'));

  // ── A small business, by hand ──────────────────────────────────────
  const services = [
    { key: 'host', name: 'Host', group: 'hosting', source: 'typed', env: [], plan: true, usage: false, what: 'Hosting', status: 'active', link: 'https://host.example' },
    { key: 'old', name: 'Old host', group: 'hosting', source: 'typed', env: [], plan: true, usage: false, what: 'The old hosting', status: 'cancelled', endMonth: '2026-11', replacedBy: 'cloady', howWhy: 'Moved to Cloady on Nov 15; the plan ended that month.', link: 'https://old.example' },
    { key: 'mover', name: 'Mover', group: 'hosting', source: 'typed', env: [], plan: true, usage: false, what: 'A database', status: 'moving', movingFrom: '2026-11', replacedBy: 'cloady', howWhy: 'Moves with the site.', link: 'https://mover.example' },
    { key: 'cloady', name: 'Cloady', group: 'hosting', source: 'typed', env: [], plan: true, usage: false, what: 'Hosting after the move', status: 'active', startMonth: '2026-10', free: 'Free: Cloady billing read Dec 21, $0.00', link: 'https://cloady.com' },
    { key: 'later', name: 'Later', group: 'hosting', source: 'typed', env: [], plan: true, usage: false, what: 'Not yet', status: 'active', startMonth: null, link: 'https://later.example' },
    { key: 'unpriced', name: 'Unpriced', group: 'software', source: 'typed', env: [], plan: true, usage: false, what: 'Used, no price yet', status: 'active', link: 'https://u.example' },
    { key: 'domain', name: 'Domain', group: 'domains', source: 'typed', env: [], plan: true, usage: false, what: 'The domain', status: 'active', link: 'https://d.example', linkName: 'Registrar' },
    { key: 'google-ads', name: 'Google Ads', group: 'ads', source: 'script', env: [], plan: false, usage: true, what: 'Ads', status: 'active', link: 'https://ads.example' },
  ];
  const cost = (id, o) => ({ id, label: o.label ?? `Cost ${id}`, vendor: null, category: 'hosting', amount: 0, repeats: 'month', starts: '2026-09-01', ends: null, share_percent: 100, flag: 'typed', provider: null, synced_at: null, sync_note: null, note: null, ...o });
  const baseCosts = () => [
    cost(1, { provider: 'host', amount: 10 }),
    cost(2, { provider: 'old', amount: 5, ends: '2026-11-15' }),
    cost(3, { provider: 'mover', amount: 7, flag: 'estimated' }),
    cost(4, { label: 'Stock photos', amount: 4, ends: '2026-11-30', category: 'software' }),
    cost(5, { provider: 'domain', amount: 20, repeats: 'year', starts: '2026-10-14', category: 'domains' }),
  ];
  const today = '2026-12-21';
  const ctxOf = (costs, extra = {}) => ({
    input: { month: '2026-12', costs, ads: [{ m: '2026-12', cost: '21.00', clicks: 30 }], payments: [] },
    today, endNotes: new Map([[4, 'Stopped the subscription on Nov 30: the free library covers it.']]), services, ...extra,
  });
  const rowsIn = (ctx, m) => { const book = B.monthBook(ctx); return B.serviceRows(m, book.lines.get(m) ?? [], ctx, book.firstMonth); };
  const row = (rows, id) => rows.find((r) => r.id === id);
  const stamp = (rows) => rows.map((r) => ({ ...r, closedAt: '2026-12-01T09:00:00.000Z' }));

  console.log('\nSTATUSES, MONTH BY MONTH:');
  const ctx = ctxOf(baseCosts());
  check('first month is the first price on file', B.monthBook(ctx).firstMonth, '2026-09');
  check('a cancelled service: a normal row before its last month', row(rowsIn(ctx, '2026-10'), 'old')?.status, 'active');
  check('a cancelled service: "cancelled" in its last month', row(rowsIn(ctx, '2026-11'), 'old')?.status, 'cancelled');
  check('... with what happened', row(rowsIn(ctx, '2026-11'), 'old')?.howWhy, 'Moved to Cloady on Nov 15; the plan ended that month.');
  check('... and listed after the others', rowsIn(ctx, '2026-11').at(-1).status, 'cancelled');
  check('a cancelled service: gone the month after', row(rowsIn(ctx, '2026-12'), 'old'), undefined);
  check('a moving service keeps counting', row(rowsIn(ctx, '2026-12'), 'mover')?.usd, 7);
  check('... says "moving" and to what', [row(rowsIn(ctx, '2026-12'), 'mover')?.status, row(rowsIn(ctx, '2026-12'), 'mover')?.replacedBy], ['moving', 'Cloady']);
  check('... and was simply active before it started moving', row(rowsIn(ctx, '2026-10'), 'mover')?.status, 'active');
  check('a $0 plan reads "free", $0', [row(rowsIn(ctx, '2026-10'), 'cloady')?.basis, row(rowsIn(ctx, '2026-10'), 'cloady')?.usd], ['free', 0]);
  check('... and not before its start month', row(rowsIn(ctx, '2026-09'), 'cloady'), undefined);
  check('a typed line with no service, ended: cancelled in its last month', row(rowsIn(ctx, '2026-11'), 'cost:4')?.status, 'cancelled');
  check('... with the reason typed at End', row(rowsIn(ctx, '2026-11'), 'cost:4')?.howWhy, 'Stopped the subscription on Nov 30: the free library covers it.');
  check('... and gone after', row(rowsIn(ctx, '2026-12'), 'cost:4'), undefined);
  check('this month lists a used service with no price, uncounted', row(rowsIn(ctx, '2026-12'), 'unpriced')?.usd, null);
  check('a past month does not invent one', row(rowsIn(ctx, '2026-10'), 'unpriced'), undefined);
  check('this month lists a service not started yet', row(rowsIn(ctx, '2026-12'), 'later')?.notStarted, true);
  check('an estimate is known as an estimate', [row(rowsIn(ctx, '2026-10'), 'mover')?.basis, row(rowsIn(ctx, '2026-10'), 'mover')?.knownUsd], ['estimate', 0]);
  check('a typed plan price is known', [row(rowsIn(ctx, '2026-10'), 'host')?.basis, row(rowsIn(ctx, '2026-10'), 'host')?.knownUsd], ['plan', 10]);
  const dom = row(rowsIn(ctx, '2026-12'), 'domain');
  check('a yearly price on file, not charged this month: $0 plan, not "no price"', [dom?.usd, dom?.basis, /charged on October 14/.test(dom?.source ?? '')], [0, 'plan', true]);
  check('... and charged in full in its renewal month', row(rowsIn(ctx, '2026-10'), 'domain')?.usd, 20);
  check('the Open button carries its own name', dom?.linkName, 'Registrar');
  const ads = row(rowsIn(ctx, '2026-12'), 'google-ads');
  check('ads so far, and month end at the pace so far (21 of 31 days)', [ads?.usd, ads?.monthEndUsd], [21, 31]);

  console.log('\nCLOSING A MONTH:');
  const book = B.monthBook(ctx);
  const first = B.closesToWrite(B.finishedLines(book, ctx), []);
  check('closes every finished month, never this one', [...new Set(first.map((r) => r.month))], ['2026-09', '2026-10', '2026-11']);
  check('every line starts at revision 1', first.every((r) => r.revision === 1), true);
  check('a not-started or unpriced service is not frozen', first.some((r) => r.serviceId === 'later' || r.serviceId === 'unpriced'), false);
  const closed = stamp(first);
  check('closing twice writes nothing', B.closesToWrite(B.finishedLines(book, ctx), closed).length, 0);

  const edited = baseCosts().map((c) => (c.id === 3 ? { ...c, amount: 9 } : c.id === 1 ? { ...c, amount: 12 } : c));
  const ctx2 = ctxOf(edited);
  const book2 = B.monthBook(ctx2);
  check('a changed estimate writes nothing for a closed month', B.closesToWrite(B.finishedLines(book2, ctx2), closed).length, 0);
  const oct2 = B.monthView('2026-10', book2, ctx2, closed);
  check('... and the closed month still reads the frozen figure', row(oct2.services, 'mover')?.usd, 7);
  check('a changed plan price never moves a closed month', row(oct2.services, 'host')?.usd, 10);
  check('the closed month says when it closed', oct2.closedAt, '2026-12-01T09:00:00.000Z');
  check('a finished month not closed yet is worked out live', B.monthView('2026-10', book2, ctx2, []).closedAt, null);

  const billed = [...baseCosts(), cost(9, { provider: 'mover', amount: 8.5, repeats: 'once', starts: '2026-10-01', flag: 'auto', sync_note: 'October invoice' })];
  const ctx3 = ctxOf(billed);
  const book3 = B.monthBook(ctx3);
  const fix = B.closesToWrite(B.finishedLines(book3, ctx3), closed);
  check('a whole-month bill corrects an estimated close', fix.map((r) => [r.month, r.serviceId, r.revision, r.usd, r.basis, r.estimated]), [['2026-10', 'mover', 2, 8.5, 'bill', false]]);
  const after = [...closed, ...stamp(fix).map((r) => ({ ...r, closedAt: '2026-12-02T09:00:00.000Z' }))];
  const oct3 = B.monthView('2026-10', book3, ctx3, after);
  check('... the page shows the newest revision', row(oct3.services, 'mover')?.usd, 8.5);
  check('... and what it first closed at', row(oct3.services, 'mover')?.was?.usd, 7);
  check('... and the month still closed on its first day', oct3.closedAt, '2026-12-01T09:00:00.000Z');
  check('a known line is never rewritten, even by a bill', B.closesToWrite(B.finishedLines(book3, ctx3), after).length, 0);

  const late = [...baseCosts(), cost(10, { label: 'Forgotten invoice', amount: 3, repeats: 'once', starts: '2026-10-12', category: 'other' })];
  const ctx4 = ctxOf(late);
  const lateRows = B.closesToWrite(B.finishedLines(B.monthBook(ctx4), ctx4), closed);
  check('a line typed in late gets its revision 1', lateRows.map((r) => [r.month, r.serviceId, r.revision, r.usd]), [['2026-10', 'cost:10', 1, 3]]);

  const totals = B.monthTotals(book, ctx, closed);
  check('the picker runs newest first, from the first month', totals.map((t) => t.month), ['2026-12', '2026-11', '2026-10', '2026-09']);
  check('... this month is not closed, the others are', totals.map((t) => t.closed), [false, true, true, true]);

  console.log('\nPAID BY GERZ.DEV (Vercel, ImprovMX: Alex, Dec 22):');
  const shared = { key: 'team', name: 'Team host', group: 'hosting', source: 'api', env: [], plan: true, usage: true, what: 'Shared hosting', status: 'active', paidBy: 'gerz.dev', paidByNote: 'Paid by gerz.dev: one plan for every site.', link: 'https://team.example' };
  const pctx = ctxOf([...baseCosts(), cost(20, { provider: 'team', amount: 20 }), cost(21, { provider: 'team', amount: 23.4, repeats: 'once', starts: '2026-11-01', flag: 'auto', sync_note: 'November bill' })], { services: [...services, shared] });
  const pbook = B.monthBook(pctx);
  const pnov = row(B.serviceRows('2026-11', pbook.lines.get('2026-11') ?? [], pctx, pbook.firstMonth), 'team');
  check('a typed or synced price shows $0, "paid by gerz.dev"', [pnov?.usd, pnov?.knownUsd, pnov?.basis, pnov?.paidBy, pnov?.estimated], [0, 0, 'paid-by', 'gerz.dev', false]);
  check('... and says why', pnov?.source, 'Paid by gerz.dev: one plan for every site.');
  check('... and counts in no month total', [B.monthView('2026-11', pbook, pctx, []).out, B.monthView('2026-12', pbook, pctx, []).out], [B.monthView('2026-11', B.monthBook(ctx), ctx, []).out, B.monthView('2026-12', B.monthBook(ctx), ctx, []).out]);
  check('... nor where this month is heading', B.monthView('2026-12', pbook, pctx, []).monthEnd, B.monthView('2026-12', B.monthBook(ctx), ctx, []).monthEnd);
  const pclose = B.closesToWrite(B.finishedLines(pbook, pctx), []).filter((r) => r.serviceId === 'team');
  check('... a month closes it at $0, "paid-by"', pclose.map((r) => [r.month, r.usd, r.basis]), [['2026-09', 0, 'paid-by'], ['2026-10', 0, 'paid-by'], ['2026-11', 0, 'paid-by']]);
  const pclosedNov = row(B.monthView('2026-11', pbook, pctx, stamp(B.closesToWrite(B.finishedLines(pbook, pctx), []))).services, 'team');
  check('... and the closed month still says who pays', [pclosedNov?.usd, pclosedNov?.basis, pclosedNov?.paidBy], [0, 'paid-by', 'gerz.dev']);
  check('the list refuses paidBy without its note', M.checkServices([...services.filter((x) => x.key !== 'later'), { ...shared, paidByNote: undefined }], []).some((e) => /team: paidBy without paidByNote/.test(e)), true);
  check('... or anyone but gerz.dev', M.checkServices([...services.filter((x) => x.key !== 'later'), { ...shared, paidBy: 'someone' }], []).some((e) => /team: paidBy names someone other/.test(e)), true);
  check('real list: Vercel and ImprovMX are paid by gerz.dev', ['vercel', 'improvmx'].map((k) => [M.providerByKey(k)?.paidBy, /gerz\.dev/.test(M.providerByKey(k)?.paidByNote ?? '')]), [['gerz.dev', true], ['gerz.dev', true]]);
  check('real list: nothing else is', M.MONEY_PROVIDERS.filter((p) => p.paidBy).map((p) => p.key), ['vercel', 'improvmx']);
  const realIn = { month: '2026-12', costs: [cost(30, { provider: 'vercel', amount: 20, flag: 'auto', repeats: 'once', starts: '2026-12-01' }), cost(31, { provider: 'improvmx', amount: 9 }), cost(32, { provider: 'neon', amount: 5 })], ads: [], payments: [] };
  const P = await import(join(TMP, 'api/_money.js'));
  check('real lines: a Vercel bill and an ImprovMX price count nowhere', P.linesOf('2026-12', realIn, new Set(['vercel|2026-12']), new Map(), new Map()).map((l) => [l.provider, l.amount]), [['neon', 5]]);

  console.log('\nTHE SERVICES LIST REFUSES:');
  const ok = services.filter((s) => s.key !== 'later');
  check('the fixture itself passes', M.checkServices(ok, []), []);
  const one = (patch) => M.checkServices([...ok.filter((s) => s.key !== 'old'), { ...ok.find((s) => s.key === 'old'), ...patch }], []);
  check('cancelled without its last month', one({ endMonth: undefined }).some((e) => /cancelled without endMonth/.test(e)), true);
  check('cancelled without what happened', one({ howWhy: '' }).some((e) => /cancelled without howWhy/.test(e)), true);
  check('moving without how', M.checkServices(ok.map((s) => (s.key === 'mover' ? { ...s, howWhy: undefined } : s)), []).some((e) => /moving without howWhy/.test(e)), true);
  check('moving without what takes over', M.checkServices(ok.map((s) => (s.key === 'mover' ? { ...s, replacedBy: undefined } : s)), []).some((e) => /moving without replacedBy/.test(e)), true);
  check('an unknown replacement', one({ replacedBy: 'nowhere' }).some((e) => /unknown service \(nowhere\)/.test(e)), true);
  check('a service with no status', M.checkServices(ok.map((s) => (s.key === 'host' ? { ...s, status: undefined } : s)), []).some((e) => /host: no status/.test(e)), true);
  check('a link that is not https', M.checkServices(ok.map((s) => (s.key === 'host' ? { ...s, link: 'http://x' } : s)), []).some((e) => /not https/.test(e)), true);
  check('a change for an unknown service', M.checkServices(ok, [{ day: '2026-12-21', service: 'ghost', what: 'x' }]).some((e) => /unknown service ghost/.test(e)), true);

  console.log('\nTHE REAL LIST:');
  check('passes every rule', M.checkServices(), []);
  check('every service states its status', M.MONEY_PROVIDERS.every((p) => M.MONEY_STATUSES.includes(p.status)), true);
  check('Cloady is on it', !!M.providerByKey('cloady'), true);
  check('every moving service names what replaces it', M.MONEY_PROVIDERS.filter((p) => p.status === 'moving').every((p) => !!M.providerByKey(p.replacedBy)), true);
  check('Vercel, Neon and Blob are moving to Cloady', ['vercel', 'neon', 'vercel-blob'].map((k) => [M.providerByKey(k)?.status, M.providerByKey(k)?.replacedBy]), [['moving', 'cloady'], ['moving', 'cloady'], ['moving', 'cloady']]);
  check('Cloady runs from Dec 2026 and says how we know it is free', [M.providerByKey('cloady')?.startMonth, !!M.providerByKey('cloady')?.free?.trim()], ['2026-12', true]);

  console.log('\nBEFORE MIGRATION 065:');
  const missing = async () => { throw Object.assign(new Error('relation "money_closes" does not exist'), { code: '42P01' }); };
  check('a missing table reads as "not ready", not an error', await B.loadCloses(missing), { ready: false, rows: [] });
  check('closing then writes nothing', await B.closeMonths(missing, ctx), { ready: false, written: 0 });
  let threw = false;
  try { await B.loadCloses(async () => { throw Object.assign(new Error('timeout'), { code: '57014' }); }); } catch { threw = true; }
  check('any other database error still surfaces', threw, true);

  console.log('\nKEYS (names only, never a value):');
  const key = (o) => ({ provider: 'OpenAI', what: 'x', where: 'Bitwarden: Test Important Info', made: '2026-12-22', status: 'active', ...o });
  const kv = (month, current, rows) => ({ month, current, services: rows.map(([id, usd, basis]) => ({ id, usd, basis })) });
  const kviews = [kv('2026-11', false, [['openai', 3, 'bill']]), kv('2026-12', true, [['openai', 1.5, 'bill+estimate'], ['neon', null, null]])];
  const krows = K.keyRows([
    key({ id: 'free', name: 'cron' }),
    key({ id: 'old', name: 'old', service: 'openai', budgetNote: 'n', budgetUsd: 20, status: 'retiring', after: 'the move', liveFrom: '2026-11' }),
    key({ id: 'new', name: 'new', service: 'openai', budgetNote: 'n', liveFrom: '2026-12' }),
    key({ id: 'later', name: 'later', service: 'openai', budgetNote: 'n' }),
    key({ id: 'wa', name: 'wa', spendFrom: 'missing', budgetNote: 'n' }),
  ], kviews, () => true, () => []);
  check('costing keys first, active before retiring, free ones last', krows.map((r) => [r.key.id, r.spend]), [['new', 'paid'], ['later', 'waiting'], ['wa', 'missing'], ['old', 'paid'], ['free', 'free']]);
  check('spend is the service figure each live month, newest first', krows.find((r) => r.key.id === 'old').months.map((x) => [x.month, x.usd, x.current, x.budgetUsd, x.sharedWith ?? null]), [['2026-12', 1.5, true, 20, 'OpenAI · new'], ['2026-11', 3, false, 20, null]]);
  check('a key starts counting in its own first month', krows.find((r) => r.key.id === 'new').months.map((x) => x.month), ['2026-12']);
  const unread = K.keyRows([key({ id: 'n', name: 'n', service: 'openai', budgetNote: 'n', liveFrom: '2026-12' })], [kv('2026-12', true, [['openai', null, null]])], () => false, () => ['OPENAI_ADMIN_KEY']);
  check('an API service not connected and no figure: add the usage key', [unread[0].spend, unread[0].needs], ['missing', ['OPENAI_ADMIN_KEY']]);
  check('the share of a budget', [M.keyUsedShare(5, 20), M.keyUsedShare(5, null), M.keyUsedShare(null, 20), M.keyUsedShare(0, 0)], [0.25, null, null, 0]);
  const bad = (o) => M.checkKeys([key({ id: 'k', name: 'k', ...o })]).length > 0;
  check('refuses an OpenAI key value', bad({ name: 'sk-proj-' + 'a1B2'.repeat(8) }), true);
  check('refuses a Stripe key value', bad({ field: 'sk_live_' + 'Ab3'.repeat(6) }), true);
  check('refuses a connection string', bad({ where: 'postgres://u:p@h/db' }), true);
  check('refuses an unknown service', bad({ service: 'ghost', budgetNote: 'n' }), true);
  check('refuses a costing key without its budget note', bad({ service: 'openai' }), true);
  check('refuses a budget on a free key', bad({ budgetUsd: 5 }), true);
  check('refuses retiring without after, deleted without its day', [bad({ status: 'retiring' }), bad({ status: 'deleted' }), bad({ status: 'deleted', deletedOn: '2026-12-30' })], [true, true, false]);
  check('refuses a last live month without a first', bad({ liveUntil: '2026-12' }), true);
  check('the real list passes every rule', M.checkKeys(K.MONEY_KEYS), []);
  check('the real list holds no value', K.MONEY_KEYS.flatMap((k) => Object.values(k)).filter((v) => typeof v === 'string' && M.looksLikeValue(v)), []);
  check('every real key names the setting the code reads', K.MONEY_KEYS.every((k) => /^[A-Z][A-Z0-9_]*$/.test(k.env ?? '')), true);
  check('OpenAI, Resend and Neon are on it, Neon retiring with the move', ['openai', 'resend', 'neon'].map((id) => K.MONEY_KEYS.find((k) => k.id === id)?.status), ['active', 'active', 'retiring']);

  console.log('\nNO LONG DASHES IN WHAT THIS PAGE SAYS:');
  const DASHES = new Set([0x2010, 0x2011, 0x2012, 0x2013, 0x2014, 0x2015, 0x2212]);
  const dashed = (text) => [...text].filter((ch) => DASHES.has(ch.codePointAt(0))).length;
  const i18n = readFileSync(join(ROOT, 'src/i18n/admin.ts'), 'utf8');
  const start = i18n.indexOf('\n  money: {');
  const end = i18n.indexOf('\n  tax: {', start);
  check('the money words (en and ru)', start > 0 && end > start ? dashed(i18n.slice(start, end)) : -1, 0);
  for (const f of ['src/data/money.ts', 'api/_money-months.ts', 'api/_money-keys.ts', 'src/components/AdminMoney.tsx', 'db/migrations/065-money-closes.sql']) {
    check(f, dashed(readFileSync(join(ROOT, f), 'utf8')), 0);
  }

  console.log(`\n${pass} passed, ${fail} failed\n`);
  if (fail) process.exit(1);
} finally {
  rmSync(TMP, { recursive: true, force: true });
}
