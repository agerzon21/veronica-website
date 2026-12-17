import { Box, Flex, Icon, Image, Text, type ResponsiveValue } from '@chakra-ui/react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import FaArrowRight from '../icons/fa/FaArrowRight';
import { softPhoto } from '../utils/softPhoto';
import { gridSrcSet } from '../utils/gridSrcSet';
import { GALLERY_COMING_SOON, type GalleryCategory } from '../data/gallery-categories';
import { SITE_HEADER_H } from './siteHeader';

/**
 * The portfolio's front page: one photograph per category, edge to edge, with
 * its name on it. One list, laid out three ways:
 *
 * COMPUTER. A row of tall panels filling the screen. The one under the pointer
 * (or holding keyboard focus) opens wide and the others make room. The picture
 * inside never resizes, the panel uncovers more of it, so nothing stretches.
 *
 * PHONE. A deck. Each photograph slides up over the one before and stops below
 * it, leaving a strip of every earlier one with its name still showing, so the
 * end of the page is all the galleries at once, each one tap away. Plain CSS
 * `position: sticky`: every card is taller than the next by exactly one strip,
 * so they all reach the end of the deck, and let go of it, together.
 *
 * TABLET (no pointer to open a panel with). A flush two by three grid.
 *
 * `sourceWidth` is the file's own pixel width, copied from
 * src/data/photo-dims.json (which scripts/measure-photos.mjs writes). It is
 * the last srcset candidate. Importing photo-dims.json here would pull 18KB
 * into the /gallery chunk to read a handful of numbers.
 *
 * `image: null` is a category with no cover yet. It shows as "Coming soon",
 * like any category on GALLERY_COMING_SOON (src/data/gallery-categories.ts).
 */
interface Tile {
  name: GalleryCategory;
  title: string;
  image: string | null;
  sourceWidth: number;
  /** The narrow closed panel shows the middle of this crop, so it centres the subject. */
  objectPosition: ResponsiveValue<string>;
}

const TILES: Tile[] = [
  {
    name: 'weddings',
    title: 'Weddings',
    image: '/assets/photos/weddings/newlyweds-running-sea.webp',
    sourceWidth: 3500,
    objectPosition: { base: '50% 40%', lg: '50% 40%' },
  },
  {
    name: 'portraits',
    title: 'Portraits',
    image: '/assets/photos/portraits/shadow-play-portrait.webp',
    sourceWidth: 3000,
    objectPosition: { base: '42% 50%', lg: '40% 50%' },
  },
  {
    name: 'maternity',
    title: 'Maternity',
    image: '/assets/photos/maternity/couples-beach-baby-bump-moment.webp',
    sourceWidth: 3000,
    objectPosition: { base: '28% 50%', lg: '22% 50%' },
  },
  {
    name: 'family',
    title: 'Family',
    image: '/assets/photos/family/elegant-family-studio-portrait-black.webp',
    sourceWidth: 3000,
    objectPosition: { base: '50% 40%', lg: '50% 40%' },
  },
  {
    name: 'proposals',
    title: 'Proposals',
    image: '/assets/photos/proposals/lantern-festival-kiss.webp',
    sourceWidth: 2400,
    objectPosition: { base: '50% 60%', lg: '50% 60%' },
  },
  { name: 'aerial', title: 'Aerial', image: null, sourceWidth: 0, objectPosition: 'center' },
];

const isComingSoon = (tile: Tile) => tile.image === null || GALLERY_COMING_SOON.includes(tile.name);

const PHONE = '@media (max-width: 47.99em)';
const GRID = '@media (min-width: 48em)';
const PANELS = '@media (min-width: 62em) and (hover: hover)';

/** The strip of each card left showing in the phone deck. */
const STRIP = 58;
/** Cards in the deck. Coming-soon bands follow it and do not stick. */
const DECK = TILES.filter((t) => !isComingSoon(t)).length;

/**
 * What a tile asks its source for. `cover` scales these 3:2 files by HEIGHT in
 * every layout here: about 84vw on a laptop, more on a phone. 135vw is where a
 * three-times phone screen still takes the 1600px file, not the 3000px one.
 */
const SIZES = '(min-width: 62em) 84vw, (min-width: 48em) 60vw, 135vw';

const GalleryCategories = () => {
  const [open, setOpen] = useState(0);

  return (
    <Box
      as="nav"
      aria-label="Galleries"
      bg="white"
      pt="3px"
      sx={{
        [GRID]: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '3px' },
        [PANELS]: {
          display: 'flex',
          height: `calc(100svh - ${SITE_HEADER_H}px)`,
          minHeight: '540px',
          maxHeight: '1000px',
        },
      }}
    >
      {TILES.map((tile, i) =>
        isComingSoon(tile) ? (
          <ComingSoonTile key={tile.name} tile={tile} />
        ) : (
          <PhotoTile key={tile.name} tile={tile} index={i} open={open === i} onOpen={() => setOpen(i)} />
        ),
      )}
    </Box>
  );
};

function PhotoTile({ tile, index, open, onOpen }: { tile: Tile; index: number; open: boolean; onOpen: () => void }) {
  const image = tile.image as string;
  return (
    <Box
      as={Link}
      to={`/gallery/${tile.name}`}
      data-group
      data-testid={`gallery-tile-${tile.name}`}
      onMouseEnter={onOpen}
      onFocus={onOpen}
      display="block"
      position="relative"
      overflow="hidden"
      bg="#2b2520"
      color="white"
      _hover={{ textDecoration: 'none' }}
      _focusVisible={{ outline: '2px solid white', outlineOffset: '-6px' }}
      sx={{
        WebkitTapHighlightColor: 'transparent',
        [PHONE]: {
          position: 'sticky',
          top: `${SITE_HEADER_H + index * STRIP}px`,
          height: `calc(max(300px, 100svh - ${SITE_HEADER_H + (DECK - 1) * STRIP}px) + ${(DECK - 1 - index) * STRIP}px)`,
          borderTop: index ? '2px solid white' : 'none',
        },
        [GRID]: { height: '46vw' },
        [PANELS]: {
          height: 'auto',
          flex: open ? '3.6 1 0' : '1 1 0',
          transition: 'flex 0.9s cubic-bezier(0.22, 1, 0.36, 1)',
        },
      }}
    >
      <Box
        position="absolute"
        inset={0}
        sx={{
          // As wide as the panel ever gets, so opening uncovers and never zooms.
          [PANELS]: { insetInline: 'auto', left: '50%', width: '48vw', transform: 'translateX(-50%)' },
        }}
      >
        {/* alt is empty on purpose: the link is already named by its category. */}
        <Image
          src={image}
          srcSet={gridSrcSet(image, tile.sourceWidth)}
          sizes={SIZES}
          alt=""
          loading="lazy"
          w="100%"
          h="100%"
          objectFit="cover"
          objectPosition={tile.objectPosition}
          backgroundPosition={tile.objectPosition}
          style={{ backgroundImage: softPhoto(image), backgroundSize: 'cover' }}
        />
      </Box>

      {/* The shade follows the name: the top of the card in the phone deck,
          the foot of it everywhere else. */}
      <Box
        position="absolute"
        inset={0}
        pointerEvents="none"
        sx={{
          [PHONE]: {
            background: 'linear-gradient(180deg, rgba(12,9,5,0.72) 0, rgba(12,9,5,0.46) 58px, rgba(12,9,5,0) 170px)',
          },
          [GRID]: {
            background: 'linear-gradient(0deg, rgba(12,9,5,0.74) 0, rgba(12,9,5,0.4) 110px, rgba(12,9,5,0) 300px)',
          },
        }}
      />

      <Flex
        position="absolute"
        left={0}
        right={0}
        sx={{
          textShadow: '0 1px 14px rgba(12,9,5,0.5)',
          [PHONE]: { top: 0, height: `${STRIP}px`, alignItems: 'center', justifyContent: 'space-between', px: 5 },
          [GRID]: { bottom: 0, flexDirection: 'column', alignItems: 'flex-start', p: 8 },
          [PANELS]: { p: open ? 10 : 5, transition: 'padding 0.9s cubic-bezier(0.22, 1, 0.36, 1)' },
        }}
      >
        <Text
          as="h2"
          fontFamily="heading"
          fontWeight="400"
          lineHeight="1.1"
          whiteSpace="nowrap"
          sx={{
            fontSize: '1.625rem',
            [GRID]: { fontSize: '2.25rem', fontWeight: 300 },
            [PANELS]: {
              fontSize: 'clamp(1.375rem, 1.9vw, 2rem)',
              transformOrigin: '0 100%',
              transform: open ? 'scale(1.6)' : 'none',
              transition: 'transform 0.9s cubic-bezier(0.22, 1, 0.36, 1)',
            },
          }}
        >
          {tile.title}
        </Text>
        <Flex
          align="center"
          gap={3}
          sx={{
            [GRID]: { mt: 4 },
            [PANELS]: {
              mt: open ? 5 : 0,
              height: open ? '14px' : 0,
              opacity: open ? 1 : 0,
              transition: 'opacity 0.5s ease, height 0.6s ease, margin 0.6s ease',
              transitionDelay: open ? '0.25s, 0s, 0s' : '0s',
            },
          }}
        >
          <Text textStyle="ctaLabel" whiteSpace="nowrap" display={{ base: 'none', md: 'block' }}>
            View gallery
          </Text>
          <Icon
            as={FaArrowRight}
            boxSize={3.5}
            color={{ base: 'white', md: 'brand.accentSoft' }}
            transition="transform 0.3s ease"
            _groupHover={{ transform: 'translateX(4px)' }}
          />
        </Flex>
      </Flex>
    </Box>
  );
}

/**
 * A category with no gallery yet. Not a link: there is nothing behind it, and
 * a tile that looks tappable and goes nowhere is worse than one that says so.
 * Gold contour lines, the way a map draws land seen from above.
 */
function ComingSoonTile({ tile }: { tile: Tile }) {
  return (
    <Box
      data-testid={`coming-soon-${tile.name}`}
      position="relative"
      overflow="hidden"
      bg="brand.surfaceDark"
      color="white"
      sx={{
        [PHONE]: { height: '104px', borderTop: '2px solid white' },
        [GRID]: { height: '46vw' },
        [PANELS]: { height: 'auto', flex: '1 1 0' },
      }}
    >
      <Box position="absolute" inset={0} color="brand.accent" opacity={0.42} aria-hidden>
        <Contours />
      </Box>
      <Flex
        position="absolute"
        left={0}
        right={0}
        sx={{
          [PHONE]: { inset: 0, alignItems: 'center', justifyContent: 'space-between', px: 5 },
          [GRID]: { bottom: 0, flexDirection: 'column', gap: 3, p: 8 },
          [PANELS]: { p: 5 },
        }}
      >
        <Text
          as="h2"
          fontFamily="heading"
          fontWeight="400"
          lineHeight="1.1"
          sx={{
            fontSize: '1.625rem',
            [GRID]: { fontSize: '2.25rem', fontWeight: 300 },
            [PANELS]: { fontSize: 'clamp(1.375rem, 1.9vw, 2rem)' },
          }}
        >
          {tile.title}
        </Text>
        <Text textStyle="metaCaption" color="brand.accentSoft" whiteSpace="nowrap">
          Coming soon
        </Text>
      </Flex>
    </Box>
  );
}

/**
 * Topographic contours, drawn the way a survey map draws them: level lines of
 * ONE smooth landscape (a few hills and a gentle swell), traced with marching
 * squares, so lines never cross the way stacked rings around separate hills
 * do. Worked out once per mount rather than shipped as path data. The frame is
 * wide and cropped to the tile (slice), so the band and the phone tile show
 * different stretches of the same land.
 */
const CONTOUR_W = 1600;
const CONTOUR_H = 500;

function contourPath(): string {
  const cell = 12.5;
  const cols = Math.round(CONTOUR_W / cell);
  const rows = Math.round(CONTOUR_H / cell);
  const hills = [
    { x: 330, y: 300, a: 1.0, sx: 270, sy: 190 },
    { x: 1080, y: 170, a: 1.25, sx: 340, sy: 220 },
    { x: 1510, y: 440, a: 0.8, sx: 220, sy: 170 },
    { x: 760, y: 480, a: 0.55, sx: 210, sy: 120 },
  ];
  const height = (x: number, y: number) =>
    hills.reduce((sum, h) => sum + h.a * Math.exp(-(((x - h.x) / h.sx) ** 2 + ((y - h.y) / h.sy) ** 2)), 0) +
    0.05 * Math.sin(x / 150) * Math.cos(y / 120);
  const grid: number[][] = [];
  for (let j = 0; j <= rows; j++) {
    grid.push([]);
    for (let i = 0; i <= cols; i++) grid[j].push(height(i * cell, j * cell));
  }
  const pt = (x: number, y: number) => `${x.toFixed(1)} ${y.toFixed(1)}`;
  let d = '';
  for (let level = 0.1; level < 1.3; level += 0.085) {
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        // Corners clockwise from top left, and which of them stand above the level.
        const tl = grid[j][i], tr = grid[j][i + 1], br = grid[j + 1][i + 1], bl = grid[j + 1][i];
        const index = (tl > level ? 8 : 0) | (tr > level ? 4 : 0) | (br > level ? 2 : 0) | (bl > level ? 1 : 0);
        if (index === 0 || index === 15) continue;
        const x = i * cell;
        const y = j * cell;
        // Where the level crosses each edge, interpolated along it.
        const T = pt(x + (cell * (level - tl)) / (tr - tl), y);
        const R = pt(x + cell, y + (cell * (level - tr)) / (br - tr));
        const B = pt(x + (cell * (level - bl)) / (br - bl), y + cell);
        const L = pt(x, y + (cell * (level - tl)) / (bl - tl));
        const seg = (a: string, b: string) => `M${a}L${b}`;
        switch (index) {
          case 1: case 14: d += seg(L, B); break;
          case 2: case 13: d += seg(B, R); break;
          case 3: case 12: d += seg(L, R); break;
          case 4: case 11: d += seg(T, R); break;
          case 6: case 9: d += seg(T, B); break;
          case 7: case 8: d += seg(T, L); break;
          // Saddles: two separate crossings.
          case 5: case 10: d += seg(T, R) + seg(L, B); break;
        }
      }
    }
  }
  return d;
}

function Contours() {
  const d = useMemo(contourPath, []);
  return (
    <svg viewBox={`0 0 ${CONTOUR_W} ${CONTOUR_H}`} preserveAspectRatio="xMidYMid slice" width="100%" height="100%">
      <path d={d} fill="none" stroke="currentColor" strokeWidth={1} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export default GalleryCategories;
