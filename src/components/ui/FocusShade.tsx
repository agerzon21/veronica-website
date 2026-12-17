import { Box } from '@chakra-ui/react';
import type { ReactNode } from 'react';
import { FOOT_TEXT_SHADOW } from './photoShade';

/**
 * White words on a bright photograph, without ever blurring it: the owner tried
 * a soft-focus patch and did not like it anywhere (2026-12-17). A dark patch
 * behind the words was no better, on a pale sky it looked like a smudge. So the
 * photograph itself is a little darker, all the way across, in one of two ways.
 *
 * PhotoShade goes inside the positioned box that holds the photograph, after
 * it. On a phone the words fill most of the picture, so it is even. From md up
 * it is a wide band, deepest under the words and lighter towards the people.
 *
 * FocusShade is the patch after all, for the sign-in wall only: a busy mosaic
 * hides its edge, and the wall around it stays bright.
 */
const BAND = {
  center:
    'linear-gradient(90deg, rgba(12,9,5,0.14) 0%, rgba(12,9,5,0.28) 20%, rgba(12,9,5,0.46) 40%, rgba(12,9,5,0.46) 60%, rgba(12,9,5,0.28) 80%, rgba(12,9,5,0.14) 100%)',
  left:
    'linear-gradient(90deg, rgba(12,9,5,0.66) 0%, rgba(12,9,5,0.6) 18%, rgba(12,9,5,0.44) 32%, rgba(12,9,5,0.18) 46%, rgba(12,9,5,0.05) 56%, rgba(12,9,5,0) 64%)',
  none: 'none',
};

export const PhotoShade = ({ words = 'center' }: { words?: keyof typeof BAND }) => (
  <Box
    aria-hidden="true"
    position="absolute"
    inset={0}
    pointerEvents="none"
    bg={{ base: 'rgba(12,9,5,0.46)', md: 'transparent' }}
    bgImage={{ base: 'none', md: BAND[words] }}
  />
);

// Many stops, because two or three show a ring.
const PATCH = `radial-gradient(50% 50% at 50% 50%, ${[
  [1, 0], [0.98, 18], [0.9, 32], [0.75, 46], [0.54, 60], [0.31, 74], [0.12, 87], [0, 100],
]
  .map(([k, at]) => `rgba(12,9,5,${(k * 0.56).toFixed(3)}) ${at}%`)
  .join(', ')})`;

const FocusShade = ({ children }: { children: ReactNode }) => (
  <Box position="relative" w="fit-content" maxW="100%" mx="auto" textShadow={FOOT_TEXT_SHADOW}>
    <Box
      aria-hidden="true"
      display={{ base: 'none', md: 'block' }}
      position="absolute"
      inset="-150px -260px"
      pointerEvents="none"
      bg={PATCH}
    />
    <Box position="relative">{children}</Box>
  </Box>
);

export default FocusShade;
