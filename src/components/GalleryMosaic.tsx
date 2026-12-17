import { Box, Flex, Text } from '@chakra-ui/react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import ring from '../data/gallery-ring.json';
import { GALLERY_COMING_SOON, type GalleryCategory } from '../data/gallery-categories';
import { CONTOUR_H, CONTOUR_W, contourPath } from '../utils/contours';
import { gridSrcSet } from '../utils/gridSrcSet';
import { prefersReducedMotion } from '../utils/motion';
import { SITE_HEADER_H } from './siteHeader';
import { FirstScreenCue } from './ui/ScrollCue';

/**
 * The front page of the portfolio: one tile per gallery, each turning slowly
 * through that gallery's own photographs, with its name on the photograph.
 *
 * On a computer the six tiles fill one screen, in three staggered columns, and
 * pointing at one quiets the others. On a phone they are tall cards you scroll
 * down through, each one sliding up over the last and settling a few pixels
 * lower than it, like prints laid on a pile.
 *
 * THE TURNING is deliberately cautious. A tile only moves on once its next
 * photograph has fully arrived and decoded (a slow phone sees the current one
 * for longer, never a blank), only while the tile is on screen and the tab is
 * in front, and not at all for anyone who has asked for reduced motion. The
 * tiles start at different moments so they never change in step.
 *
 * The photographs are src/data/gallery-ring.json, written by
 * `npm run wall-photos` from RING_PHOTOS in scripts/build-wall-photos.mjs.
 */

interface Print {
  category: GalleryCategory;
  src: string;
  ratio: number;
  width: number;
  /** Where the subject is, as an object-position (build-wall-photos.mjs). */
  focus: string;
  tint: string;
}

const TILES: { name: GalleryCategory; title: string; area: string }[] = [
  { name: 'weddings', title: 'Weddings', area: '1 / 1 / 8 / 2' },
  { name: 'portraits', title: 'Portraits', area: '1 / 2 / 6 / 3' },
  { name: 'maternity', title: 'Maternity', area: '1 / 3 / 9 / 4' },
  { name: 'family', title: 'Family', area: '8 / 1 / 13 / 2' },
  { name: 'proposals', title: 'Proposals', area: '6 / 2 / 13 / 3' },
  { name: 'aerial', title: 'Aerial', area: '9 / 3 / 13 / 4' },
];

/** How long each photograph stays, and the drift that runs while it does. */
const STAY_MS = 7000;

const GAP = { base: '14px', md: '10px' };

/** The phone's cards: how far below the header each one settles, and their height. */
const CARD_TOP = SITE_HEADER_H + 10;
const STEP = 9;
const CARD_H = `min(calc(100svh - ${CARD_TOP + 64}px), 640px)`;

/**
 * How wide the photograph is really painted. A tile crops with object-fit:
 * cover, so a wide photograph in a tall tile fills it by HEIGHT and paints
 * far wider than the tile: on an 820 tablet the maternity tile is 290 wide
 * but paints its photograph 1,480 wide. A sizes guess in vw asked for the
 * 400 rung there, and the photographs came out soft. So each tile measures
 * itself before it asks for anything.
 *
 * Capped on 3x phones at one and a half times the screen's pixels. Asking at
 * 3x, a card that paints its photograph 1,050 wide wants 3,150 pixels, which
 * is the full original, and with a few cards loaded that much decoding is
 * where iOS quietly stops drawing images at all. At 1.5x it gets the 1600
 * version, still finer than the eye can tell at arm's length.
 */
const sizesFor = (p: Print, box: Box) => {
  const dpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;
  const cap = dpr > 2 ? 1.5 / dpr : 1;
  return `${Math.ceil(Math.max(box.w, box.h * p.ratio) * cap)}px`;
};

interface Box {
  w: number;
  h: number;
}

const Photo = ({
  p,
  box,
  top,
  turned,
  eager,
}: {
  p: Print;
  box: Box;
  top: boolean;
  turned: boolean;
  eager: boolean;
}) => (
  <Box
    as="img"
    src={p.src}
    srcSet={gridSrcSet(p.src, p.width)}
    sizes={sizesFor(p, box)}
    alt=""
    loading={eager ? 'eager' : 'lazy'}
    decoding="async"
    draggable={false}
    position="absolute"
    inset={0}
    w="100%"
    h="100%"
    objectFit="cover"
    objectPosition={p.focus}
    zIndex={top ? 2 : 1}
    style={top && turned ? { animation: `mosaicIn ${STAY_MS}ms cubic-bezier(0.25, 0.6, 0.3, 1) both` } : undefined}
  />
);

const Tile = ({
  name,
  title,
  area,
  index,
}: {
  name: GalleryCategory;
  title: string;
  area: string;
  index: number;
}) => {
  const photos = (ring as Print[]).filter((p) => p.category === name);
  const open = !GALLERY_COMING_SOON.includes(name) && photos.length > 0;
  const ref = useRef<HTMLDivElement>(null);
  const [cur, setCur] = useState(0);
  const [under, setUnder] = useState<number | null>(null);
  const [box, setBox] = useState<Box | null>(null);
  const boxRef = useRef<Box | null>(null);

  // Measured before the first paint, so the first request is already the
  // right size; in steps of 100px so a window being dragged wider does not
  // ask again for every pixel.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      const next = { w: Math.ceil(r.width / 100) * 100, h: Math.ceil(r.height / 100) * 100 };
      const was = boxRef.current;
      if (!was || was.w !== next.w || was.h !== next.h) {
        boxRef.current = next;
        setBox(next);
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el || photos.length < 2 || prefersReducedMotion()) return;
    let alive = true;
    let seen = false;
    let at = 0;
    let timer: ReturnType<typeof setTimeout>;
    const io = new IntersectionObserver(([e]) => {
      seen = e.isIntersecting;
    }, { threshold: 0.2 });
    io.observe(el);

    const tick = async () => {
      if (!alive) return;
      if (seen && document.visibilityState === 'visible') {
        const next = (at + 1) % photos.length;
        const p = photos[next];
        const img = new Image();
        if (boxRef.current) img.sizes = sizesFor(p, boxRef.current);
        const set = gridSrcSet(p.src, p.width);
        if (set) img.srcset = set;
        img.src = p.src;
        try {
          await img.decode();
        } catch {
          // Not this time; the same photograph is tried again on the next turn.
        }
        if (!alive) return;
        if (img.complete && img.naturalWidth) {
          setUnder(at);
          setCur(next);
          at = next;
        }
      }
      timer = setTimeout(tick, STAY_MS + index * 350);
    };
    timer = setTimeout(tick, 2600 + index * 1300);
    return () => {
      alive = false;
      clearTimeout(timer);
      io.disconnect();
    };
    // The photographs are fixed at build time; the tile only ever starts once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const shown = [...new Set([under, cur])].filter((i): i is number => i !== null).sort((a, b) => a - b);
  const linkProps = open ? { as: Link, to: `/gallery/${name}` } : {};

  return (
    <Box
      ref={ref}
      data-testid={`gallery-name-${name}`}
      data-open={open || undefined}
      {...linkProps}
      role={open ? undefined : 'group'}
      aria-label={open ? `${title} gallery` : `${title}, coming soon`}
      display="block"
      position={{ base: 'sticky', md: 'relative' }}
      top={{ base: `${CARD_TOP + index * STEP}px`, md: 'auto' }}
      gridArea={{ base: 'auto', md: area }}
      h={{ base: open ? CARD_H : '220px', md: 'auto' }}
      minH={0}
      overflow="hidden"
      borderRadius={{ base: '18px', md: '6px' }}
      bg={photos[cur]?.tint ?? '#2b2520'}
      color="white"
      boxShadow={{ base: '0 -14px 34px -12px rgba(20, 16, 12, 0.45)', md: 'none' }}
      cursor={open ? 'pointer' : 'default'}
      transition="filter 0.5s ease"
      _hover={{ textDecoration: 'none' }}
      _focusVisible={{ outline: '3px solid', outlineColor: 'brand.accent', outlineOffset: '3px' }}
      sx={{
        WebkitTapHighlightColor: 'transparent',
        '& .mosaic-photos': { transition: 'transform 1.2s cubic-bezier(0.22, 1, 0.36, 1)' },
        '& .mosaic-shade': { transition: 'opacity 0.6s ease' },
        '@media (hover: hover)': open
          ? {
              '&:hover .mosaic-photos': { transform: 'scale(1.035)' },
              '&:hover .mosaic-shade': { opacity: 0.55 },
              '&:hover .mosaic-arrow': { transform: 'translateX(4px)', bg: 'white', color: 'gray.800' },
            }
          : {},
      }}
    >
      {open ? (
        <Box className="mosaic-photos" position="absolute" inset={0}>
          {box &&
            shown.map((i) => (
              <Photo key={i} p={photos[i]} box={box} top={i === cur} turned={under !== null} eager={index === 0} />
            ))}
        </Box>
      ) : (
        <Box
          as="svg"
          viewBox={`0 0 ${CONTOUR_W} ${CONTOUR_H}`}
          preserveAspectRatio="xMidYMid slice"
          position="absolute"
          inset={0}
          w="100%"
          h="100%"
          aria-hidden="true"
        >
          <path d={contourPath()} fill="none" stroke="rgba(201, 169, 110, 0.55)" strokeWidth="1.1" />
        </Box>
      )}

      {/* The whole photograph darkens a little, so white words read anywhere on it. */}
      <Box
        className="mosaic-shade"
        position="absolute"
        inset={0}
        zIndex={3}
        pointerEvents="none"
        bg={
          open
            ? {
                base: 'linear-gradient(0deg, rgba(20, 16, 12, 0.14) 0%, rgba(20, 16, 12, 0.22) 55%, rgba(20, 16, 12, 0.5) 100%)',
                md: 'linear-gradient(180deg, rgba(20, 16, 12, 0.14) 0%, rgba(20, 16, 12, 0.24) 55%, rgba(20, 16, 12, 0.5) 100%)',
              }
            : 'transparent'
        }
      />

      <Flex
        position="absolute"
        left={0}
        right={0}
        // On a phone the name sits at the top, so it is the first thing seen
        // as each card slides up over the last.
        top={{ base: 0, md: 'auto' }}
        bottom={{ base: 'auto', md: 0 }}
        zIndex={4}
        align={{ base: 'center', md: 'flex-end' }}
        justify="space-between"
        gap={3}
        px={{ base: 5, md: 'clamp(16px, 1.6vw, 30px)' }}
        pt={{ base: 4, md: 0 }}
        pb={{ base: 0, md: 'clamp(14px, 1.5vw, 28px)' }}
        textShadow="0 1px 14px rgba(0, 0, 0, 0.35)"
      >
        <Box minW={0}>
          {!open && (
            <Text fontSize="xs" letterSpacing="0.14em" textTransform="uppercase" color="rgba(255, 255, 255, 0.72)" mb={1}>
              Coming soon
            </Text>
          )}
          <Text
            as="h2"
            fontFamily="heading"
            fontWeight="300"
            fontSize={{ base: '2.25rem', md: 'clamp(1.75rem, 2.5vw, 3.25rem)' }}
            lineHeight="1.05"
          >
            {title}
          </Text>
        </Box>
        {open && (
          <Flex
            className="mosaic-arrow"
            flex="none"
            align="center"
            justify="center"
            w={{ base: '42px', md: 'clamp(36px, 2.6vw, 48px)' }}
            h={{ base: '42px', md: 'clamp(36px, 2.6vw, 48px)' }}
            borderRadius="full"
            border="1px solid rgba(255, 255, 255, 0.7)"
            transition="transform 0.5s cubic-bezier(0.22, 1, 0.36, 1), background-color 0.4s ease, color 0.4s ease"
            aria-hidden="true"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M2.5 8h11M9 3.5 13.5 8 9 12.5" />
            </svg>
          </Flex>
        )}
      </Flex>
    </Box>
  );
};

const GalleryMosaic = () => (
  <Box
    bg="white"
    pt={{ base: `${SITE_HEADER_H + 18}px`, md: `${SITE_HEADER_H + 22}px` }}
    pb={{ base: 10, md: 'clamp(16px, 2vw, 32px)' }}
    px={{ base: 3, md: 'clamp(16px, 2vw, 40px)' }}
    sx={{
      '@keyframes mosaicIn': {
        '0%': { opacity: 0, transform: 'scale(1.045)' },
        '22%': { opacity: 1 },
        '100%': { opacity: 1, transform: 'scale(1)' },
      },
    }}
  >
    <Text
      as="h1"
      fontFamily="heading"
      fontStyle="italic"
      fontWeight="400"
      fontSize={{ base: '1.375rem', md: '1.625rem' }}
      lineHeight="1.2"
      color="brand.accentText"
      textAlign="center"
      mb={{ base: 4, md: 'clamp(14px, 1.4vw, 24px)' }}
    >
      A collection of my recent work
    </Text>

    <Box
      as="nav"
      aria-label="Galleries"
      data-testid="gallery-mosaic"
      display={{ base: 'flex', md: 'grid' }}
      flexDirection="column"
      gap={GAP}
      maxW="2200px"
      mx="auto"
      gridTemplateColumns={{ md: '1.2fr 1fr 1fr' }}
      gridTemplateRows={{ md: 'repeat(12, minmax(0, 1fr))' }}
      h={{
        base: 'auto',
        md: `clamp(560px, calc(100svh - ${SITE_HEADER_H + 22}px - 4.25rem - clamp(16px, 2vw, 32px)), 1240px)`,
      }}
      sx={{
        '@media (hover: hover) and (min-width: 48em)': {
          '&:has(> [data-open]:hover) > :not(:hover)': { filter: 'brightness(0.78) saturate(0.85)' },
        },
      }}
    >
      {TILES.map((t, i) => (
        <Tile key={t.name} {...t} index={i} />
      ))}
    </Box>

    <Box display={{ base: 'block', md: 'none' }}>
      <FirstScreenCue />
    </Box>
  </Box>
);

export default GalleryMosaic;
