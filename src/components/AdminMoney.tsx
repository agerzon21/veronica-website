import { useCallback, useEffect, useRef, useState } from 'react';
import { Badge, Box, Flex, Grid, HStack, Input, Select, SimpleGrid, Spinner, Stack, Text, Textarea, VStack } from '@chakra-ui/react';
import { ArrowForwardIcon, ExternalLinkIcon, NotAllowedIcon } from '@chakra-ui/icons';
import AdminCard from './ui/AdminCard';
import AdminNotice from './ui/AdminNotice';
import AdminPageHeader from './ui/AdminPageHeader';
import CTAButton from './ui/CTAButton';
import ConfirmDialog from './ui/ConfirmDialog';
import MobileSheetModal, { MobileSheetFooter } from './ui/MobileSheetModal';
import { usd } from './AdminTaxCards';
import { TONES } from './adminTones';
import { useAdminLang, type AdminT } from '../i18n/admin';
import {
  MONEY_GROUPS, MONEY_PROVIDERS, nextRenewal, providerByKey,
  type MoneyBasis, type MoneyCostRow, type MoneyFlag, type MoneyGroup, type MoneyHistory, type MoneyMonthTotal, type MoneyMonthView,
  type MoneyProviderStatus, type MoneyRepeats, type MoneyRevenue, type MoneyServiceRow, type MoneySummary,
  type MoneyKeyMonth, type MoneyKeyRow, keyUsedShare,
} from '../data/money';

/**
 * The Money page, built to the shared Money standard (gerz.dev's
 * docs/redesign/MONEY-STANDARD.md): a month picker with every month since
 * the first, the chosen month by service with each one's status (active,
 * moving to Cloady, cancelled with what happened), frozen closes for finished
 * months, the month-by-month chart, and what we pay now against what we used
 * to pay. API: api/admin/_money-summary.ts; rules: api/_money-months.ts.
 * Both admins see it; only the super admin adds, changes or ends a typed
 * price, and syncs.
 */

const TABULAR = { fontVariantNumeric: 'tabular-nums' } as const;
/** Months in the picker before the rest fold behind "Earlier". */
const PICKER_MONTHS = 12;

/** The month in the address (?month=YYYY-MM), so Back and a shared link keep it. */
const monthInUrl = () => {
  if (typeof window === 'undefined') return null;
  const m = new URLSearchParams(window.location.search).get('month');
  return m && /^\d{4}-(0[1-9]|1[0-2])$/.test(m) ? m : null;
};

/** Fetches the summary (for one month, or this one); shared by the page and the strip on Today. */
export function useMoneySummary(adminPassword: string, month: string | null = null) {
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
        body: JSON.stringify({ password: adminPassword, ...(month ? { month } : {}) }),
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
  }, [adminPassword, month]);
  useEffect(() => {
    void load();
  }, [load]);
  return { data, loading, failed, load };
}

const monthName = (m: string, locale: string, withYear = true) => {
  const s = new Date(`${m}-15T12:00:00Z`).toLocaleDateString(locale, { month: 'long', ...(withYear ? { year: 'numeric' } : {}), timeZone: 'UTC' });
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const shortMonth = (m: string, locale: string) => {
  const s = new Date(`${m}-15T12:00:00Z`).toLocaleDateString(locale, { month: 'short', year: 'numeric', timeZone: 'UTC' }).replace('.', '').replace(' г', '');
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const shortDay = (d: string, locale: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString(locale, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const isoDay = (iso: string, locale: string) =>
  new Date(iso).toLocaleDateString(locale, { month: 'short', day: 'numeric', timeZone: 'America/New_York' });
const when = (iso: string, locale: string) =>
  new Date(iso).toLocaleString(locale, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export default function AdminMoney({ adminPassword }: { adminPassword: string }) {
  const { t, lang } = useAdminLang();
  const m = t.money;
  const locale = lang === 'ru' ? 'ru-RU' : 'en-US';
  const [month, setMonth] = useState<string | null>(monthInUrl);
  const { data, loading, failed, load } = useMoneySummary(adminPassword, month);
  const [form, setForm] = useState<{ id: number | null; initial: CostDraft } | null>(null);
  const [confirm, setConfirm] = useState<{ op: 'delete'; id: number } | null>(null);
  const [ending, setEnding] = useState<MoneyCostRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'error' | 'warn'; text: string } | null>(null);
  const [syncing, setSyncing] = useState(false);

  // Back and Forward walk the months; leaving the page leaves a clean address.
  useEffect(() => {
    const onPop = () => setMonth(monthInUrl());
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      if (monthInUrl()) window.history.replaceState({}, '', '/admin');
    };
  }, []);
  const pick = (next: string) => {
    if (next === (month ?? data?.month)) return;
    window.history.pushState({ adminMoneyMonth: next }, '', `/admin?tab=money&month=${next}`);
    setMonth(next);
  };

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

  const canEdit = !!data?.canEdit;
  const view = data?.view;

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

      {failed && <AdminNotice>{m.loadFailed}</AdminNotice>}
      {notice && <AdminNotice tone={notice.tone}>{notice.text}</AdminNotice>}

      {!data || !view ? (
        loading && <Spinner color="brand.accent" />
      ) : (
        <Box opacity={loading ? 0.5 : 1} transition="opacity 0.15s" aria-busy={loading}>
          <MonthPicker months={data.months} chosen={view.month} onPick={pick} m={m} locale={locale} />

          <Headline view={view} m={m} locale={locale} />
          {view.current && view.monthEnd !== null && view.monthEnd > 0 && <PaceBar soFar={view.out} end={view.monthEnd} m={m} />}
          <Tiles view={view} m={m} />

          <AdminCard data-testid="money-services">
            <Heading title={`${m.byService}: ${monthName(view.month, locale)}`} note={m.byServiceNote} />
            <ServiceList view={view} m={m} locale={locale} />
          </AdminCard>

          {data.keys && data.keys.length > 0 && (
            <AdminCard data-testid="money-keys">
              <Heading title={m.keys.title} note={m.keys.note} />
              <KeyList rows={data.keys} m={m} locale={locale} />
            </AdminCard>
          )}

          <SimpleGrid columns={{ base: 1, lg: 2 }} spacingX={5} alignItems="start">
            <Box minW={0}>
              <AdminCard>
                <Heading title={m.madeTitle} note={monthName(view.month, locale)} />
                <MadeTable r={view.revenue} m={m} />
                <Text fontSize="xs" color="gray.500" mt={3} lineHeight="1.5">{m.floorNote}</Text>
              </AdminCard>
            </Box>
            <Box minW={0}>
              {view.current && data.missing.length > 0 && (
                <AdminCard borderColor="orange.200" data-testid="money-missing">
                  <Heading title={m.missingTitle} note={m.missingNote} />
                  <VStack align="stretch" spacing={0}>
                    {data.missing.map((x) => (
                      <Flex key={x.key} justify="space-between" align="center" gap={3} py={2} borderTop="1px solid" borderColor="gray.100" minH="44px">
                        <Box minW={0}>
                          <Text fontSize="sm" color="gray.800" lang="en">{x.name}</Text>
                          <Text fontSize="xs" color="gray.500">{m.groups[x.group]}</Text>
                        </Box>
                        {canEdit && (
                          <CTAButton variant="outline" size="sm" h="44px" onClick={() => setForm({ id: null, initial: draftFor(x.key, data.today) })}>
                            {m.addPrice}
                          </CTAButton>
                        )}
                      </Flex>
                    ))}
                  </VStack>
                </AdminCard>
              )}
              {view.current && (
                <AdminCard>
                  <Heading title={m.nextTitle(monthName(data.next.month, locale))} note={m.nextNote} />
                  <NextTable next={data.next} m={m} />
                </AdminCard>
              )}
            </Box>
          </SimpleGrid>

          <AdminCard data-testid="money-months">
            <Heading title={m.monthsTitle} note={m.monthsSince(monthName(data.firstMonth, locale))} />
            <MonthChart months={data.months} chosen={view.month} onPick={pick} m={m} locale={locale} />
          </AdminCard>

          <AdminCard data-testid="money-history">
            <Heading title={m.historyTitle} />
            <History history={data.history} m={m} locale={locale} />
          </AdminCard>

          <AdminCard>
            <Heading title={m.keepTitle} />
            {!data.closesReady && <AdminNotice tone="warn">{m.closesWaiting}</AdminNotice>}
            <VStack as="ol" align="stretch" spacing={1.5} pl={5} mb={4} fontSize="sm" color="gray.700" lineHeight="1.5">
              {m.keepSteps.map((s) => (
                <Box as="li" key={s}>{s}</Box>
              ))}
            </VStack>
            {data.history.changes.length > 0 && (
              <Text fontSize="xs" color="gray.500" mb={3}>{m.lastChange(shortDay(data.history.changes[0].day, locale))}</Text>
            )}
            <Text as="h3" fontSize="xs" color="gray.600" textTransform="uppercase" letterSpacing="0.06em" fontWeight="500" mb={1}>{m.sourcesTitle}</Text>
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
                onEnd={(c) => setEnding(c)}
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

      {ending && (
        <EndForm
          cost={ending}
          m={m}
          onClose={() => setEnding(null)}
          onSave={async (howWhy) => {
            await post('money-costs', { op: 'end', id: ending.id, how_why: howWhy });
            setEnding(null);
            await load();
          }}
        />
      )}

      <ConfirmDialog
        isOpen={!!confirm}
        title={m.deleteTitle}
        body={m.deleteBody}
        confirmLabel={m.delete}
        cancelLabel={m.form.cancel}
        danger
        isLoading={busy}
        onConfirm={() => void runConfirm()}
        onCancel={() => setConfirm(null)}
      />
    </Box>
  );
}

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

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

// ── Keys ───────────────────────────────────────────────────────────

/**
 * Every key and secret the site uses, by name only (api/_money-keys.ts, super
 * admin only): where it is kept, when it was made, its status and budget, and
 * for one that costs money its service's figure each month it was live,
 * against its budget. Never a value.
 */
function KeyList({ rows, m, locale }: { rows: MoneyKeyRow[]; m: AdminT['money']; locale: string }) {
  const k = m.keys;
  return (
    <VStack as="ul" align="stretch" spacing={0} listStyleType="none" m={0} aria-label={k.title}>
      {rows.map(({ key, spend, budgetUsd, months, needs }) => {
        const gone = key.status === 'deleted';
        return (
          <Grid
            as="li"
            key={key.id}
            templateColumns={{ base: '1fr', md: 'minmax(0, 1fr) minmax(0, 280px)' }}
            gap={{ base: 3, md: 6 }}
            py={3}
            borderTop="1px solid"
            borderColor="gray.100"
            bg={gone ? 'gray.50' : undefined}
            data-testid="money-key"
          >
            <Box minW={0}>
              <Text fontSize="sm" fontWeight="500" color={gone ? 'gray.500' : 'gray.800'} textDecoration={gone ? 'line-through' : undefined} lang="en" sx={{ overflowWrap: 'anywhere' }}>
                {key.provider} · {key.name}
              </Text>
              <Badge mt={1} bg={key.status === 'active' ? TONES.money.bg : 'gray.100'} color={key.status === 'active' ? TONES.money.fg : 'gray.700'} fontSize="2xs" fontWeight="500" textTransform="none" letterSpacing="0" px={1.5} py={0.5} borderRadius="sm" whiteSpace="normal">
                {key.status === 'active' ? k.status.active : key.status === 'retiring' ? <>{k.status.retiring} <span lang="en">{key.after}</span></> : k.status.deleted(shortDay(key.deletedOn!, locale))}
              </Badge>
              <Text fontSize="xs" color="gray.600" mt={1} lang="en">{key.what}</Text>
              <Grid as="dl" templateColumns="auto minmax(0, 1fr)" columnGap={2} rowGap={0.5} fontSize="xs" mt={1.5} sx={{ dd: { margin: 0 } }}>
                <Text as="dt" color="gray.500">{k.keptIn}</Text>
                <Text as="dd" color="gray.700" sx={{ overflowWrap: 'anywhere' }}>
                  <span lang="en">{key.where}</span>
                  {key.field && <> · {k.field} <code>{key.field}</code></>}
                </Text>
                {key.env && (
                  <>
                    <Text as="dt" color="gray.500">{k.env}</Text>
                    <Text as="dd" color="gray.700" sx={{ overflowWrap: 'anywhere' }}><code>{key.env}</code></Text>
                  </>
                )}
                <Text as="dt" color="gray.500">{k.made}</Text>
                <Text as="dd" color="gray.700">{key.made ? shortDay(key.made, locale) : k.madeUnknown}</Text>
                <Text as="dt" color="gray.500">{k.budget}</Text>
                <Text as="dd" color="gray.700">
                  {spend === 'free' ? k.free : budgetUsd == null ? k.noBudget : k.perMonth(usd(budgetUsd))}
                  {spend !== 'free' && key.budgetNote && <Text as="span" display="block" color="gray.500" lang="en">{key.budgetNote}</Text>}
                </Text>
              </Grid>
            </Box>
            <Box minW={0}>
              {spend === 'free' ? (
                <Text fontSize="xs" color="gray.500">{k.costsNothing}</Text>
              ) : spend === 'missing' ? (
                <Text fontSize="xs" color="orange.800" fontWeight="500">
                  {k.missing}
                  {needs.length > 0 && <Text as="span" display="block" fontWeight="400" color="gray.600">{k.needs(needs.join(', '))}</Text>}
                </Text>
              ) : spend === 'waiting' ? (
                <Text fontSize="xs" color="gray.500">{k.waiting}</Text>
              ) : months.length === 0 ? (
                <Text fontSize="xs" color="gray.500">{k.noMonths}</Text>
              ) : (
                <>
                  <Text fontSize="xs" color="gray.500" mb={1}>{k.byMonth}</Text>
                  <VStack as="ol" align="stretch" spacing={2} listStyleType="none" m={0}>
                    {months.map((x) => <KeyMonthLine key={x.month} x={x} m={m} locale={locale} />)}
                  </VStack>
                </>
              )}
            </Box>
          </Grid>
        );
      })}
    </VStack>
  );
}

/** "Dec 2026 (so far): $2.87 of $20.00 used", and a bar of the share when there is a budget. */
function KeyMonthLine({ x, m, locale }: { x: MoneyKeyMonth; m: AdminT['money']; locale: string }) {
  const k = m.keys;
  const name = monthName(x.month, locale);
  const month = x.current ? k.soFar(name) : name;
  const used = keyUsedShare(x.usd, x.budgetUsd);
  const figure = x.usd === null ? k.noFigure : x.budgetUsd == null ? k.spent(usd(x.usd)) : k.used(usd(x.usd), usd(x.budgetUsd));
  const pct = used === null ? null : Number.isFinite(used) ? Math.round(used * 100) : 100;
  return (
    <Box as="li">
      <Flex justify="space-between" wrap="wrap" columnGap={3} fontSize="xs" sx={TABULAR}>
        <Text color="gray.800" fontWeight="500">{month}</Text>
        <Text color="gray.700">{figure}</Text>
      </Flex>
      {pct !== null && (
        <Box role="img" aria-label={`${month}: ${figure}, ${pct}%`} h="8px" mt={1} bg={TONES.owed.bg} borderRadius="full" overflow="hidden">
          <Box h="100%" w={`${Math.min(100, pct)}%`} bg={TONES.owed.solid} borderRadius="full" />
        </Box>
      )}
      <Text fontSize="xs" color="gray.500" mt={0.5}>
        {x.basis ? m.basis[x.basis] : m.basis.none}
        {x.sharedWith && <>; {k.shared} <span lang="en">{x.sharedWith}</span></>}
      </Text>
    </Box>
  );
}

// ── The month picker ───────────────────────────────────────────────

/**
 * Every month from the first, newest first, each a real button with its name
 * and total. It wraps on a phone, never scrolls sideways; past twelve months
 * the older ones fold behind "Earlier". The PillButton look, at 44 px.
 */
function MonthPicker({ months, chosen, onPick, m, locale }: {
  months: MoneyMonthTotal[]; chosen: string; onPick: (month: string) => void; m: AdminT['money']; locale: string;
}) {
  const chosenIndex = months.findIndex((x) => x.month === chosen);
  const [all, setAll] = useState(chosenIndex >= PICKER_MONTHS);
  const shown = all ? months : months.slice(0, PICKER_MONTHS);
  const hidden = months.length - shown.length;
  return (
    <Box as="nav" aria-label={m.pickerLabel} mb={{ base: 4, md: 5 }} data-testid="money-picker">
      <Flex wrap="wrap" gap={2}>
        {shown.map((x) => {
          const on = x.month === chosen;
          return (
            <Box
              key={x.month}
              as="button"
              type="button"
              onClick={() => onPick(x.month)}
              aria-pressed={on}
              aria-current={on ? 'date' : undefined}
              display="inline-flex"
              alignItems="center"
              gap={2}
              px={4}
              minH="44px"
              fontSize="sm"
              fontWeight="500"
              lineHeight="1.2"
              color={on ? 'white' : 'gray.700'}
              bg={on ? 'brand.chosen' : 'white'}
              border="1px solid"
              borderColor={on ? 'brand.chosen' : 'gray.300'}
              borderRadius="full"
              cursor="pointer"
              transition="background 0.15s ease, border-color 0.15s ease"
              _hover={on ? undefined : { borderColor: 'gray.500' }}
              _focusVisible={{ outline: '2px solid', outlineColor: 'brand.accent', outlineOffset: '2px' }}
              sx={{ WebkitTapHighlightColor: 'transparent' }}
              data-testid="money-month"
            >
              <Text as="span" whiteSpace="nowrap">
                {shortMonth(x.month, locale)}
                {x.current ? ` (${m.soFar})` : ''}
              </Text>
              <Text as="span" sx={TABULAR} fontWeight="400" opacity={on ? 0.9 : 0.75} whiteSpace="nowrap">{usd(x.out)}</Text>
            </Box>
          );
        })}
        {months.length > PICKER_MONTHS && (
          <CTAButton variant="ghost" size="sm" h="44px" onClick={() => setAll((v) => !v)}>
            {hidden > 0 ? m.earlier(hidden) : m.fewer}
          </CTAButton>
        )}
      </Flex>
    </Box>
  );
}

// ── The headline, the pace bar and the tiles ───────────────────────

function Headline({ view, m, locale }: { view: MoneyMonthView; m: AdminT['money']; locale: string }) {
  const out = usd(view.out);
  const made = usd(view.revenue.made);
  const guess = Math.max(0, Math.round((view.out - view.known) * 100) / 100);
  const counted = view.services.some((s) => s.usd !== null);
  let first: string;
  let second: string | null = null;
  if (view.current) {
    first = m.headCurrent(monthName(view.month, locale, false), out, made, usd(view.monthEnd ?? view.out));
    second = guess > 0 ? m.headKnown(usd(view.known), usd(guess)) : counted ? m.headAllKnown : null;
  } else if (view.closedAt) {
    first = m.headClosed(monthName(view.month, locale), out, made, isoDay(view.closedAt, locale));
    second = guess > 0 ? m.headClosedGuess(usd(guess)) : m.headAllKnown;
  } else if (!counted && view.revenue.made === 0) {
    first = `${monthName(view.month, locale)}: ${m.headNothing}`;
  } else {
    first = m.headOpen(monthName(view.month, locale), out, made);
    second = guess > 0 ? m.headKnown(usd(view.known), usd(guess)) : null;
  }
  return (
    <Box mb={{ base: 3, md: 4 }} data-testid="money-headline">
      <Text fontSize={{ base: 'md', md: 'lg' }} color="gray.800" lineHeight="1.45" sx={TABULAR}>{first}</Text>
      {second && <Text fontSize="sm" color="gray.600" mt={1} sx={TABULAR}>{second}</Text>}
    </Box>
  );
}

/** This month: what went out so far against where it is heading. */
function PaceBar({ soFar, end, m }: { soFar: number; end: number; m: AdminT['money'] }) {
  const pct = Math.max(0, Math.min(100, (soFar / Math.max(end, 0.01)) * 100));
  return (
    <Box mb={{ base: 4, md: 5 }} data-testid="money-pace">
      <Box
        role="meter"
        aria-valuemin={0}
        aria-valuemax={end}
        aria-valuenow={soFar}
        aria-label={m.barAria(usd(soFar), usd(end))}
        h="10px"
        bg={TONES.owed.bg}
        borderRadius="full"
        overflow="hidden"
      >
        <Box h="100%" w={`${pct}%`} bg={TONES.owed.solid} borderRadius="full" />
      </Box>
      <Flex justify="space-between" mt={1.5} fontSize="xs" color="gray.600" gap={3} sx={TABULAR}>
        <Text>{m.barSoFar(usd(soFar))}</Text>
        <Text textAlign="right">{m.barEnd(usd(end))}</Text>
      </Flex>
    </Box>
  );
}

function Tiles({ view, m }: { view: MoneyMonthView; m: AdminT['money'] }) {
  const tl = m.tile;
  const nt = m.tileNote;
  const guess = Math.max(0, Math.round((view.out - view.known) * 100) / 100);
  const net = { key: 'net', label: tl.net, value: usd(view.profit), note: nt.net, color: view.profit < 0 ? TONES.owed.fg : 'gray.800' };
  const moneyIn = { key: 'in', label: tl.moneyIn, value: usd(view.revenue.made), note: nt.moneyIn, color: TONES.money.fg };
  const tiles = view.current
    ? [
        { key: 'out', label: tl.outSoFar, value: usd(view.out), note: nt.outSoFar, color: TONES.owed.fg },
        { key: 'end', label: tl.monthEnd, value: usd(view.monthEnd ?? view.out), note: nt.monthEnd, color: 'gray.800' },
        moneyIn,
        net,
      ]
    : [
        { key: 'paid', label: tl.paid, value: usd(view.out), note: nt.paid, color: TONES.owed.fg },
        { key: 'known', label: tl.known, value: usd(view.known), note: nt.known, color: 'gray.800' },
        { key: 'guess', label: tl.estimated, value: usd(guess), note: nt.estimated, color: 'gray.800' },
        moneyIn,
        net,
      ];
  return (
    <SimpleGrid columns={{ base: 2, md: tiles.length }} spacing={{ base: 2, md: 3 }} mb={{ base: 4, md: 5 }}>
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

// ── By service ─────────────────────────────────────────────────────

const BASIS_TONE: Record<MoneyBasis | 'none' | 'notStarted', { bg: string; color: string }> = {
  bill: { bg: TONES.money.bg, color: TONES.money.fg },
  'bill+estimate': { bg: TONES.owed.bg, color: TONES.owed.fg },
  plan: { bg: TONES.contract.bg, color: TONES.contract.fg },
  counted: { bg: TONES.messages.bg, color: TONES.messages.fg },
  estimate: { bg: TONES.owed.bg, color: TONES.owed.fg },
  included: { bg: 'gray.100', color: 'gray.700' },
  'paid-by': { bg: 'gray.100', color: 'gray.700' },
  free: { bg: TONES.money.bg, color: TONES.money.fg },
  none: { bg: 'orange.50', color: 'orange.800' },
  notStarted: { bg: 'gray.100', color: 'gray.700' },
};

function BasisBadge({ s, m }: { s: MoneyServiceRow; m: AdminT['money'] }) {
  const key = s.notStarted ? 'notStarted' : (s.basis ?? 'none');
  return (
    <Badge bg={BASIS_TONE[key].bg} color={BASIS_TONE[key].color} fontSize="2xs" fontWeight="500" textTransform="none" letterSpacing="0" px={1.5} py={0.5} borderRadius="sm" whiteSpace="normal" textAlign="center" data-testid="money-basis">
      {m.basis[key]}
    </Badge>
  );
}

/** The grid from md up: the service, its button, the amounts, how we know. */
const COLS = { md: 'minmax(0, 1fr) 210px 96px 96px 132px' };
const COLS_CLOSED = { md: 'minmax(0, 1fr) 210px 96px 132px' };

function ServiceList({ view, m, locale }: { view: MoneyMonthView; m: AdminT['money']; locale: string }) {
  const cols = view.current ? COLS : COLS_CLOSED;
  const total = view.services.filter((s) => s.usd !== null).reduce((t, s) => t + (s.usd as number), 0);
  if (view.services.length === 0) return <Text fontSize="sm" color="gray.500">{m.nothingSpent}</Text>;
  return (
    <Box data-testid="money-service-list">
      <Grid display={{ base: 'none', md: 'grid' }} templateColumns={cols} gap={4} pb={2} fontSize="xs" color="gray.600" fontWeight="500">
        <Text>{m.col.service}</Text>
        <Box />
        <Text textAlign="right">{view.current ? m.col.soFar : m.col.paid}</Text>
        {view.current && <Text textAlign="right">{m.col.monthEnd}</Text>}
        <Text textAlign="center">{m.col.how}</Text>
      </Grid>
      {view.services.map((s) => (
        <ServiceRow key={s.id} s={s} view={view} cols={cols} m={m} locale={locale} />
      ))}
      <Grid templateColumns={{ base: '1fr auto', ...cols }} gap={4} py={3} borderTop="2px solid" borderColor="gray.200" fontSize="sm" fontWeight="500" color="gray.800" sx={TABULAR}>
        <Text>{m.total}</Text>
        <Box display={{ base: 'none', md: 'block' }} />
        <Text textAlign="right">{usd(total)}</Text>
        {view.current && <Text display={{ base: 'none', md: 'block' }} textAlign="right">{usd(view.monthEnd ?? total)}</Text>}
        <Box display={{ base: 'none', md: 'block' }} />
      </Grid>
    </Box>
  );
}

function ServiceRow({ s, view, cols, m, locale }: { s: MoneyServiceRow; view: MoneyMonthView; cols: Record<string, string>; m: AdminT['money']; locale: string }) {
  const cancelled = s.status === 'cancelled';
  const quiet = cancelled || s.notStarted;
  const amount = (v: number | null) => (v === null ? '' : usd(v));
  const statusLine =
    s.status === 'moving' ? m.status.moving(s.replacedBy ?? 'Cloady')
    : cancelled ? m.status.cancelled(shortMonth(view.month, locale))
    : null;
  return (
    <Grid
      templateColumns={{ base: 'minmax(0, 1fr)', ...cols }}
      gap={{ base: 2.5, md: 4 }}
      alignItems="center"
      py={3}
      px={quiet ? { base: 2, md: 3 } : 0}
      mx={quiet ? { base: -2, md: -3 } : 0}
      borderTop="1px solid"
      borderColor="gray.100"
      bg={quiet ? 'gray.50' : undefined}
      data-testid="money-service"
      data-status={s.status}
    >
      <Box minW={0}>
        <Text fontSize="sm" color={cancelled ? 'gray.600' : 'gray.800'} fontWeight="500" textDecoration={cancelled ? 'line-through' : undefined} lang="en">
          {s.name}
        </Text>
        {statusLine && (
          <Flex align="flex-start" gap={1.5} mt={1} fontSize="xs" color={cancelled ? 'gray.700' : TONES.session.fg} lineHeight="1.45" data-testid="money-status">
            {cancelled ? <NotAllowedIcon boxSize="13px" mt="2px" aria-hidden /> : <ArrowForwardIcon boxSize="13px" mt="2px" aria-hidden />}
            <Text>
              <Text as="strong" fontWeight="600">{statusLine}</Text>{' '}
              {s.howWhy && <Text as="span" lang="en">{s.howWhy}</Text>}
            </Text>
          </Flex>
        )}
        {s.what && <Text fontSize="xs" color="gray.600" mt={1} lineHeight="1.45" lang="en">{s.what}</Text>}
        {s.notStarted ? (
          <Text fontSize="xs" color="gray.600" mt={0.5} lineHeight="1.45">
            <Text as="span" lang="en">{s.source}</Text>{s.source ? '. ' : ''}{m.notStartedNote}
          </Text>
        ) : s.usd === null ? (
          <Text fontSize="xs" color="orange.800" mt={0.5}>{m.noPriceNote}</Text>
        ) : (
          s.source && <Text fontSize="xs" color="gray.500" mt={0.5} lineHeight="1.45" lang="en">{s.source}</Text>
        )}
        {s.was && (
          <Text fontSize="xs" color="gray.600" mt={0.5}>{m.corrected(usd(s.was.usd), isoDay(s.was.closedAt, locale))}</Text>
        )}
      </Box>
      <Box>
        {s.link && (
          <CTAButton variant="outline" size="sm" href={s.link} newTab h="44px" fullWidth={{ base: false, md: true }}>
            <Flex as="span" align="center" gap={1.5}>
              {m.open(s.linkName ?? s.name)}
              <ExternalLinkIcon boxSize="13px" aria-hidden />
            </Flex>
          </CTAButton>
        )}
      </Box>
      {/* Phones: the amounts with their labels on one line, then how we know. */}
      <Flex display={{ base: 'flex', md: 'none' }} align="center" justify="space-between" gap={3} wrap="wrap" fontSize="sm" color="gray.800" sx={TABULAR}>
        <HStack spacing={4}>
          {s.usd !== null && (
            <Text><Text as="span" fontSize="xs" color="gray.600">{view.current ? m.soFarLabel : m.paidLabel} </Text>{amount(s.usd)}</Text>
          )}
          {view.current && s.monthEndUsd !== null && (
            <Text><Text as="span" fontSize="xs" color="gray.600">{m.monthEndLabel} </Text>{amount(s.monthEndUsd)}</Text>
          )}
        </HStack>
        <BasisBadge s={s} m={m} />
      </Flex>
      <Text display={{ base: 'none', md: 'block' }} fontSize="sm" color={cancelled ? 'gray.700' : 'gray.800'} textAlign="right" sx={TABULAR}>{amount(s.usd)}</Text>
      {view.current && <Text display={{ base: 'none', md: 'block' }} fontSize="sm" color="gray.800" textAlign="right" sx={TABULAR}>{amount(s.monthEndUsd)}</Text>}
      <Flex display={{ base: 'none', md: 'flex' }} justify="center"><BasisBadge s={s} m={m} /></Flex>
    </Grid>
  );
}

function Row({ label, amount, strong = false, muted = false }: { label: React.ReactNode; amount: number; strong?: boolean; muted?: boolean }) {
  return (
    <Flex justify="space-between" align="flex-start" gap={3} py={2} borderTop="1px solid" borderColor="gray.100">
      <Text fontSize="sm" color={muted ? 'gray.500' : 'gray.800'} fontWeight={strong ? '500' : '400'} minW={0}>{label}</Text>
      <Text fontSize="sm" color={muted ? 'gray.500' : 'gray.800'} fontWeight={strong ? '500' : '400'} sx={TABULAR} flexShrink={0} textAlign="right">
        {usd(amount)}
      </Text>
    </Flex>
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

function MadeTable({ r, m }: { r: MoneyRevenue; m: AdminT['money'] }) {
  return (
    <Box data-testid="money-made">
      <Row label={m.revenue.payments} amount={r.payments} />
      {r.refunds !== 0 && <Row label={m.revenue.refunds} amount={r.refunds} />}
      <Row label={m.revenue.tips} amount={r.tips} />
      <Row label={m.tiles.made} amount={r.made} strong />
      {r.salesTax !== 0 && <Row label={m.revenue.salesTax} amount={r.salesTax} muted />}
    </Box>
  );
}

function NextTable({ next, m }: { next: MoneySummary['next']; m: AdminT['money'] }) {
  if (next.lines.length === 0) return <Text fontSize="sm" color="gray.500">{m.nothingNext}</Text>;
  return (
    <Box data-testid="money-next">
      {next.lines.map((l) => (
        <Flex key={l.key} justify="space-between" align="flex-start" gap={3} py={2} borderTop="1px solid" borderColor="gray.100">
          <Box minW={0}>
            <Flex align="center" gap={2} flexWrap="wrap">
              <Text fontSize="sm" color="gray.800" lang="en">{l.label}</Text>
              <Flag flag={l.flag} m={m} />
            </Flex>
            {l.full !== null && <Text fontSize="xs" color="gray.500" mt={0.5}>{m.share(usd(l.full), l.share)}</Text>}
          </Box>
          <Text fontSize="sm" color="gray.800" sx={TABULAR} flexShrink={0}>{usd(l.amount)}</Text>
        </Flex>
      ))}
      <Row label={m.total} amount={next.spent} strong />
    </Box>
  );
}

// ── Month by month ─────────────────────────────────────────────────

/** A round top for the one axis: 1, 2 or 5 times a power of ten. */
const niceTop = (max: number) => {
  if (max <= 0) return 10;
  const p = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 5, 10].map((k) => k * p).find((v) => v >= max) as number;
};

/**
 * Every month since the first: one y-axis from 0 with round ticks, bars of
 * what is known (solid) under what was estimated (a paler step of the same
 * hue), month names first, middle and last, a title on each bar. A tap on a
 * bar opens its month. The same months as a table, folded under it.
 */
function MonthChart({ months, chosen, onPick, m, locale }: {
  months: MoneyMonthTotal[]; chosen: string; onPick: (month: string) => void; m: AdminT['money']; locale: string;
}) {
  const [table, setTable] = useState(false);
  const series = [...months].reverse();
  const top = niceTop(Math.max(0, ...series.map((x) => x.out)));
  const total = series.reduce((t, x) => t + x.out, 0);
  const mid = Math.floor((series.length - 1) / 2);
  const labelled = new Set([0, mid, series.length - 1]);
  const guessOf = (x: MoneyMonthTotal) => Math.max(0, Math.round((x.out - x.known) * 100) / 100);
  const short = (mm: string) => shortMonth(mm, locale);
  return (
    <Box>
      <Flex gap={2} align="stretch">
        <Flex direction="column" justify="space-between" h="140px" fontSize="2xs" color="gray.500" textAlign="right" sx={TABULAR} flexShrink={0} aria-hidden>
          <Text lineHeight="1">{usd(top)}</Text>
          <Text lineHeight="1">{usd(top / 2)}</Text>
          <Text lineHeight="1">{usd(0)}</Text>
        </Flex>
        <Box flex="1" minW={0}>
          <Box
            role="img"
            aria-label={m.chartAria(shortMonth(series[0].month, locale), shortMonth(series[series.length - 1].month, locale), usd(total))}
            position="relative"
            h="140px"
            borderBottom="1px solid"
            borderColor="gray.300"
            data-testid="money-chart"
          >
            <Box position="absolute" left={0} right={0} top="50%" borderTop="1px dashed" borderColor="gray.200" aria-hidden />
            <Flex position="absolute" inset={0} align="flex-end" gap="2px">
              {series.map((x) => {
                const guess = guessOf(x);
                const known = Math.min(x.known, x.out);
                return (
                  <Flex
                    key={x.month}
                    flex="1"
                    h="100%"
                    direction="column"
                    justify="flex-end"
                    align="center"
                    cursor="pointer"
                    onClick={() => onPick(x.month)}
                    title={m.barTitle(monthName(x.month, locale), usd(x.out), usd(known), usd(guess), usd(x.made))}
                    bg={x.month === chosen ? 'gray.100' : undefined}
                    borderTopRadius="3px"
                  >
                    <Box w="70%" maxW="22px" h={`${(guess / top) * 100}%`} bg={TONES.owed.bg} border={guess > 0 ? '1px solid' : undefined} borderColor={TONES.owed.solid} borderBottom="none" borderTopRadius="3px" />
                    <Box w="70%" maxW="22px" h={`${(known / top) * 100}%`} minH={known > 0 ? '2px' : 0} bg={TONES.owed.solid} borderTopRadius={guess > 0 ? 0 : '3px'} />
                  </Flex>
                );
              })}
            </Flex>
          </Box>
          <Flex gap="2px" mt={1}>
            {series.map((x, i) => (
              <Text key={x.month} flex="1" minW={0} textAlign="center" fontSize="2xs" color="gray.500" whiteSpace="nowrap" overflow="visible">
                {labelled.has(i) ? short(x.month) : ''}
              </Text>
            ))}
          </Flex>
        </Box>
      </Flex>
      <HStack spacing={4} mt={3} fontSize="xs" color="gray.600" flexWrap="wrap">
        <HStack spacing={1.5}><Box boxSize="10px" borderRadius="2px" bg={TONES.owed.solid} /><Text>{m.legendKnown}</Text></HStack>
        <HStack spacing={1.5}><Box boxSize="10px" borderRadius="2px" bg={TONES.owed.bg} border="1px solid" borderColor={TONES.owed.solid} /><Text>{m.legendGuess}</Text></HStack>
      </HStack>
      <Box mt={3}>
        <CTAButton variant="outline" size="sm" h="44px" onClick={() => setTable((v) => !v)}>
          {table ? m.hideTable : m.showTable}
        </CTAButton>
      </Box>
      {table && (
        <Box as="table" w="100%" mt={3} fontSize="sm" sx={{ ...TABULAR, borderCollapse: 'collapse', '& td, & th': { py: 2, borderTop: '1px solid', borderColor: 'gray.100' } }} data-testid="money-months-table">
          <Box as="thead">
            <Box as="tr" color="gray.600" fontSize="xs">
              <Box as="th" textAlign="left" fontWeight="500">{m.colMonth}</Box>
              <Box as="th" textAlign="right" fontWeight="500">{m.colOut}</Box>
              <Box as="th" textAlign="right" fontWeight="500">{m.colIn}</Box>
              <Box as="th" textAlign="right" fontWeight="500">{m.colState}</Box>
            </Box>
          </Box>
          <Box as="tbody">
            {months.map((x) => (
              <Box as="tr" key={x.month} fontWeight={x.month === chosen ? '500' : '400'}>
                <Box as="td">{shortMonth(x.month, locale)}</Box>
                <Box as="td" textAlign="right">{usd(x.out)}</Box>
                <Box as="td" textAlign="right">{usd(x.made)}</Box>
                <Box as="td" textAlign="right" color="gray.600" fontSize="xs">{x.current ? m.stateNow : x.closed ? m.stateClosed : m.stateOpen}</Box>
              </Box>
            ))}
          </Box>
        </Box>
      )}
    </Box>
  );
}

// ── What we pay now, and what we used to pay ───────────────────────

function History({ history, m, locale }: { history: MoneyHistory; m: AdminT['money']; locale: string }) {
  const per = (p: MoneyRepeats | null) => (p ? ` ${m.per[p]}` : '');
  return (
    <SimpleGrid columns={{ base: 1, lg: 2 }} spacingX={6} spacingY={5}>
      <Box minW={0}>
        <Text as="h3" fontSize="xs" color="gray.600" textTransform="uppercase" letterSpacing="0.06em" fontWeight="500" mb={1}>{m.changesTitle}</Text>
        {history.changes.length === 0 ? (
          <Text fontSize="sm" color="gray.500">{m.noChanges}</Text>
        ) : (
          history.changes.slice(0, 30).map((c, i) => (
            <Flex key={`${c.day}-${i}`} gap={3} py={2} borderTop="1px solid" borderColor="gray.100" align="flex-start" data-testid="money-change">
              <Text fontSize="xs" color="gray.600" w="88px" flexShrink={0} sx={TABULAR} pt="2px">{shortDay(c.day, locale)}</Text>
              <Box minW={0} flex="1">
                <Text fontSize="sm" color="gray.800" lang="en">{c.service}</Text>
                <Text fontSize="xs" color="gray.600" lineHeight="1.45" lang="en">{c.what}</Text>
              </Box>
              {(c.before !== null || c.after !== null) && (
                <Text fontSize="xs" color="gray.700" sx={TABULAR} flexShrink={0} textAlign="right" pt="2px">
                  {c.before !== null ? usd(c.before) : ''}
                  {c.before !== null && c.after !== null ? ' → ' : ''}
                  {c.after !== null ? usd(c.after) : ''}
                  {per(c.per)}
                </Text>
              )}
            </Flex>
          ))
        )}
      </Box>
      <Box minW={0}>
        <Text as="h3" fontSize="xs" color="gray.600" textTransform="uppercase" letterSpacing="0.06em" fontWeight="500" mb={1}>{m.pricesTitle}</Text>
        {history.prices.length === 0 ? (
          <Text fontSize="sm" color="gray.500">{m.noPrices}</Text>
        ) : (
          history.prices.map((g) => (
            <Box key={g.service} py={2} borderTop="1px solid" borderColor="gray.100">
              <Text fontSize="sm" color="gray.800" lang="en">{g.name}</Text>
              {g.rows.map((r) => (
                <Flex key={r.id} justify="space-between" gap={3} fontSize="xs" color={r.ends ? 'gray.500' : 'gray.700'} mt={0.5} sx={TABULAR}>
                  <Text>{r.ends ? m.fromTo(shortDay(r.starts, locale), shortDay(r.ends, locale)) : m.since(shortDay(r.starts, locale))}</Text>
                  <Text flexShrink={0}>
                    {usd(r.amount)}{per(r.repeats)}{r.share_percent < 100 ? `, ${r.share_percent}%` : ''}{r.flag === 'estimated' ? ` (${lower(m.flags.estimated)})` : ''}
                  </Text>
                </Flex>
              ))}
            </Box>
          ))
        )}
      </Box>
    </SimpleGrid>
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
              <Text fontSize="sm" color="gray.800" lang="en">{p.name}</Text>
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
              {MONEY_PROVIDERS.filter((p) => p.paidBy === undefined || p.key === d.provider).map((p) => (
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

/** Ending a typed cost asks what happened, so its last month can say so. */
function EndForm({ cost, m, onClose, onSave }: { cost: MoneyCostRow; m: AdminT['money']; onClose: () => void; onSave: (howWhy: string) => Promise<void> }) {
  const [howWhy, setHowWhy] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const f = m.endForm;
  const save = async () => {
    setSaving(true);
    setError('');
    try {
      await onSave(howWhy.trim());
    } catch (e) {
      setError(e instanceof Error && e.message !== 'failed' ? e.message : m.saveFailed);
      setSaving(false);
    }
  };
  return (
    <MobileSheetModal
      isOpen
      onClose={onClose}
      title={f.title}
      footer={
        <MobileSheetFooter>
          <CTAButton variant="ghost" size="md" onClick={onClose}>{m.form.cancel}</CTAButton>
          <CTAButton variant="solid" size="md" onClick={() => void save()} isLoading={saving} isDisabled={howWhy.trim().length < 3}>
            {m.end}
          </CTAButton>
        </MobileSheetFooter>
      }
    >
      <VStack align="stretch" spacing={4} pb={2} data-testid="money-end-form">
        {error && <AdminNotice mb={0}>{error}</AdminNotice>}
        <Text fontSize="sm" color="gray.800" lang="en">{cost.label}, {usd(cost.amount)}</Text>
        <Text fontSize="sm" color="gray.600">{f.body}</Text>
        <Field label={f.howWhy} hint={f.hint}>
          <Textarea value={howWhy} onChange={(e) => setHowWhy(e.target.value)} maxLength={300} rows={3} autoFocus />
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
