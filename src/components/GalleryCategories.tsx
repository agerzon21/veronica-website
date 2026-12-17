import { Box, Flex, Grid, Icon, Image, Link as ChakraLink, Text, type ResponsiveValue } from '@chakra-ui/react';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import FaArrowRight from '../icons/fa/FaArrowRight';
import Reveal, { useReveal } from './ui/Reveal';
import { gridSrcSet } from '../utils/gridSrcSet';
import { GALLERY_COMING_SOON, type GalleryCategory } from '../data/gallery-categories';

/**
 * The portfolio's front page: one photograph per category, in full colour,
 * with its name on white underneath.
 *
 * It was four tall panels and two bands, each under a 40% black film with the
 * name in the middle of somebody's face (until 2026-12). Every cover is a
 * landscape photograph, so the tall panels also cropped away most of each one.
 *
 * THE LAYOUT. Three rows of a wide photograph and a narrower one, the wide
 * side changing each row. Both in a row are the same height, so the names line
 * up. Phones alternate one full width with a pair. The order in TILES is the
 * order on screen at every width.
 *
 * `sourceWidth` is the file's own pixel width, copied from
 * src/data/photo-dims.json (which scripts/measure-photos.mjs writes). It is
 * the last srcset candidate. Importing photo-dims.json here would pull 18KB
 * into the /gallery chunk to read a handful of numbers. If one of these
 * photographs is swapped, update the number with it; a wrong one only changes
 * which candidate the browser prefers.
 *
 * `image: null` is a category with no cover yet. It shows as "Coming soon",
 * like any category on GALLERY_COMING_SOON (src/data/gallery-categories.ts).
 */
interface Tile {
  name: GalleryCategory;
  title: string;
  image: string | null;
  sourceWidth: number;
  objectPosition: ResponsiveValue<string>;
  /** Takes the wide side of its row (and the full width on phones). */
  wide: boolean;
  /** Full width on phones too, as a slim band: the last tile has no partner there. */
  slimOnPhone?: boolean;
}

const TILES: Tile[] = [
  {
    name: 'weddings',
    title: 'Weddings',
    image: '/assets/photos/weddings/newlyweds-running-sea.webp',
    sourceWidth: 3500,
    objectPosition: 'center 40%',
    wide: true,
  },
  {
    name: 'portraits',
    title: 'Portraits',
    image: '/assets/photos/portraits/shadow-play-portrait.webp',
    sourceWidth: 3000,
    objectPosition: '42% 50%',
    wide: false,
  },
  {
    name: 'maternity',
    title: 'Maternity',
    image: '/assets/photos/maternity/couples-beach-baby-bump-moment.webp',
    sourceWidth: 3000,
    objectPosition: { base: '28% 50%', md: '34% 50%' },
    wide: false,
  },
  {
    name: 'family',
    title: 'Family',
    image: '/assets/photos/family/elegant-family-studio-portrait-black.webp',
    sourceWidth: 3000,
    objectPosition: 'center 40%',
    wide: true,
  },
  {
    name: 'proposals',
    title: 'Proposals',
    image: '/assets/photos/proposals/lantern-festival-kiss.webp',
    sourceWidth: 2400,
    objectPosition: 'center 60%',
    wide: true,
  },
  {
    name: 'aerial',
    title: 'Aerial',
    image: null,
    sourceWidth: 0,
    objectPosition: 'center',
    wide: false,
    slimOnPhone: true,
  },
];

/**
 * The photograph's height on desktop. One value for the whole grid, so a
 * row's two photographs always end on the same line.
 */
const PHOTO_H = { md: 'clamp(300px, 36vw, 620px)' };
/** On phones a pair sits side by side in portrait, a single runs 3:2. */
const PHOTO_RATIO = (tile: Tile) => ({ base: tile.slimOnPhone ? 5 / 2 : tile.wide ? 3 / 2 : 4 / 5, md: 'auto' });

/**
 * What a tile asks its source for. The box is 36vw tall, and `cover` on these
 * 1.3 to 1.5 landscape files needs at most 36 * 1.5 = 54vw of source width,
 * which is also about what the wide side measures. On phones a pair is cropped
 * from its height: 57vw tall times 1.5 is 86vw, so both kinds ask for 100vw.
 */
const SIZES = '(min-width: 48em) 58vw, 100vw';

const isComingSoon = (tile: Tile) => tile.image === null || GALLERY_COMING_SOON.includes(tile.name);

const GalleryCategories = () => {
  // One observer for every reveal. The tiles have to arrive as one staggered
  // run; giving each its own observer would start them separately.
  const { ref, shown } = useReveal({ amount: 'some' });

  return (
    <Box ref={ref} pt={{ base: 10, md: 16 }} pb={{ base: 14, md: 24 }} px={{ base: 4, md: 8, lg: 12 }}>
      <Grid
        maxW="1680px"
        mx="auto"
        templateColumns={{ base: 'repeat(2, minmax(0, 1fr))', md: 'repeat(12, minmax(0, 1fr))' }}
        columnGap={{ base: 3, md: 6, lg: 8 }}
        rowGap={{ base: 8, md: 14 }}
      >
        {TILES.map((tile, index) => (
          <Box key={tile.name} gridColumn={{ base: tile.wide || tile.slimOnPhone ? '1 / -1' : 'auto', md: tile.wide ? 'span 7' : 'span 5' }} minW={0}>
            <Reveal shown={shown} from={{ opacity: 0, y: 20 }} duration={0.7} delay={index * 0.08}>
              {/* A coming-soon category is not a link: there is no gallery
                  behind it yet, and a tile that looks tappable and goes
                  nowhere is worse than one that says so. */}
              {isComingSoon(tile) ? <ComingSoonTile tile={tile} /> : <PhotoTile tile={tile} />}
            </Reveal>
          </Box>
        ))}
      </Grid>
    </Box>
  );
};

function Caption({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Flex align="baseline" justify="space-between" gap={3} pt={{ base: 3, md: 4 }}>
      <Text as="h2" textStyle="sectionTitle" fontWeight="300">
        {title}
      </Text>
      {children}
    </Flex>
  );
}

function PhotoTile({ tile }: { tile: Tile }) {
  const image = tile.image as string;
  return (
    <ChakraLink as={Link} to={`/gallery/${tile.name}`} display="block" data-group _hover={{ textDecoration: 'none' }}>
      <Box h={PHOTO_H} sx={{ aspectRatio: PHOTO_RATIO(tile) }} overflow="hidden" bg="brand.surfaceSunken">
        {/* alt is empty on purpose: the link is already named by the category
            under it, and a described picture would prepend a second sentence
            to every link name. */}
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
          transition="transform 1.2s cubic-bezier(0.22, 1, 0.36, 1)"
          _groupHover={{ transform: 'scale(1.03)' }}
        />
      </Box>
      <Caption title={tile.title}>
        <Flex align="center" gap={2.5} color="brand.accentText" flex="none">
          {/* In the link's name at every width; phones show the arrow alone. */}
          <Text
            textStyle="ctaLabel"
            sx={{
              '@media (max-width: 47.99em)': {
                position: 'absolute',
                w: '1px',
                h: '1px',
                overflow: 'hidden',
                clipPath: 'inset(50%)',
                whiteSpace: 'nowrap',
              },
            }}
          >
            View gallery
          </Text>
          <Icon
            as={FaArrowRight}
            boxSize={3}
            color="brand.accent"
            transition="transform 0.3s ease"
            _groupHover={{ transform: 'translateX(4px)' }}
          />
        </Flex>
      </Caption>
    </ChakraLink>
  );
}

/**
 * A category with no gallery yet: the same frame, with gold line work where
 * the photograph will go. Contour lines, the way a map draws land seen from
 * above. It sits beside a photograph of the same height, so it cannot read as
 * taller than its neighbour, which is what went wrong when it was a pale band
 * stacked under a dark one.
 */
function ComingSoonTile({ tile }: { tile: Tile }) {
  return (
    <Box data-testid={`coming-soon-${tile.name}`}>
      <Box
        h={PHOTO_H}
        sx={{ aspectRatio: PHOTO_RATIO(tile) }}
        overflow="hidden"
        bg="brand.surface"
        color="brand.accent"
        aria-hidden
      >
        <Box h="100%" opacity={0.6}>
          <Contours />
        </Box>
      </Box>
      <Caption title={tile.title}>
        <Text textStyle="ctaLabel" color="brand.mutedText" flex="none">
          Coming soon
        </Text>
      </Caption>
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
