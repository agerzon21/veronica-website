/**
 * Analytics: how the website is doing, in one scroll. Menu, Analytics.
 *
 * Read top to bottom it answers, in order: how many people came, what that
 * turned into, what they tapped, where they came from, what they looked at,
 * and who they are. Visitors come from Google Analytics, search words from
 * Google Search Console, inquiries and bookings from our own database
 * (api/admin/_analytics.ts). Each of the three can be missing on its own, and
 * what is left still shows.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Box, Code, Flex, HStack, Icon, IconButton, ListItem, OrderedList, SimpleGrid, Spinner, Text, VStack } from '@chakra-ui/react';
import AdminCard from './ui/AdminCard';
import CTAButton from './ui/CTAButton';
import PillButton from './ui/PillButton';
import { formatMoney } from './adminClients';
import { easternToday } from '../data/tax-calendar';
import { useAdminLang, type AdminT } from '../i18n/admin';
import FaCopy from '../icons/fa/FaCopy';
import FaExternalLinkAlt from '../icons/fa/FaExternalLinkAlt';
import FaSyncAlt from '../icons/fa/FaSyncAlt';

type ConnectState = 'ok' | 'api_off' | 'no_access' | 'error';

interface Named {
  name: string;
  value: number;
  people?: number;
}

interface Totals {
  visitors: number;
  newVisitors: number;
  visits: number;
  views: number;
  engaged: number;
  seconds: number;
}

interface Traffic {
  now: number;
  contactPeople: number;
  totals: Totals;
  before: Totals;
  daily: { date: string; visitors: number; views: number }[];
  pages: Named[];
  landings: Named[];
  channels: Named[];
  sources: Named[];
  devices: Named[];
  places: Named[];
  countries: Named[];
  events: Record<string, { count: number; people: number; before: number }>;
  weekdays: number[];
  hours: number[];
}

interface Search {
  clicks: number;
  shown: number;
  position: number;
  queries: { name: string; clicks: number; shown: number; position: number }[];
}

interface Business {
  inquiries: number;
  inquiriesBefore: number;
  byType: Named[];
  dms: number;
  dmsBefore: number;
  booked: number;
  bookedBefore: number;
  bookedValue: number;
  bookedValueBefore: number;
}

interface Report {
  days: number;
  traffic: { state: ConnectState; data?: Traffic };
  search: { state: ConnectState; data?: Search };
  business: Business;
  setup?: { email: string; project: string };
}

const RANGES = [7, 28, 90, 365] as const;
/** Deep enough to read against white; the signature gold is decorative only. */
const MARK = 'brand.field';
const MARK_VAR = 'var(--chakra-colors-brand-field)';

/** Below this many the percentage says more about chance than about the site. */
const ENOUGH_TO_COMPARE = 10;

const n0 = (n: number) => Math.round(n).toLocaleString('en-US');
const pct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : '');
const minutes = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

export default function AdminAnalytics({ adminPassword }: { adminPassword: string }) {
  const { t, lang } = useAdminLang();
  const a = t.analytics;
  const [days, setDays] = useState<number>(28);
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  // Tapping 7 then 90 must never end on whichever answer happened to be slower.
  const latest = useRef(0);

  const load = useCallback(async () => {
    const mine = ++latest.current;
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/admin/analytics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: adminPassword, days }),
      });
      const data = await res.json();
      if (mine !== latest.current) return;
      if (!data.success) throw new Error(data.error || 'failed');
      setReport(data as Report);
    } catch {
      if (mine === latest.current) setError(a.loadFailed);
    } finally {
      if (mine === latest.current) setLoading(false);
    }
  }, [adminPassword, days, a.loadFailed]);

  useEffect(() => {
    void load();
  }, [load]);

  const traffic = report?.traffic.data;
  const search = report?.search.data;
  const own = report?.business;

  return (
    <Box maxW="1000px" mx="auto">
      <Flex align="flex-end" justify="space-between" mb={{ base: 5, md: 6 }} gap={3}>
        <VStack align="flex-start" spacing={1} minW={0}>
          <Text fontSize="xs" fontWeight="500" textTransform="uppercase" letterSpacing="0.25em" color="brand.accent">
            {t.common.adminKicker}
          </Text>
          <Text as="h1" fontSize={{ base: 'xl', md: '2xl' }} fontWeight="300" color="gray.800" m={0}>
            {a.tabTitle}
          </Text>
          <Text fontSize="sm" color="gray.500" fontWeight="300">
            {traffic ? a.rightNow(traffic.now) : a.subtitle}
          </Text>
        </VStack>
        <IconButton
          aria-label={a.refreshAria}
          icon={<Icon as={FaSyncAlt} boxSize={4} />}
          onClick={() => void load()}
          variant="ghost"
          size="md"
          minW="44px"
          minH="44px"
          color="gray.500"
          _hover={{ color: 'brand.accent' }}
          flexShrink={0}
        />
      </Flex>

      <SimpleGrid columns={4} spacing={2} mb={{ base: 4, md: 5 }} maxW={{ base: '100%', md: '420px' }}>
        {RANGES.map((r) => (
          <PillButton key={r} label={a.ranges[r]} ariaLabel={a.rangeAria(r)} isActive={days === r} onClick={() => setDays(r)} />
        ))}
      </SimpleGrid>

      {error && (
        <Box bg="red.50" border="1px solid" borderColor="red.200" p={3} mb={4} borderRadius="sm">
          <Text fontSize="sm" color="red.700">{error}</Text>
        </Box>
      )}

      {!report ? (
        loading && <Spinner color="brand.accent" />
      ) : (
        // The last answer stays on screen, dimmed, while the next one loads.
        <Box opacity={loading ? 0.5 : 1} transition="opacity 0.15s" aria-busy={loading}>
          <ConnectCard report={report} a={a} />

          <Tiles traffic={traffic} own={own!} days={report.days} a={a} />

          {traffic && (
            <AdminCard>
              <Heading title={a.dailyTitle} note={report.days > 90 ? a.weeklyNote : undefined} />
              <VisitorsChart daily={traffic.daily} days={report.days} lang={lang} a={a} />
            </AdminCard>
          )}

          {traffic && (
            <AdminCard>
              <Heading title={a.funnelTitle} note={a.funnelNote} />
              <Funnel
                steps={[
                  { name: a.funnel.visited, value: traffic.totals.visitors },
                  { name: a.funnel.contact, value: traffic.contactPeople },
                  { name: a.funnel.started, value: traffic.events.inquiry_start?.people ?? 0, note: a.countedSince },
                  { name: a.funnel.sent, value: own!.inquiries },
                  { name: a.funnel.booked, value: own!.booked, note: a.funnel.bookedNote },
                ]}
              />
            </AdminCard>
          )}

          <SimpleGrid columns={{ base: 1, md: 2 }} spacingX={5} alignItems="start">
            {traffic && (
              <ListCard
                title={a.clicksTitle}
                note={a.countedSince}
                empty={a.noClicks}
                rows={Object.entries(traffic.events)
                  .filter(([k, v]) => k.startsWith('click_') && v.count > 0)
                  .map(([k, v]) => ({ name: a.clicks[k.slice(6) as keyof typeof a.clicks] ?? k, value: v.count }))
                  .sort((x, y) => y.value - x.value)}
                a={a}
              />
            )}
            <ListCard
              title={a.inquiriesTitle}
              empty={a.noInquiries}
              rows={own!.byType.map((r) => ({ name: r.name || a.unknown, value: r.value }))}
              a={a}
            />
            {traffic && (
              <>
                <ListCard
                  title={a.channelsTitle}
                  note={a.channelsNote}
                  rows={traffic.channels.map((r) => ({ ...r, name: a.channels[r.name as keyof typeof a.channels] ?? r.name }))}
                  share
                  a={a}
                />
                <ListCard
                  title={a.sourcesTitle}
                  rows={traffic.sources.map((r) => ({ ...r, name: r.name === '(direct)' ? a.direct : r.name }))}
                  a={a}
                />
              </>
            )}
          </SimpleGrid>

          {search && <SearchCard search={search} a={a} />}

          {traffic && (
            <>
              <SimpleGrid columns={{ base: 1, md: 2 }} spacingX={5} alignItems="start">
                <ListCard title={a.pagesTitle} note={a.pagesNote} rows={traffic.pages.map((r) => ({ ...r, name: pageName(r.name, t) }))} a={a} />
                <ListCard title={a.landingsTitle} note={a.landingsNote} rows={traffic.landings.map((r) => ({ ...r, name: pageName(r.name, t) }))} a={a} />
                <ListCard title={a.placesTitle} note={a.placesNote} rows={traffic.places.map((r) => ({ ...r, name: r.name || a.unknown }))} a={a} />
                <Box>
                  <ListCard
                    title={a.devicesTitle}
                    rows={traffic.devices.map((r) => ({ ...r, name: a.devices[r.name as keyof typeof a.devices] ?? r.name }))}
                    share
                    a={a}
                  />
                  <ListCard title={a.countriesTitle} rows={traffic.countries.map((r) => ({ ...r, name: r.name === '(not set)' ? a.unknown : r.name }))} a={a} />
                </Box>
              </SimpleGrid>
              <SimpleGrid columns={{ base: 1, md: 2 }} spacingX={5} alignItems="start">
                <AdminCard>
                  <Heading title={a.weekdaysTitle} />
                  <Columns values={traffic.weekdays} label={a.weekday} tick={a.weekday} unit={a.visitorsUnit} />
                </AdminCard>
                <AdminCard>
                  <Heading title={a.hoursTitle} />
                  <Columns values={traffic.hours} label={a.hour} tick={(i) => (i % 6 === 0 ? a.hour(i) : '')} unit={a.visitorsUnit} />
                </AdminCard>
              </SimpleGrid>
              <Text fontSize="xs" color="gray.500" lineHeight="1.6">
                {a.footnote}
              </Text>
            </>
          )}
        </Box>
      )}
    </Box>
  );
}

// ── Page names ────────────────────────────────────────────────────────

const words = (slug: string) => {
  const s = slug.replace(/-/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
};

function pageName(path: string, t: AdminT): string {
  if (!path || path === '(not set)') return t.analytics.unknown;
  const clean = path.replace(/(.)\/+$/, '$1');
  const known = t.analytics.pageNames[clean as keyof typeof t.analytics.pageNames];
  if (known) return known;
  const [, section, one, two] = clean.split('/');
  const category = t.gallery.categoryNames[one as keyof typeof t.gallery.categoryNames] ?? words(one ?? '');
  if (section === 'gallery' && one) return `${t.nav.gallery}: ${category}`;
  if (section === 'photo' && two) return `${t.analytics.photo}: ${words(two)}`;
  if (section === 'journal' && one) return `${t.nav.journal}: ${words(one)}`;
  return clean;
}

// ── Pieces ────────────────────────────────────────────────────────────

function Heading({ title, note }: { title: string; note?: string }) {
  return (
    <Box mb={4}>
      <Text as="h2" fontSize="md" fontWeight="400" color="gray.800" m={0}>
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

/** Which Google steps are left. Only Alex gets the steps; Vero gets one line. */
function ConnectCard({ report, a }: { report: Report; a: AdminT['analytics'] }) {
  const { traffic, search, setup } = report;
  const [copied, setCopied] = useState(false);
  if (traffic.state === 'ok' && search.state === 'ok') return null;
  if (!setup) {
    return traffic.state === 'ok' ? null : (
      <AdminCard>
        <Text fontSize="sm" color="gray.600">{a.connect.waiting}</Text>
      </AdminCard>
    );
  }
  const apisOff = traffic.state === 'api_off' || search.state === 'api_off';
  const broken = traffic.state === 'error' || search.state === 'error';
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(setup.email);
      setCopied(true);
    } catch {
      // The address is on the screen and selectable either way.
    }
  };
  return (
    <AdminCard borderColor="brand.accent">
      <Heading title={a.connect.title} note={a.connect.body} />
      {broken && <Text fontSize="sm" color="red.700" mb={3}>{a.connect.broken}</Text>}
      <OrderedList spacing={4} ml={5} fontSize="sm" color="gray.700" lineHeight="1.6">
        {apisOff && (
          <ListItem>
            <Text mb={2}>{a.connect.step1}</Text>
            <CTAButton
              href={`https://console.cloud.google.com/flows/enableapi?apiid=analyticsdata.googleapis.com,analyticsadmin.googleapis.com,searchconsole.googleapis.com&project=${encodeURIComponent(setup.project)}`}
              variant="outline"
              size="sm"
              icon={FaExternalLinkAlt}
            >
              {a.connect.step1Link}
            </CTAButton>
          </ListItem>
        )}
        {traffic.state !== 'ok' && (
          <ListItem>
            <Text mb={2}>{a.connect.step2}</Text>
            <CTAButton href="https://analytics.google.com/analytics/web/#/admin" variant="outline" size="sm" icon={FaExternalLinkAlt}>
              {a.connect.step2Link}
            </CTAButton>
          </ListItem>
        )}
        {search.state !== 'ok' && (
          <ListItem>
            <Text mb={2}>{a.connect.step3}</Text>
            <CTAButton href="https://search.google.com/search-console/users" variant="outline" size="sm" icon={FaExternalLinkAlt}>
              {a.connect.step3Link}
            </CTAButton>
          </ListItem>
        )}
      </OrderedList>
      <Box mt={5} pt={4} borderTop="1px solid" borderColor="gray.100">
        <Text fontSize="xs" color="gray.500" mb={2}>{a.connect.address}</Text>
        <Flex gap={3} align="center" flexWrap="wrap">
          <Code fontSize="xs" bg="gray.50" px={2} py={1} wordBreak="break-all" userSelect="all">{setup.email}</Code>
          <CTAButton variant="ghost" size="sm" icon={FaCopy} onClick={() => void copy()}>
            {copied ? a.connect.copied : a.connect.copy}
          </CTAButton>
        </Flex>
      </Box>
    </AdminCard>
  );
}

function Tiles({ traffic, own, days, a }: { traffic?: Traffic; own: Business; days: number; a: AdminT['analytics'] }) {
  const change = (now: number, before: number) => {
    if (before < ENOUGH_TO_COMPARE) return a.beforeCount(n0(before), days);
    const p = Math.round(((now - before) / before) * 100);
    return p === 0 ? a.same(days) : p > 0 ? a.up(p, days) : a.down(-p, days);
  };
  const tiles: { label: string; value: string; note: string }[] = [
    ...(traffic
      ? [
          { label: a.tiles.visitors, value: n0(traffic.totals.visitors), note: change(traffic.totals.visitors, traffic.before.visitors) },
          { label: a.tiles.visits, value: n0(traffic.totals.visits), note: change(traffic.totals.visits, traffic.before.visits) },
          { label: a.tiles.views, value: n0(traffic.totals.views), note: change(traffic.totals.views, traffic.before.views) },
          { label: a.tiles.newVisitors, value: n0(traffic.totals.newVisitors), note: change(traffic.totals.newVisitors, traffic.before.newVisitors) },
          { label: a.tiles.time, value: minutes(traffic.totals.seconds), note: a.tiles.timeNote },
          { label: a.tiles.engaged, value: `${Math.round(traffic.totals.engaged * 100)}%`, note: a.tiles.engagedNote },
        ]
      : []),
    { label: a.tiles.inquiries, value: n0(own.inquiries), note: change(own.inquiries, own.inquiriesBefore) },
    { label: a.tiles.dms, value: n0(own.dms), note: change(own.dms, own.dmsBefore) },
    { label: a.tiles.booked, value: n0(own.booked), note: change(own.booked, own.bookedBefore) },
    {
      label: a.tiles.bookedValue,
      value: formatMoney(own.bookedValue),
      note: a.beforeCount(formatMoney(own.bookedValueBefore), days),
    },
  ];
  return (
    <SimpleGrid columns={{ base: 2, md: traffic ? 5 : 4 }} spacing={{ base: 2, md: 3 }} mb={{ base: 4, md: 5 }}>
      {tiles.map((tile) => (
        <Box key={tile.label} bg="white" border="1px solid" borderColor="gray.200" borderRadius="sm" p={{ base: 3, md: 4 }} data-testid="tile">
          <Text fontSize="xs" color="gray.600" lineHeight="1.35">{tile.label}</Text>
          <Text fontSize="2xl" fontWeight="400" color="gray.800" lineHeight="1.3" mt={1}>{tile.value}</Text>
          <Text fontSize="xs" color="gray.500" lineHeight="1.4" mt={1}>{tile.note}</Text>
        </Box>
      ))}
    </SimpleGrid>
  );
}

const SHORT_LIST = 8;

function ListCard({
  title,
  note,
  rows,
  empty,
  share = false,
  a,
}: {
  title: string;
  note?: string;
  rows: Named[];
  empty?: string;
  /** Show each row as its share of the whole. Only where the rows ARE the whole. */
  share?: boolean;
  a: AdminT['analytics'];
}) {
  const [all, setAll] = useState(false);
  const max = Math.max(1, ...rows.map((r) => r.value));
  const total = rows.reduce((s, r) => s + r.value, 0);
  const shown = all ? rows : rows.slice(0, SHORT_LIST);
  return (
    <AdminCard data-testid="list-card">
      <Heading title={title} note={note} />
      {rows.length === 0 ? (
        <Text fontSize="sm" color="gray.500">{empty ?? a.nothingYet}</Text>
      ) : (
        <VStack as="ul" align="stretch" spacing={3} listStyleType="none" m={0}>
          {shown.map((r, i) => (
            <Box as="li" key={`${r.name}-${i}`}>
              <Flex justify="space-between" align="baseline" gap={3}>
                <Text fontSize="sm" color="gray.700" minW={0} noOfLines={1} title={r.name}>{r.name}</Text>
                <Text fontSize="sm" color="gray.800" flexShrink={0} sx={{ fontVariantNumeric: 'tabular-nums' }}>
                  {n0(r.value)}
                  {share && <Text as="span" color="gray.500"> · {pct(r.value, total)}</Text>}
                </Text>
              </Flex>
              <Bar value={r.value} max={max} />
            </Box>
          ))}
        </VStack>
      )}
      {rows.length > SHORT_LIST && (
        <Box mt={3}>
          <CTAButton variant="ghost" size="sm" onClick={() => setAll((v) => !v)}>
            {all ? a.showFewer : a.showAll(rows.length)}
          </CTAButton>
        </Box>
      )}
    </AdminCard>
  );
}

function Bar({ value, max }: { value: number; max: number }) {
  return (
    <Box h="6px" bg="gray.100" mt={1.5} borderRightRadius="4px" aria-hidden>
      <Box h="100%" bg={MARK} borderRightRadius="4px" w={`${Math.max(value > 0 ? 1 : 0, (value / max) * 100)}%`} />
    </Box>
  );
}

function Funnel({ steps }: { steps: { name: string; value: number; note?: string }[] }) {
  const { t } = useAdminLang();
  const max = Math.max(1, steps[0].value);
  return (
    <VStack align="stretch" spacing={4}>
      {steps.map((s, i) => (
        <Box key={s.name} data-testid="funnel-step">
          <Flex justify="space-between" align="baseline" gap={3}>
            <Text fontSize="sm" color="gray.700">{s.name}</Text>
            <Text fontSize="sm" color="gray.800" flexShrink={0} sx={{ fontVariantNumeric: 'tabular-nums' }}>
              {n0(s.value)}
              {i > 0 && max > 1 && (
                <Text as="span" color="gray.500"> · {t.analytics.ofVisitors(((s.value / max) * 100).toFixed(1).replace(/\.0$/, ''))}</Text>
              )}
            </Text>
          </Flex>
          <Bar value={Math.min(s.value, max)} max={max} />
          {s.note && <Text fontSize="xs" color="gray.500" mt={1}>{s.note}</Text>}
        </Box>
      ))}
    </VStack>
  );
}

function SearchCard({ search, a }: { search: Search; a: AdminT['analytics'] }) {
  const [all, setAll] = useState(false);
  const rows = all ? search.queries : search.queries.slice(0, 10);
  return (
    <AdminCard>
      <Heading title={a.searchTitle} note={a.searchNote} />
      <Text fontSize="sm" color="gray.700" mb={4}>
        {a.searchTotals(n0(search.shown), n0(search.clicks), search.position.toFixed(1))}
      </Text>
      {rows.length > 0 && (
        <Box as="table" w="100%" fontSize="sm" sx={{ borderCollapse: 'collapse', fontVariantNumeric: 'tabular-nums' }}>
          <Box as="thead">
            <Box as="tr" color="gray.500" fontSize="xs">
              <Box as="th" textAlign="left" fontWeight="400" pb={2}>{a.searchCols.query}</Box>
              <Box as="th" textAlign="right" fontWeight="400" pb={2} pl={3}>{a.searchCols.shown}</Box>
              <Box as="th" textAlign="right" fontWeight="400" pb={2} pl={3}>{a.searchCols.clicks}</Box>
              <Box as="th" textAlign="right" fontWeight="400" pb={2} pl={3}>{a.searchCols.position}</Box>
            </Box>
          </Box>
          <Box as="tbody" color="gray.700">
            {rows.map((q) => (
              <Box as="tr" key={q.name} borderTop="1px solid" borderColor="gray.100">
                <Box as="td" py={2} wordBreak="break-word">{q.name}</Box>
                <Box as="td" py={2} pl={3} textAlign="right">{n0(q.shown)}</Box>
                <Box as="td" py={2} pl={3} textAlign="right">{n0(q.clicks)}</Box>
                <Box as="td" py={2} pl={3} textAlign="right">{q.position.toFixed(1)}</Box>
              </Box>
            ))}
          </Box>
        </Box>
      )}
      {search.queries.length > 10 && (
        <Box mt={3}>
          <CTAButton variant="ghost" size="sm" onClick={() => setAll((v) => !v)}>
            {all ? a.showFewer : a.showAll(search.queries.length)}
          </CTAButton>
        </Box>
      )}
    </AdminCard>
  );
}

// ── Charts ────────────────────────────────────────────────────────────

interface Point {
  from: string;
  to: string;
  visitors: number;
  views: number;
}

const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Every day in the range, including the empty ones Google leaves out. */
function toPoints(daily: Traffic['daily'], days: number): Point[] {
  const by = new Map(daily.map((d) => [d.date, d]));
  const today = easternToday();
  const all: Point[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const date = addDays(today, -i);
    all.push({ from: date, to: date, visitors: by.get(date)?.visitors ?? 0, views: by.get(date)?.views ?? 0 });
  }
  // Before the site was measured there is nothing to draw a flat line through.
  const first = all.findIndex((p) => p.views > 0);
  const real = first > 0 && days > 90 ? all.slice(first) : all;
  if (days <= 90) return real;
  const weeks: Point[] = [];
  // Counted back from today, so the last point is always a whole week.
  for (let end = real.length; end > 0; end -= 7) {
    const w = real.slice(Math.max(0, end - 7), end);
    if (w.length < 7) break;
    weeks.unshift({
      from: w[0].from,
      to: w[w.length - 1].to,
      visitors: w.reduce((s, p) => s + p.visitors, 0),
      views: w.reduce((s, p) => s + p.views, 0),
    });
  }
  return weeks;
}

/** A round number at or above the tallest point, so the axis reads cleanly. */
function niceTop(max: number): number {
  if (max <= 4) return 4;
  const unit = 10 ** Math.floor(Math.log10(max));
  for (const m of [1, 2, 4, 5, 10]) if (max <= unit * m) return unit * m;
  return unit * 10;
}

const CHART_H = 190;
const PAD = { top: 10, right: 10, bottom: 24, left: 38 };

function VisitorsChart({ daily, days, lang, a }: { daily: Traffic['daily']; days: number; lang: 'en' | 'ru'; a: AdminT['analytics'] }) {
  const points = useMemo(() => toPoints(daily, days), [daily, days]);
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [at, setAt] = useState<number | null>(null);
  const [table, setTable] = useState(false);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => setAt(null), [points]);

  const day = (iso: string) =>
    new Date(`${iso}T12:00:00Z`).toLocaleDateString(lang === 'ru' ? 'ru-RU' : 'en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const when = (p: Point) => (p.from === p.to ? day(p.from) : `${day(p.from)} ${a.to} ${day(p.to)}`);

  const top = niceTop(Math.max(0, ...points.map((p) => p.visitors)));
  const w = Math.max(0, width - PAD.left - PAD.right);
  const h = CHART_H - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (points.length < 2 ? w / 2 : (i / (points.length - 1)) * w);
  const y = (v: number) => PAD.top + h - (v / top) * h;
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.visitors).toFixed(1)}`).join('');
  const last = points.length - 1;

  const nearest = (clientX: number) => {
    const left = box.current?.getBoundingClientRect().left ?? 0;
    const i = Math.round(((clientX - left - PAD.left) / Math.max(1, w)) * last);
    setAt(Math.min(last, Math.max(0, i)));
  };

  if (points.length === 0) return <Text fontSize="sm" color="gray.500">{a.nothingYet}</Text>;
  const hit = at === null ? null : points[at];

  return (
    <Box>
      <Box ref={box} position="relative" h={`${CHART_H}px`} data-testid="visitors-chart">
        {width > 0 && (
          <Box
            as="svg"
            w="100%"
            h="100%"
            display="block"
            role="img"
            tabIndex={0}
            aria-label={a.chartAria(n0(points.reduce((s, p) => s + p.visitors, 0)))}
            // Sideways drags read the chart; up and down still scrolls the page.
            sx={{ touchAction: 'pan-y' }}
            onPointerMove={(e: React.PointerEvent) => nearest(e.clientX)}
            onPointerDown={(e: React.PointerEvent) => nearest(e.clientX)}
            onPointerLeave={() => setAt(null)}
            onBlur={() => setAt(null)}
            onKeyDown={(e: React.KeyboardEvent) => {
              if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
              e.preventDefault();
              setAt((i) => Math.min(last, Math.max(0, (i ?? last) + (e.key === 'ArrowLeft' ? -1 : 1))));
            }}
          >
            {[0, top / 2, top].map((v) => (
              <g key={v}>
                <line x1={PAD.left} x2={width - PAD.right} y1={y(v)} y2={y(v)} stroke="var(--chakra-colors-gray-100)" />
                <text x={PAD.left - 8} y={y(v) + 4} textAnchor="end" fontSize="11" fill="var(--chakra-colors-gray-500)">
                  {n0(v)}
                </text>
              </g>
            ))}
            {[0, last].map((i, k) =>
              k === 1 && last === 0 ? null : (
                <text key={i} x={x(i)} y={CHART_H - 6} textAnchor={k === 0 ? 'start' : 'end'} fontSize="11" fill="var(--chakra-colors-gray-500)">
                  {day(points[i].to)}
                </text>
              ),
            )}
            <path d={`${line}L${x(last)},${y(0)}L${x(0)},${y(0)}Z`} fill={MARK_VAR} opacity={0.1} />
            <path d={line} fill="none" stroke={MARK_VAR} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {at !== null && hit && (
              <>
                <line x1={x(at)} x2={x(at)} y1={PAD.top} y2={y(0)} stroke="var(--chakra-colors-gray-300)" />
                <circle cx={x(at)} cy={y(hit.visitors)} r={5} fill={MARK_VAR} stroke="white" strokeWidth={2} />
              </>
            )}
          </Box>
        )}
        {at !== null && hit && (
          <Box
            position="absolute"
            top={0}
            left={`${Math.min(Math.max(x(at), 70), Math.max(70, width - 70))}px`}
            transform="translateX(-50%)"
            bg="white"
            border="1px solid"
            borderColor="gray.200"
            borderRadius="sm"
            boxShadow="sm"
            px={3}
            py={2}
            pointerEvents="none"
            whiteSpace="nowrap"
            role="status"
          >
            <Text fontSize="sm" fontWeight="500" color="gray.800">{a.visitorsCount(hit.visitors)}</Text>
            <Text fontSize="xs" color="gray.500">{a.viewsCount(hit.views)}</Text>
            <Text fontSize="xs" color="gray.500">{when(hit)}</Text>
          </Box>
        )}
      </Box>
      <Box mt={2}>
        <CTAButton variant="ghost" size="sm" onClick={() => setTable((v) => !v)}>
          {table ? a.hideTable : a.showTable}
        </CTAButton>
      </Box>
      {table && (
        <Box maxH="260px" overflowY="auto" mt={2}>
          <Box as="table" w="100%" fontSize="sm" sx={{ borderCollapse: 'collapse', fontVariantNumeric: 'tabular-nums' }}>
            <Box as="tbody" color="gray.700">
              {[...points].reverse().map((p) => (
                <Box as="tr" key={p.from} borderTop="1px solid" borderColor="gray.100">
                  <Box as="td" py={1.5}>{when(p)}</Box>
                  <Box as="td" py={1.5} textAlign="right">{a.visitorsCount(p.visitors)}</Box>
                  <Box as="td" py={1.5} textAlign="right">{a.viewsCount(p.views)}</Box>
                </Box>
              ))}
            </Box>
          </Box>
        </Box>
      )}
    </Box>
  );
}

/** Days of the week, hours of the day. The line above names the busiest, or the one under the finger. */
function Columns({
  values,
  label,
  tick,
  unit,
}: {
  values: number[];
  label: (i: number) => string;
  tick: (i: number) => string;
  unit: (n: number) => string;
}): ReactNode {
  const { t } = useAdminLang();
  const max = Math.max(...values);
  const busiest = values.indexOf(max);
  const [at, setAt] = useState<number | null>(null);
  if (max <= 0) return <Text fontSize="sm" color="gray.500">{t.analytics.nothingYet}</Text>;
  return (
    <Box>
      <Text fontSize="sm" color="gray.700" mb={3} role="status">
        {at === null ? t.analytics.busiest(label(busiest), unit(max)) : `${label(at)}: ${unit(values[at])}`}
      </Text>
      <HStack align="flex-end" spacing="2px" h="110px" onPointerLeave={() => setAt(null)}>
        {values.map((v, i) => (
          <Flex
            key={i}
            flex="1"
            h="100%"
            align="flex-end"
            justify="center"
            tabIndex={0}
            role="img"
            aria-label={`${label(i)}: ${unit(v)}`}
            onPointerEnter={() => setAt(i)}
            onPointerDown={() => setAt(i)}
            onFocus={() => setAt(i)}
            onBlur={() => setAt(null)}
          >
            <Box
              w="100%"
              maxW="24px"
              h={`${(v / max) * 100}%`}
              minH={v > 0 ? '2px' : 0}
              bg={MARK}
              opacity={at === null || at === i ? 1 : 0.5}
              borderTopRadius="4px"
            />
          </Flex>
        ))}
      </HStack>
      <HStack spacing="2px" mt={1.5}>
        {values.map((_, i) => (
          <Box key={i} flex="1" minW={0} overflow="visible">
            <Text fontSize="11px" color="gray.500" textAlign={values.length > 7 ? 'left' : 'center'} whiteSpace="nowrap">
              {tick(i)}
            </Text>
          </Box>
        ))}
      </HStack>
    </Box>
  );
}
