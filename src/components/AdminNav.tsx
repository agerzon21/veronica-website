import {
  Box, Drawer, DrawerBody, DrawerCloseButton, DrawerContent, DrawerOverlay, Flex, Icon, Image, SimpleGrid, Text, useBreakpointValue,
} from '@chakra-ui/react';
import { useEffect, useRef } from 'react';
import { LineGlobe, LineMore, LinePlus, LineSearch, LineSignOut } from '../icons/adminLine';
import { TONES } from './adminTones';
import { useAdminLang } from '../i18n/admin';
import Segmented from './ui/Segmented';
import { allowed, BUSINESS_TABS, MAIN_TABS, PHONE_BAR, SETUP_TABS, WEBSITE_TABS, type DashTab, type TabDef } from './adminTabs';

/**
 * Getting around the admin (2026-12-17).
 *
 * A computer gets one menu down the left with every page written out and
 * always in the same place. A phone gets five buttons along the bottom, and
 * each is one tap: the old bar opened a second bar for every one of them.
 * Everything that is not daily sits behind More.
 */

/** The side menu's width: icons alone on a small computer, words beside them on a larger one. */
export const RAIL_W = { base: '0px', md: '76px', xl: '264px' };

export interface NavCounts {
  today: number;
  messages: number;
}

interface NavProps {
  active: DashTab;
  /** Opens quick find (AdminQuickFind). */
  onFind?: () => void;
  isSuper: boolean;
  counts: NavCounts;
  onGo: (t: DashTab) => void;
  onMore: () => void;
}

const useTabName = (isSuper: boolean) => {
  const { t } = useAdminLang();
  return (id: DashTab) => (id === 'users' && !isSuper ? t.users.selfTabTitle : t.nav[id]);
};

const countOf = (id: DashTab, counts: NavCounts) => (id === 'today' ? counts.today : id === 'messages' ? counts.messages : 0);

/** New client on a phone: the gold plus at the top of Today and Clients. */
export const PhonePlus = ({ onClick }: { onClick: () => void }) => {
  const { t } = useAdminLang();
  return (
    <Flex
      as="button"
      type="button"
      onClick={onClick}
      aria-label={t.nav.newClient}
      data-testid="new-client"
      display={{ base: 'flex', md: 'none' }}
      align="center"
      justify="center"
      boxSize="48px"
      borderRadius="full"
      bg="brand.chosen"
      color="white"
      _active={{ bg: 'brand.chosenHover' }}
      sx={{ WebkitTapHighlightColor: 'transparent' }}
    >
      <Icon as={LinePlus} boxSize="22px" />
    </Flex>
  );
};

/** A number on a menu item. Red is kept for nothing: gold says "waiting", and the page says what. */
const Count = ({ n, small = false }: { n: number; small?: boolean }) => (
  <Flex
    as="span"
    align="center"
    justify="center"
    minW={small ? '18px' : '22px'}
    h={small ? '18px' : '22px'}
    px="5px"
    borderRadius="full"
    // Terracotta, not the gold of the page she is on: a count is something
    // waiting for her, and has to stand out from the menu around it.
    bg={TONES.owed.solid}
    color="white"
    fontSize={small ? '0.6875rem' : '0.75rem'}
    fontWeight="600"
    lineHeight="1"
    sx={{ fontVariantNumeric: 'tabular-nums' }}
  >
    {n > 99 ? '99+' : n}
  </Flex>
);

export function AdminRail({ active, isSuper, counts, onGo, onMore, onNew, onFind }: NavProps & { onNew: () => void }) {
  const { t } = useAdminLang();
  const nameOf = useTabName(isSuper);
  const setupOpen = SETUP_TABS.some((s) => s.id === active);
  const groups: { title: string | null; tabs: TabDef[] }[] = [
    { title: null, tabs: MAIN_TABS },
    { title: t.nav.groupWebsite, tabs: WEBSITE_TABS },
    { title: t.nav.groupBusiness, tabs: allowed(BUSINESS_TABS, isSuper) },
  ];
  return (
    <Flex
      as="nav"
      aria-label="Admin"
      data-testid="admin-rail"
      display={{ base: 'none', md: 'flex' }}
      direction="column"
      position="fixed"
      top={0}
      bottom={0}
      left={0}
      // Wider by the left inset, with the inset as padding: an iPhone on its
      // side puts the notch on the left, inside the icons' 38 px otherwise.
      w={{ md: `calc(${RAIL_W.md} + env(safe-area-inset-left))`, xl: `calc(${RAIL_W.xl} + env(safe-area-inset-left))` }}
      zIndex={20}
      bg="admin.rail"
      color="admin.creamSoft"
      pl={{ md: 'calc(12px + env(safe-area-inset-left))', xl: 'calc(16px + env(safe-area-inset-left))' }}
      pr={{ md: '12px', xl: '16px' }}
      pt={6}
      pb="max(16px, env(safe-area-inset-bottom))"
      overflowY="auto"
      sx={{ scrollbarWidth: 'none', '&::-webkit-scrollbar': { display: 'none' } }}
    >
      <Box
        as="button"
        type="button"
        onClick={() => onGo('today')}
        aria-label={t.nav.today}
        mt={1}
        mb={6}
        px={{ md: 0, xl: 1.5 }}
        alignSelf={{ md: 'center', xl: 'flex-start' }}
        flexShrink={0}
      >
        <Image src="/assets/images/logo-light.svg" alt="Vero Photography" display={{ base: 'none', xl: 'block' }} h="34px" w="auto" htmlWidth={460} htmlHeight={70} />
        <Image src="/assets/images/logo-mark-light.svg" alt="Vero Photography" display={{ base: 'block', xl: 'none' }} boxSize="46px" />
      </Box>

      <Flex
        as="button"
        type="button"
        onClick={onNew}
        aria-label={t.nav.newClient}
        title={t.nav.newClient}
        align="center"
        justify="center"
        gap={2}
        h="44px"
        mb={2.5}
        flexShrink={0}
        borderRadius="full"
        bg="brand.accent"
        color="admin.ink"
        fontSize="0.9375rem"
        fontWeight="500"
        boxShadow="0 8px 22px -12px rgba(201, 169, 110, 0.9)"
        transition="background 0.15s"
        _hover={{ bg: '#d6ba84' }}
      >
        <Icon as={LinePlus} boxSize="18px" />
        <Box as="span" display={{ base: 'none', xl: 'inline' }}>{t.nav.newClient}</Box>
      </Flex>

      {onFind && (
        <Flex
          as="button"
          type="button"
          onClick={onFind}
          aria-label={t.nav.find}
          title={`${t.nav.find} (⌘K)`}
          data-testid="admin-find"
          align="center"
          justify={{ md: 'center', xl: 'flex-start' }}
          gap={2.5}
          h="40px"
          px={{ md: 0, xl: 3.5 }}
          mb={5}
          flexShrink={0}
          borderRadius="full"
          border="1px solid"
          borderColor="rgba(244, 237, 225, 0.12)"
          bg="rgba(244, 237, 225, 0.05)"
          color="admin.creamFaint"
          fontSize="0.875rem"
          transition="border-color 0.15s, color 0.15s"
          _hover={{ borderColor: 'rgba(230, 207, 159, 0.45)', color: 'admin.cream' }}
        >
          <Icon as={LineSearch} boxSize="17px" color="admin.gold" />
          <Box as="span" display={{ base: 'none', xl: 'inline' }} flex="1" textAlign="left">{t.nav.find}</Box>
          <Box as="kbd" display={{ base: 'none', xl: 'inline' }} fontFamily="body" fontSize="0.75rem" color="admin.creamFaint">{'⌘K'}</Box>
        </Flex>
      )}

      {groups.map(({ title, tabs }) => (
        <Box key={title ?? 'main'} mb={title ? 4 : 5} flexShrink={0}>
          {title && (
            <Text display={{ base: 'none', xl: 'block' }} fontSize="0.75rem" fontWeight="500" letterSpacing="0.08em" textTransform="uppercase" color="admin.creamFaint" px={3} mb={2}>
              {title}
            </Text>
          )}
          {title && <Box display={{ base: 'block', xl: 'none' }} h="1px" bg="rgba(244, 237, 225, 0.12)" mx={2} mb={3} />}
          {tabs.map((tab) => (
            <RailItem key={tab.id} icon={tab.icon} label={nameOf(tab.id)} count={countOf(tab.id, counts)} active={tab.id === active} onClick={() => onGo(tab.id)} />
          ))}
        </Box>
      ))}

      <Box mt="auto" pt={3} flexShrink={0} borderTop="1px solid" borderColor="rgba(244, 237, 225, 0.1)">
        <RailItem icon={LineMore} label={t.nav.more} count={0} active={setupOpen} onClick={onMore} testId="admin-more" />
      </Box>
    </Flex>
  );
}

function RailItem({ icon, label, count, active, onClick, testId }: {
  icon: React.ElementType;
  label: string;
  count: number;
  active: boolean;
  onClick: () => void;
  testId?: string;
}) {
  return (
    <Flex
      as="button"
      type="button"
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      title={label}
      data-testid={testId}
      position="relative"
      w="100%"
      minH={{ md: '44px', xl: '40px' }}
      align="center"
      justify={{ md: 'center', xl: 'flex-start' }}
      gap={3}
      px={{ md: 0, xl: 3 }}
      mb="2px"
      borderRadius="12px"
      bg={active ? 'rgba(201, 169, 110, 0.16)' : 'transparent'}
      color={active ? 'admin.cream' : 'admin.creamSoft'}
      fontSize="0.9375rem"
      fontWeight={active ? '500' : '400'}
      textAlign="left"
      transition="background 0.15s, color 0.15s"
      _hover={active ? undefined : { bg: 'rgba(244, 237, 225, 0.06)', color: 'admin.cream' }}
      // A gold mark at the menu's edge beside the page she is on.
      _before={active ? { content: '""', position: 'absolute', left: { md: '-12px', xl: '-16px' }, top: '10px', bottom: '10px', w: '3px', borderRightRadius: '3px', bg: 'brand.accent' } : undefined}
      sx={{ WebkitTapHighlightColor: 'transparent' }}
    >
      <Icon as={icon} boxSize="20px" color={active ? 'admin.gold' : 'admin.creamFaint'} flexShrink={0} />
      <Box as="span" display={{ base: 'none', xl: 'block' }} flex="1" minW={0} overflow="hidden" textOverflow="ellipsis" whiteSpace="nowrap">{label}</Box>
      {count > 0 && (
        <Box position={{ md: 'absolute', xl: 'static' }} top="2px" right="4px">
          <Count n={count} small />
        </Box>
      )}
    </Flex>
  );
}

export function AdminPhoneBar({ active, counts, onGo, onMore }: Omit<NavProps, 'isSuper'>) {
  const { t } = useAdminLang();
  const ref = useRef<HTMLDivElement | null>(null);
  const bar = MAIN_TABS.slice(0, PHONE_BAR);
  const elsewhere = !bar.some((b) => b.id === active);

  // iOS Safari pins position:fixed to the LAYOUT viewport, which does not
  // shrink when the keyboard opens, so the bar sat behind the keyboard and
  // taps on it did nothing. visualViewport says how much is covered.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const apply = () => {
      if (!ref.current) return;
      const covered = window.innerHeight - vv.height - vv.offsetTop;
      ref.current.style.transform = covered > 1 ? `translateY(-${covered}px)` : '';
    };
    vv.addEventListener('resize', apply);
    vv.addEventListener('scroll', apply);
    apply();
    return () => {
      vv.removeEventListener('resize', apply);
      vv.removeEventListener('scroll', apply);
    };
  }, []);

  const items = [
    ...bar.map((b) => ({ key: b.id as string, icon: b.icon, label: t.nav[b.id], on: b.id === active, count: countOf(b.id, counts), go: () => onGo(b.id) })),
    { key: 'more', icon: LineMore as React.ElementType, label: t.nav.more, on: elsewhere, count: 0, go: onMore },
  ];

  return (
    <Box
      ref={ref}
      as="nav"
      aria-label="Admin"
      data-testid="admin-phone-bar"
      display={{ base: 'block', md: 'none' }}
      position="fixed"
      bottom={0}
      left={0}
      right={0}
      zIndex={30}
      bg="admin.ink"
      pb="env(safe-area-inset-bottom)"
      // A small iPhone on its side is still this narrow: clear its corners.
      pl="env(safe-area-inset-left)"
      pr="env(safe-area-inset-right)"
    >
      <Flex px={1}>
        {items.map((it) => (
          <Flex
            key={it.key}
            as="button"
            type="button"
            data-testid={`phone-${it.key}`}
            aria-current={it.on ? 'page' : undefined}
            // Let go of a focused field first, or iOS spends the tap on
            // closing the keyboard.
            onPointerDown={() => {
              const el = document.activeElement;
              if (el instanceof HTMLElement && el !== document.body) el.blur();
            }}
            onClick={it.go}
            flex="1 1 0"
            minW={0}
            direction="column"
            align="center"
            justify="center"
            gap="5px"
            h="64px"
            color={it.on ? 'admin.cream' : 'admin.creamFaint'}
            sx={{ WebkitTapHighlightColor: 'transparent' }}
          >
            <Flex position="relative" align="center" justify="center" w="52px" h="28px" borderRadius="full" bg={it.on ? 'rgba(201, 169, 110, 0.2)' : 'transparent'} transition="background 0.15s">
              <Icon as={it.icon} boxSize="21px" color={it.on ? 'admin.gold' : 'admin.creamSoft'} />
              {it.count > 0 && (
                <Box position="absolute" top="-5px" right="2px">
                  <Count n={it.count} small />
                </Box>
              )}
            </Flex>
            <Text as="span" fontSize="clamp(0.6875rem, 3.05vw, 0.8125rem)" fontWeight={it.on ? '500' : '400'} lineHeight="1" whiteSpace="nowrap">
              {it.label}
            </Text>
          </Flex>
        ))}
      </Flex>
    </Box>
  );
}

/** Everything that is not daily. From the bottom on a phone, from the right on a computer. */
export function AdminMore({ isOpen, onClose, active, isSuper, onGo, onSignOut, onFind }: {
  isOpen: boolean;
  onClose: () => void;
  active: DashTab;
  isSuper: boolean;
  onGo: (t: DashTab) => void;
  onSignOut: () => void;
  onFind?: () => void;
}) {
  const { t, lang, setLang } = useAdminLang();
  const nameOf = useTabName(isSuper);
  const phone = useBreakpointValue({ base: true, md: false }, { ssr: false }) ?? true;
  const body = useRef<HTMLDivElement>(null);
  const go = (id: DashTab) => {
    onClose();
    onGo(id);
  };
  const row = {
    w: '100%',
    minH: '52px',
    align: 'center',
    gap: 3,
    px: 4,
    textAlign: 'left',
    color: 'gray.700',
    fontSize: '1rem',
    _hover: { bg: 'gray.50', textDecoration: 'none' },
    _active: { bg: 'gray.100' },
    sx: { WebkitTapHighlightColor: 'transparent' },
  } as const;
  const setup = allowed(SETUP_TABS, isSuper);

  return (
    // Focus goes to the sheet, not to its X: a ring around the X is what it drew.
    <Drawer isOpen={isOpen} onClose={onClose} initialFocusRef={body} placement={phone ? 'bottom' : 'right'} size={phone ? undefined : 'xs'}>
      <DrawerOverlay />
      <DrawerContent
        data-testid="admin-more-sheet"
        bg="admin.ground"
        {...(phone ? { borderTopRadius: '24px', maxH: '88dvh' } : {})}
      >
        <DrawerCloseButton size="lg" top={3} right={3} />
        <DrawerBody ref={body} tabIndex={-1} _focus={{ outline: 'none' }} px={4} pt={5} pb="max(env(safe-area-inset-bottom), 20px)">
          <Text as="h2" fontFamily="heading" fontSize="1.875rem" lineHeight="1.1" color="gray.800" mb={5}>
            {t.nav.more}
          </Text>

          {onFind && (
            <Flex
              as="button"
              type="button"
              data-testid="more-find"
              onClick={() => {
                onClose();
                onFind();
              }}
              display={{ base: 'flex', md: 'none' }}
              w="100%"
              h="52px"
              mb={4}
              px={4}
              gap={3}
              align="center"
              borderRadius="full"
              bg="white"
              color="gray.500"
              fontSize="1rem"
              sx={{ WebkitTapHighlightColor: 'transparent' }}
            >
              <Icon as={LineSearch} boxSize="20px" color="brand.accentText" />
              {t.nav.findPlaceholder}
            </Flex>
          )}

          {/* On a computer these are already in the side menu. */}
          <SimpleGrid columns={3} spacing={2.5} display={{ base: 'grid', md: 'none' }} mb={4}>
            {[...MAIN_TABS.slice(PHONE_BAR), ...WEBSITE_TABS, ...allowed(BUSINESS_TABS, isSuper)].map((tab) => (
              <Flex
                key={tab.id}
                as="button"
                type="button"
                data-testid={`more-${tab.id}`}
                onClick={() => go(tab.id)}
                aria-current={tab.id === active ? 'page' : undefined}
                direction="column"
                align="center"
                justify="center"
                gap={2}
                minH="88px"
                px={1}
                borderRadius="18px"
                bg={tab.id === active ? 'admin.tint' : 'white'}
                color="gray.800"
                fontSize="clamp(0.8125rem, 3.6vw, 0.9375rem)"
                _active={{ bg: 'admin.tint' }}
                sx={{ WebkitTapHighlightColor: 'transparent' }}
              >
                <Icon as={tab.icon} boxSize="24px" color="brand.accentText" />
                {nameOf(tab.id)}
              </Flex>
            ))}
          </SimpleGrid>

          <Group title={t.nav.groupSetup}>
            {setup.map((tab) => (
              <Flex key={tab.id} as="button" type="button" data-testid={`more-${tab.id}`} onClick={() => go(tab.id)} aria-current={tab.id === active ? 'page' : undefined} {...row}>
                <Icon as={tab.icon} boxSize="20px" color="brand.accentText" />
                {nameOf(tab.id)}
              </Flex>
            ))}
            <Flex {...row} _hover={undefined} _active={undefined} justify="space-between">
              <Text as="span">{t.menuDrawer.language}</Text>
              <Segmented value={lang} onChange={setLang} label={t.menuDrawer.language} options={(['ru', 'en'] as const).map((l) => ({ value: l, label: l.toUpperCase() }))} />
            </Flex>
          </Group>

          <Group>
            {[
              { href: '/', label: t.nav.viewSite },
              { href: '/portal', label: t.nav.viewPortal },
            ].map((l) => (
              <Flex key={l.href} as="a" href={l.href} target="_blank" rel="noopener noreferrer" {...row}>
                <Icon as={LineGlobe} boxSize="20px" color="brand.accentText" />
                {l.label}
              </Flex>
            ))}
            <Flex as="button" type="button" data-testid="admin-sign-out" onClick={onSignOut} {...row} color="red.700">
              <Icon as={LineSignOut} boxSize="20px" />
              {t.menuDrawer.signOut}
            </Flex>
          </Group>
        </DrawerBody>
      </DrawerContent>
    </Drawer>
  );
}

const Group = ({ title, children }: { title?: string; children: React.ReactNode }) => (
  <Box mb={4}>
    {title && (
      <Text fontSize="0.875rem" color="gray.500" px={1} mb={2}>
        {title}
      </Text>
    )}
    <Box bg="white" borderRadius="18px" overflow="hidden" sx={{ '& > * + *': { borderTop: '1px solid #f0ece4' } }}>
      {children}
    </Box>
  </Box>
);
