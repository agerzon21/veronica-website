import { Box } from '@chakra-ui/react';
import type { ReactNode } from 'react';
import { FOOT_TEXT_SHADOW } from './photoShade';

/**
 * White words in the middle of a bright photograph.
 *
 * Only the patch right behind the words goes darker and slightly out of focus,
 * the way a lens throws a background away; the rest of the picture keeps its
 * own light (the owner's rule, 2026-12-17, after a version that shaded the
 * whole lower half). The patch is sized from the words, so a longer title gets
 * a larger one.
 *
 * The shade is a plain gradient on purpose: WebKit drops a masked
 * backdrop-filter, so the blur may be missing and the words must not need it.
 */
interface FocusShadeProps {
  children: ReactNode;
  /** How far the patch reaches past the words. */
  reach?: { x: string; y: string };
  align?: 'center' | 'left';
}

// Many stops, because two or three show a ring on a plain sky.
const falloff = (peak: number) =>
  `radial-gradient(50% 50% at 50% 50%, ${[
    [1, 0], [0.97, 22], [0.86, 38], [0.66, 52], [0.42, 66], [0.2, 80], [0.06, 92], [0, 100],
  ]
    .map(([k, at]) => `rgba(12,9,5,${(k * peak).toFixed(3)}) ${at}%`)
    .join(', ')})`;
const SHADE = falloff(0.62);
const MASK = falloff(1);

const FocusShade = ({ children, reach = { x: '170px', y: '112px' }, align = 'center' }: FocusShadeProps) => (
  <Box position="relative" w="fit-content" maxW="100%" mx={align === 'center' ? 'auto' : undefined} textShadow={FOOT_TEXT_SHADOW}>
    {[
      { backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)', maskImage: MASK, WebkitMaskImage: MASK },
      { background: SHADE },
    ].map((layer, i) => (
      <Box
        key={i}
        aria-hidden="true"
        position="absolute"
        left={`-${reach.x}`}
        right={`-${reach.x}`}
        top={`-${reach.y}`}
        bottom={`-${reach.y}`}
        pointerEvents="none"
        sx={layer}
      />
    ))}
    <Box position="relative">{children}</Box>
  </Box>
);

export default FocusShade;
