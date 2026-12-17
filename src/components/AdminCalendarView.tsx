import { Box, Flex, Grid, HStack, Icon, Text, useBreakpointValue } from '@chakra-ui/react';
import { useMemo, useState } from 'react';
import FaChevronLeft from '../icons/fa/FaChevronLeft';
import FaChevronRight from '../icons/fa/FaChevronRight';
import { useAdminLang } from '../i18n/admin';
import { balanceOf, eventDayUtc, isSetAside, relativeDay, todayDayUtc, type AdminPortalSummary } from './adminClients';
import AdminIconButton from './ui/AdminIconButton';
import { TONES } from './adminTones';
import AdminPageHeader from './ui/AdminPageHeader';
import CTAButton from './ui/CTAButton';
import Segmented from './ui/Segmented';

/**
 * The calendar: a month at a time, as a grid or as a plain list of its days.
 * A computer opens on the grid and a phone on the list, where a seventh of the
 * screen is too narrow for a name; either can be switched and is remembered.
 */
interface Props {
  portals: AdminPortalSummary[];
  onOpenPortal: (id: string) => void;
}

type Layout = 'month' | 'agenda';
const LAYOUT_KEY = 'vg:calendarView';

/** "2026-08-09", the way event_date is stored, so a cell and a booking match as text. */
const ymd = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const readLayout = (): Layout | null => {
  try {
    const saved = localStorage.getItem(LAYOUT_KEY);
    return saved === 'month' || saved === 'agenda' ? saved : null;
  } catch {
    return null;
  }
};

/** How a booking stands: signed (or a gallery already out), or still waiting on a signature. */
const isReserved = (p: AdminPortalSummary) => p.contract_status === 'signed' || !!p.gallery_delivered_at || p.mode === 'simple';
/** Shot, and still owed for: the one state here that costs money to miss. */
const isUnpaid = (p: AdminPortalSummary) => {
  const at = eventDayUtc(p.event_date);
  return (balanceOf(p) ?? 0) > 0 && at !== null && at <= todayDayUtc();
};

const AdminCalendarView = ({ portals, onOpenPortal }: Props) => {
  const { t, lang } = useAdminLang();
  const locale = lang === 'ru' ? 'ru-RU' : 'en-US';
  const [cursor, setCursor] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [chosen, setChosen] = useState<Layout | null>(readLayout);
  const wide = useBreakpointValue({ base: false, md: true }, { ssr: false, fallback: 'base' }) ?? false;
  const layout = chosen ?? (wide ? 'month' : 'agenda');

  const pick = (v: Layout) => {
    setChosen(v);
    try {
      localStorage.setItem(LAYOUT_KEY, v);
    } catch {
      // Private-mode Safari can throw; the choice still holds for this visit.
    }
  };
  const step = (by: number) => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + by, 1));

  const byDate = useMemo(() => {
    const map = new Map<string, AdminPortalSummary[]>();
    for (const p of portals) {
      // The ones that never happened are not on the calendar.
      if (!p.event_date || isSetAside(p)) continue;
      const key = p.event_date.slice(0, 10);
      map.set(key, [...(map.get(key) ?? []), p]);
    }
    return map;
  }, [portals]);

  // Whole weeks covering the month, so as many rows as it has and no more.
  const cells = useMemo(() => {
    const start = new Date(cursor);
    start.setDate(1 - cursor.getDay());
    const last = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0);
    const weeks = Math.ceil((cursor.getDay() + last.getDate()) / 7);
    return Array.from({ length: weeks * 7 }, (_, i) => {
      const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      return { date, key: ymd(date), inMonth: date.getMonth() === cursor.getMonth() };
    });
  }, [cursor]);

  const days = cells.filter((c) => c.inMonth && byDate.has(c.key));
  const total = days.reduce((n, c) => n + (byDate.get(c.key)?.length ?? 0), 0);
  const month = cursor.toLocaleDateString(locale, { month: 'long' });
  const today = ymd(new Date());
  const onThisMonth = today.slice(0, 7) === ymd(cursor).slice(0, 7);

  const showDay = (key: string) => {
    pick('agenda');
    // After the list has been laid out, or there is nothing to scroll to.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => document.getElementById(`admin-agenda-${key}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' })),
    );
  };

  return (
    <Box maxW="admin" mx="auto" data-testid="admin-calendar">
      <AdminPageHeader title={`${month[0].toUpperCase()}${month.slice(1)} ${cursor.getFullYear()}`} sub={t.calendar.sessions(total)}>
        {!onThisMonth && (
          <CTAButton variant="outline" size="sm" onClick={() => setCursor(new Date(new Date().getFullYear(), new Date().getMonth(), 1))}>
            {t.nav.today}
          </CTAButton>
        )}
        <AdminIconButton icon={FaChevronLeft} label={t.calendar.previous} onClick={() => step(-1)} bg="white" borderWidth="1px" borderColor="gray.200" />
        <AdminIconButton icon={FaChevronRight} label={t.calendar.next} onClick={() => step(1)} bg="white" borderWidth="1px" borderColor="gray.200" />
      </AdminPageHeader>

      <Flex align="center" justify="space-between" gap={3} mb={4} wrap="wrap">
        <Segmented
          value={layout}
          onChange={pick}
          options={[
            { value: 'month', label: t.calendar.month },
            { value: 'agenda', label: t.calendar.list },
          ]}
        />
        <HStack spacing={4} fontSize="sm" color="gray.600" flexWrap="wrap">
          <Key dot={TONES.session.solid} label={t.calendar.reserved} />
          <Key dot={TONES.owed.solid} label={t.calendar.waiting} />
        </HStack>
      </Flex>

      {layout === 'agenda' ? (
        days.length === 0 ? (
          <Box bg="white" border="1px solid" borderColor="gray.200" borderRadius="lg" py={14} textAlign="center" color="gray.500">
            {t.calendar.empty}
          </Box>
        ) : (
          <Box bg="white" border="1px solid" borderColor="gray.200" borderRadius="lg" overflow="hidden">
            {days.map(({ date, key }) => (
              <Flex key={key} id={`admin-agenda-${key}`} gap={{ base: 3, md: 6 }} px={{ base: 4, md: 6 }} py={4} borderTop="1px solid" borderColor="gray.100" _first={{ borderTop: 'none' }} sx={{ scrollMarginTop: '24px' }}>
                <Box w={{ base: '52px', md: '72px' }} flexShrink={0} textAlign="center" color={key === today ? 'brand.accentText' : 'gray.800'}>
                  <Text fontFamily="heading" fontSize={{ base: '2rem', md: '2.375rem' }} lineHeight="1" sx={{ fontVariantNumeric: 'lining-nums' }}>{date.getDate()}</Text>
                  <Text fontSize="xs" color={key === today ? 'brand.accentText' : 'gray.500'} mt={1}>
                    {key === today ? t.nav.today : date.toLocaleDateString(locale, { weekday: 'short' })}
                  </Text>
                </Box>
                <Flex direction="column" gap={2} flex="1" minW={0}>
                  {(byDate.get(key) ?? []).map((p) => (
                    <Session key={p.id} portal={p} onClick={() => onOpenPortal(p.id)} />
                  ))}
                </Flex>
              </Flex>
            ))}
          </Box>
        )
      ) : (
        <Box bg="white" border="1px solid" borderColor="gray.200" borderRadius="lg" overflow="hidden">
          <Grid templateColumns="repeat(7, minmax(0, 1fr))" borderBottom="1px solid" borderColor="gray.200">
            {cells.slice(0, 7).map(({ date, key }) => (
              <Text key={key} fontSize="sm" color="gray.500" textAlign="center" py={2.5}>
                {date.toLocaleDateString(locale, { weekday: 'short' })}
              </Text>
            ))}
          </Grid>
          <Grid templateColumns="repeat(7, minmax(0, 1fr))">
            {cells.map(({ date, key, inMonth }, i) => {
              const events = byDate.get(key) ?? [];
              return (
                <Box key={key} minH={{ base: '74px', md: '118px' }} p={{ base: 1, md: 2 }} bg={inMonth ? 'white' : '#fbf9f5'} borderTop={i >= 7 ? '1px solid' : 'none'} borderLeft={i % 7 ? '1px solid' : 'none'} borderColor="gray.100">
                  <Flex
                    align="center"
                    justify="center"
                    boxSize="26px"
                    mb={1}
                    borderRadius="full"
                    fontSize="sm"
                    fontWeight={key === today ? '600' : '400'}
                    bg={key === today ? 'brand.chosen' : 'transparent'}
                    color={key === today ? 'white' : inMonth ? 'gray.700' : 'gray.400'}
                  >
                    {date.getDate()}
                  </Flex>
                  <Flex direction="column" gap="3px">
                    {events.slice(0, 2).map((p) => (
                      <Chip key={p.id} portal={p} faded={!inMonth} onClick={() => onOpenPortal(p.id)} />
                    ))}
                    {events.length > 2 && (
                      <Box as="button" type="button" onClick={() => showDay(key)} textAlign="left" fontSize="xs" color="brand.accentText" px={1} minH="24px" _hover={{ textDecoration: 'underline' }}>
                        {t.calendar.more(events.length - 2)}
                      </Box>
                    )}
                  </Flex>
                </Box>
              );
            })}
          </Grid>
        </Box>
      )}
    </Box>
  );
};

const Key = ({ dot, label }: { dot: string; label: string }) => (
  <HStack spacing={2}>
    <Box boxSize="9px" borderRadius="full" bg={dot} />
    <Text as="span">{label}</Text>
  </HStack>
);

function Session({ portal: p, onClick }: { portal: AdminPortalSummary; onClick: () => void }) {
  const { t } = useAdminLang();
  return (
    <Flex
      as="button"
      type="button"
      onClick={onClick}
      w="100%"
      minH="52px"
      align="center"
      gap={3}
      px={4}
      py={2}
      textAlign="left"
      borderRadius="14px"
      bg={isReserved(p) ? TONES.session.bg : TONES.owed.bg}
      transition="filter 0.15s"
      _hover={{ filter: 'brightness(0.97)' }}
      sx={{ WebkitTapHighlightColor: 'transparent' }}
    >
      <Box flex="1" minW={0}>
        <Text fontWeight="500" color="gray.800" noOfLines={1}>{p.client_display_name || t.clients.unnamed}</Text>
        <Text fontSize="sm" color="gray.600" noOfLines={1}>{[p.session_type, relativeDay(p.event_date, t.clients.when)].filter(Boolean).join(', ')}</Text>
      </Box>
      {isUnpaid(p) && <Text fontSize="sm" fontWeight="500" color={TONES.owed.fg} flexShrink={0}>{t.calendar.unpaid}</Text>}
      <Icon as={FaChevronRight} boxSize={2.5} color="gray.400" flexShrink={0} />
    </Flex>
  );
}

function Chip({ portal: p, faded, onClick }: { portal: AdminPortalSummary; faded: boolean; onClick: () => void }) {
  const { t } = useAdminLang();
  const name = p.client_display_name || p.client_email || t.clients.unnamed;
  return (
    <Box
      as="button"
      type="button"
      onClick={onClick}
      title={isUnpaid(p) ? `${name}: ${t.calendar.unpaid}` : name}
      w="100%"
      px={{ base: '5px', md: '9px' }}
      minH={{ base: '26px', md: '28px' }}
      borderRadius="8px"
      bg={isReserved(p) ? TONES.session.bg : TONES.owed.bg}
      color={isReserved(p) ? TONES.session.fg : TONES.owed.fg}
      fontSize={{ base: '0.6875rem', md: 'xs' }}
      fontWeight="500"
      textAlign="left"
      whiteSpace="nowrap"
      overflow="hidden"
      textOverflow="ellipsis"
      opacity={faded ? 0.5 : 1}
      sx={{ WebkitTapHighlightColor: 'transparent' }}
    >
      {name}
    </Box>
  );
}

export default AdminCalendarView;
