import { Box, Flex, Link, Text } from '@chakra-ui/react';
import { Link as RouterLink } from 'react-router-dom';
import { SITE_HEADER_H } from './siteHeader';

/**
 * The end of every page: the header, upside down. Same white, same insets, same
 * height on a desktop, with a gold hairline where the header has its shadow.
 *
 * WHY WHITE. It was a sheet of cream under a strip of white, so the contact page
 * ended beige, white, beige. A near-black version was tried in December 2026 and
 * Alex turned it down: everything above it is white and gold.
 *
 * NO WORDMARK. The header is sticky, so a second copy down here read as a
 * duplicate. The monogram says whose page this was, and it links home.
 *
 * NO CONTACT ICONS. The Contact page lists every way to reach her.
 *
 * COLLAB, NOT COLLABORATE, so the four links fit one line on a 320px phone.
 */

/** The monogram at the size of the one in the header's wordmark. */
const Seal = () => (
  <svg width="34" height="34" viewBox="109 5 60 60" fill="none" aria-hidden="true" focusable="false" style={{ display: 'block' }}>
    <circle cx="139" cy="35" r="29" fill="#f8f1e0" stroke="#c9a96e" strokeWidth="1.2" />
    <path d="M136.865 23.0692C140.881 22.7923 144.412 22.6538 147.458 22.6538C156.042 22.6538 160.335 25.6827 160.335 31.7404C160.335 34.5442 159.608 37.0019 158.154 39.1135C157.392 40.2558 156.215 41.1731 154.623 41.8654C153.031 42.5231 151.11 42.8519 148.86 42.8519H141.175V59H136.865V23.0692ZM147.51 23.1731C145.502 23.1731 143.39 23.2942 141.175 23.5365V42.3327H148.86C153.74 42.125 156.181 38.6288 156.181 31.8442C156.181 29.075 155.454 26.9462 154 25.4577C152.546 23.9346 150.383 23.1731 147.51 23.1731Z" fill="#8a6e35" />
    <path d="M143.321 9.73078C143.979 10.3885 144.308 11.2365 144.308 12.275C144.308 13.1404 144.117 14.0231 143.737 14.9231L130.444 46.0769L129.873 46.3366L116.788 9.73078H121.202L132.054 40.4692L143.113 14.9231C143.494 14.0577 143.685 13.1577 143.685 12.2231C143.685 11.2885 143.425 10.5615 142.906 10.0423L143.321 9.73078Z" fill="#8a6e35" />
  </svg>
);

const LINKS = [
  { to: '/contact', label: 'Contact' },
  { to: '/collaborate', label: 'Collab' },
  { to: '/privacy', label: 'Privacy' },
  { to: '/terms', label: 'Terms' },
];

// The cursor's seven colours, top to bottom. They are gerz.dev's own, shared
// with the icon below, so they are literals here and not theme tokens.
const CURSOR =
  'linear-gradient(#f39a1d 0 23%, #6f9a3e 0 46%, #5a50d0 0 61%, #12909d 0 76%, #8a5cf6 0 84%, #58b82c 0 92%, #1b84dd 0)';

/**
 * The maker's signature: the gerz.dev icon, the name and a blinking cursor.
 *
 * The icon, the spelling, the cursor, the link (www included) and the 44px
 * height are fixed: they come from the one signature used on every site, in
 * AlexWebsite docs/redesign/signature.html. Size, font and placement are ours.
 * Jost, because this site already loads it, at small-print size and colour.
 *
 * A plain followable link on purpose: no nofollow, no noreferrer, no tracking.
 * Every size is fixed, so nothing moves while the page loads.
 */
const MakerCredit = () => (
  <Link
    href="https://www.gerz.dev/?from=vero"
    target="_blank"
    rel="noopener"
    aria-label="Made by gerz.dev"
    display="inline-flex"
    alignItems="center"
    gap="6px"
    h="44px"
    textStyle="footNote"
    _hover={{ color: 'brand.accentTextDeep', textDecoration: 'none' }}
    transition="color 0.3s"
  >
    <svg aria-hidden="true" focusable="false" width="16" height="16" viewBox="0 0 100 100" style={{ display: 'block', flex: 'none' }}>
      <rect width="100" height="100" rx="23" fill="#0b0e17" />
      <g transform="translate(-11 0)" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="46" cy="42" r="18" />
        <path d="M64 24v43c0 11-8 18-18 18-7 0-13-3-16-8" />
      </g>
      <rect x="71" y="20" width="6" height="10.83" fill="#f39a1d" />
      <rect x="71" y="30.58" width="6" height="10.83" fill="#6f9a3e" />
      <rect x="71" y="41.16" width="6" height="7.15" fill="#5a50d0" />
      <rect x="71" y="48.06" width="6" height="7.15" fill="#12909d" />
      <rect x="71" y="54.96" width="6" height="3.93" fill="#8a5cf6" />
      <rect x="71" y="58.64" width="6" height="3.93" fill="#58b82c" />
      <rect x="71" y="62.32" width="6" height="3.93" fill="#1b84dd" />
    </svg>
    <span>
      gerz.dev
      <Box
        as="i"
        aria-hidden="true"
        display="inline-block"
        w="2px"
        h="1em"
        ml="0.15em"
        verticalAlign="-0.16em"
        bgImage={CURSOR}
        sx={{
          '@keyframes gerzBlink': { '50%': { opacity: 0 } },
          animation: 'gerzBlink 1.2s steps(1) infinite',
          '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
        }}
      />
    </span>
  </Link>
);

/**
 * `credit` is off by default because the portal and admin login screens draw
 * this same footer, and the credit belongs on the public site only.
 *
 * One row from md up: whose site, where to go, who made it. On a phone the same
 * three things take two short rows, because they cannot share 390px.
 */
const Footer = ({ credit = false }: { credit?: boolean }) => (
  <Box
    as="footer"
    bg="white"
    borderTop="1px solid"
    borderColor="brand.accent"
    px={{ base: 4, md: 8, xl: 10 }}
  >
    <Flex
      // The gallery's floating action bar stops where this starts (see
      // GalleryActionBar in ClientGallery).
      data-footer-seal=""
      align="center"
      justify="space-between"
      flexWrap={{ base: 'wrap', md: 'nowrap' }}
      minH={{ md: `${SITE_HEADER_H}px` }}
      pt={{ base: 1, md: 0 }}
    >
      <Flex align="center" gap={3} flex={{ md: '1 1 0' }}>
        <Link as={RouterLink} to="/" aria-label="Vero Photography, home" display="flex" alignItems="center" minW="44px" h="44px" _hover={{ opacity: 0.8 }} transition="opacity 0.3s">
          <Seal />
        </Link>
        <Copyright display={{ base: 'none', md: 'block' }} />
      </Flex>

      <Flex as="nav" aria-label="Footer" align="center" mr={{ base: '-6px', md: 0 }}>
        {LINKS.map((l) => (
          <Link
            key={l.to}
            as={RouterLink}
            to={l.to}
            display="inline-flex"
            alignItems="center"
            h="44px"
            px={{ base: 'clamp(5px, 2vw, 10px)', lg: 4 }}
            textStyle="footLink"
            _hover={{ color: 'brand.accentText', textDecoration: 'none' }}
            transition="color 0.3s"
          >
            {l.label}
          </Link>
        ))}
      </Flex>

      <Flex flex={{ base: '1 0 100%', md: '1 1 0' }} align="center" justify={{ base: 'space-between', md: 'flex-end' }} mt={{ base: -1.5, md: 0 }} minH={{ base: '44px', md: 0 }}>
        <Copyright display={{ base: 'block', md: 'none' }} />
        {credit && <MakerCredit />}
      </Flex>
    </Flex>
  </Box>
);

const Copyright = ({ display }: { display: Record<string, string> }) => (
  <Text m={0} display={display} textStyle="footNote">
    © {new Date().getFullYear()} Vero Photography
  </Text>
);

export default Footer;
