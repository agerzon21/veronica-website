import { LineSearch } from '../icons/adminLine';
import { TONES, toneOfReason, personTone } from './adminTones';
import {
  Box,
  VStack,
  Text,
  Flex,
  Grid,
  Badge,
  Icon,
  Input,
  InputGroup,
  InputLeftElement,
  useDisclosure,
} from '@chakra-ui/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import FaChevronDown from '../icons/fa/FaChevronDown';
import FaChevronUp from '../icons/fa/FaChevronUp';
import CTAButton from './ui/CTAButton';
import PillButton from './ui/PillButton';
import MobileSheetModal from './ui/MobileSheetModal';
import { useAdminLang } from '../i18n/admin';
import {
  actionOf,
  balanceOf,
  depositOf,
  bookingTotal,
  countFilters,
  eventDayUtc,
  formatDate,
  formatMoney,
  galleryDaysLeft,
  relativeDay,
  todayDayUtc,
  selectCold,
  selectVisible,
  type AdminPortalSummary,
  type ClientFilter,
  type ClientSort,
  type ClientSortKey,
} from './adminClients';
import AdminPageHeader from './ui/AdminPageHeader';
import { PhonePlus } from './AdminNav';

// The booking shape moved into adminClients.ts, where the arithmetic that
// reads it lives. Re-exported from here because this is where every caller
// has always imported it from, and moving an interface is not a reason to
// touch five other files.
export type { AdminPortalSummary } from './adminClients';

interface Props {
  portals: AdminPortalSummary[];
  onNewClient: () => void;
  onOpenPortal: (id: string) => void;
  onRefresh: () => void;
  /** The chip to open on, when Today sent her here for one group. */
  initialFilter?: ClientFilter;
  /**
   * The ids of the rows she can actually see, in the order she sees them.
   *
   * Not optional polish. The client screen's Previous and Next walk the
   * Clients list, and Admin.tsx used to index the raw API array with the
   * comment "AdminDashboard does not sort or filter, so the array order IS
   * what she is looking at". This screen now sorts and filters, so that
   * comment stopped being true, and without this the Next button would walk
   * an order nobody on the other side of the screen can see.
   */
  onVisibleOrderChange?: (ids: string[]) => void;
}

// A new key (2026-10-25) so everyone starts on Needs action once; a sort
// chosen after that is remembered as before.
const SORT_STORAGE_KEY = 'vg:clientsSort2';
// The filter chip is NOT remembered (it was, until 2026-10-19). A chip left on
// "To deliver" or "Unsigned" from last week hid every booking that did not
// fit it, and the list read as missing clients. The sort is still kept: a
// different order never hides anyone.
const FILTER_KEYS: ClientFilter[] = ['all', 'action', 'upcoming', 'owes', 'overpaid', 'unsigned', 'deliver'];
const SORT_KEYS: ClientSortKey[] = ['action', 'agenda', 'date', 'name', 'money'];

const readStoredSort = (): ClientSort => {
  // What needs Vero first (2026-10-25). It used to open on the agenda, and a
  // signed contract with no deposit sat among the rest with a green badge.
  const fallback: ClientSort = { key: 'action', dir: 'asc' };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(SORT_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<ClientSort>;
    if (!SORT_KEYS.includes(parsed.key as ClientSortKey)) return fallback;
    return { key: parsed.key as ClientSortKey, dir: parsed.dir === 'desc' ? 'desc' : 'asc' };
  } catch {
    return fallback;
  }
};

const AdminDashboard = ({
  portals,
  onNewClient,
  onOpenPortal,
  onRefresh,
  initialFilter = 'all',
  onVisibleOrderChange,
}: Props) => {
  const { t, lang } = useAdminLang();
  const [query, setQuery] = useState('');
  const [filter, setFilterState] = useState<ClientFilter>(initialFilter);
  const [sort, setSortState] = useState<ClientSort>(readStoredSort);

  const setFilter = (f: ClientFilter) => setFilterState(f);

  const setSort = (s: ClientSort) => {
    setSortState(s);
    try {
      window.localStorage.setItem(SORT_STORAGE_KEY, JSON.stringify(s));
    } catch {
      // Private-mode Safari throws on every storage access. The screen still works.
    }
  };

  const counts = useMemo(() => countFilters(portals), [portals]);
  const visible = useMemo(
    () => selectVisible(portals, filter, query, sort, lang),
    [portals, filter, query, sort, lang],
  );

  // Bookings that never happened, in their own group under the list.
  const cold = useMemo(() => selectCold(portals, query), [portals, query]);
  const coldTotal = useMemo(() => selectCold(portals, '').length, [portals]);
  const [coldOpen, setColdOpen] = useState(false);

  // Hand the visible order up to the shell, for the client screen's
  // Previous / Next. `visible` is a useMemo, so this fires only when the
  // rows or their order actually change, not on every render.
  const lastSentRef = useRef<string>('');
  useEffect(() => {
    if (!onVisibleOrderChange) return;
    // The open group's rows follow the list, so Previous / Next reach them.
    const ids = [...visible, ...(coldOpen ? cold : [])].map((p) => p.id);
    const stamp = ids.join(',');
    if (stamp === lastSentRef.current) return;
    lastSentRef.current = stamp;
    onVisibleOrderChange(ids);
  }, [visible, cold, coldOpen, onVisibleOrderChange]);

  const clearFilters = () => {
    setFilter('all');
    setQuery('');
  };

  return (
    <Box maxW="admin" mx="auto">
      <AdminPageHeader
        title={t.clients.tabTitle}
        sub={t.clients.portalCountFiltered(portals.length - coldTotal, visible.length)}
        onRefresh={onRefresh}
        refreshLabel={t.common.refresh}
      >
        {/* A computer has this in the side menu already. */}
        <PhonePlus onClick={onNewClient} />
      </AdminPageHeader>

      {portals.length > 0 && (
        <ListControls
          query={query}
          onQuery={setQuery}
          filter={filter}
          onFilter={setFilter}
          counts={counts}
          sort={sort}
          onSort={setSort}
        />
      )}

      <TableView portals={portals} visible={visible} onOpenPortal={onOpenPortal} onClearFilters={clearFilters} />
      {cold.length > 0 && (
        <ColdGroup cold={cold} open={coldOpen} onToggle={() => setColdOpen((o) => !o)} onOpenPortal={onOpenPortal} />
      )}
    </Box>
  );
};

/**
 * "Didn't book": bookings whose date passed more than two weeks ago with no
 * signed contract, no payment and no photos (isCold). Kept, because they are
 * the record of what did not convert, but folded away under the list so the
 * top of the screen is only what needs Vero now. Closed until she opens it.
 */
function ColdGroup({
  cold,
  open,
  onToggle,
  onOpenPortal,
}: {
  cold: AdminPortalSummary[];
  open: boolean;
  onToggle: () => void;
  onOpenPortal: (id: string) => void;
}) {
  const { t } = useAdminLang();
  return (
    <Box mt={{ base: 6, md: 8 }} data-testid="cold-group">
      <Flex
        as="button"
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        w="100%"
        align="center"
        justify="space-between"
        gap={3}
        minH="44px"
        px={{ base: 4, md: 6 }}
        py={3}
        bg="white"
        border="1px solid"
        borderColor="gray.200"
        borderRadius="lg"
        textAlign="left"
        cursor="pointer"
        _hover={{ borderColor: 'brand.accentBorder' }}
        sx={{ WebkitTapHighlightColor: 'transparent' }}
      >
        <Box minW={0}>
          <Text fontSize="sm" fontWeight="500" color="gray.700">
            {t.clients.coldTitle(cold.length)}
          </Text>
          <Text fontSize="xs" color="gray.500" fontWeight="400" mt={0.5}>
            {t.clients.coldBody}
          </Text>
        </Box>
        <Icon as={open ? FaChevronUp : FaChevronDown} boxSize={3} color="gray.500" flexShrink={0} />
      </Flex>
      {open && (
        <Box mt={3} opacity={0.8}>
          <ClientList rows={cold} onOpenPortal={onOpenPortal} />
        </Box>
      )}
    </Box>
  );
}

/**
 * Search, six chips, and a sort control, on the ground color with no card
 * around it.
 *
 * The chips are the point. Their counts are the status summary this screen
 * has never had: how many shoots are coming, how many clients owe money, how
 * many have overpaid, how many contracts are still unsigned, how many
 * galleries are waiting to go out. The Overpaid chip renders only when there
 * is something to report, because a zero there is noise.
 */
function ListControls({
  query,
  onQuery,
  filter,
  onFilter,
  counts,
  sort,
  onSort,
}: {
  query: string;
  onQuery: (v: string) => void;
  filter: ClientFilter;
  onFilter: (f: ClientFilter) => void;
  counts: ReturnType<typeof countFilters>;
  sort: ClientSort;
  onSort: (s: ClientSort) => void;
}) {
  const { t } = useAdminLang();
  const sheet = useDisclosure();

  const chips = FILTER_KEYS.filter((k) => k === 'all' || k === filter || counts[k] > 0);

  return (
    <Box mb={{ base: 4, md: 5 }}>
      <Flex wrap="wrap" align="center" justify="space-between" gap={3}>
        {/* Search and the sort control share one line on a phone. Sort on its
            own row cost a full 44px band for the control she touches least. */}
        <Flex gap={2} align="center" minH="44px" flexShrink={0} w="100%" maxW={{ md: '480px' }}>
          <InputGroup flex="1" minW={0}>
            <InputLeftElement pointerEvents="none" h="44px" w="40px">
              <Icon as={LineSearch} boxSize={4} color="gray.400" />
            </InputLeftElement>
            <Input
              value={query}
              onChange={(e) => onQuery(e.target.value)}
              placeholder={t.clients.search}
              aria-label={t.clients.search}
              type="search"
              bg="white"
              h="44px"
              pl="40px"
              fontSize="sm"
              borderColor="gray.200"
              
            />
          </InputGroup>
          <Box flexShrink={0}>
            <PillButton
              label={<><Box as="span" display={{ base: 'inline', sm: 'none' }}>{t.clients.sortBy[sort.key]}</Box><Box as="span" display={{ base: 'none', sm: 'inline' }}>{t.clients.sortPill(t.clients.sortBy[sort.key])}</Box></>}
              ariaLabel={`${t.clients.sortLabel}: ${t.clients.sortBy[sort.key]}, ${t.clients.sortDir[sort.key][sort.dir]}`}
              icon={sort.dir === 'desc' ? FaChevronDown : FaChevronUp}
              isActive={false}
              fullWidth={false}
              onClick={sheet.onOpen}
            />
          </Box>
        </Flex>

        {/* Scrolls sideways on a phone rather than wrapping to three rows.
            The negative margins let the row bleed to the screen edges so the
            last chip is visibly cut off, which is what tells you to swipe. */}
        <Flex
          gap={2}
          order={1}
          w={{ base: 'calc(100% + 32px)', md: '100%' }}
          align="center"
          alignContent="center"
          flexWrap={{ base: 'nowrap', md: 'wrap' }}
          overflowX={{ base: 'auto', md: 'visible' }}
          mx={{ base: -4, md: 0 }}
          px={{ base: 4, md: 0 }}
          py={{ base: 1, md: 0 }}
          sx={{
            scrollbarWidth: 'none',
            '&::-webkit-scrollbar': { display: 'none' },
          }}
        >
          {chips.map((k) => (
            <Box key={k} flexShrink={0}>
              <PillButton
                label={t.clients.filterCount(t.clients.filters[k], counts[k])}
                isActive={filter === k}
                fullWidth={false}
                onClick={() => onFilter(k)}
              />
            </Box>
          ))}
        </Flex>

      </Flex>

      <MobileSheetModal
        isOpen={sheet.isOpen}
        onClose={sheet.onClose}
        title={t.clients.sortLabel}
        sheet
        desktopSize="sm"
      >
        <VStack align="stretch" spacing={2} pb={2}>
          {SORT_KEYS.map((k) =>
            (['asc', 'desc'] as const).map((dir) => (
              <Box
                key={`${k}-${dir}`}
                as="button"
                type="button"
                onClick={() => {
                  onSort({ key: k, dir });
                  sheet.onClose();
                }}
                w="100%"
                minH="52px"
                px={4}
                textAlign="left"
                borderRadius="md"
                border="1px solid"
                borderColor={sort.key === k && sort.dir === dir ? 'brand.accent' : 'gray.200'}
                bg={sort.key === k && sort.dir === dir ? 'brand.surface' : 'white'}
                color="gray.800"
                fontSize="sm"
                fontWeight="500"
                sx={{ WebkitTapHighlightColor: 'transparent' }}
              >
                {t.clients.sortBy[k]}
                <Text as="span" color="gray.500" fontWeight="400">
                  {' '}
                  {t.clients.sortDir[k][dir]}
                </Text>
              </Box>
            )),
          )}
        </VStack>
      </MobileSheetModal>
    </Box>
  );
}

function TableView({
  portals,
  visible,
  onOpenPortal,
  onClearFilters,
}: {
  portals: AdminPortalSummary[];
  visible: AdminPortalSummary[];
  onOpenPortal: (id: string) => void;
  onClearFilters: () => void;
}) {
  const { t } = useAdminLang();
  // Filtered down to nothing is a different situation from having no clients,
  // and it needs the way out on the screen, not a guess at which chip did it.
  if (visible.length === 0) {
    const none = portals.length === 0;
    return (
      <Box bg="white" borderRadius="lg" border="1px solid" borderColor="gray.200" py={16} px={6} textAlign="center">
        <Text color="gray.500">{none ? t.clients.emptyState : t.clients.noMatches}</Text>
        {!none && (
          <Box mt={4}>
            <CTAButton onClick={onClearFilters} variant="ghost" size="sm">{t.clients.clearFilter}</CTAButton>
          </Box>
        )}
      </Box>
    );
  }
  return <ClientList rows={visible} onOpenPortal={onOpenPortal} />;
}

/** One white card of bookings, a line each on a computer and a short block each on a phone. */
const ClientList = ({ rows, onOpenPortal }: { rows: AdminPortalSummary[]; onOpenPortal: (id: string) => void }) => (
  <Box bg="white" borderRadius="lg" border="1px solid" borderColor="gray.200" overflow="hidden">
    {rows.map((p) => (
      <ClientRow key={p.id} portal={p} onClick={() => onOpenPortal(p.id)} />
    ))}
  </Box>
);

/**
 * A booking on one line: who, when, how far along, and the money. It was a
 * table of six columns with a badge in each, and finding out what a booking
 * needed meant reading all six; now the steps show where it stands and the
 * words under them say what is next.
 */
function ClientRow({ portal, onClick }: { portal: AdminPortalSummary; onClick: () => void }) {
  const { t, lang } = useAdminLang();
  const name = portal.client_display_name || portal.client_email || t.clients.unnamed;
  const when = [formatDate(portal.event_date, lang), relativeDay(portal.event_date, t.clients.when)];
  return (
    <Grid
      as="button"
      type="button"
      onClick={onClick}
      data-portal-row={portal.id}
      w="100%"
      textAlign="left"
      px={{ base: 4, md: 6 }}
      py={4}
      alignItems="center"
      columnGap={{ base: 3, md: 5 }}
      rowGap={3}
      templateColumns={{ base: '44px minmax(0, 1fr)', md: '44px minmax(0, 1.4fr) minmax(0, 0.85fr) minmax(0, 1.2fr) minmax(110px, 0.9fr)' }}
      borderTop="1px solid"
      borderColor="gray.100"
      _first={{ borderTop: 'none' }}
      transition="background 0.15s"
      _active={{ bg: 'gray.50' }}
      sx={{ WebkitTapHighlightColor: 'transparent', '@media (hover: hover)': { '&:hover': { bg: '#fbf9f5' } } }}
    >
      <Initials name={name} />
      <Box minW={0}>
        <Flex align="baseline" justify="space-between" gap={3}>
          <Text fontWeight="500" fontSize="1rem" color="gray.800" noOfLines={1}>{name}</Text>
          <Text display={{ base: 'block', md: 'none' }} fontSize="sm" color="gray.500" flexShrink={0}>{when[0]}</Text>
        </Flex>
        <Flex gap={2} align="center" mt="2px" wrap="wrap">
          {portal.session_type && (
            // A DB value that also travels over the wire, so it stays as it is.
            <Text fontSize="sm" color="gray.500" textTransform="capitalize" noOfLines={1}>{portal.session_type}</Text>
          )}
          {portal.pending_invite && <Badge colorScheme="orange">{t.clients.status.pendingInvite}</Badge>}
          {portal.mode === 'simple' && <Badge colorScheme="gray">{t.clients.status.galleryOnly}</Badge>}
        </Flex>
      </Box>

      <Box display={{ base: 'none', md: 'block' }} minW={0}>
        <Text fontSize="sm" color="gray.800" noOfLines={1}>{when[0]}</Text>
        <Text fontSize="sm" color="gray.500" noOfLines={1}>{when[1]}</Text>
      </Box>

      <Box minW={0} gridColumn={{ base: '1 / -1', md: 'auto' }}>
        <Steps portal={portal} />
      </Box>

      <Box display={{ base: 'none', md: 'block' }} minW={0}>
        <MoneyCell portal={portal} />
      </Box>
    </Grid>
  );
}

/** Initials in a circle: a quick thing to find by, and the same for a client every time. */
const Initials = ({ name }: { name: string }) => {
  const words = name.replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => !/^(the|and|family)$/i.test(w));
  const letters = words.slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  const tone = personTone(name);
  return (
    <Flex align="center" justify="center" boxSize="44px" borderRadius="full" bg={tone.bg} color={tone.fg} fontSize="0.9375rem" fontWeight="500" aria-hidden="true">
      {letters || '?'}
    </Flex>
  );
};

/**
 * Contract, deposit, session, photos: a bar each, filled when done, and under
 * them what the booking needs next. A gallery-only booking has no contract and
 * no deposit, so it has the two steps it has.
 */
function Steps({ portal }: { portal: AdminPortalSummary }) {
  const { t } = useAdminLang();
  const at = eventDayUtc(portal.event_date);
  const steps = [
    ...(portal.mode === 'full'
      ? [
          { key: 'contract', done: portal.contract_status === 'signed' },
          { key: 'deposit', done: portal.contract_status === 'signed' && !depositPending(portal) },
        ]
      : []),
    { key: 'session', done: !!portal.gallery_delivered_at || (at !== null && at < todayDayUtc()) },
    { key: 'photos', done: !!portal.gallery_delivered_at },
  ] as { key: 'contract' | 'deposit' | 'session' | 'photos'; done: boolean }[];
  const action = actionOf(portal);
  const needs =
    action?.reason === 'deposit' ? t.clients.needs.deposit(formatMoney(depositOf(portal).amount))
    : action?.reason === 'balance' ? t.clients.needs.balance(formatMoney(balanceOf(portal) ?? 0))
    : action?.reason === 'unsigned' ? t.clients.needs.unsigned()
    : action?.reason === 'deliver' ? t.clients.needs.deliver()
    : null;
  const calm = portal.contract_status === 'void'
    ? t.clients.status.contract.void
    : [portal.gallery_delivered_at ? t.steps.sent : '', gallerySubLine(portal, t)].filter(Boolean).join(', ') || (steps.every((s) => s.done) ? t.steps.allDone : steps[steps.length - 2].done ? t.steps.photos : t.steps.waitingSession);
  return (
    <Box>
      <Flex gap="4px" aria-label={steps.map((s) => `${t.steps[s.key]}: ${s.done ? t.common.yes : t.common.no}`).join(', ')} role="img">
        {/* Done steps green; the step that needs her in the colour of what it is about. */}
        {steps.map((s) => (
          <Box
            key={s.key}
            flex="1"
            h="5px"
            borderRadius="full"
            bg={s.done ? TONES.money.solid : action && s.key === steps.find((x) => !x.done)?.key ? toneOfReason(action.reason).solid : 'gray.200'}
            title={t.steps[s.key]}
          />
        ))}
      </Flex>
      <Flex mt={2} gap={3} align="center" justify="space-between">
        {needs ? (
          <Text fontSize="sm" fontWeight="500" color={action ? toneOfReason(action.reason).fg : TONES.owed.fg} noOfLines={1} data-testid="needs-line">{needs}</Text>
        ) : (
          <Text fontSize="sm" color="gray.500" noOfLines={1}>{calm}</Text>
        )}
        {/* On a computer the money has a column of its own. */}
        <Box display={{ base: 'block', md: 'none' }} flexShrink={0}><MoneyCell portal={portal} /></Box>
      </Flex>
    </Box>
  );
}

/** The gallery's second line: the countdown, or the fact that a finished
 *  gallery has not been sent yet. */
function gallerySubLine(portal: AdminPortalSummary, t: ReturnType<typeof useAdminLang>['t']): string {
  if (portal.gallery_delivered_at) {
    const daysLeft = galleryDaysLeft(portal);
    return daysLeft !== null && daysLeft >= 0 ? t.clients.status.gallery.daysLeft(daysLeft) : '';
  }
  if (portal.drive_url) return t.clients.galleryNotSent;
  return '';
}

/** Signed, but the retainer is not in: the date is not actually reserved. */
const depositPending = (p: AdminPortalSummary): boolean =>
  p.mode === 'full' && p.contract_status === 'signed' && ['missing', 'partial'].includes(depositOf(p).state);

/**
 * What the client still owes: paid in full, so much of the total, or too much.
 * That last one was once reported as simply "Paid", and the $70 Vero owed back
 * was invisible. A booking with no total (gallery only) shows nothing.
 */
function MoneyCell({ portal }: { portal: AdminPortalSummary }) {
  const { t } = useAdminLang();
  // Before the total check: a free booking usually has no total, and an empty
  // cell is exactly what read as unpaid.
  const total = bookingTotal(portal);
  const left = balanceOf(portal) ?? 0;
  const body = portal.complimentary ? (
    <Badge colorScheme="purple">{t.clients.complimentary}</Badge>
  ) : total === null ? null : left < 0 ? (
    <Badge colorScheme="orange">{t.clients.overpaid(formatMoney(Math.abs(left)))}</Badge>
  ) : left === 0 && total > 0 ? (
    <Badge colorScheme="green">{t.clients.balancePaid(formatMoney(total))}</Badge>
  ) : (
    <Text fontSize="sm" color="gray.500" noOfLines={1} sx={{ fontVariantNumeric: 'tabular-nums' }}>
      <Text as="span" fontWeight="500" color="gray.800">{formatMoney(portal.paid_to_date)}</Text>
      {t.clients.owedOfSuffix(formatMoney(total))}
    </Text>
  );
  return body && <Box data-testid="money-cell" textAlign="right">{body}</Box>;
}

export default AdminDashboard;
