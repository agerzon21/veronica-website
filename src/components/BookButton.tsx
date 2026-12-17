import { Box, Text } from '@chakra-ui/react';
import { m, useMotionValue, useSpring } from 'framer-motion';
import { Link as RouterLink } from 'react-router-dom';
import { prefersReducedMotion } from '../utils/motion';

const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
const CIRCLE = 48;

interface BookButtonProps {
  /** The hero has just settled: light runs across the button once. */
  fired: boolean;
  /** Told when the pointer arrives or leaves, so the prints can make room. */
  onAim: (aimed: boolean) => void;
}

/**
 * Book a Session under the home camera. Solid gold, because the focus corners,
 * the plate and the shutter before it all read as decoration (2026-12-17).
 * A light passes over it now and then, it leans a little toward a pointer, and
 * the arrow flies through its circle.
 */
const BookButton = ({ fired, onAim }: BookButtonProps) => {
  const x = useSpring(useMotionValue(0), { stiffness: 180, damping: 16 });
  const y = useSpring(useMotionValue(0), { stiffness: 180, damping: 16 });

  const lean = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || prefersReducedMotion()) return;
    const box = e.currentTarget.getBoundingClientRect();
    x.set((e.clientX - box.left - box.width / 2) * 0.16);
    y.set((e.clientY - box.top - box.height / 2) * 0.26);
  };
  const rest = () => {
    x.set(0);
    y.set(0);
    onAim(false);
  };

  const lit = {
    boxShadow: '0 22px 44px -14px rgba(110, 84, 32, 0.75), 0 0 0 6px rgba(201, 169, 110, 0.22)',
    '& .book-arrow': { transform: 'translateX(0)' },
    '& .book-circle': { transform: 'scale(1.06)' },
  };

  return (
    // The area that feels the pointer stays put while the button leans, or the
    // two would chase each other.
    <Box
      display="inline-block"
      onPointerEnter={(e) => e.pointerType === 'mouse' && onAim(true)}
      onPointerMove={lean}
      onPointerLeave={rest}
    >
      <m.div style={{ x, y }}>
        <Box
          as={RouterLink}
          to="/contact"
          className={fired ? 'book-fired' : undefined}
          position="relative"
          display="inline-flex"
          alignItems="center"
          gap={{ base: 5, md: 6 }}
          p="8px"
          pl={{ base: 7, md: 9 }}
          borderRadius="full"
          overflow="hidden"
          color="white"
          bg="linear-gradient(100deg, #7d6228 0%, #8f7235 45%, #7a5f27 100%)"
          boxShadow="0 14px 30px -12px rgba(110, 84, 32, 0.6)"
          transition={`box-shadow 0.5s ${EASE}`}
          sx={{
            isolation: 'isolate',
            WebkitTapHighlightColor: 'transparent',
            '@keyframes bookLight': {
              '0%, 62%': { transform: 'translateX(-130%) skewX(-18deg)' },
              '100%': { transform: 'translateX(330%) skewX(-18deg)' },
            },
            '&.book-fired .book-circle': { transform: 'scale(1.12)' },
            '&:active, &:focus-visible': lit,
            '@media (hover: hover)': { '&:hover': lit },
            '@media (prefers-reduced-motion: reduce)': { '& .book-light': { display: 'none' } },
          }}
        >
          <Box
            className="book-light"
            aria-hidden="true"
            position="absolute"
            top={0}
            bottom={0}
            left={0}
            w="32%"
            zIndex={-1}
            bg="linear-gradient(90deg, rgba(255,236,196,0), rgba(255,236,196,0.5), rgba(255,236,196,0))"
            animation="bookLight 5.5s ease-in-out infinite"
          />
          <Text
            as="span"
            fontFamily="heading"
            fontWeight="600"
            fontSize={{ base: '1.625rem', md: '1.875rem' }}
            lineHeight="1"
            letterSpacing="0.01em"
            whiteSpace="nowrap"
          >
            Book a Session
          </Text>
          <Box
            className="book-circle"
            aria-hidden="true"
            flex="none"
            boxSize={`${CIRCLE}px`}
            borderRadius="full"
            bg="white"
            color="brand.accentText"
            overflow="hidden"
            transition={`transform 0.5s ${EASE}`}
          >
            {/* Two arrows in a row: one leaves as the other arrives. */}
            <Box className="book-arrow" display="flex" w={`${CIRCLE * 2}px`} h="100%" transform="translateX(-50%)" transition={`transform 0.55s ${EASE}`}>
              {[0, 1].map((i) => (
                <Box key={i} boxSize={`${CIRCLE}px`} flex="none" display="grid" placeItems="center">
                  <svg width="20" height="14" viewBox="0 0 20 14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M1 7h17M12.5 1.5 18 7l-5.5 5.5" />
                  </svg>
                </Box>
              ))}
            </Box>
          </Box>
        </Box>
      </m.div>
    </Box>
  );
};

export default BookButton;
