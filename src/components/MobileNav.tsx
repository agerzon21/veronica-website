import { Box, Flex, Image, Link, Text } from '@chakra-ui/react';
import { Link as RouterLink, useLocation } from 'react-router-dom';
import { useEffect, useLayoutEffect, useState, type MouseEvent, type RefObject } from 'react';
import CTAButton, { PillButtons } from './ui/CTAButton';
import { SITE_HEADER_H } from './siteHeader';

interface MobileNavProps {
  isOpen: boolean;
  onClose: () => void;
  /** The navbar's dark wordmark, which this menu covers with a light one in the same place. */
  logo: RefObject<HTMLImageElement>;
  onLogoClick: (e: MouseEvent) => void;
}

const ESPRESSO = '#1c1916';
const CREAM = '#f4ede1';
const GOLD = '#c9a96e';
const GOLD_PALE = '#e6cf9f';
const EASE = 'cubic-bezier(.7,0,.2,1)';
/** Where the burger sits, so the menu opens out of it: its centre, from the top right (the nav pads 16px, 32px from md). */
const ORIGIN = { base: 'calc(100% - 36px) 36px', md: 'calc(100% - 52px) 36px' };

/**
 * The circle the menu opens in, as sx: growing out of the burger to cover the
 * screen, or shrunk to nothing on it.
 */
const menuCircle = (open: boolean, origin: { base: string; md: string }) => {
  const circle = (at: string) => (open ? `circle(150vmax at ${at})` : `circle(0px at ${at})`);
  return {
    clipPath: circle(origin.base),
    '@media (min-width: 48em)': { clipPath: circle(origin.md) },
    transition: open ? `clip-path .62s ${EASE}` : `clip-path .42s ${EASE}`,
    '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
  };
};

/**
 * The phone menu (redesigned 2026-12-18 to match the magazine pages): espresso,
 * the destinations in large Cormorant with a gold issue number each, the page
 * you are on in gold, and Contact and Client Portal as a pair of pills: Contact
 * filled, Client Portal outlined beside it (client request 1, 2026-12-22: the
 * portal had been plain small text and did not read as something to tap).
 *
 * It opens as a circle growing out of the burger and the lines rise in one
 * after another; closing shrinks it back into the burger, quicker and all at
 * once. Only clip-path, opacity and transform move, so an iPhone keeps up.
 * With reduced motion it is a short fade.
 */
const MobileNav = ({ isOpen, onClose, logo, onLogoClick }: MobileNavProps) => {
  const { pathname } = useLocation();

  // The light wordmark sits exactly where the navbar's dark one is, measured
  // as the menu opens, so the circle turns the logo light as its edge passes.
  // The file is fetched once the page has settled, not with it.
  const [at, setAt] = useState<{ top: number; left: number; height: number } | null>(null);
  const [lightSrc, setLightSrc] = useState(false);
  useLayoutEffect(() => {
    if (!isOpen) return;
    const place = () => {
      const r = logo.current?.getBoundingClientRect();
      if (r) setAt({ top: r.top, left: r.left, height: r.height });
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [isOpen, logo]);
  useEffect(() => {
    if (isOpen) setLightSrc(true);
    const id = window.setTimeout(() => setLightSrc(true), 1500);
    return () => window.clearTimeout(id);
  }, [isOpen]);
  // No Home entry: the logo is the home link on every page, which is the
  // convention everyone already knows, and the row earned more useful
  // destinations than it has room for.
  const menuItems = [
    { name: 'Gallery', path: '/gallery', here: pathname.startsWith('/gallery') || pathname.startsWith('/photo/') },
    { name: 'Weddings', path: '/wedding-photography', here: pathname.startsWith('/wedding-photography') },
    { name: 'Journal', path: '/journal', here: pathname.startsWith('/journal') },
    { name: 'About', path: '/about', here: pathname.startsWith('/about') },
  ];

  // One line at a time on the way in; on the way out everything goes together.
  const rise = (i: number) => ({
    opacity: isOpen ? 1 : 0,
    transform: isOpen ? 'none' : 'translateY(22px)',
    transition: isOpen
      ? `opacity .5s ease ${0.18 + i * 0.055}s, transform .65s cubic-bezier(.2,.7,.2,1) ${0.18 + i * 0.055}s`
      : 'opacity .14s ease, transform .2s ease',
    '@media (prefers-reduced-motion: reduce)': { transform: 'none', transition: 'opacity .2s ease' },
  });

  return (
    /**
     * A closed menu is not "an overlay at opacity 0". It has to be gone.
     *
     * This used to fade with framer-motion and switch itself off with
     * `animate={{ pointerEvents: isOpen ? 'auto' : 'none' }}`, which has two
     * problems. The small one: framer cannot tween a keyword, so it sets it
     * through the animation pipeline, and the write lands on the next frame
     * rather than in the same commit as the state change. That is a couple of
     * frames on an idle desktop and longer on a phone mid route change, all of
     * them frames where an invisible full-screen overlay is still taking taps.
     *
     * The large one: `pointer-events: none` is INHERITED, so any descendant
     * that sets `auto` climbs straight back out of it. CTAButton did exactly
     * that, which left the menu's Contact button live and invisible over the
     * middle of every phone screen. On the gallery login it lands on the
     * password box, because iOS lays a fixed overlay out against the visible
     * viewport (~664px with Safari's chrome) while the page underneath is
     * still centred against `100vh` (844px), which slides the menu's contents
     * ~90px up relative to the form. That is the 100% repro: tap Gallery Pass,
     * tap the password box, land on /contact.
     *
     * So: plain CSS, same idiom as PortalHeader's dropdown. `pointerEvents`
     * lands synchronously with the state change, and `visibility`, which
     * inherits and which nothing here overrides, takes the whole subtree out
     * of hit testing, the tab order and the a11y tree once the fade is done.
     * Transitioning visibility is what keeps the fade visible on the way out:
     * a discrete property flips at the END of its transition when going to
     * `hidden`, and at the START when coming back to `visible`.
     */
    <Box
      id="site-menu"
      position="fixed"
      top="0"
      left="0"
      right="0"
      bottom="0"
      bg={ESPRESSO}
      color={CREAM}
      zIndex={1000}
      display={{ base: 'flex', lg: 'none' }}
      flexDirection="column"
      visibility={isOpen ? 'visible' : 'hidden'}
      pointerEvents={isOpen ? 'auto' : 'none'}
      aria-hidden={isOpen ? undefined : true}
      sx={{
        ...menuCircle(isOpen, ORIGIN),
        transition: isOpen
          ? `clip-path .62s ${EASE}, visibility 0s linear 0s`
          : `clip-path .42s ${EASE}, visibility 0s linear .42s`,
        '@media (prefers-reduced-motion: reduce)': {
          clipPath: 'none',
          opacity: isOpen ? 1 : 0,
          transition: `opacity .2s ease, visibility 0s linear ${isOpen ? '0s' : '.2s'}`,
        },
      }}
      pt={`calc(${SITE_HEADER_H}px + env(safe-area-inset-top, 0px))`}
      pb="calc(24px + env(safe-area-inset-bottom, 0px))"
      px={8}
    >
      {at && lightSrc && (
        <Link
          as={RouterLink}
          to="/"
          onClick={(e: MouseEvent) => {
            onClose();
            onLogoClick(e);
          }}
          position="absolute"
          top={`${at.top}px`}
          left={`${at.left}px`}
          lineHeight={0}
          tabIndex={-1}
          aria-hidden="true"
          sx={{ WebkitTapHighlightColor: 'transparent' }}
        >
          <Image src="/assets/images/logo-light.svg" alt="" htmlWidth={460} htmlHeight={70} width="auto" h={`${at.height}px`} decoding="async" />
        </Link>
      )}
      <Flex as="nav" aria-label="Menu" direction="column" flex="1" justify="center" minH={0}>
        <Text
          fontSize="10px"
          letterSpacing="0.3em"
          textTransform="uppercase"
          color={GOLD}
          mb={3}
          sx={rise(0)}
        >
          Contents
        </Text>
        {menuItems.map((item, i) => (
          <Link
            key={item.path}
            as={RouterLink}
            to={item.path}
            aria-current={item.here ? 'page' : undefined}
            onClick={onClose}
            display="flex"
            alignItems="baseline"
            gap={4}
            py={3}
            borderBottom="1px solid rgba(230,207,159,.16)"
            color={item.here ? GOLD_PALE : CREAM}
            textDecoration="none"
            _hover={{ textDecoration: 'none', color: GOLD_PALE }}
            sx={{
              ...rise(i + 1),
              WebkitTapHighlightColor: 'transparent',
              '&:focus': { outline: 'none' },
              '&:focus-visible': { boxShadow: `0 0 0 2px ${GOLD}`, borderRadius: '2px' },
            }}
          >
            <Text as="span" fontSize="11px" letterSpacing="0.2em" color={GOLD} minW="1.6em" sx={{ fontVariantNumeric: 'tabular-nums' }}>
              {String(i + 1).padStart(2, '0')}
            </Text>
            <Text as="span" fontFamily="heading" fontWeight="300" fontSize="clamp(2.1rem, 10.5vw, 2.75rem)" lineHeight="1.05">
              {item.name}
            </Text>
            {item.here && (
              <Text as="span" ml="auto" fontSize="9px" letterSpacing="0.26em" textTransform="uppercase" color={GOLD}>
                You are here
              </Text>
            )}
          </Link>
        ))}

        {/* Contact is the conversion path, the filled pill; Client Portal is
            the same pill outlined, so the pair matches and Contact still
            leads. One row from 350px: Client Portal is 184px wide and gives
            up some of its side padding below 390px (its label never wraps,
            the spare padding just gets thinner). Under 350px the label would
            not fit beside Contact, so the two stack, each the full width. */}
        <Box
          display="grid"
          gap={3}
          mt={9}
          sx={{
            ...rise(menuItems.length + 1),
            gridTemplateColumns: '1fr',
            '@media (min-width: 350px)': { gridTemplateColumns: 'max-content minmax(0, max-content)' },
          }}
        >
          <PillButtons>
            <CTAButton to="/contact" onClick={onClose} variant="solid" tone="dark" size="md">
              Contact
            </CTAButton>
            <CTAButton
              to="/portal"
              onClick={onClose}
              variant="outline"
              tone="dark"
              size="md"
              aria-current={pathname.startsWith('/portal') ? 'page' : undefined}
            >
              Client Portal
              <Box as="span" aria-hidden="true" ml="0.6em">
                &rarr;
              </Box>
            </CTAButton>
          </PillButtons>
        </Box>
      </Flex>

      <Flex
        justify="space-between"
        pt={4}
        borderTop="1px solid rgba(230,207,159,.16)"
        fontSize="9px"
        letterSpacing="0.26em"
        textTransform="uppercase"
        color="rgba(244,237,225,.5)"
        sx={rise(menuItems.length + 2)}
      >
        <span>Vero Photography</span>
        <span>Wedding &amp; Portrait</span>
      </Flex>
    </Box>
  );
};

export default MobileNav;
