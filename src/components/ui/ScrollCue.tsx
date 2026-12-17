import { Box, Text } from '@chakra-ui/react';
import { GOLD_PLATE, GoldLight } from './goldPlate';

/**
 * "There is more below": the small sibling of Book a Session, same gold and
 * same passing light, with an arrow that nods downward. A real button, because
 * on a phone nothing else says whether it does anything (asked for 2026-12-17,
 * when it was a pale ring nobody saw).
 */
const ScrollCue = ({ onClick, label = 'Scroll to continue' }: { onClick: () => void; label?: string }) => (
  <Box
    as="button"
    type="button"
    onClick={onClick}
    position="relative"
    display="inline-flex"
    alignItems="center"
    gap={3}
    h="44px"
    pl={5}
    pr="7px"
    borderRadius="full"
    overflow="hidden"
    color="white"
    bg={GOLD_PLATE}
    boxShadow="0 12px 26px -12px rgba(110, 84, 32, 0.7)"
    transition="box-shadow 0.4s ease"
    _hover={{ boxShadow: '0 16px 30px -12px rgba(110, 84, 32, 0.8), 0 0 0 5px rgba(201, 169, 110, 0.22)' }}
    _focusVisible={{ outline: '2px solid', outlineColor: 'brand.accentText', outlineOffset: '3px' }}
    sx={{
      isolation: 'isolate',
      WebkitTapHighlightColor: 'transparent',
      '@keyframes cueNod': { '0%, 100%': { transform: 'translateY(-1.5px)' }, '50%': { transform: 'translateY(3px)' } },
    }}
  >
    <GoldLight />
    <Text as="span" fontSize="xs" fontWeight="500" letterSpacing="0.14em" textTransform="uppercase" lineHeight="1" whiteSpace="nowrap">
      {label}
    </Text>
    <Box as="span" flex="none" display="grid" placeItems="center" boxSize="30px" borderRadius="full" bg="white" color="brand.accentText">
      <Box
        as="svg"
        aria-hidden="true"
        width="12px"
        height="14px"
        viewBox="0 0 12 14"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        sx={{
          animation: 'cueNod 1.8s ease-in-out infinite',
          '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
        }}
      >
        <path d="M6 1v11M1.6 7.8 6 12.4l4.4-4.6" />
      </Box>
    </Box>
  </Box>
);

export default ScrollCue;
