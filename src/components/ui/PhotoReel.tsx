import { Box, Flex, Image } from '@chakra-ui/react';
import { m, useScroll, useTransform } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { gridSrcSet } from '../../utils/gridSrcSet';
import { softPhoto } from '../../utils/softPhoto';

/**
 * A row of gallery photographs running edge to edge, drifting slowly like a
 * strip of film, and leaning a little further with the scroll.
 *
 * WHY A ROW. The weddings page used to scatter these as tilted prints in the
 * side margins: a portrait, a landscape and a panorama each took a different
 * amount of room, so on many screens they came out tiny, cut off or bunched
 * up. In a row every photograph gets the SAME HEIGHT and keeps its own width,
 * so any mix of shapes fits at any screen size and nothing is cropped. The
 * shape is known before the file arrives, so nothing shifts while it loads.
 *
 * Decorative: hidden from assistive tech, never a link. It holds still under
 * reduced motion and while the pointer rests on it, and it neither moves nor
 * loads until it is near the screen.
 */
export interface ReelPhoto {
  src: string;
  /** Width over height. */
  ratio: number;
}

/** The row's height, in vw. */
const HEIGHT = { base: 50, md: 21 };
const GAP = 6;
/** Seconds each photograph takes to cross its own width. */
const PACE = 9;
/** How far the scroll leans a row, each way. */
const LEAN = 90;

const PhotoReel = ({ photos, reverse = false }: { photos: ReelPhoto[]; reverse?: boolean }) => {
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
  const lean = useTransform(scrollYProgress, [0, 1], reverse ? [-LEAN, LEAN] : [LEAN, -LEAN]);

  return (
    <Box
      ref={ref}
      aria-hidden="true"
      data-testid="photo-reel"
      position="relative"
      overflow="hidden"
      bg="white"
      py={`${GAP}px`}
      sx={{
        '@keyframes reelDrift': { from: { transform: 'translateX(0)' }, to: { transform: 'translateX(-50%)' } },
        '@media (hover: hover)': { '&:hover .reel-track': { animationPlayState: 'paused' } },
        '@media (prefers-reduced-motion: reduce)': { '.reel-track': { animation: 'none !important' } },
      }}
    >
      <Box h={{ base: `${HEIGHT.base}vw`, md: `${HEIGHT.md}vw` }} overflow="hidden">
        {near && (
          <m.div style={{ x: lean, height: '100%' }}>
            {/* The same photographs twice over, moved by exactly half the
                width, so the loop has no seam. */}
            <Flex
              className="reel-track"
              w="max-content"
              h="100%"
              // Starts past the left edge, so the lean never uncovers a gap there.
              ml={`-${LEAN + 10}px`}
              animation={`reelDrift ${photos.length * PACE}s linear infinite`}
              sx={{ animationDirection: reverse ? 'reverse' : 'normal', animationPlayState: onScreen ? 'running' : 'paused' }}
            >
              {[...photos, ...photos].map((photo, i) => (
                <Image
                  key={i}
                  src={photo.src}
                  srcSet={gridSrcSet(photo.src)}
                  sizes={`(min-width: 48em) ${Math.ceil(HEIGHT.md * photo.ratio)}vw, ${Math.ceil(HEIGHT.base * photo.ratio)}vw`}
                  alt=""
                  decoding="async"
                  h="100%"
                  w="auto"
                  maxW="none"
                  flex="none"
                  mr={`${GAP}px`}
                  bg="brand.surfaceSunken"
                  objectFit="cover"
                  draggable={false}
                  // style, not style props: Chakra mangles a data URI.
                  style={{ aspectRatio: String(photo.ratio), backgroundImage: softPhoto(photo.src), backgroundSize: 'cover' }}
                />
              ))}
            </Flex>
          </m.div>
        )}
      </Box>
    </Box>
  );
};

export default PhotoReel;
