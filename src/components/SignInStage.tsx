import { Box, Flex, Text } from '@chakra-ui/react';
import { useEffect, useState, type ReactNode } from 'react';
import PhotoWall from './PhotoWall';
import FocusShade, { PhotoShade } from './ui/FocusShade';
import Reveal from './ui/Reveal';
import { SITE_HEADER_H } from './siteHeader';

/**
 * The page both sign-ins share, the client portal's and the admin's: her
 * photographs wall to wall down to the footer, the greeting on them, and the
 * form on a white card beside it (under it on a phone).
 *
 * THE PHOTOGRAPHS CAN BE STOPPED. Motion that runs on its own for more than
 * five seconds needs a control on the page (WCAG 2.2.2); the choice is kept in
 * this browser. They also hold still while someone is typing, unless the page
 * puts the cursor in the form itself (`holdWhileTyping={false}`), where they
 * would arrive frozen.
 */
const HOLD_KEY = 'vero.portal.motionHold';

const readHold = () => {
  try {
    return window.localStorage.getItem(HOLD_KEY) === '1';
  } catch {
    return false;
  }
};

interface SignInStageProps {
  eyebrow: string;
  title: string;
  /** What the round button says to a screen reader and on hover. */
  pauseLabel?: string;
  playLabel?: string;
  holdWhileTyping?: boolean;
  /**
   * Set the greeting on a white card like the form's instead of in white on
   * the photographs (the client portal, 2026-12-17: Alex found the white words
   * hard to read over the mosaic). The admin's sign-in keeps the white words.
   */
  titleOnCard?: boolean;
  /**
   * No site menu above the stage (the admin's home-screen app hides it, as
   * its links lead out of the app). The stage then starts under the status
   * bar instead of leaving the menu's 72 px empty above the photographs.
   */
  noHeader?: boolean;
  children: ReactNode;
}

const SignInStage = ({
  eyebrow,
  title,
  pauseLabel = 'Hold the photographs still',
  playLabel = 'Let the photographs drift',
  holdWhileTyping = true,
  titleOnCard = false,
  noHeader = false,
  children,
}: SignInStageProps) => {
  const headerTop = noHeader ? 'env(safe-area-inset-top, 0px)' : `${SITE_HEADER_H}px`;
  const [still, setStill] = useState(readHold);
  useEffect(() => {
    try {
      if (still) window.localStorage.setItem(HOLD_KEY, '1');
      else window.localStorage.removeItem(HOLD_KEY);
    } catch {
      /* A private window. The choice lasts for this visit. */
    }
  }, [still]);

  return (
    <Box
      position="relative"
      overflow="hidden"
      pt={headerTop}
      // The footer is on the same screen on a computer.
      minH={{ base: '100svh', lg: 'max(640px, calc(100svh - 64px))' }}
      display="flex"
      sx={{
        // Paused, never `animation: none`, which would jump the columns.
        ...(still ? { '[data-wall-column]': { animationPlayState: 'paused' } } : {}),
        ...(holdWhileTyping ? { '&:has(form :focus) [data-wall-column]': { animationPlayState: 'paused' } } : {}),
      }}
    >
      <Box position="absolute" left={0} right={0} bottom={0} top={headerTop}>
        <PhotoWall />
        <PhotoShade words="none" />
      </Box>

      <Flex
        position="relative"
        flex="1"
        minW={0}
        direction={{ base: 'column', lg: 'row' }}
        align="center"
        justify={{ base: 'flex-start', lg: 'space-between' }}
        gap={{ base: 10, lg: 10 }}
        px={{ base: 4, md: 8, lg: 'clamp(40px, 7vw, 150px)' }}
        // A card title starts lower on a phone, clear of the round pause button.
        pt={{ base: titleOnCard ? 20 : 14, lg: 12 }}
        pb={{ base: 12, lg: 12 }}
      >
        <Flex flex={{ lg: '1 1 0' }} justify="center" minW={0} px={titleOnCard ? 0 : 2} w={titleOnCard ? { base: '100%', lg: 'auto' } : undefined} direction={titleOnCard ? 'column' : undefined}>
          <Reveal immediate from={{ opacity: 0 }} duration={0.8}>
            {titleOnCard ? (
              // Set like the form's card beside it: a white card, and inside it
              // a cream panel with a gold hairline, as the portal's doors are.
              <Box
                bg="white"
                borderRadius="sm"
                boxShadow="0 30px 80px -20px rgba(20,15,8,0.6)"
                p={{ base: 3, md: 5 }}
                w={{ base: '100%', lg: 'auto' }}
                maxW={{ base: '480px', lg: '520px' }}
                mx="auto"
              >
                <Box
                  border="1px solid"
                  borderColor="brand.accentBorder"
                  bg="brand.surface"
                  textAlign="center"
                  px={{ base: 6, md: 10 }}
                  py={{ base: 6, md: 8 }}
                >
                  <Text textStyle="eyebrow" color="brand.accentText">{eyebrow}</Text>
                  <Box w="40px" h="1px" bg="brand.accent" mx="auto" my={{ base: 4, md: 5 }} />
                  <Text as="h1" textStyle="pageTitle" color="gray.800" m={0} sx={{ textWrap: 'balance' }}>
                    {title}
                  </Text>
                </Box>
              </Box>
            ) : (
              <FocusShade>
                <Box textAlign="center" color="white" maxW={{ base: '330px', lg: '620px' }}>
                  <Text textStyle="eyebrow" color="white">{eyebrow}</Text>
                  <Box w="40px" h="1px" bg="brand.accent" mx="auto" my={{ base: 4, md: 5 }} />
                  <Text as="h1" textStyle="pageTitle" color="white" m={0} sx={{ textWrap: 'balance' }}>
                    {title}
                  </Text>
                </Box>
              </FocusShade>
            )}
          </Reveal>
        </Flex>

        {/* Opacity only: a password box that slides is a box a finger misses. */}
        <Box flex="none" w="100%" maxW="480px" position="relative" zIndex={1}>
          <Reveal immediate from={{ opacity: 0 }} duration={0.6}>
            <Box bg="white" borderRadius="sm" boxShadow="0 30px 80px -20px rgba(20,15,8,0.6)">
              {children}
            </Box>
          </Reveal>
        </Box>
      </Flex>

      <Flex
        as="button"
        type="button"
        onClick={() => setStill((v) => !v)}
        aria-pressed={still}
        aria-label={still ? playLabel : pauseLabel}
        title={still ? playLabel : pauseLabel}
        position="absolute"
        right={{ base: 'calc(12px + env(safe-area-inset-right, 0px))', lg: 'auto' }}
        left={{ lg: 6 }}
        top={{ base: `calc(${headerTop} + 12px)`, lg: 'auto' }}
        bottom={{ lg: 6 }}
        boxSize="44px"
        align="center"
        justify="center"
        borderRadius="full"
        bg="rgba(12,9,5,0.6)"
        border="1px solid"
        borderColor="whiteAlpha.600"
        color="white"
        transition="background 0.3s"
        _hover={{ bg: 'rgba(12,9,5,0.85)' }}
        _focusVisible={{ outline: '2px solid white', outlineOffset: '2px' }}
        sx={{ '@media (prefers-reduced-motion: reduce)': { display: 'none' } }}
      >
        <svg width="12" height="14" viewBox="0 0 12 14" fill="currentColor" aria-hidden="true">
          {still ? <path d="M2 1 L11 7 L2 13 Z" /> : <path d="M2 1 H4.6 V13 H2 Z M7.4 1 H10 V13 H7.4 Z" />}
        </svg>
      </Flex>
    </Box>
  );
};

export default SignInStage;
