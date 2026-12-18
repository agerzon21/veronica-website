import { Box, Flex, Text } from '@chakra-ui/react';
import type { DriveFile } from './ClientGallery';
import { formatGalleryExpiry } from './GalleryHeading';
import { galleryLine, galleryMasthead } from '../data/client-greeting';
import { driveThumbSrcSet, thumbAt } from '../utils/driveImage';
import { PORTAL_HEADER_H } from './portalLayout';
import { scrollBehavior } from '../utils/motion';

/** The cover's Open: down to the photographs (the anchor above the grid clears the portal header). */
const toPhotos = () =>
  document.getElementById('gallery-filter-anchor')?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });

/**
 * The top of a delivered client gallery (2026-12-17), set like the top of a
 * public gallery page (GalleryIssueHeader): the client's own photograph as a
 * magazine cover with their names as the masthead.
 *
 * On a computer the cover stands as a print on the left and the page is set
 * beside it: the heading, a line, how many photographs, how long they are
 * here and how to save them. On a phone the cover fills most of the first
 * screen and the same notes follow it.
 *
 * Only ONE photograph is fetched for the cover, at the width it is shown, so
 * this adds a single image to the page however big the gallery is.
 */
export interface ClientGalleryOpeningProps {
  /** Every file in the gallery, unfiltered, in delivery order. */
  files: DriveFile[];
  /** Vero's own title for the gallery, when she set one. */
  galleryTitle?: string | null;
  clientName: string | null;
  totalCount: number;
  sectionCount: number;
  favoritesCount: number;
  expiresAt?: string | null;
  /** True on /portal/pass, where nobody signed in to an account. */
  guest: boolean;
  /** /portal/pass may carry Download All in its header menu instead of the bar. */
  actionsInHeader: boolean;
  warning?: string;
}

const CREAM = '#f4f0e9';
const HAIRLINE = '#e4dccd';
const shade =
  'linear-gradient(rgba(15,12,9,.42), rgba(15,12,9,0) 30%, rgba(15,12,9,0) 50%, rgba(15,12,9,.7))';

/**
 * The cover photograph: the first portrait-shaped photo near the start of the
 * delivery (a cover is upright), else the first photograph at all. Videos
 * never, their thumbnail is a still Drive may not have made yet.
 */
function pickCover(files: DriveFile[]): DriveFile | null {
  const photos = files.filter((f) => !f.mimeType.startsWith('video/'));
  const early = photos.slice(0, 12);
  return early.find((f) => f.width && f.height && f.height > f.width) ?? photos[0] ?? null;
}

/**
 * The masthead in one or two lines. A couple breaks before the ampersand
 * ("EMMA" over "& DANIEL"), anything else long breaks at the space nearest
 * its middle, so the type can stay large on a phone.
 */
export function mastheadLines(text: string): string[] {
  const t = text.trim().replace(/\s+/g, ' ');
  if (t.length <= 10) return [t];
  const spaces: number[] = [];
  const beforeAmp: number[] = [];
  for (let i = 0; i < t.length; i++) {
    if (t[i] !== ' ') continue;
    spaces.push(i);
    if (t[i + 1] === '&') beforeAmp.push(i);
  }
  const pool = beforeAmp.length ? beforeAmp : spaces;
  if (!pool.length) return [t];
  const mid = t.length / 2;
  const at = pool.reduce((a, b) => (Math.abs(b - mid) < Math.abs(a - mid) ? b : a));
  return [t.slice(0, at), t.slice(at + 1)];
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function Cover({
  file,
  masthead,
  line,
  totalCount,
  phone,
}: {
  file: DriveFile | null;
  masthead: string;
  line: string;
  totalCount: number;
  phone: boolean;
}) {
  const lines = mastheadLines(masthead);
  const longest = Math.max(...lines.map((l) => l.length), 1);
  const mast = `min(16cqw, ${(118 / longest).toFixed(2)}cqw)`;
  const top = phone ? '4%' : '5%';
  return (
    <Box
      position="relative"
      overflow="hidden"
      color="white"
      bg="#2a241e"
      w="100%"
      h="100%"
      sx={{ containerType: 'inline-size' }}
    >
      {file && (
        <Box
          as="img"
          src={thumbAt(file.thumbnailUrl, 800)}
          srcSet={driveThumbSrcSet(file.thumbnailUrl, [400, 800, 1200])}
          sizes={phone ? '100vw' : '(min-width: 62em) 420px, 38vw'}
          alt=""
          position="absolute"
          inset={0}
          w="100%"
          h="100%"
          objectFit="cover"
          objectPosition="center 30%"
          decoding="async"
        />
      )}
      <Box position="absolute" inset={0} bg={shade} />
      <Box
        aria-hidden="true"
        position="absolute"
        left="4%"
        right="4%"
        top={top}
        textAlign="center"
        fontFamily="heading"
        fontWeight="300"
        lineHeight="0.9"
        letterSpacing="0.02em"
        textTransform="uppercase"
        whiteSpace="nowrap"
        textShadow="0 1px 18px rgba(0,0,0,.25)"
        sx={{ fontSize: mast, fontVariantNumeric: 'lining-nums' }}
      >
        {lines.map((l) => (
          <Box key={l}>{l}</Box>
        ))}
      </Box>
      <Flex
        aria-hidden="true"
        position="absolute"
        left="6%"
        right="6%"
        justify="space-between"
        whiteSpace="nowrap"
        borderTop="1px solid rgba(255,255,255,.55)"
        pt="8px"
        fontSize="clamp(8px, 2.5cqw, 10px)"
        letterSpacing="0.26em"
        textTransform="uppercase"
        sx={{ top: `calc(${top} + ${mast} * ${0.9 * lines.length} + 14px)` }}
      >
        {/* Two items, not the public covers' three: the third collided with
            the first on a 375px phone. The brand is in the header already. */}
        <span>Private gallery</span>
        <span>{totalCount ? plural(totalCount, 'photo', 'photos') : ''}</span>
      </Flex>
      {/* The line and the cue, phone only: on a computer the line is set
          beside the print, as on the public gallery pages. */}
      {phone && (
        <>
          <Text
            aria-hidden="true"
            position="absolute"
            left="8%"
            right="8%"
            bottom="104px"
            textAlign="center"
            textShadow="0 1px 14px rgba(0,0,0,.45)"
            fontFamily="heading"
            fontStyle="italic"
            fontSize="1.35rem"
            lineHeight="1.25"
          >
            {line}
          </Text>
          {/* The folio, as on the public gallery covers: the count, and Open. */}
          <Flex
            position="absolute"
            left="6%"
            right="6%"
            bottom="20px"
            align="center"
            gap="14px"
            pt="12px"
            borderTop="1px solid rgba(230,207,159,.75)"
          >
            <Text
              aria-hidden="true"
              fontFamily="heading"
              fontWeight="300"
              fontSize="2.6rem"
              lineHeight="0.8"
              color="#e6cf9f"
              sx={{ fontVariantNumeric: 'lining-nums' }}
            >
              {totalCount || ''}
            </Text>
            <Text
              aria-hidden="true"
              flex="1"
              minW={0}
              fontSize="9.5px"
              lineHeight="1.5"
              letterSpacing="0.24em"
              textTransform="uppercase"
              color="rgba(255,255,255,.82)"
            >
              {totalCount === 1 ? 'Photograph' : 'Photographs'}
              <br />
              Private gallery
            </Text>
            <Box
              as="button"
              type="button"
              onClick={toPhotos}
              display="inline-flex"
              alignItems="center"
              gap="8px"
              px="16px"
              py="10px"
              border="1px solid rgba(230,207,159,.8)"
              borderRadius="999px"
              bg="rgba(28,25,22,.35)"
              color="white"
              fontSize="10px"
              fontWeight="500"
              lineHeight="1"
              letterSpacing="0.22em"
              textTransform="uppercase"
              aria-label="Open the photographs"
              sx={{ WebkitTapHighlightColor: 'transparent' }}
            >
              Open
              <Box as="span" aria-hidden="true" fontSize="14px" letterSpacing="0" color="#e6cf9f">
                &rarr;
              </Box>
            </Box>
          </Flex>
        </>
      )}
    </Box>
  );
}

/** How long the photographs stay, as a small printed notice. */
function Expiry({ expiresAt, guest, center }: { expiresAt: string; guest: boolean; center?: boolean }) {
  return (
    <Box textAlign={center ? 'center' : 'left'}>
      <Text fontSize="10px" letterSpacing="0.26em" textTransform="uppercase" color="brand.accentText">
        Available until
      </Text>
      <Text fontFamily="heading" fontSize="1.6rem" lineHeight="1.2" color="gray.800" mt={1}>
        {formatGalleryExpiry(expiresAt)}
      </Text>
      <Text fontSize="xs" fontWeight="300" color="gray.600" mt={1}>
        {guest ? 'Contact Veronika if you need it extended.' : 'Download what you want to keep by then.'}
      </Text>
    </Box>
  );
}

/** The three ways to save, numbered like a contents page. */
function SaveNotes({ actionsInHeader }: { actionsInHeader: boolean }) {
  const notes = [
    ['Long-press and Save', 'On a phone, hold any photo and pick Save to send it to your camera roll.'],
    ['Or tap, then Save', 'Open a photo, then use its Save button. Print quality lives under View original in Drive.'],
    [
      'Download All',
      actionsInHeader
        ? 'For every photo at print quality, open the menu at the top of the page and pick Download All.'
        : 'For every photo at print quality, use Download All in the bar at the bottom of the screen.',
    ],
  ];
  return (
    <Box>
      <Text fontSize="10px" letterSpacing="0.26em" textTransform="uppercase" color="brand.accentText" mb={2}>
        How to save your photos
      </Text>
      {notes.map(([title, body], i) => (
        <Flex key={title} gap={4} py={3} borderTop="1px solid" borderColor={HAIRLINE} align="baseline">
          <Text
            as="span"
            fontFamily="heading"
            fontSize="1.15rem"
            color="brand.accentText"
            flexShrink={0}
            w="1.4rem"
            sx={{ fontVariantNumeric: 'lining-nums' }}
          >
            {String(i + 1).padStart(2, '0')}
          </Text>
          <Box minW={0}>
            <Text fontSize="sm" fontWeight="500" color="gray.800">
              {title}
            </Text>
            <Text fontSize="xs" fontWeight="300" color="gray.600" lineHeight="1.6" mt={0.5}>
              {body}
            </Text>
          </Box>
        </Flex>
      ))}
    </Box>
  );
}

export default function ClientGalleryOpening({
  files,
  galleryTitle,
  clientName,
  totalCount,
  sectionCount,
  favoritesCount,
  expiresAt,
  guest,
  actionsInHeader,
  warning,
}: ClientGalleryOpeningProps) {
  const cover = pickCover(files);
  const masthead = galleryMasthead(galleryTitle, clientName);
  const line = galleryLine(galleryTitle, clientName);
  const counts = [
    totalCount ? plural(totalCount, 'photograph', 'photographs') : null,
    sectionCount > 0 ? plural(sectionCount, 'section', 'sections') : null,
    favoritesCount > 0 ? `${favoritesCount} favorited` : null,
  ].filter(Boolean) as string[];

  const warningNote = warning ? (
    <Text fontSize="sm" fontWeight="300" mt={5} color="orange.600">
      {warning}
    </Text>
  ) : null;

  return (
    <Box bg={CREAM}>
      {/* Phone: the cover, then the notes. */}
      <Box display={{ base: 'block', md: 'none' }}>
        <Box h={`calc(86svh - ${PORTAL_HEADER_H}px)`} minH="460px">
          <Cover file={cover} masthead={masthead} line={line} totalCount={totalCount} phone />
        </Box>
        <Text as="h1" position="absolute" w="1px" h="1px" overflow="hidden" m={0} sx={{ clip: 'rect(0 0 0 0)' }}>
          {masthead}
        </Text>
        <Box px={5} pt={6}>
          {counts.length > 0 && (
            <Box textAlign="center">
              <Box w="40px" h="1px" bg="brand.accent" mx="auto" mb={3} />
              <Text fontSize="10px" letterSpacing="0.24em" textTransform="uppercase" color="gray.600" lineHeight="1.9">
                {counts.join(' · ')}
              </Text>
            </Box>
          )}
          {expiresAt && (
            <Box mt={6}>
              <Expiry expiresAt={expiresAt} guest={guest} center />
            </Box>
          )}
          {warningNote}
          <Box mt={7}>
            <SaveNotes actionsInHeader={actionsInHeader} />
          </Box>
        </Box>
      </Box>

      {/* Computer: the cover as a print, the page set beside it. */}
      <Flex
        display={{ base: 'none', md: 'flex' }}
        maxW="1180px"
        mx="auto"
        px={{ md: 8, lg: 12 }}
        pt={12}
        pb={4}
        gap={{ md: 10, lg: 20 }}
        align="center"
      >
        <Box
          flex="none"
          w={{ md: '38vw', lg: '420px' }}
          maxW="460px"
          boxShadow="0 2px 4px rgba(30,24,16,.1), 0 40px 70px -34px rgba(30,24,16,.6)"
          sx={{ aspectRatio: '0.77', maxHeight: `calc(100svh - ${PORTAL_HEADER_H + 120}px)` }}
        >
          <Cover file={cover} masthead={masthead} line={line} totalCount={totalCount} phone={false} />
        </Box>
        <Box flex="1" minW={0} maxW="520px">
          <Text fontSize="11px" letterSpacing="0.28em" textTransform="uppercase" color="brand.accentText">
            Private gallery &middot; Vero Photography
          </Text>
          <Text
            as="h1"
            fontFamily="heading"
            fontWeight="300"
            fontSize={{ md: '3.25rem', lg: '4.25rem' }}
            lineHeight="1.02"
            color="gray.800"
            mt={4}
            mb={0}
          >
            {masthead}
          </Text>
          <Text fontFamily="heading" fontStyle="italic" fontSize={{ md: '1.3rem', lg: '1.5rem' }} lineHeight="1.35" color="gray.700" mt={3}>
            {line}
          </Text>
          {counts.length > 0 && (
            <Flex align="center" gap={3} mt={5} fontSize="11px" letterSpacing="0.24em" textTransform="uppercase" color="gray.600">
              <Box w="40px" h="1px" bg="brand.accent" flexShrink={0} />
              {counts.join(' · ')}
            </Flex>
          )}
          {expiresAt && (
            <Box mt={7}>
              <Expiry expiresAt={expiresAt} guest={guest} />
            </Box>
          )}
          {warningNote}
          <Box mt={7}>
            <SaveNotes actionsInHeader={actionsInHeader} />
          </Box>
        </Box>
      </Flex>
    </Box>
  );
}
