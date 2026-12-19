import { Box, Flex, Grid, Icon, SimpleGrid, Text } from '@chakra-ui/react';
import { useState } from 'react';
import { LineArrow, LineCheck, LineMoney, LinePen, LinePhotos } from '../icons/adminLine';
import { useAdminLang } from '../i18n/admin';
import CTAButton from './ui/CTAButton';
import { gridSrcSet } from '../utils/gridSrcSet';
import { PhonePlus } from './AdminNav';
import { todoAmount, todoItems, useFollowUp, type TodoItem } from './adminFollowUps';
import { TONES, toneOfReason, personTone, type Tone } from './adminTones';
import {
  balanceOf, countFilters, eventDayUtc, formatDate, formatMoney, isSetAside, relativeDay, todayDayUtc,
  type ActionReason, type AdminPortalSummary, type ClientFilter,
} from './adminClients';
import type { ConversationSummary } from './AdminMessages';
import { useMoneyMonth } from './AdminMoney';
import { usd } from './AdminTaxCards';

/**
 * The page the admin opens on: what is waiting, with the one button that deals
 * with it, then who wrote, then what is coming. Anything else is a page away.
 */
interface Props {
  portals: AdminPortalSummary[];
  /** Unread threads, newest first. Null until the first answer. */
  unread: ConversationSummary[] | null;
  onOpenPortal: (id: string) => void;
  onOpenConversation: (id: string) => void;
  onOpenMessages: () => void;
  onOpenCalendar: () => void;
  onOpenClients: (filter: ClientFilter) => void;
  onFollowUp: (portalId: string, prompt: string) => Promise<void> | void;
  onNewClient: () => void;
  /** A card under the hero when there is something to offer once (the notifications prompt). */
  notice?: React.ReactNode;
  /** With both, this month's made, spent and left sit under the hero (the Money page). */
  adminPassword?: string;
  onOpenMoney?: () => void;
}

const ICONS: Record<ActionReason, React.ElementType> = { deposit: LineMoney, balance: LineMoney, unsigned: LinePen, deliver: LinePhotos };
/** Rows before "Show more": a long list is a wall, not a plan. */
const FIRST_ROWS = 6;

const AdminToday = ({ portals, unread, onOpenPortal, onOpenConversation, onOpenMessages, onOpenCalendar, onOpenClients, onFollowUp, onNewClient, notice, adminPassword, onOpenMoney }: Props) => {
  const { t, lang } = useAdminLang();
  const locale = lang === 'ru' ? 'ru-RU' : 'en-US';
  const now = new Date();
  const hour = now.getHours();
  const greeting = t.auth[hour < 12 ? 'goodMorning' : hour < 18 ? 'goodAfternoon' : 'goodEvening'];
  const date = now.toLocaleDateString(locale, { weekday: 'long', month: 'long', day: 'numeric' });

  const todo = todoItems(portals);
  const waiting = todo.filter((i) => !i.done).length;
  const [all, setAll] = useState(false);
  const shown = all ? todo : todo.slice(0, FIRST_ROWS);
  const { busy, start } = useFollowUp(portals, onFollowUp);

  const today = todayDayUtc();
  const ahead = portals
    .filter((p) => !isSetAside(p) && (eventDayUtc(p.event_date) ?? -1) >= today)
    .sort((a, b) => (eventDayUtc(a.event_date) as number) - (eventDayUtc(b.event_date) as number));
  const counts = countFilters(portals);
  const owed = portals.reduce((sum, p) => (isSetAside(p) ? sum : sum + Math.max(0, balanceOf(p) ?? 0)), 0);

  return (
    <Box maxW="admin" mx="auto" data-testid="admin-today">
      <Hero
        greeting={greeting}
        sub={`${date[0].toUpperCase()}${date.slice(1)}. ${t.today.sub(waiting)}`}
        action={<PhonePlus onClick={onNewClient} />}
        figures={
          <>
            <Figure dark tone={TONES.session} value={String(counts.upcoming)} label={t.today.figures.upcoming} onClick={() => onOpenClients('upcoming')} />
            <Figure dark tone={owed > 0 ? TONES.owed : TONES.money} value={formatMoney(owed)} label={t.today.figures.owed} onClick={() => onOpenClients('owes')} />
            <Figure dark tone={TONES.photos} value={String(counts.deliver)} label={t.today.figures.deliver} onClick={() => onOpenClients('deliver')} />
          </>
        }
      />

      {adminPassword && onOpenMoney && <MoneyStrip adminPassword={adminPassword} onOpen={onOpenMoney} />}

      {notice}

      <Grid templateColumns={{ base: 'minmax(0, 1fr)', lg: 'minmax(0, 1.65fr) minmax(0, 1fr)' }} gap={{ base: 4, md: 5 }} alignItems="start">
        <Flex direction="column" gap={{ base: 4, md: 5 }} minW={0}>
        <Panel title={t.today.needsYou} action={{ label: t.today.allClients, onClick: () => onOpenClients('all') }}>
          {todo.length === 0 ? (
            <Flex align="center" gap={4} py={5}>
              <Flex align="center" justify="center" boxSize="44px" borderRadius="full" bg="#e6f2ea" color="#1d6139" flexShrink={0}>
                <Icon as={LineCheck} boxSize="22px" />
              </Flex>
              <Text color="gray.600">{t.today.clear}</Text>
            </Flex>
          ) : (
            <Box data-testid="follow-ups">
              {shown.map((item) => (
                <TodoRow
                  key={item.portal.id}
                  item={item}
                  busy={busy === item.portal.id}
                  onOpen={() => onOpenPortal(item.portal.id)}
                  onFollowUp={() => item.reason !== 'deliver' && void start(item.portal, item.reason)}
                />
              ))}
              {!all && todo.length > FIRST_ROWS && (
                <Box pt={3}>
                  <CTAButton variant="ghost" size="sm" onClick={() => setAll(true)}>{t.today.showAll(todo.length - FIRST_ROWS)}</CTAButton>
                </Box>
              )}
            </Box>
          )}
        </Panel>
        {/* On a phone the numbers sit under the list; a computer has them on the photograph. */}
        <SimpleGrid columns={3} spacing={{ base: 2.5, md: 5 }} display={{ base: 'grid', md: 'none' }}>
          <Figure tone={TONES.session} value={String(counts.upcoming)} label={t.today.figures.upcoming} onClick={() => onOpenClients('upcoming')} />
          <Figure tone={owed > 0 ? TONES.owed : TONES.money} value={formatMoney(owed)} label={t.today.figures.owed} onClick={() => onOpenClients('owes')} />
          <Figure tone={TONES.photos} value={String(counts.deliver)} label={t.today.figures.deliver} onClick={() => onOpenClients('deliver')} />
        </SimpleGrid>
        </Flex>

        <Flex direction="column" gap={{ base: 4, md: 5 }} minW={0}>
          <Panel title={t.today.messages} action={{ label: t.today.allMessages, onClick: onOpenMessages }}>
            {unread === null ? (
              <Box h="64px" borderRadius="12px" bg="gray.50" />
            ) : unread.length === 0 ? (
              <Text color="gray.500" py={2}>{t.today.noMessages}</Text>
            ) : (
              unread.slice(0, 4).map((c) => (
                <RowButton key={c.id} onClick={() => onOpenConversation(c.id)} testId="today-message">
                  <Person name={c.linked_client_display_name || c.contact_name || c.contact_handle || c.external_user_id || '?'} />
                  <Box flex="1" minW={0}>
                    <Flex gap={3} justify="space-between" align="baseline">
                      <Text fontWeight="500" color="gray.800" noOfLines={1}>{c.linked_client_display_name || c.contact_name || c.contact_handle || c.external_user_id}</Text>
                      {c.last_message_at && (
                        <Text fontSize="xs" color="gray.500" flexShrink={0}>{shortWhen(c.last_message_at, locale)}</Text>
                      )}
                    </Flex>
                    {c.last_message_preview && <Text fontSize="sm" color="gray.600" noOfLines={2} mt={0.5}>{c.last_message_preview}</Text>}
                  </Box>
                </RowButton>
              ))
            )}
          </Panel>

          <Panel title={t.today.comingUp} action={{ label: t.today.openCalendar, onClick: onOpenCalendar }}>
            {ahead.length === 0 ? (
              <Text color="gray.500" py={2}>{t.today.noSessions}</Text>
            ) : (
              ahead.slice(0, 5).map((p) => {
                const at = new Date(eventDayUtc(p.event_date) as number);
                return (
                  <RowButton key={p.id} onClick={() => onOpenPortal(p.id)} testId="today-session">
                    <Flex direction="column" align="center" justify="center" w="52px" h="56px" flexShrink={0} borderRadius="14px" bg={TONES.session.bg} color={TONES.session.fg}>
                      <Text fontFamily="heading" fontSize="1.625rem" lineHeight="1" sx={{ fontVariantNumeric: 'lining-nums' }}>{at.getUTCDate()}</Text>
                      <Text fontSize="0.75rem" lineHeight="1" mt="3px">{at.toLocaleDateString(locale, { month: 'short', timeZone: 'UTC' }).replace('.', '')}</Text>
                    </Flex>
                    <Box flex="1" minW={0}>
                      <Text fontWeight="500" color="gray.800" noOfLines={1}>{p.client_display_name || p.client_email || t.clients.unnamed}</Text>
                      <Text fontSize="sm" color="gray.500" noOfLines={1}>{[p.session_type, relativeDay(p.event_date, t.clients.when)].filter(Boolean).join(', ')}</Text>
                    </Box>
                  </RowButton>
                );
              })
            )}
          </Panel>
        </Flex>
      </Grid>
    </Box>
  );
};

/**
 * This month: made, spent, left, front and centre (Alex: "that should always
 * be front and center"). The same panel and figures as the rest of Today;
 * each figure opens the Money page. Nothing shows until the numbers arrive,
 * and a failed load shows nothing rather than a wrong zero.
 */
const MoneyStrip = ({ adminPassword, onOpen }: { adminPassword: string; onOpen: () => void }) => {
  const { t } = useAdminLang();
  const month = useMoneyMonth(adminPassword);
  if (!month) return null;
  return (
    <Box mb={{ base: 4, md: 5 }} data-testid="today-money">
      <Panel title={t.money.todayTitle} action={{ label: t.money.todayOpen, onClick: onOpen }}>
        <SimpleGrid columns={3} spacing={{ base: 2.5, md: 5 }} pb={1}>
          <Figure tone={TONES.money} value={usd(Math.round(month.made))} label={t.money.tiles.made} onClick={onOpen} />
          <Figure tone={TONES.owed} value={usd(Math.round(month.spent))} label={month.estimated ? `${t.money.tiles.spent}, ${t.money.flags.estimated.toLowerCase()}` : t.money.tiles.spent} onClick={onOpen} />
          <Figure tone={month.left < 0 ? TONES.owed : TONES.money} value={usd(Math.round(month.left))} label={t.money.tiles.left} onClick={onOpen} />
        </SimpleGrid>
      </Panel>
    </Box>
  );
};

/** A sender's initials in their own colour, the same one Messages gives them. */
const Person = ({ name }: { name: string }) => {
  const tone = personTone(name);
  const letters = name.split(/\s+/).filter((w) => /^\p{L}/u.test(w)).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  return (
    <Flex align="center" justify="center" boxSize="40px" flexShrink={0} borderRadius="full" bg={tone.bg} color={tone.fg} fontSize="sm" fontWeight="500" aria-hidden="true">
      {letters || '?'}
    </Flex>
  );
};

const shortWhen = (iso: string, locale: string): string => {
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  return d.toLocaleString(locale, sameDay ? { hour: 'numeric', minute: '2-digit' } : { month: 'short', day: 'numeric' });
};

function Panel({ title, action, children }: { title: string; action: { label: string; onClick: () => void }; children: React.ReactNode }) {
  return (
    <Box bg="white" borderRadius="lg" border="1px solid" borderColor="gray.200" px={{ base: 4, md: 6 }} pt={{ base: 4, md: 5 }} pb={{ base: 3, md: 4 }} minW={0}>
      <Flex align="center" justify="space-between" gap={3} mb={2}>
        <Text as="h2" textStyle="adminSection">{title}</Text>
        <Box
          as="button"
          type="button"
          onClick={action.onClick}
          fontSize="sm"
          color="brand.accentText"
          minH="36px"
          whiteSpace="nowrap"
          _hover={{ textDecoration: 'underline', textUnderlineOffset: '3px' }}
          sx={{ WebkitTapHighlightColor: 'transparent' }}
        >
          {action.label}
        </Box>
      </Flex>
      {children}
    </Box>
  );
}

function TodoRow({ item, busy, onOpen, onFollowUp }: { item: TodoItem; busy: boolean; onOpen: () => void; onFollowUp: () => void }) {
  const { t, lang } = useAdminLang();
  const { portal: p, reason, done } = item;
  const amount = todoAmount(p, reason);
  const why =
    reason === 'deliver' ? t.today.deliverWhy
    : reason === 'deposit' ? t.clients.followUps.why.deposit(amount ?? '')
    : reason === 'balance' ? t.clients.followUps.why.balance(amount ?? '')
    : p.pending_invite ? t.clients.followUps.why.invite
    : t.clients.followUps.why.unsigned;
  return (
    <Flex
      direction={{ base: 'column', sm: 'row' }}
      align={{ base: 'stretch', sm: 'center' }}
      gap={{ base: 3, md: 4 }}
      py={3.5}
      borderTop="1px solid"
      borderColor="gray.100"
      data-testid="follow-up-row"
      data-state={done ? 'today' : 'due'}
    >
      <Flex
        as="button"
        type="button"
        onClick={onOpen}
        flex="1"
        minW={0}
        align="center"
        gap={{ base: 3, md: 4 }}
        textAlign="left"
        opacity={done ? 0.6 : 1}
        role="group"
        sx={{ WebkitTapHighlightColor: 'transparent' }}
      >
        <Flex align="center" justify="center" boxSize="44px" borderRadius="full" bg={done ? TONES.money.bg : toneOfReason(reason).bg} color={done ? TONES.money.fg : toneOfReason(reason).fg} flexShrink={0}>
          <Icon as={done ? LineCheck : ICONS[reason]} boxSize="21px" />
        </Flex>
        <Box flex="1" minW={0}>
          <Text fontWeight="500" color="gray.800" lineHeight="1.35" _groupHover={{ color: 'brand.accentText' }}>
            {p.client_display_name || p.client_email || t.clients.unnamed}
          </Text>
          <Text fontSize="sm" color="gray.600" lineHeight="1.4" mt="1px">{why}</Text>
          {formatDate(p.event_date) && (
            <Text fontSize="xs" color="gray.500" mt="1px">
              {formatDate(p.event_date, lang)}, {relativeDay(p.event_date, t.clients.when).toLowerCase()}
            </Text>
          )}
        </Box>
      </Flex>
      {/* Under the words on a phone, in line with them. */}
      <Box flexShrink={0} pl={{ base: '56px', sm: 0 }}>
        {done ? (
          <Text fontSize="sm" fontWeight="500" color="brand.success" data-testid="followed-up-today">{t.today.followedUp}</Text>
        ) : reason === 'deliver' ? (
          <CTAButton onClick={onOpen} variant="solid" size="sm">{p.drive_url ? t.today.sendPhotos : t.today.addPhotos}</CTAButton>
        ) : (
          <CTAButton onClick={onFollowUp} variant="solid" size="sm" isLoading={busy}>{t.today.followUp}</CTAButton>
        )}
      </Box>
    </Flex>
  );
}

const RowButton = ({ onClick, testId, children }: { onClick: () => void; testId: string; children: React.ReactNode }) => (
  <Flex
    as="button"
    type="button"
    onClick={onClick}
    data-testid={testId}
    w="calc(100% + 16px)"
    mx="-8px"
    px="8px"
    py={2.5}
    minH="56px"
    align="center"
    gap={4}
    textAlign="left"
    borderRadius="14px"
    transition="background 0.15s"
    _hover={{ bg: 'gray.50' }}
    sx={{ WebkitTapHighlightColor: 'transparent' }}
  >
    {children}
  </Flex>
);

/**
 * The top of Today: one of Vero's own photographs, a different one each day,
 * darkened toward the words (never blurred), with the greeting and, on a
 * computer, the three numbers on it. Wide photographs kept in git, chosen so
 * the people stand in the middle or to the right, clear of the words.
 */
const HERO_PHOTOS = [
  { src: '/assets/photos/weddings/wedding-kiss-pink-sunset.webp', width: 5472, focus: '50% 30%' },
  { src: '/assets/photos/weddings/newlyweds-running-sea.webp', width: 3500, focus: '50% 22%' },
  { src: '/assets/photos/maternity/flowing-gown-maternity-sea.webp', width: 3000, focus: '50% 40%' },
  { src: '/assets/photos/weddings/outdoor-wedding-ceremony-scenic.webp', width: 5951, focus: '50% 55%' },
  { src: '/assets/photos/proposals/lantern-festival-kiss.webp', width: 2400, focus: '50% 68%' },
];

const Hero = ({ greeting, sub, action, figures }: { greeting: string; sub: string; action: React.ReactNode; figures: React.ReactNode }) => {
  const day = Math.floor(Date.now() / 86_400_000);
  const photo = HERO_PHOTOS[day % HERO_PHOTOS.length];
  return (
    <Box
      position="relative"
      overflow="hidden"
      borderRadius={{ base: '22px', md: '26px' }}
      bg="admin.inkRaised"
      minH={{ base: '168px', md: '268px' }}
      mb={{ base: 4, md: 5 }}
      color="admin.cream"
      data-testid="today-hero"
    >
      <Box
        as="img"
        src={photo.src}
        srcSet={gridSrcSet(photo.src, photo.width)}
        sizes="(min-width: 80em) 1200px, 100vw"
        alt=""
        position="absolute"
        inset={0}
        w="100%"
        h="100%"
        objectFit="cover"
        objectPosition={photo.focus}
      />
      <Box
        position="absolute"
        inset={0}
        bg={{
          base: 'linear-gradient(0deg, rgba(20,16,12,0.86) 0%, rgba(20,16,12,0.55) 55%, rgba(20,16,12,0.25) 100%)',
          md: 'linear-gradient(90deg, rgba(20,16,12,0.84) 0%, rgba(20,16,12,0.62) 38%, rgba(20,16,12,0.18) 72%, rgba(20,16,12,0.05) 100%)',
        }}
      />
      <Flex position="relative" direction="column" justify="space-between" minH="inherit" p={{ base: 5, md: 8 }} gap={5}>
        <Flex justify="space-between" align="flex-start" gap={3}>
          <Box textShadow="0 1px 18px rgba(12,9,5,0.45)">
            <Text as="h1" textStyle="adminTitle" color="admin.cream" m={0}>
              {greeting}
            </Text>
            <Text fontSize="sm" color="admin.creamSoft" mt={1.5}>
              {sub}
            </Text>
          </Box>
          {action}
        </Flex>
        <SimpleGrid display={{ base: 'none', md: 'grid' }} columns={3} spacing={4} maxW="640px">
          {figures}
        </SimpleGrid>
      </Flex>
    </Box>
  );
};

const Figure = ({ value, label, onClick, tone, dark = false }: { value: string; label: string; onClick: () => void; tone: Tone; dark?: boolean }) => dark ? (
  <Box
    as="button"
    type="button"
    onClick={onClick}
    data-testid="today-figure"
    role="group"
    position="relative"
    textAlign="left"
    bg="rgba(20, 16, 12, 0.5)"
    border="1px solid"
    borderColor="rgba(244, 237, 225, 0.16)"
    borderRadius="18px"
    px={5}
    py={4}
    minW={0}
    transition="border-color 0.15s, background 0.15s"
    _hover={{ borderColor: 'rgba(230, 207, 159, 0.6)', bg: 'rgba(20, 16, 12, 0.62)' }}
  >
    <Text fontFamily="heading" fontSize="2.25rem" lineHeight="1" color="admin.cream" sx={{ fontVariantNumeric: 'lining-nums' }}>
      {value}
    </Text>
    <Flex align="center" gap={2} mt={2}>
      {/* The kind's own colour, as on the light tiles, on a dot rather than the figure. */}
      <Box boxSize="7px" borderRadius="full" bg={tone.solid} flexShrink={0} />
      <Text fontSize="sm" color="admin.creamSoft" lineHeight="1.3">{label}</Text>
    </Flex>
    <Icon as={LineArrow} position="absolute" right={4} top={4} boxSize="16px" color="admin.creamFaint" _groupHover={{ color: 'admin.gold' }} />
  </Box>
) : (
  <Box
    as="button"
    type="button"
    onClick={onClick}
    data-testid="today-figure"
    role="group"
    position="relative"
    textAlign="left"
    bg="white"
    border="1px solid"
    borderColor="gray.200"
    borderRadius="lg"
    px={{ base: 3, md: 6 }}
    py={{ base: 3.5, md: 5 }}
    minW={0}
    transition="border-color 0.15s"
    _hover={{ borderColor: tone.solid }}
    sx={{ WebkitTapHighlightColor: 'transparent' }}
  >
    {/* Unchanged from 390 wide up; at 320 "$1,800" broke after "$1,80". */}
    <Text fontFamily="heading" fontSize={{ base: 'clamp(1.25rem, 7.2vw, 1.75rem)', md: '2.5rem' }} lineHeight="1" color={tone.fg} sx={{ fontVariantNumeric: 'lining-nums' }}>
      {value}
    </Text>
    {/* A little smaller on the narrowest phones: at 320 wide a tile is 89 px,
        and "отправить" was split in the middle of the word. */}
    <Text fontSize={{ base: 'clamp(10.5px, 3.4vw, 12px)', md: 'sm' }} color="gray.600" mt={2} lineHeight="1.3">{label}</Text>
    <Icon as={LineArrow} display={{ base: 'none', md: 'block' }} position="absolute" right={5} top={5} boxSize="18px" color="gray.400" _groupHover={{ color: 'brand.accentText' }} />
  </Box>
);

export default AdminToday;
