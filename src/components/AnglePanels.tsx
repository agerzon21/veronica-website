import { Box, Flex, Image, Text } from '@chakra-ui/react';
import { useInView, useReducedMotion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { pageHeroFallback, pageHeroSrcSet } from '../utils/heroSrcSet';
import { softPhoto } from '../utils/softPhoto';
import { FOOT_SHADE, FOOT_TEXT_SHADOW } from './ui/photoShade';

/**
 * Three places she has photographed from, as the gallery page's panels: one is
 * open and the others are slivers. A pointer opens the one it is over, a tap
 * opens the one it lands on. The photograph inside never resizes, the panel
 * uncovers more of it.
 *
 * A phone cannot hover, and a sliver does not look like a button, so the first
 * time the row is on screen it opens each one in turn and comes back to the
 * first. It stops the moment somebody touches it.
 */
const PANELS = [
  {
    src: '/assets/photos/site/about-bg.webp',
    alt: 'Veronika Polbina lying on a dance floor to photograph guests dancing above her.',
    name: 'On the dance floor',
    position: '50% 34%',
    sizes: '(min-width: 62em) 680px, 70vw',
  },
  {
    src: '/assets/photos/site/vero-camera.webp',
    alt: 'Veronika Polbina kneeling on the grass with her camera.',
    name: 'Down in the grass',
    position: '50% 62%',
    sizes: '(min-width: 62em) 680px, 70vw',
  },
  {
    src: '/assets/photos/site/contact-bg.webp',
    alt: 'Veronika Polbina with her camera beside a bride and groom on a hill above the ocean.',
    name: 'On a hill by the ocean',
    position: '8% 50%',
    sizes: '(min-width: 62em) 950px, 135vw',
  },
];
/** How many times wider the open one is, and what that leaves it of the row. */
const OPEN = { base: 4, md: 2.4 };
const share = (n: number) => `${(100 * n) / (n + PANELS.length - 1)}cqw`;
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';

const AnglePanels = () => {
  const row = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(0);
  const touched = useRef(false);
  const seen = useInView(row, { once: true, amount: 0.7 });
  const still = useReducedMotion();

  useEffect(() => {
    if (!seen || still || window.matchMedia('(hover: hover)').matches) return;
    const turns = [1, 2, 0].map((to, i) => window.setTimeout(() => !touched.current && setOpen(to), 900 + i * 1500));
    return () => turns.forEach(window.clearTimeout);
  }, [seen, still]);

  const pick = (i: number) => {
    touched.current = true;
    setOpen(i);
  };

  return (
    <Flex
      ref={row}
      gap="3px"
      maxW="1280px"
      mx="auto"
      h={{ base: '104vw', sm: '84vw', lg: 'min(700px, 84vh)' }}
      minH={{ lg: '520px' }}
      overflow="hidden"
      sx={{ containerType: 'inline-size' }}
    >
      {PANELS.map((panel, i) => {
        const on = open === i;
        return (
          <Box
            key={panel.src}
            as="button"
            type="button"
            aria-label={panel.name}
            aria-expanded={on}
            onClick={() => pick(i)}
            onPointerEnter={(e: React.PointerEvent) => e.pointerType === 'mouse' && pick(i)}
            onFocus={(e: React.FocusEvent) => e.currentTarget.matches(':focus-visible') && pick(i)}
            position="relative"
            minW={0}
            overflow="hidden"
            bg="#2b2520"
            flex={{ base: `${on ? OPEN.base : 1} 1 0`, md: `${on ? OPEN.md : 1} 1 0` }}
            transition={`flex 0.9s ${EASE}`}
            cursor={on ? 'default' : 'pointer'}
            _focusVisible={{ outline: '2px solid white', outlineOffset: '-6px' }}
            sx={{ WebkitTapHighlightColor: 'transparent' }}
          >
            <Image
              src={pageHeroFallback(panel.src)}
              srcSet={pageHeroSrcSet(panel.src)}
              sizes={panel.sizes}
              alt={panel.alt}
              loading="lazy"
              position="absolute"
              top={0}
              left="50%"
              h="100%"
              w={{ base: share(OPEN.base), md: share(OPEN.md) }}
              maxW="none"
              transform="translateX(-50%)"
              objectFit="cover"
              objectPosition={panel.position}
              backgroundPosition={panel.position}
              style={{ backgroundImage: softPhoto(panel.src), backgroundSize: 'cover' }}
            />
            <Box position="absolute" inset={0} bg={FOOT_SHADE} opacity={on ? 1 : 0.5} transition="opacity 0.6s ease" />
            <Text
              position="absolute"
              left={{ base: 5, md: 8 }}
              bottom={{ base: 5, md: 7 }}
              fontFamily="heading"
              fontSize={{ base: '1.5rem', md: '2rem' }}
              lineHeight="1.1"
              whiteSpace="nowrap"
              color="white"
              textShadow={FOOT_TEXT_SHADOW}
              opacity={on ? 1 : 0}
              transition={on ? 'opacity 0.5s ease 0.35s' : 'opacity 0.15s ease'}
            >
              {panel.name}
            </Text>
          </Box>
        );
      })}
    </Flex>
  );
};

export default AnglePanels;
