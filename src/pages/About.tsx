import { Box, Text, Flex, Image, Icon, Grid } from '@chakra-ui/react';
import FaMapMarkerAlt from '../icons/fa/FaMapMarkerAlt';
import FaCamera from '../icons/fa/FaCamera';
import FaGlobe from '../icons/fa/FaGlobe';
import { Helmet } from 'react-helmet-async';
import { m, useInView } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import CTAButton from '../components/ui/CTAButton';
import PhotoHero from '../components/ui/PhotoHero';
import PhotoReel from '../components/ui/PhotoReel';
import Reveal from '../components/ui/Reveal';
import BothSides from '../components/BothSides';
import AnglePanels from '../components/AnglePanels';
import wall from '../data/wall-photos.json';
import { pageHeroSrcSet, pageHeroFallback } from '../utils/heroSrcSet';

const MotionDiv = m.div;

/**
 * The About page: her words, between things to play with (2026-12-17, when the
 * owner found it "the odd one out" next to the redesigned pages).
 *
 * Opening photograph, the approach, a moving row of her work, both sides of the
 * camera on one photograph you can drag across, three panels that open on the
 * places she shoots from, another row, and the invitation. Every page on the
 * site is built from the same few pieces; the panels are the gallery page's.
 *
 * The four buttons with the fan of small photographs stay exactly as they were:
 * the owner asked for that twice.
 */
const ABOUT_HERO = '/assets/photos/site/vero-camera.webp';

/**
 * The three facts, as one line under the hero title (Alex picked S3).
 *
 * They used to close the page, which put the least interesting thing last and
 * made the story trail off into a table. At the top they are the page
 * introducing itself, and they cost no height: the hero already had room.
 *
 * Each carries its icon, and two of them say more than they used to, "12+
 * Years" and "Worldwide" were fragments that only made sense next to a label
 * column that no longer exists.
 */
const STATS = [
  { value: 'Scranton, PA', icon: FaMapMarkerAlt },
  // countTo drives the tick-up; suffix is everything the number is not, so
  // the line reads correctly at every frame of the count.
  { value: '12+ Years Experience', icon: FaCamera, countTo: 12, suffix: '+ Years Experience' },
  { value: 'Available Worldwide', icon: FaGlobe },
] as const;

/**
 * The years figure counts up once the band is on screen. Until it starts it
 * renders the real string, so a crawler, a JS-off visitor, or a headless
 * browser (where requestAnimationFrame never fires) all still read
 * "12+ Years" rather than "0+ Years".
 */
const COUNT_MS = 950;

const StatValue = ({
  value,
  countTo,
  suffix,
  play,
}: {
  value: string;
  countTo?: number;
  suffix?: string;
  play: boolean;
}) => {
  const [n, setN] = useState<number | null>(null);

  useEffect(() => {
    if (!play || countTo === undefined) return;
    let raf = 0;
    let start: number | null = null;
    const step = (t: number) => {
      if (start === null) start = t;
      const p = Math.min(1, (t - start) / COUNT_MS);
      // easeOutCubic, quick off the mark, settles rather than stopping dead.
      setN(Math.round(countTo * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    // Backstop: if rAF never fires (headless Chrome does exactly this), the
    // figure still lands on its real value instead of sitting at zero.
    const settle = setTimeout(() => setN(countTo), COUNT_MS + 150);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(settle);
    };
  }, [play, countTo]);

  // Plain text: the caller owns the type, because this renders inside a line
  // whose styling belongs to the hero, not to the number.
  return <>{n === null ? value : `${n}${suffix ?? ''}`}</>;
};

/**
 * The line itself. Each fact rises out from behind its own mask a beat after
 * the one before, and the years tick up to twelve, the same arrival the band
 * had, at a size that belongs in a hero rather than a section.
 */
const HeroFacts = () => {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.6 });

  return (
    <Flex
      ref={ref}
      mt={{ base: 4, md: 5 }}
      gap={{ base: 2.5, md: 4 }}
      align="center"
      justify="flex-start"
      wrap="wrap"
      rowGap={2}
    >
      {STATS.map((stat, i, arr) => (
        <Flex key={stat.value} align="center" gap={{ base: 2.5, md: 4 }}>
          <Box overflow="hidden">
            <MotionDiv
              initial={{ y: '115%' }}
              animate={inView ? { y: '0%' } : {}}
              transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1], delay: 0.15 + i * 0.13 }}
            >
              <Flex align="center" gap={{ base: 1.5, md: 2 }}>
                <Icon as={stat.icon} boxSize={3} color="brand.accent" flex="none" />
                <Text
                  fontSize="micro"
                  fontWeight="400"
                  letterSpacing={{ base: '0.14em', md: '0.18em' }}
                  textTransform="uppercase"
                  color="whiteAlpha.900"
                  whiteSpace="nowrap"
                  sx={{ fontVariantNumeric: 'tabular-nums' }}
                >
                  <StatValue
                    value={stat.value}
                    countTo={'countTo' in stat ? stat.countTo : undefined}
                    suffix={'suffix' in stat ? stat.suffix : undefined}
                    play={inView}
                  />
                </Text>
              </Flex>
            </MotionDiv>
          </Box>
          {/* A gold dot between, not a bullet character: it keeps its colour
              and its size independent of the type around it. */}
          {i < arr.length - 1 && (
            <MotionDiv
              initial={{ opacity: 0, scale: 0 }}
              animate={inView ? { opacity: 1, scale: 1 } : {}}
              transition={{ duration: 0.4, ease: 'easeOut', delay: 0.3 + i * 0.13 }}
            >
              <Box w="3px" h="3px" borderRadius="full" bg="brand.accent" />
            </MotionDiv>
          )}
        </Flex>
      ))}
    </Flex>
  );
};

/**
 * The three small photos on each button. They come from the wedding collage
 * Drive folder: its portrait frames were the only ones that fit the 2:3 slots
 * without heavy cropping, and the twelve were then chosen by eye
 * (2026-09-17). Local files, 96x144, so the buttons do not wait on Drive.
 */
const tabThumbs = (key: 'work' | 'journal' | 'wedding' | 'book') =>
  [1, 2, 3].map((n) => `/assets/photos/site/about-tabs/about-tab-${key}-${n}.webp`);

/** Two rows of her work, none of it twice. The list is the sign-in wall's. */
const ROW_ONE = wall.photos.slice(0, 11);
const ROW_TWO = wall.photos.slice(11, 24);

const Label = ({ children, centred = false }: { children: string; centred?: boolean }) => (
  <>
    <Text as="h2" textStyle="eyebrow" textAlign={centred ? 'center' : undefined}>{children}</Text>
    <Box w="35px" h="1px" bg="brand.accent" mx={centred ? 'auto' : undefined} mt={5} mb={6} />
  </>
);

const Tab = ({ to, set, children }: { to: string; set: Parameters<typeof tabThumbs>[0]; children: string }) => (
  <Box w="100%" maxW="460px" mt={8}>
    <CTAButton to={to} variant="photoTab" thumbs={tabThumbs(set)}>{children}</CTAButton>
  </Box>
);

const About = () => (
  <Box minH="100vh" overflowX="clip" bg="white">
    <Helmet>
      <meta property="og:image" content="https://vero.photography/assets/photos/site/vero-camera.webp" />
    </Helmet>

    {/* ─── Hero: the camera portrait, with the title on its open left side
        and the three facts under it. ─── */}
    <PhotoHero
      photos={[
        {
          src: ABOUT_HERO,
          alt: 'Veronika Polbina kneeling on the grass with her camera.',
        },
      ]}
      eyebrow="About Me"
      align="left"
      titleMaxW="15ch"
      title="Creating images that feel as natural as the moment itself."
    >
      <HeroFacts />
    </PhotoHero>

    {/* ─── The approach ─── */}
    <Box py={{ base: 16, md: 24 }} px={{ base: 8, md: 12 }}>
      <Reveal amount="some" from={{ opacity: 0, y: 24 }} duration={0.7}>
        <Flex direction="column" align="center" textAlign="center" maxW="720px" mx="auto">
          <Label centred>My Approach</Label>
          <Text fontFamily="heading" fontWeight="300" fontSize="statement" lineHeight="1.5" color="gray.800" sx={{ textWrap: 'balance' }}>
            The best photographs come from an easy room,{' '}
            <Box as="em" fontStyle="italic" color="brand.accentText">
              never a forced smile.
            </Box>
          </Text>
          <Text textStyle="bodyCopy" maxW="600px" mt={6}>
            Every session starts with understanding your vision. Whether it's a
            wedding, portrait, editorial, or commercial project, I focus on capturing
            authentic moments and genuine emotion, so you look at your photos and feel
            exactly what you felt that day.
          </Text>
          <Tab to="/gallery" set="work">See my work</Tab>
        </Flex>
      </Reveal>
    </Box>

    <PhotoReel photos={ROW_ONE} />

    {/* ─── Both sides of the camera ─── */}
    <Box bg="brand.surface" py={{ base: 16, md: 24 }} px={{ base: 6, md: 12 }}>
      <Grid
        templateColumns={{ base: 'minmax(0, 1fr)', lg: 'minmax(0, 1fr) minmax(0, 1fr)' }}
        gap={{ base: 10, lg: 16 }}
        alignItems="center"
        maxW="1180px"
        mx="auto"
      >
        <Reveal amount="some" from={{ opacity: 0, y: 24 }} duration={0.7}>
          <BothSides />
        </Reveal>
        <Reveal amount="some" from={{ opacity: 0, y: 24 }} duration={0.7} delay={0.1}>
          <Label>A Unique Perspective</Label>
          <Text fontFamily="heading" fontStyle="italic" fontWeight="300" fontSize="statement" lineHeight="1.45" color="gray.800">
            "Having been on both sides of the camera gives me an understanding that
            most photographers simply don't have."
          </Text>
          <Text textStyle="bodyCopy" mt={6}>
            Before picking up a camera, I spent years working as a model. That
            experience taught me how it feels to be directed, what makes a subject
            comfortable, and how small adjustments in posing and light transform an
            image. I know how to guide you naturally because I have been in your shoes.
          </Text>
          <Tab to="/journal" set="journal">Read the journal</Tab>
        </Reveal>
      </Grid>
    </Box>

    {/* ─── Wherever she has to stand ─── */}
    <Box pt={{ base: 16, md: 24 }} pb={{ base: 16, md: 24 }}>
      <Reveal amount="some" from={{ opacity: 0, y: 24 }} duration={0.7}>
        <Flex direction="column" align="center" textAlign="center" maxW="720px" mx="auto" px={{ base: 8, md: 12 }}>
          <Label centred>Whatever the Angle Asks For</Label>
          <Text fontFamily="heading" fontWeight="300" fontSize="statement" lineHeight="1.45" color="gray.800">
            If the shot is on the floor,{' '}
            <Box as="em" fontStyle="italic" color="brand.accentText">
              that is where I will be.
            </Box>
          </Text>
        </Flex>
      </Reveal>
      <Box my={{ base: 8, md: 12 }} px={{ base: 0, md: 8, lg: 12 }}>
        <AnglePanels />
      </Box>
      <Reveal amount="some" from={{ opacity: 0, y: 24 }} duration={0.7}>
        <Flex direction="column" align="center" textAlign="center" maxW="600px" mx="auto" px={{ base: 8, md: 0 }}>
          <Text textStyle="bodyCopy">
            Flat on the dance floor at midnight, knee deep in a field, up on a chair for
            the one frame that shows the whole room. The picture decides where I stand,
            and I have never been precious about my dress.
          </Text>
          <Tab to="/wedding-photography" set="wedding">Wedding coverage</Tab>
        </Flex>
      </Reveal>
    </Box>

    <PhotoReel photos={ROW_TWO} reverse />

    {/* ─── The invitation, beside a photograph that runs to the edges. ─── */}
    <Grid templateColumns={{ base: 'minmax(0, 1fr)', md: 'minmax(0, 1fr) minmax(0, 1fr)' }} bg="brand.surface">
      <Image
        src={pageHeroFallback('/assets/photos/site/vero-art.webp')}
        srcSet={pageHeroSrcSet('/assets/photos/site/vero-art.webp')}
        sizes="(min-width: 48em) 50vw, 100vw"
        alt="Silhouette of Veronika Polbina behind layers of backlit fabric."
        w="100%"
        h={{ base: '92vw', md: '100%' }}
        minH={{ md: '540px' }}
        maxH={{ md: '760px' }}
        objectFit="cover"
        objectPosition="center 38%"
        loading="lazy"
        bg="brand.surfaceDark"
      />
      <Flex direction="column" align="center" justify="center" textAlign="center" px={{ base: 8, md: 12 }} py={{ base: 14, md: 16 }}>
        <Label centred>Your Turn</Label>
        <Text fontFamily="heading" fontWeight="300" fontStyle="italic" fontSize="statement" lineHeight="1.5" color="gray.800" maxW="16em">
          Have a session in mind? I&apos;d love to hear about it.
        </Text>
        <Tab to="/contact" set="book">Book a session</Tab>
      </Flex>
    </Grid>
  </Box>
);

export default About;
