import { Box, Image } from '@chakra-ui/react';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import wall from '../data/wall-photos.json';
import { gridSrcSet } from '../utils/gridSrcSet';

/**
 * Her photographs as leaning columns that drift past each other, filling
 * whatever box this sits in to its very edges.
 *
 * NEVER A GAP. The columns are laid out from the box's own measured size, run
 * past all four sides, and are cut off by them; the owner's words were "even if
 * that means images cutting off". And never a blank tile: each photograph has
 * a soft stand-in inlined in wall-photos.json, on screen with the first paint.
 *
 * A column holds its photographs twice and travels exactly half its height,
 * which is what makes the loop seamless. Positions are counted from the top
 * right corner, so a page that grows (a sign-in door opening) adds photographs
 * at the bottom and the left and moves none of the ones on screen.
 *
 * It stands still under reduced motion, and the sign-in page adds a pause
 * button and stops it while someone is typing (SignInStage).
 */
const LEAN = 7;
const SIN = Math.sin((LEAN * Math.PI) / 180);
const COS = Math.cos((LEAN * Math.PI) / 180);
const GAP = 6;
/** Pixels a second, so the pace is the same on a phone and on a wide monitor. */
const SPEED = 9;
/** The height is taken in steps, so small changes of the page restart nothing. */
const STEP = 500;

const DEALS = 3;
const mod = (n: number, by: number) => ((n % by) + by) % by;

const { photos, cols: SHEET_COLS, rows: SHEET_ROWS, sheet } = wall;

interface Size { w: number; h: number }

const PhotoWall = () => {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size | null>(null);

  // A layout effect: measured and filled before the browser paints.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () =>
      setSize((was) => {
        const w = el.clientWidth;
        const h = Math.max(Math.ceil((el.clientHeight + 120) / STEP) * STEP, was?.h ?? 0);
        return was && was.w === w && was.h === h ? was : { w, h };
      });
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const columns = useMemo(() => {
    if (!size) return [];
    const width = size.w < 600 ? 132 : size.w < 1600 ? 196 : 236;
    const pitch = width + GAP;
    const first = -Math.ceil((size.h * SIN) / pitch);
    const last = Math.ceil((size.w * COS) / pitch);
    const tall = size.w * SIN + size.h * COS + 40;
    return Array.from({ length: last - first }, (_, n) => {
      const k = first + n;
      const tiles: number[] = [];
      let height = 0;
      for (let i = 0; height < tall; i++) {
        // Each column deals from its own third of the photographs, so one
        // never shows up in the column beside it or the one after that.
        const third = photos.length / DEALS;
        const photo = mod(k, DEALS) + DEALS * mod(i * 5 + k * 7, third);
        tiles.push(photo);
        height += width / photos[photo].ratio + GAP;
      }
      const pace = SPEED * (1 + (mod(k * 37, 23) - 11) / 60);
      return { k, left: k * pitch, width, tiles, seconds: height / pace };
    });
  }, [size]);

  return (
    <Box
      ref={box}
      aria-hidden="true"
      position="absolute"
      inset={0}
      overflow="hidden"
      bg="white"
      sx={{
        '@keyframes wallUp': { from: { transform: 'translateY(0)' }, to: { transform: 'translateY(-50%)' } },
        '@keyframes wallDown': { from: { transform: 'translateY(-50%)' }, to: { transform: 'translateY(0)' } },
        '@media (prefers-reduced-motion: reduce)': { '[data-wall-column]': { animation: 'none !important' } },
      }}
    >
      <Box position="absolute" top={0} left={0} transform={`rotate(-${LEAN}deg)`} transformOrigin="0 0">
        {columns.map(({ k, left, width, tiles, seconds }) => (
          <Box
            key={k}
            data-wall-column=""
            position="absolute"
            top={0}
            left={`${left}px`}
            w={`${width}px`}
            willChange="transform"
            animation={`${k % 2 ? 'wallUp' : 'wallDown'} ${seconds.toFixed(1)}s linear infinite`}
            // Part way through its loop from the start, so they never march in step.
            style={{ animationDelay: `-${((mod(k * 29, 17) / 17) * seconds).toFixed(1)}s` }}
          >
            {[...tiles, ...tiles].map((photo, i) => (
              <Box
                key={i}
                h={`${width / photos[photo].ratio}px`}
                mb={`${GAP}px`}
                overflow="hidden"
                style={{
                  backgroundImage: `url(${sheet})`,
                  backgroundSize: `${SHEET_COLS * 100}% ${SHEET_ROWS * 100}%`,
                  backgroundPosition: `${((photo % SHEET_COLS) / (SHEET_COLS - 1)) * 100}% ${(Math.floor(photo / SHEET_COLS) / (SHEET_ROWS - 1)) * 100}%`,
                }}
              >
                <Image
                  src={photos[photo].src}
                  srcSet={gridSrcSet(photos[photo].src)}
                  sizes={`${width}px`}
                  alt=""
                  decoding="async"
                  w="100%"
                  h="100%"
                  objectFit="cover"
                  opacity={0}
                  transition="opacity 0.5s ease"
                  onLoad={(e) => {
                    (e.target as HTMLImageElement).style.opacity = '1';
                  }}
                />
              </Box>
            ))}
          </Box>
        ))}
      </Box>
    </Box>
  );
};

export default PhotoWall;
