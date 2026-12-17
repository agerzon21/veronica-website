import { Box, Image, Text } from '@chakra-ui/react';
import { useRef, useState } from 'react';
import { m } from 'framer-motion';
import { pageHeroFallback, pageHeroSrcSet } from '../utils/heroSrcSet';
import { softPhoto } from '../utils/softPhoto';
import { FOOT_SHADE, FOOT_TEXT_SHADOW } from './ui/photoShade';

/**
 * In front of the camera and behind it, as one photograph with a line down the
 * middle to drag. Each picture is framed so that she stands in its own half:
 * at rest both of her are whole, and pulling the line uncovers the place she
 * is in.
 *
 * Not an <input type="range"> laid over the picture: Safari on a phone only
 * moves one by its thumb, so a finger on the photograph would do nothing.
 */
const SIDES = {
  front: {
    src: '/assets/photos/site/vero-portrait-truck-tulips.webp',
    alt: 'Veronika Polbina seated on the roof of a vintage truck in a field of tulips.',
    label: 'In front of the camera',
    // Width, left and top of the photograph, in percent of the box. The shape
    // is stated because Chrome never loads a lazy image that has no height yet.
    frame: { w: 166, left: -64, top: -7, ratio: 1600 / 2451 },
  },
  behind: {
    src: '/assets/photos/site/vero-ceremony-lawn.webp',
    alt: 'Veronika Polbina with her camera on the lawn before an outdoor ceremony.',
    label: 'Behind the camera',
    frame: { w: 178, left: 0, top: -40, ratio: 960 / 1440 },
  },
} as const;

const clamp = (n: number) => Math.min(100, Math.max(0, n));

const BothSides = () => {
  const box = useRef<HTMLDivElement>(null);
  const [split, setSplit] = useState(50);
  const [held, setHeld] = useState(false);

  const follow = (x: number) => {
    const r = box.current?.getBoundingClientRect();
    if (r) setSplit(clamp(((x - r.left) / r.width) * 100));
  };
  const glide = held ? 'none' : '0.5s cubic-bezier(0.22, 1, 0.36, 1)';

  return (
    <Box
      ref={box}
      position="relative"
      aspectRatio={{ base: 4 / 5, md: 1, lg: 9 / 10 }}
      overflow="hidden"
      borderRadius="sm"
      bg="#2b2520"
      cursor="ew-resize"
      userSelect="none"
      // Sideways is the line, up and down is still the page.
      sx={{ touchAction: 'pan-y', WebkitTapHighlightColor: 'transparent' }}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        setHeld(true);
        follow(e.clientX);
      }}
      onPointerMove={(e) => held && follow(e.clientX)}
      onPointerUp={() => setHeld(false)}
      onPointerCancel={() => setHeld(false)}
    >
      <Side {...SIDES.behind} />
      <Box position="absolute" inset={0} style={{ clipPath: `inset(0 ${100 - split}% 0 0)`, transition: held ? 'none' : `clip-path ${glide}` }}>
        <Side {...SIDES.front} />
      </Box>
      <Box position="absolute" inset={0} bg={FOOT_SHADE} pointerEvents="none" />
      <Caption side="left" shown={split > 34}>{SIDES.front.label}</Caption>
      <Caption side="right" shown={split < 66}>{SIDES.behind.label}</Caption>

      <Box
        role="slider"
        tabIndex={0}
        aria-label="In front of the camera, or behind it"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(split)}
        aria-valuetext={`${Math.round(split)}% in front of the camera`}
        onKeyDown={(e: React.KeyboardEvent) => {
          const to = { ArrowLeft: split - 10, ArrowDown: split - 10, ArrowRight: split + 10, ArrowUp: split + 10, Home: 0, End: 100 }[e.key];
          if (to === undefined) return;
          e.preventDefault();
          setSplit(clamp(to));
        }}
        position="absolute"
        top={0}
        bottom={0}
        w="2px"
        ml="-1px"
        bg="white"
        outline="none"
        style={{ left: `${split}%`, transition: held ? 'none' : `left ${glide}` }}
        sx={{ '&:focus-visible .grip': { outline: '2px solid white', outlineOffset: '3px' } }}
      >
        <Box position="absolute" top="50%" left="50%" transform="translate(-50%, -50%)">
          {/* A nudge each way as it arrives, so it reads as something to move. */}
          <m.div
            initial={{ x: 0 }}
            whileInView={{ x: [0, -12, 12, -6, 0] }}
            viewport={{ once: true, amount: 0.9 }}
            transition={{ duration: 1.6, delay: 0.6, ease: 'easeInOut' }}
          >
            <Box
              className="grip"
              display="grid"
              placeItems="center"
              boxSize="48px"
              borderRadius="full"
              bg="white"
              color="brand.accentText"
              boxShadow="0 6px 20px rgba(12,9,5,0.4)"
            >
              <svg aria-hidden="true" width="24" height="12" viewBox="0 0 24 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M6 1 1 6l5 5M18 1l5 5-5 5M1.5 6h21" />
              </svg>
            </Box>
          </m.div>
        </Box>
      </Box>
    </Box>
  );
};

const Side = ({ src, alt, frame }: { src: string; alt: string; frame: { w: number; left: number; top: number; ratio: number } }) => (
  <Image
    src={pageHeroFallback(src)}
    srcSet={pageHeroSrcSet(src)}
    sizes={`(min-width: 62em) ${Math.round(5.6 * frame.w)}px, ${Math.round(0.9 * frame.w)}vw`}
    alt={alt}
    loading="lazy"
    draggable={false}
    position="absolute"
    w={`${frame.w}%`}
    aspectRatio={frame.ratio}
    maxW="none"
    left={`${frame.left}%`}
    top={`${frame.top}%`}
    pointerEvents="none"
    style={{ backgroundImage: softPhoto(src), backgroundSize: 'cover' }}
  />
);

const Caption = ({ side, shown, children }: { side: 'left' | 'right'; shown: boolean; children: string }) => (
  <Text
    position="absolute"
    bottom={{ base: 4, md: 6 }}
    {...{ [side]: { base: 4, md: 6 } }}
    w={{ base: '8em', md: 'auto' }}
    textAlign={side}
    fontFamily="heading"
    fontSize={{ base: '1.25rem', md: '1.5rem' }}
    lineHeight="1.15"
    color="white"
    textShadow={FOOT_TEXT_SHADOW}
    pointerEvents="none"
    opacity={shown ? 1 : 0}
    transition="opacity 0.3s ease"
  >
    {children}
  </Text>
);

export default BothSides;
