import { Box } from '@chakra-ui/react';

/** The solid gold of Book a Session and the scroll cue, so the two always match. */
export const GOLD_PLATE = 'linear-gradient(100deg, #7d6228 0%, #8f7235 45%, #7a5f27 100%)';

/** The light that passes over it now and then. Its parent needs `overflow: hidden` and `isolation: isolate`. */
export const GoldLight = () => (
  <Box
    aria-hidden="true"
    position="absolute"
    top={0}
    bottom={0}
    left={0}
    w="32%"
    zIndex={-1}
    bg="linear-gradient(90deg, rgba(255,236,196,0), rgba(255,236,196,0.5), rgba(255,236,196,0))"
    sx={{
      '@keyframes goldLight': {
        '0%, 62%': { transform: 'translateX(-130%) skewX(-18deg)' },
        '100%': { transform: 'translateX(330%) skewX(-18deg)' },
      },
      animation: 'goldLight 5.5s ease-in-out infinite',
      '@media (prefers-reduced-motion: reduce)': { display: 'none' },
    }}
  />
);
