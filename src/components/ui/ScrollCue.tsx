import { Box, Flex, Text } from '@chakra-ui/react';
import { useEffect, useState } from 'react';
import { prefersReducedMotion } from '../../utils/motion';

const ARROWS = {
  down: 'M6 1v11M1.6 7.8 6 12.4l4.4-4.6',
  across: 'M4.6 2.4 .9 7l3.7 4.6M11.4 2.4 15.1 7l-3.7 4.6M1.4 7h13.2',
};

/**
 * The quiet pill of every cue: see-through white, gold hairline and gold words,
 * and the whole of it bobs. Deliberately nothing like the solid gold of Book a
 * Session, which it sits under on the home page (Alex, 2026-12-17).
 */
export const CuePill = ({ label, arrow, onPhoto = false }: { label: string; arrow: keyof typeof ARROWS; onPhoto?: boolean }) => {
  const across = arrow === 'across';
  return (
    <Flex
      as="span"
      align="center"
      gap={3}
      h="44px"
      px={5}
      borderRadius="full"
      border="1px solid"
      borderColor="rgba(138, 110, 53, 0.42)"
      // Over a photograph it needs a little more white to be read.
      bg={onPhoto ? 'rgba(255, 255, 255, 0.82)' : 'rgba(255, 255, 255, 0.62)'}
      color="brand.accentTextDeep"
      transition="background 0.3s ease, border-color 0.3s ease"
      sx={{
        '@keyframes cueBobY': { '0%, 100%': { transform: 'translateY(-4px)' }, '50%': { transform: 'translateY(5px)' } },
        '@keyframes cueBobX': { '0%, 100%': { transform: 'translateX(-6px)' }, '50%': { transform: 'translateX(6px)' } },
        animation: `${across ? 'cueBobX' : 'cueBobY'} 1.9s ease-in-out infinite`,
        '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
      }}
    >
      <Text as="span" fontSize="xs" fontWeight="500" letterSpacing="0.14em" textTransform="uppercase" lineHeight="1" whiteSpace="nowrap">
        {label}
      </Text>
      <Box
        as="svg"
        aria-hidden="true"
        flex="none"
        width={across ? '16px' : '12px'}
        height="14px"
        viewBox={`0 0 ${across ? 16 : 12} 14`}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={ARROWS[arrow]} />
      </Box>
    </Flex>
  );
};

/** "There is more below." A real button: a tap scrolls on. */
const ScrollCue = ({ onClick, label = 'Scroll to continue', onPhoto }: { onClick: () => void; label?: string; onPhoto?: boolean }) => (
  <Box
    as="button"
    type="button"
    onClick={onClick}
    borderRadius="full"
    _hover={{ '& > span': { bg: 'rgba(255, 255, 255, 0.9)', borderColor: 'brand.accentText' } }}
    _focusVisible={{ outline: '2px solid', outlineColor: 'brand.accentText', outlineOffset: '6px' }}
    sx={{ WebkitTapHighlightColor: 'transparent' }}
  >
    <CuePill label={label} arrow="down" onPhoto={onPhoto} />
  </Box>
);

/**
 * The cue for a page whose first screen looks finished: at the foot of the
 * screen from the first moment, gone as soon as the page has moved.
 */
export const FirstScreenCue = () => {
  const [top, setTop] = useState(true);
  useEffect(() => {
    const onScroll = () => setTop(window.scrollY < 40);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  return (
    <Flex
      position="fixed"
      left={0}
      right={0}
      bottom="calc(env(safe-area-inset-bottom, 0px) + 24px)"
      justify="center"
      zIndex={5}
      pointerEvents="none"
      opacity={top ? 1 : 0}
      visibility={top ? 'visible' : 'hidden'}
      transition="opacity 0.35s ease, visibility 0.35s"
      sx={{ '& > button': { pointerEvents: top ? 'auto' : 'none' } }}
    >
      <ScrollCue
        onPhoto
        onClick={() => window.scrollBy({ top: window.innerHeight * 0.75, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })}
      />
    </Flex>
  );
};

export default ScrollCue;
