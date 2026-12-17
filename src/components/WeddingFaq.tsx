import { Box, Flex, Image, Text } from '@chakra-ui/react';
import { useReducedMotion } from 'framer-motion';
import { useEffect, useId, useState } from 'react';

/**
 * The wedding questions as the conversation they came from: each question is a
 * message from a couple, and tapping it brings Vero's reply, after a moment of
 * the three typing dots. An open question carries the word Close, because a
 * message bubble on its own does not look like something to press twice.
 *
 * NOT Chakra's Accordion: that renders framer's full `motion` component, and
 * the public bundle runs LazyMotion in strict mode, which throws on it. The
 * answers stay in the page while closed, for search engines and find-in-page.
 */
const TYPING_MS = 750;
const AVATAR = '/assets/photos/site/vero-avatar.webp';

const WeddingFaq = ({ items }: { items: Array<{ q: string; a: string }> }) => (
  <Box bg="white" border="1px solid" borderColor="brand.accentBorder" borderRadius="sm" overflow="hidden">
    <Flex align="center" gap={4} px={{ base: 4, md: 7 }} py={4} borderBottom="1px solid" borderColor="brand.accentBorder">
      <Avatar size="52px" />
      <Box>
        <Text textStyle="cardTitle">Vero</Text>
        <Text fontSize="sm" color="gray.600">Tap a question and I'll answer</Text>
      </Box>
    </Flex>
    <Flex direction="column" gap={3} px={{ base: 4, md: 7 }} py={{ base: 5, md: 7 }}>
      {items.map((item, i) => (
        <Exchange key={item.q} {...item} startOpen={i === 0} />
      ))}
    </Flex>
  </Box>
);

function Avatar({ size }: { size: string }) {
  return (
    <Image src={AVATAR} alt="" boxSize={size} flex="none" borderRadius="full" objectFit="cover" loading="lazy" bg="brand.surfaceSunken" />
  );
}

function Exchange({ q, a, startOpen }: { q: string; a: string; startOpen: boolean }) {
  const [state, setState] = useState<'closed' | 'typing' | 'open'>(startOpen ? 'open' : 'closed');
  const id = useId();
  const still = useReducedMotion();
  const shown = state !== 'closed';

  useEffect(() => {
    if (state !== 'typing') return;
    const timer = window.setTimeout(() => setState('open'), TYPING_MS);
    return () => window.clearTimeout(timer);
  }, [state]);

  const toggle = () => setState(shown ? 'closed' : still ? 'open' : 'typing');

  return (
    <Box>
      <Flex justify="flex-end">
        <Box
          as="button"
          type="button"
          onClick={toggle}
          aria-expanded={shown}
          aria-controls={id}
          maxW={{ base: '88%', md: '78%' }}
          minH="44px"
          px={5}
          py={2.5}
          textAlign="left"
          fontSize={{ base: '1rem', md: '1.0625rem' }}
          lineHeight="1.45"
          borderRadius="22px 22px 5px 22px"
          border="1px solid"
          borderColor={shown ? 'brand.chosen' : 'brand.accentBorder'}
          bg={shown ? 'brand.chosen' : 'brand.surfaceSunken'}
          color={shown ? 'white' : 'gray.800'}
          transition="background 0.3s ease, color 0.3s ease, border-color 0.3s ease, transform 0.3s ease"
          _hover={shown ? undefined : { borderColor: 'brand.accentText', transform: 'translateX(-4px)' }}
          _focusVisible={{ outline: '2px solid', outlineColor: 'brand.accentText', outlineOffset: '3px' }}
          sx={{ WebkitTapHighlightColor: 'transparent', touchAction: 'manipulation' }}
        >
          <Flex align="center" justify="space-between" gap={4}>
            <Box>{q}</Box>
            <Flex align="center" gap={2} flex="none" color={shown ? 'white' : 'brand.accentText'}>
              {shown && (
                <Text as="span" fontSize="sm" lineHeight="1" textDecoration="underline" textUnderlineOffset="3px">Close</Text>
              )}
              <Box
                as="svg"
                aria-hidden="true"
                w="12px"
                h="8px"
                viewBox="0 0 12 8"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                transform={shown ? 'rotate(180deg)' : 'none'}
                transition="transform 0.35s ease"
              >
                <path d="M1 1.5 6 6.5 11 1.5" />
              </Box>
            </Flex>
          </Flex>
        </Box>
      </Flex>
      <Box
        id={id}
        display="grid"
        gridTemplateRows={shown ? '1fr' : '0fr'}
        visibility={shown ? 'visible' : 'hidden'}
        transition="grid-template-rows 0.4s cubic-bezier(0.22, 1, 0.36, 1), visibility 0.4s"
      >
        <Box overflow="hidden" minH={0}>
          <Flex align="flex-end" gap={3} pt={3} pb={4}>
            <Avatar size="36px" />
            <Box
              maxW={{ base: 'calc(100% - 48px)', md: '84%' }}
              px={5}
              py={3.5}
              bg="brand.surface"
              border="1px solid"
              borderColor="brand.accentBorder"
              borderRadius="22px 22px 22px 5px"
            >
              {state === 'typing' && <TypingDots />}
              <Box
                display="grid"
                gridTemplateRows={state === 'typing' ? '0fr' : '1fr'}
                opacity={state === 'typing' ? 0 : 1}
                transition="grid-template-rows 0.45s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.5s ease 0.1s"
              >
                <Text textStyle="bodyCopy" color="gray.700" overflow="hidden" minH={0}>{a}</Text>
              </Box>
            </Box>
          </Flex>
        </Box>
      </Box>
    </Box>
  );
}

function TypingDots() {
  return (
    <Flex
      aria-hidden="true"
      gap="5px"
      h="20px"
      w="34px"
      align="center"
      sx={{
        '@keyframes typingDot': { '0%, 60%, 100%': { transform: 'none', opacity: 0.4 }, '30%': { transform: 'translateY(-4px)', opacity: 1 } },
      }}
    >
      {[0, 1, 2].map((i) => (
        <Box key={i} boxSize="7px" borderRadius="full" bg="brand.accentText" animation={`typingDot 1.1s ease-in-out ${i * 0.14}s infinite`} />
      ))}
    </Flex>
  );
}

export default WeddingFaq;
