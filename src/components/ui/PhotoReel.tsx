import { Box, Flex, Image } from '@chakra-ui/react';
import { m, useScroll, useTransform } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { driveThumbSrcSet, thumbAt } from '../../utils/driveImage';

/**
 * Photographs running edge to edge in rows that drift slowly in opposite
 * directions, like strips of film, and lean a little further with the scroll.
 *
 * WHY ROWS. The weddings page used to scatter these as tilted prints in the
 * side margins: a portrait, a landscape and a panorama each took a different
 * amount of room, so on many screens they came out tiny, cut off or bunched
 * up. In a row every photograph gets the SAME HEIGHT and keeps its own width,
 * so any mix of shapes fits at any screen size and nothing is cropped.
 *
 * Decorative: hidden from assistive tech, never a link. It holds still under
 * reduced motion and while the pointer rests on it, and it neither moves nor
 * loads until it is near the screen.
 */
export interface ReelPhoto {
  url: string;
}

const WIDTHS = [400, 600, 800];
const GAP = 6;
/** Seconds each photograph takes to cross its own width. */
const PACE = 9;
/** How far the scroll leans a row, each way. */
const LEAN = 90;

const PhotoReel = ({ rows, height }: { rows: ReelPhoto[][]; height: { base: string; md: string } }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [onScreen, setOnScreen] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setNear(true);
      return;
    }
    const load = new IntersectionObserver(([e]) => e.isIntersecting && setNear(true), { rootMargin: '900px 0px' });
    const run = new IntersectionObserver(([e]) => setOnScreen(e.isIntersecting), { rootMargin: '80px 0px' });
    load.observe(el);
    run.observe(el);
    return () => {
      load.disconnect();
      run.disconnect();
    };
  }, []);

  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'], layoutEffect: false });
  const leanLeft = useTransform(scrollYProgress, [0, 1], [LEAN, -LEAN]);
  const leanRight = useTransform(scrollYProgress, [0, 1], [-LEAN, LEAN]);

  return (
    <Box
      ref={ref}
      aria-hidden="true"
      data-testid="photo-reel"
      overflow="hidden"
      bg="white"
      py={`${GAP}px`}
      sx={{
        '@keyframes reelDrift': { from: { transform: 'translateX(0)' }, to: { transform: 'translateX(-50%)' } },
        '@media (hover: hover)': { '&:hover .reel-track': { animationPlayState: 'paused' } },
        '@media (prefers-reduced-motion: reduce)': { '.reel-track': { animation: 'none !important' } },
      }}
    >
      <Flex direction="column" gap={`${GAP}px`}>
        {rows.map((photos, r) => (
          <Box key={r} h={height} overflow="hidden">
            {near && (
              <m.div style={{ x: r % 2 ? leanRight : leanLeft, height: '100%' }}>
                <ReelRow photos={photos} reverse={r % 2 === 1} running={onScreen} />
              </m.div>
            )}
          </Box>
        ))}
      </Flex>
    </Box>
  );
};

/**
 * One row: the same photographs twice over, moved by exactly half its width,
 * so the loop has no seam. It fades in once most of them have arrived, because
 * each one pushes its neighbours along as its shape becomes known.
 */
function ReelRow({ photos, reverse, running }: { photos: ReelPhoto[]; reverse: boolean; running: boolean }) {
  const [settled, setSettled] = useState(0);
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setWaited(true), 3000);
    return () => window.clearTimeout(t);
  }, []);
  const count = () => setSettled((n) => n + 1);
  const shown = waited || settled >= photos.length * 0.8;

  return (
    <Flex
      className="reel-track"
      w="max-content"
      h="100%"
      // Starts past the left edge, so the lean never uncovers a gap there.
      ml={`-${LEAN + 10}px`}
      opacity={shown ? 1 : 0}
      transition="opacity 1.1s ease"
      animation={`reelDrift ${photos.length * PACE}s linear infinite`}
      sx={{ animationDirection: reverse ? 'reverse' : 'normal', animationPlayState: running ? 'running' : 'paused' }}
    >
      {[0, 1].map((copy) => (
        <Flex key={copy} flex="none" h="100%">
          {photos.map((photo, i) => (
            <Image
              key={i}
              src={thumbAt(photo.url, 600)}
              srcSet={driveThumbSrcSet(photo.url, WIDTHS)}
              sizes="(min-width: 48em) 24vw, 46vw"
              alt=""
              decoding="async"
              h="100%"
              w="auto"
              maxW="none"
              flex="none"
              mr={`${GAP}px`}
              draggable={false}
              onLoad={copy === 0 ? count : undefined}
              onError={(e) => {
                (e.target as HTMLImageElement).style.display = 'none';
                if (copy === 0) count();
              }}
            />
          ))}
        </Flex>
      ))}
    </Flex>
  );
}

export default PhotoReel;
