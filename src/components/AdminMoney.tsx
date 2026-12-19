import { useCallback, useEffect, useRef, useState } from 'react';
import { Badge, Box, Flex, HStack, Input, Select, SimpleGrid, Spinner, Stack, Text, Textarea, VStack } from '@chakra-ui/react';
import AdminCard from './ui/AdminCard';
import AdminNotice from './ui/AdminNotice';
import AdminPageHeader from './ui/AdminPageHeader';
import CTAButton from './ui/CTAButton';
import PillButton from './ui/PillButton';
import ConfirmDialog from './ui/ConfirmDialog';
import MobileSheetModal, { MobileSheetFooter } from './ui/MobileSheetModal';
import { usd } from './AdminTaxCards';
import { TONES } from './adminTones';
import { useAdminLang, type AdminT } from '../i18n/admin';
import {
  MONEY_GROUPS, MONEY_PROVIDERS, nextRenewal, providerByKey,
  type MoneyCostRow, type MoneyFlag, type MoneyGroup, type MoneyLine, type MoneyPeriod, type MoneyProviderStatus,
  type MoneyRepeats, type MoneySummary,
} from '../data/money';

/**
 * The Money page: what came in, what went out and what is left, line by line
 * (api/admin/_money-summary.ts, the sums in api/_money.ts). Both admins see
 * it; only the super admin adds, changes or ends a typed price, and syncs.
 */

type PeriodKey = MoneyPeriod['key'];
const PERIODS: PeriodKey[] = ['month', 'last', 'year'];
const TABULAR = { fontVariantNumeric: 'tabular-nums' } as const;

/** Fetches the summary; shared by the page and the strip on Today. */
export function useMoneySummary(adminPassword: string) {
  const [data, setData] = useState<MoneySummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);
  const load = useCallback(async () => {
    const mine = ++latest.current;
    setLoading(true);
    setFailed(false);
    try {
      const res = await fetch('/api/admin/money-summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: adminPassword }),
      });
      const body = await res.json();
      if (mine !== latest.current) return;
      if (!body.success) throw new Error(body.error || 'failed');
      setData(body as MoneySummary);
    } catch {
      if (mine === latest.current) setFailed(true);
    } finally {
      if (mine === latest.current) setLoading(false);
    }
  }, [adminPassword]);
  useEffect(() => {
    void load();
  }, [load]);
  return { data, loading, failed, load };
}

const monthName = (m: string, locale: string, withYear = true) => {
  const s = new Date(`${m}-15T12:00:00Z`).toLocaleDateString(locale, { month: 'long', ...(withYear ? { year: 'numeric' } : {}), timeZone: 'UTC' });
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const shortDay = (d: string, locale: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString(locale, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const when = (iso: string, locale: string) =>
  new Date(iso).toLocaleString(locale, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export default function AdminMoney({ adminPassword }: { adminPassword: string }) {
  const { t, lang } = useAdminLang();
  const m = t.money;
  const locale = lang === 'ru' ? 'ru-RU' : 'en-US';
  const { data, loading, failed, load } = useMoneySummary(adminPassword);
  const [period, setPeriod] = useState<PeriodKey>('month');
  const [form, setForm] = useState<{ id: number | null; initial: CostDraft } | null>(null);
  const [confirm, setConfirm] = useState<{ op: 'end' | 'delete'; id: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'error' | 'warn'; text: string } | null>(null);
  const [syncing, setSyncing] = useState(false);

  const post = useCallback(
    async (action: string, body: Record<string, unknown>) => {
      const res = await fetch(`/api/admin/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: adminPassword, ...body }),
      });
      const out = await res.json().catch(() => ({ success: false }));
      if (!out.success) throw new Error(out.error || 'failed');
      return out;
    },
    [adminPassword],
  );

  const sync = async () => {
    setSyncing(true);
    setNotice(null);
    try {
      const out = (await post('money-sync-now', {})) as { failed: string[] };
      const names = out.failed.map((k) => providerByKey(k)?.name ?? k);
      if (names.length) setNotice({ tone: 'warn', text: m.syncSome(names.join(', ')) });
      await load();
    } catch {
      setNotice({ tone: 'error', text: m.syncFailed });
    } finally {
      setSyncing(false);
    }
  };

  const runConfirm = async () => {
    if (!confirm) return;
    setBusy(true);
    try {
      await post('money-costs', { op: confirm.op, id: confirm.id });
      setConfirm(null);
      await load();
    } catch {
      setNotice({ tone: 'error', text: m.saveFailed });
      setConfirm(null);
    } finally {
      setBusy(false);
    }
  };

  const p = data?.periods[period];
  const canEdit = !!data?.canEdit;

  return (
    <Box maxW="admin" mx="auto" data-testid="admin-money">
      <AdminPageHeader title={m.tabTitle} sub={m.subtitle} onRefresh={() => void load()} refreshLabel={m.refreshAria}>
        {canEdit && (
          <HStack spacing={2}>
            <CTAButton variant="ghost" size="sm" onClick={() => void sync()} isLoading={syncing}>
              {m.syncNow}
            </CTAButton>
            <CTAButton variant="solid" size="sm" onClick={() => setForm({ id: null, initial: emptyDraft(data?.today) })}>
              {m.addCost}
            </CTAButton>
          </HStack>
        )}
      </AdminPageHeader>

      <SimpleGrid columns={3} spacing={2} mb={{ base: 4, md: 5 }} maxW={{ base: '100%', md: '480px' }}>
        {PERIODS.map((k) => (
          <PillButton key={k} label={m.periods[k]} ariaLabel={m.periodAria(m.periods[k])} isActive={period === k} onClick={() => setPeriod(k)} />
        ))}
      </SimpleGrid>

      {failed && <AdminNotice>{m.loadFailed}</AdminNotice>}
      {notice && <AdminNotice tone={notice.tone}>{notice.text}</AdminNotice>}

      {!data || !p ? (
        loading && <Spinner color="brand.accent" />
      ) : (
        <Box opacity={loading ? 0.5 : 1} transition="opacity 0.15s" aria-busy={loading}>
          <Tiles p={p} m={m} />

          <SimpleGrid columns={{ base: 1, lg: 2 }} spacingX={5} alignItems="start">
            <Box minW={0}>
              <AdminCard>
                <Heading title={m.spentTitle} note={periodLabel(p, locale)} />
                <SpentTable p={p} m={m} locale={locale} today={data.today} costs={data.costs} />
              </AdminCard>
            </Box>
            <Box minW={0}>
              <AdminCard>
                <Heading title={m.madeTitle} note={periodLabel(p, locale)} />
                <MadeTable p={p} m={m} />
                <Text fontSize="xs" color="gray.500" mt={3} lineHeight="1.5">{m.floorNote}</Text>
              </AdminCard>
              {data.missing.length > 0 && (
                <AdminCard borderColor="orange.200" data-testid="money-missing">
                  <Heading title={m.missingTitle} note={m.missingNote} />
                  <VStack align="stretch" spacing={0}>
                    {data.missing.map((x) => (
                      <Flex key={x.key} justify="space-between" align="center" gap={3} py={2} borderTop="1px solid" borderColor="gray.100" minH="44px">
                        <Box minW={0}>
                          <Text fontSize="sm" color="gray.800">{x.name}</Text>
                          <Text fontSize="xs" color="gray.500">{m.groups[x.group]}</Text>
                        </Box>
                        {canEdit && (
                          <CTAButton variant="outline" size="sm" onClick={() => setForm({ id: null, initial: draftFor(x.key, data.today) })}>
                            {m.addPrice}
                          </CTAButton>
                        )}
                      </Flex>
                    ))}
                  </VStack>
                </AdminCard>
              )}
              <AdminCard>
                <Heading title={m.nextTitle(monthName(data.next.month, locale))} note={m.nextNote} />
                <NextTable next={data.next} m={m} />
              </AdminCard>
            </Box>
          </SimpleGrid>

          <AdminCard>
            <Heading title={m.chartTitle} />
            <MadeSpentChart series={data.series} m={m} locale={locale} />
          </AdminCard>

          <AdminCard>
            <Heading title={m.sourcesTitle} />
            <Sources providers={data.providers} m={m} locale={locale} />
          </AdminCard>

          {canEdit && data.costs && (
            <AdminCard data-testid="money-costs">
              <Heading title={m.costsTitle} note={m.costsNote} />
              <CostList
                costs={data.costs}
                m={m}
                locale={locale}
                today={data.today}
                onEdit={(c) => setForm({ id: c.id, initial: draftOf(c) })}
                onEnd={(c) => setConfirm({ op: 'end', id: c.id })}
                onDelete={(c) => setConfirm({ op: 'delete', id: c.id })}
              />
            </AdminCard>
          )}
        </Box>
      )}

      {form && (
        <CostForm
          initial={form.initial}
          editing={form.id !== null}
          m={m}
          onClose={() => setForm(null)}
          onSave={async (draft) => {
            await post('money-costs', form.id === null ? { op: 'add', cost: draft } : { op: 'edit', id: form.id, cost: draft });
            setForm(null);
            await load();
          }}
        />
      )}

      <ConfirmDialog
        isOpen={!!confirm}
        title={confirm?.op === 'delete' ? m.deleteTitle : m.endTitle}
        body={confirm?.op === 'delete' ? m.deleteBody : m.endBody}
        confirmLabel={confirm?.op === 'delete' ? m.delete : m.end}
        cancelLabel={m.form.cancel}
        danger={confirm?.op === 'delete'}
        isLoading={busy}
        onConfirm={() => void runConfirm()}
        onCancel={() => setConfirm(null)}
      />
    </Box>
  );
}

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const periodLabel = (p: MoneyPeriod, locale: string) =>
  p.from === p.to ? monthName(p.from, locale) : `${monthName(p.from, locale, false)} ${'→'} ${monthName(p.to, locale)}`;

function Heading({ title, note }: { title: string; note?: string }) {
  return (
    <Box mb={4}>
      <Text as="h2" textStyle="adminSection" m={0}>
        {title}
      </Text>
      {note && (
        <Text fontSize="xs" color="gray.500" mt={1} lineHeight="1.5">
          {note}
        </Text>
      )}
    </Box>
  );
}

/** The same tile as Analytics: label, figure, one line under it. */
function Tiles({ p, m }: { p: MoneyPeriod; m: AdminT['money'] }) {
  const tiles = [
    { key: 'made', label: m.tiles.made, value: usd(p.revenue.made), note: m.madeNote, color: TONES.money.fg },
    { key: 'spent', label: m.tiles.spent, value: usd(p.spent), note: p.estimated ? m.spentEstimated : m.spentNote, color: TONES.owed.fg },
    { key: 'left', label: m.tiles.left, value: usd(p.profit), note: m.leftNote, color: p.profit < 0 ? TONES.owed.fg : 'gray.800' },
  ];
  return (
    <SimpleGrid columns={3} spacing={{ base: 2, md: 3 }} mb={{ base: 4, md: 5 }}>
      {tiles.map((tile) => (
        <Box key={tile.key} bg="white" border="1px solid" borderColor="gray.200" borderRadius="sm" p={{ base: 3, md: 4 }} minW={0} data-testid={`money-tile-${tile.key}`}>
          <Text fontSize="xs" color="gray.600" lineHeight="1.35">{tile.label}</Text>
          <Text fontSize={{ base: 'lg', md: '2xl' }} fontWeight="400" color={tile.color} lineHeight="1.3" mt={1} sx={TABULAR} noOfLines={1}>
            {tile.value}
          </Text>
          <Text fontSize="xs" color="gray.500" lineHeight="1.4" mt={1}>{tile.note}</Text>
        </Box>
      ))}
    </SimpleGrid>
  );
}

const FLAG_TONE: Record<MoneyFlag, { bg: string; color: string }> = {
  auto: { bg: TONES.money.bg, color: TONES.money.fg },
  typed: { bg: TONES.contract.bg, color: TONES.contract.fg },
  estimated: { bg: TONES.owed.bg, color: TONES.owed.fg },
};

function Flag({ flag, m }: { flag: MoneyFlag; m: AdminT['money'] }) {
  return (
    <Badge bg={FLAG_TONE[flag].bg} color={FLAG_TONE[flag].color} fontSize="2xs" fontWeight="500" textTransform="none" letterSpacing="0" px={1.5} borderRadius="sm" flexShrink={0}>
      {m.flags[flag]}
    </Badge>
  );
}

function Row({ label, sub, amount, flag, strong = false, muted = false, m, testId }: {
  label: React.ReactNode; sub?: string; amount: number; flag?: MoneyFlag; strong?: boolean; muted?: boolean; m: AdminT['money']; testId?: string;
}) {
  return (
    <Flex justify="space-between" align="flex-start" gap={3} py={2} borderTop="1px solid" borderColor="gray.100" data-testid={testId}>
      <Box minW={0}>
        <Flex align="center" gap={2} flexWrap="wrap">
          <Text fontSize="sm" color={muted ? 'gray.500' : 'gray.800'} fontWeight={strong ? '500' : '400'}>{label}</Text>
          {flag && <Flag flag={flag} m={m} />}
        </Flex>
        {sub && <Text fontSize="xs" color="gray.500" lineHeight="1.45" mt={0.5}>{sub}</Text>}
      </Box>
      <Text fontSize="sm" color={muted ? 'gray.500' : 'gray.800'} fontWeight={strong ? '500' : '400'} sx={TABULAR} flexShrink={0} textAlign="right">
        {usd(amount)}
      </Text>
    </Flex>
  );
}

function lineSub(l: MoneyLine, m: AdminT['money'], locale: string, today: string, costs?: MoneyCostRow[]): string {
  const parts: string[] = [];
  if (l.full !== null) parts.push(m.share(usd(l.full), l.share));
  if (l.kind === 'ads' && l.clicks !== undefined) parts.push(m.clicks(l.clicks));
  if (l.kind === 'fees') {
    if (l.reported) parts.push(m.feesReported(l.reported));
    if (l.guessed) parts.push(m.feesGuessed(l.guessed));
  }
  if (l.kind === 'cost' && l.repeats && l.flag !== 'auto') {
    parts.push(parts.length ? lower(m.repeats[l.repeats]) : m.repeats[l.repeats]);
    const row = costs?.find((c) => c.id === l.costId);
    if (row && l.repeats === 'year' && (!row.ends || row.ends >= today)) parts.push(m.renews(shortDay(nextRenewal(row.starts, today), locale)));
  }
  if (l.vendor && l.vendor !== l.label && l.kind === 'cost' && !l.label.toLowerCase().includes(l.vendor.toLowerCase())) parts.unshift(l.vendor);
  const s = parts.join(', ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function SpentTable({ p, m, locale, today, costs }: { p: MoneyPeriod; m: AdminT['money']; locale: string; today: string; costs?: MoneyCostRow[] }) {
  if (p.groups.length === 0) return <Text fontSize="sm" color="gray.500">{m.nothingSpent}</Text>;
  return (
    <Box data-testid="money-spent">
      {p.groups.map((g) => (
        <Box key={g.group} mb={3} data-testid={`money-group-${g.group}`}>
          <Flex justify="space-between" align="baseline" gap={3} pb={1}>
            <Text fontSize="xs" color="gray.600" textTransform="uppercase" letterSpacing="0.06em" fontWeight="500">{m.groups[g.group]}</Text>
            <Text fontSize="xs" color="gray.600" fontWeight="500" sx={TABULAR}>{usd(g.total)}</Text>
          </Flex>
          {g.lines.map((l) => (
            <Row key={l.key} label={l.label} sub={lineSub(l, m, locale, today, costs)} amount={l.amount} flag={l.flag} m={m} testId="money-line" />
          ))}
        </Box>
      ))}
      <Row label={m.total} amount={p.spent} strong m={m} />
    </Box>
  );
}

function MadeTable({ p, m }: { p: MoneyPeriod; m: AdminT['money'] }) {
  const r = p.revenue;
  return (
    <Box data-testid="money-made">
      <Row label={m.revenue.payments} amount={r.payments} m={m} />
      {r.refunds !== 0 && <Row label={m.revenue.refunds} amount={r.refunds} m={m} />}
      <Row label={m.revenue.tips} amount={r.tips} m={m} />
      <Row label={m.tiles.made} amount={r.made} strong m={m} />
      {r.salesTax !== 0 && <Row label={m.revenue.salesTax} amount={r.salesTax} muted m={m} />}
    </Box>
  );
}

function NextTable({ next, m }: { next: MoneySummary['next']; m: AdminT['money'] }) {
  if (next.lines.length === 0) return <Text fontSize="sm" color="gray.500">{m.nothingNext}</Text>;
  return (
    <Box data-testid="money-next">
      {next.lines.map((l) => (
        <Row key={l.key} label={l.label} sub={l.full !== null ? m.share(usd(l.full), l.share) : undefined} amount={l.amount} flag={l.flag} m={m} />
      ))}
      <Row label={m.total} amount={next.spent} strong m={m} />
    </Box>
  );
}

/**
 * Made and spent for the last twelve months: the column treatment of the
 * Analytics page (Columns there), with a pair of bars per month.
 */
function MadeSpentChart({ series, m, locale }: { series: MoneySummary['series']; m: AdminT['money']; locale: string }) {
  const [at, setAt] = useState<number | null>(null);
  const max = Math.max(1, ...series.map((s) => Math.max(s.made, s.spent)));
  const shown = series[at ?? series.length - 1];
  const short = (mm: string) => new Date(`${mm}-15T12:00:00Z`).toLocaleDateString(locale, { month: 'short', timeZone: 'UTC' }).replace('.', '');
  return (
    <Box data-testid="money-chart">
      <Text fontSize="sm" color="gray.700" mb={3} role="status" sx={TABULAR}>
        {m.chartStatus(monthName(shown.month, locale), usd(shown.made), usd(shown.spent))}
      </Text>
      <HStack align="flex-end" spacing="2px" h="120px" onPointerLeave={() => setAt(null)}>
        {series.map((s, i) => (
          <Flex
            key={s.month}
            flex="1"
            h="100%"
            align="flex-end"
            justify="center"
            gap="2px"
            tabIndex={0}
            role="img"
            aria-label={m.chartStatus(monthName(s.month, locale), usd(s.made), usd(s.spent))}
            onPointerEnter={() => setAt(i)}
            onPointerDown={() => setAt(i)}
            onFocus={() => setAt(i)}
            onBlur={() => setAt(null)}
            opacity={at === null || at === i ? 1 : 0.5}
          >
            <Box w="45%" maxW="12px" h={`${(s.made / max) * 100}%`} minH={s.made > 0 ? '2px' : 0} bg={TONES.money.solid} borderTopRadius="3px" />
            <Box w="45%" maxW="12px" h={`${(s.spent / max) * 100}%`} minH={s.spent > 0 ? '2px' : 0} bg={TONES.owed.solid} borderTopRadius="3px" />
          </Flex>
        ))}
      </HStack>
      <HStack spacing="2px" mt={1}>
        {series.map((s, i) => (
          // Every third month, ending on this one: a short month name in
          // Russian is wider than one column on a phone, so it is allowed to
          // run into its empty neighbours instead of being cut to "с...".
          <Text key={s.month} flex="1" minW={0} textAlign="center" fontSize="2xs" color="gray.500" whiteSpace="nowrap" overflow="visible">
            {(series.length - 1 - i) % 3 === 0 ? short(s.month) : ''}
          </Text>
        ))}
      </HStack>
      <HStack spacing={4} mt={3} fontSize="xs" color="gray.600">
        <HStack spacing={1.5}><Box boxSize="8px" borderRadius="full" bg={TONES.money.solid} /><Text>{m.tiles.made}</Text></HStack>
        <HStack spacing={1.5}><Box boxSize="8px" borderRadius="full" bg={TONES.owed.solid} /><Text>{m.tiles.spent}</Text></HStack>
      </HStack>
    </Box>
  );
}

const STATE_TONE: Record<MoneyProviderStatus['state'], { bg: string; color: string }> = {
  connected: { bg: TONES.money.bg, color: TONES.money.fg },
  waiting: { bg: TONES.session.bg, color: TONES.session.fg },
  not_connected: { bg: 'gray.100', color: 'gray.700' },
  typed: { bg: TONES.contract.bg, color: TONES.contract.fg },
};

function Sources({ providers, m, locale }: { providers: MoneyProviderStatus[]; m: AdminT['money']; locale: string }) {
  return (
    <SimpleGrid columns={{ base: 1, md: 2 }} spacingX={6} data-testid="money-sources">
      {providers.map((p) => {
        const lines = [
          m.source[p.source],
          p.at ? (p.source === 'script' ? m.lastReport(when(p.at, locale)) : m.synced(when(p.at, locale))) : null,
          p.note,
          p.error ? m.syncError(p.error) : null,
          p.needs.length ? m.needs(p.needs.join(', ')) : null,
          p.source === 'typed' || (p.state === 'not_connected' && providerByKey(p.key)?.plan) ? (p.priced ? m.priced : m.unpriced) : null,
        ].filter((x): x is string => !!x).map(upper);
        return (
          <Flex key={p.key} justify="space-between" align="flex-start" gap={3} py={2.5} borderTop="1px solid" borderColor="gray.100" data-testid="money-source">
            <Box minW={0}>
              <Text fontSize="sm" color="gray.800">{p.name}</Text>
              <Text fontSize="xs" color={p.error ? 'red.700' : 'gray.500'} lineHeight="1.45" mt={0.5}>{lines.join('. ')}</Text>
            </Box>
            <Badge bg={STATE_TONE[p.state].bg} color={STATE_TONE[p.state].color} fontSize="2xs" fontWeight="500" textTransform="none" letterSpacing="0" px={1.5} borderRadius="sm" flexShrink={0} whiteSpace="normal" textAlign="right" maxW="45%">
              {m.state[p.state]}
            </Badge>
          </Flex>
        );
      })}
    </SimpleGrid>
  );
}

function CostList({ costs, m, locale, today, onEdit, onEnd, onDelete }: {
  costs: MoneyCostRow[]; m: AdminT['money']; locale: string; today: string;
  onEdit: (c: MoneyCostRow) => void; onEnd: (c: MoneyCostRow) => void; onDelete: (c: MoneyCostRow) => void;
}) {
  const typed = costs.filter((c) => c.flag !== 'auto').sort((a, b) => MONEY_GROUPS.indexOf(a.category) - MONEY_GROUPS.indexOf(b.category) || a.label.localeCompare(b.label));
  if (typed.length === 0) return <Text fontSize="sm" color="gray.500">{m.noCosts}</Text>;
  return (
    <Box>
      {typed.map((c) => {
        const ended = !!c.ends && c.ends < today;
        const sub = [
          m.groups[c.category],
          lower(m.repeats[c.repeats]),
          c.share_percent < 100 ? m.share(usd(c.amount), c.share_percent) : null,
          c.ends ? (ended ? m.ended(shortDay(c.ends, locale)) : m.ends(shortDay(c.ends, locale))) : null,
          c.repeats === 'year' && !ended ? m.renews(shortDay(nextRenewal(c.starts, today), locale)) : null,
          c.note,
        ].filter(Boolean).join(', ');
        return (
          <Stack key={c.id} direction={{ base: 'column', md: 'row' }} justify="space-between" align={{ base: 'stretch', md: 'center' }} spacing={2} py={2.5} borderTop="1px solid" borderColor="gray.100" opacity={ended ? 0.6 : 1} data-testid="money-cost">
            <Box minW={0}>
              <Flex align="center" gap={2} flexWrap="wrap">
                <Text fontSize="sm" color="gray.800">{c.label}</Text>
                <Flag flag={c.flag} m={m} />
                <Text fontSize="sm" color="gray.800" sx={TABULAR}>{usd(c.amount)}</Text>
              </Flex>
              <Text fontSize="xs" color="gray.500" lineHeight="1.45" mt={0.5}>{sub}</Text>
            </Box>
            <HStack spacing={1} flexShrink={0}>
              <CTAButton variant="ghost" size="sm" onClick={() => onEdit(c)}>{m.edit}</CTAButton>
              {!ended && <CTAButton variant="ghost" size="sm" onClick={() => onEnd(c)}>{m.end}</CTAButton>}
              <CTAButton variant="ghost" size="sm" onClick={() => onDelete(c)}>{m.delete}</CTAButton>
            </HStack>
          </Stack>
        );
      })}
    </Box>
  );
}

// ── The form ────────────────────────────────────────────────────────

interface CostDraft {
  label: string;
  vendor: string;
  category: MoneyGroup;
  amount: string;
  repeats: MoneyRepeats;
  starts: string;
  ends: string;
  share_percent: string;
  flag: 'typed' | 'estimated';
  provider: string;
  note: string;
}

const emptyDraft = (today = ''): CostDraft => ({
  label: '', vendor: '', category: 'other', amount: '', repeats: 'month', starts: today, ends: '', share_percent: '100', flag: 'typed', provider: '', note: '',
});

const draftFor = (key: string, today: string): CostDraft => {
  const p = providerByKey(key);
  return { ...emptyDraft(today), label: p?.name ?? '', category: p?.group ?? 'other', provider: key, share_percent: String(p?.share ?? 100), repeats: key === 'domain' ? 'year' : 'month' };
};

const draftOf = (c: MoneyCostRow): CostDraft => ({
  label: c.label, vendor: c.vendor ?? '', category: c.category, amount: String(c.amount), repeats: c.repeats, starts: c.starts, ends: c.ends ?? '',
  share_percent: String(c.share_percent), flag: c.flag === 'estimated' ? 'estimated' : 'typed', provider: c.provider ?? '', note: c.note ?? '',
});

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <Box as="label" display="block">
      <Text fontSize="sm" mb={1} color="gray.700">{label}</Text>
      {children}
      {hint && <Text fontSize="xs" color="gray.500" mt={1}>{hint}</Text>}
    </Box>
  );
}

function CostForm({ initial, editing, m, onClose, onSave }: {
  initial: CostDraft; editing: boolean; m: AdminT['money']; onClose: () => void; onSave: (d: CostDraft) => Promise<void>;
}) {
  const [d, setD] = useState<CostDraft>(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = <K extends keyof CostDraft>(k: K, v: CostDraft[K]) => setD((x) => ({ ...x, [k]: v }));
  const f = m.form;
  const save = async () => {
    setSaving(true);
    setError('');
    try {
      await onSave(d);
    } catch (e) {
      setError(e instanceof Error && e.message !== 'failed' ? e.message : m.saveFailed);
      setSaving(false);
    }
  };
  return (
    <MobileSheetModal
      isOpen
      onClose={onClose}
      title={editing ? f.titleEdit : f.titleAdd}
      footer={
        <MobileSheetFooter>
          <CTAButton variant="ghost" size="md" onClick={onClose}>{f.cancel}</CTAButton>
          <CTAButton variant="solid" size="md" onClick={() => void save()} isLoading={saving} isDisabled={!d.label.trim() || !d.amount.trim() || !d.starts}>
            {f.save}
          </CTAButton>
        </MobileSheetFooter>
      }
    >
      <VStack align="stretch" spacing={4} pb={2} data-testid="money-form">
        {error && <AdminNotice mb={0}>{error}</AdminNotice>}
        <Field label={f.label}>
          <Input value={d.label} onChange={(e) => set('label', e.target.value)} maxLength={120} />
        </Field>
        <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
          <Field label={f.service}>
            <Select
              value={d.provider}
              onChange={(e) => {
                const p = providerByKey(e.target.value);
                setD((x) => ({ ...x, provider: e.target.value, ...(p ? { category: p.group, share_percent: String(p.share ?? 100), label: x.label || p.name } : {}) }));
              }}
            >
              <option value="">{f.serviceNone}</option>
              {MONEY_PROVIDERS.map((p) => (
                <option key={p.key} value={p.key}>{p.name}</option>
              ))}
            </Select>
          </Field>
          <Field label={f.group}>
            <Select value={d.category} onChange={(e) => set('category', e.target.value as MoneyGroup)}>
              {MONEY_GROUPS.map((g) => (
                <option key={g} value={g}>{m.groups[g]}</option>
              ))}
            </Select>
          </Field>
          <Field label={f.amount}>
            <Input value={d.amount} onChange={(e) => set('amount', e.target.value)} inputMode="decimal" sx={TABULAR} />
          </Field>
          <Field label={f.repeats}>
            <Select value={d.repeats} onChange={(e) => set('repeats', e.target.value as MoneyRepeats)}>
              {(['month', 'year', 'once'] as const).map((r) => (
                <option key={r} value={r}>{m.repeats[r]}</option>
              ))}
            </Select>
          </Field>
          <Field label={f.starts}>
            <Input type="date" value={d.starts} onChange={(e) => set('starts', e.target.value)} />
          </Field>
          <Field label={f.ends}>
            <Input type="date" value={d.ends} onChange={(e) => set('ends', e.target.value)} />
          </Field>
          <Field label={f.share} hint={f.shareHint}>
            <Input value={d.share_percent} onChange={(e) => set('share_percent', e.target.value.replace(/[^\d]/g, ''))} inputMode="numeric" maxLength={3} />
          </Field>
          <Field label={f.flag}>
            <Select value={d.flag} onChange={(e) => set('flag', e.target.value as CostDraft['flag'])}>
              <option value="typed">{f.flagTyped}</option>
              <option value="estimated">{f.flagEstimated}</option>
            </Select>
          </Field>
        </SimpleGrid>
        <Field label={f.vendor}>
          <Input value={d.vendor} onChange={(e) => set('vendor', e.target.value)} maxLength={80} />
        </Field>
        <Field label={f.note}>
          <Textarea value={d.note} onChange={(e) => set('note', e.target.value)} maxLength={500} rows={2} />
        </Field>
      </VStack>
    </MobileSheetModal>
  );
}

// ── The strip on Today ──────────────────────────────────────────────

/** This month's made, spent and left; the whole strip opens the Money page. */
export function useMoneyMonth(adminPassword: string) {
  const { data } = useMoneySummary(adminPassword);
  if (!data) return null;
  const p = data.periods.month;
  return { made: p.revenue.made, spent: p.spent, left: p.profit, estimated: p.estimated };
}
