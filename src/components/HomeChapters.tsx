import { Box, VStack, Text, Flex, Grid, Image, SimpleGrid, Icon } from '@chakra-ui/react';
import { Fragment, useEffect, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import FaArrowRight from '../icons/fa/FaArrowRight';
import { pageHeroSrcSet } from '../utils/heroSrcSet';

/**
 * The chapter row between the hero and the Instagram feed: three cards,
 * one shape.
 *
 * EVERY card is a photograph in full colour, then words on white: what it is,
 * one line, and a link to the whole section under a hairline. The Portfolio
 * shows the four gallery categories as four photographs, each its own link.
 * The Journal shows one real entry. Weddings shows the coverage page. The
 * photograph takes you somewhere specific, the link under it to the whole
 * thing. Until 2026-12 the words sat on the photographs under a dark film.
 */

interface JournalPost {
  slug: string;
  title: string;
  excerpt: string;
  cover_image_url: string | null;
  session_type: string | null;
  tags?: string[];
}

/** Category hero photographs, matching categoryDetails in Gallery.tsx. */
const CATEGORIES = [
  { title: 'Weddings', to: '/gallery/weddings', image: '/assets/photos/weddings/newlyweds-running-sea.webp', pos: '42% 40%' },
  { title: 'Portraits', to: '/gallery/portraits', image: '/assets/photos/portraits/shadow-play-portrait.webp', pos: '45% 50%' },
  { title: 'Family', to: '/gallery/family', image: '/assets/photos/family/elegant-family-studio-portrait-black.webp', pos: '55% 40%' },
  { title: 'Maternity', to: '/gallery/maternity', image: '/assets/photos/maternity/couples-beach-baby-bump-moment.webp', pos: '30% 45%' },
];

/** The weddings page's MOBILE hero: the desktop frame crops badly this narrow. */
const WEDDINGS_CARD_IMAGE = '/assets/photos/weddings/ocean-vows-ceremony.webp';

/** One photograph shape for all three cards, so the words start on one line. */
const PHOTO_RATIO = 4 / 5;
const ZOOM = {
  transition: 'transform 1.2s cubic-bezier(0.22, 1, 0.36, 1)',
  _groupHover: { transform: 'scale(1.03)' },
};

/** The words under a card's photograph, ending on its link to the section. */
function CardWords({
  eyebrow,
  title,
  text,
  to,
  label,
}: {
  eyebrow: string;
  title: React.ReactNode;
  text: string;
  to: string;
  label: string;
}) {
  return (
    <Flex direction="column" flex="1" pt={{ base: 5, md: 6 }}>
      <Text textStyle="eyebrow">{eyebrow}</Text>
      <Box mt={3}>{title}</Box>
      <Text textStyle="bodyCopy" color="gray.600" mt={2} mb={5} noOfLines={2}>
        {text}
      </Text>
      {/* data-group, not role="group": same hover, no ARIA meaning, so it
          stays a link to a screen reader. */}
      <Flex
        as={RouterLink}
        to={to}
        data-group
        mt="auto"
        align="center"
        justify="space-between"
        minH="52px"
        borderTop="1px solid"
        borderColor="brand.accentBorder"
        color="gray.700"
        transition="color 0.3s, border-color 0.3s"
        _hover={{ color: 'brand.accentText', borderColor: 'brand.accent' }}
      >
        <Text textStyle="ctaLabel" color="inherit">
          {label}
        </Text>
        <Icon as={FaArrowRight} boxSize={3} color="brand.accent" transition="transform 0.3s ease" _groupHover={{ transform: 'translateX(4px)' }} />
      </Flex>
    </Flex>
  );
}

const cardTitle = {
  fontFamily: 'heading',
  fontWeight: '300',
  fontSize: 'statementSmall',
  lineHeight: '1.25',
  color: 'gray.800',
} as const;

export function HomeChapters() {
  const [post, setPost] = useState<JournalPost | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/journal/list');
        const data = await res.json();
        if (cancelled || !res.ok || !data.success) return;
        const posts = data.posts as JournalPost[];
        if (posts.length === 0) return;
        // A different entry per visit, so the homepage is never the same
        // twice. Runtime only, never at import time, where it would be
        // baked into the prerendered HTML.
        setPost(posts[Math.floor(Math.random() * posts.length)]);
      } catch {
        // Card keeps its static fallback.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const isAdvice =
    post?.session_type === 'article' || (post?.tags ?? []).some((t) => /advice|guide/i.test(t));

  // Asymmetric padding on purpose. The gap ABOVE is shared with the hero's
  // own trailing white, and the gap BELOW is shared with the Instagram
  // section's top padding, 80 + 96 was reading as a hole in the page. Both
  // ends give up roughly half; the interval between the feed and Kind Words
  // is untouched because that one already reads right.
  return (
    <Box bg="white" pt={{ base: 12, md: 16 }} pb={{ base: 6, md: 8 }} px={{ base: 4, md: 8 }}>
      <VStack spacing={3} mb={{ base: 8, md: 12 }} textAlign="center">
        {/* as="h2", not a visual change: Home was one h1 with nothing under it,
            so no section had a name in the heading outline. The theme sets no
            styles on h1-h6 and CSSReset gives them the same margin as p. */}
        <Text as="h2" textStyle="eyebrow">Where to Begin</Text>
        <Box w="40px" h="1px" bg="brand.accent" />
      </VStack>

      <SimpleGrid columns={{ base: 1, lg: 3 }} spacingX={{ lg: 8 }} spacingY={14} maxW={{ base: '560px', lg: '1300px' }} mx="auto">
        {/* ── The portfolio: four categories ── */}
        <Flex direction="column">
          <Grid templateColumns="1fr 1fr" templateRows="1fr 1fr" gap="6px" sx={{ aspectRatio: PHOTO_RATIO }}>
            {CATEGORIES.map((c) => (
              <Box
                key={c.title}
                as={RouterLink}
                to={c.to}
                aria-label={`${c.title} gallery`}
                data-group
                display="block"
                overflow="hidden"
                minH={0}
                bg="brand.surfaceSunken"
              >
                <Image
                  src={c.image}
                  srcSet={pageHeroSrcSet(c.image)}
                  // Half a card wide but cropped from its height, so it needs
                  // about twice its own width in pixels.
                  sizes="(min-width: 62em) 32vw, 92vw"
                  alt=""
                  w="100%"
                  h="100%"
                  objectFit="cover"
                  objectPosition={c.pos}
                  loading="lazy"
                  {...ZOOM}
                />
              </Box>
            ))}
          </Grid>
          <CardWords
            eyebrow="The Portfolio"
            title={
              <Text {...cardTitle}>
                {CATEGORIES.map((c, i) => (
                  <Fragment key={c.title}>
                    <Box as={RouterLink} to={c.to} transition="color 0.3s" _hover={{ color: 'brand.accentText' }}>
                      {c.title}
                    </Box>
                    {i < CATEGORIES.length - 1 ? ', ' : ''}
                  </Fragment>
                ))}
              </Text>
            }
            text="Recent work, sorted by the kind of day it was."
            to="/gallery"
            label="See the full portfolio"
          />
        </Flex>

        {/* ── The Journal: one entry ── */}
        <Flex direction="column">
          <Box
            as={RouterLink}
            to={post ? `/journal/${post.slug}` : '/journal'}
            aria-label={post?.title ?? 'The journal'}
            data-group
            display="block"
            overflow="hidden"
            bg="brand.surfaceSunken"
            sx={{ aspectRatio: PHOTO_RATIO }}
          >
            <Image
              src={post?.cover_image_url ?? '/assets/photos/site/journal-hero.webp'}
              alt=""
              w="100%"
              h="100%"
              objectFit="cover"
              objectPosition="center 45%"
              loading="lazy"
              onError={(e) => {
                (e.target as HTMLImageElement).style.opacity = '0';
              }}
              {...ZOOM}
            />
          </Box>
          <CardWords
            eyebrow={post && isAdvice ? 'From the Journal: Advice' : 'From the Journal'}
            title={
              <Text
                as={RouterLink}
                to={post ? `/journal/${post.slug}` : '/journal'}
                {...cardTitle}
                noOfLines={2}
                transition="color 0.3s"
                _hover={{ color: 'brand.accentText' }}
              >
                {post?.title ?? 'Stories from behind the lens'}
              </Text>
            }
            text={post?.excerpt || 'Recent sessions, told in photographs.'}
            to="/journal"
            label="Explore the journal"
          />
        </Flex>

        {/* ── Weddings: the coverage page ── */}
        <Flex direction="column">
          <Box
            as={RouterLink}
            to="/wedding-photography"
            aria-label="Wedding photography"
            data-group
            display="block"
            overflow="hidden"
            bg="brand.surfaceSunken"
            sx={{ aspectRatio: PHOTO_RATIO }}
          >
            <Image
              src={WEDDINGS_CARD_IMAGE}
              srcSet={pageHeroSrcSet(WEDDINGS_CARD_IMAGE)}
              sizes="(min-width: 62em) 33vw, 95vw"
              alt=""
              w="100%"
              h="100%"
              objectFit="cover"
              objectPosition="center 40%"
              loading="lazy"
              {...ZOOM}
            />
          </Box>
          <CardWords
            eyebrow="Weddings"
            title={
              <Text as={RouterLink} to="/wedding-photography" {...cardTitle} transition="color 0.3s" _hover={{ color: 'brand.accentText' }}>
                Coverage, planning help, honest answers
              </Text>
            }
            text="Packages from intimate ceremonies to full days, and everything couples ask me before they book."
            to="/gallery/weddings"
            label="See the wedding gallery"
          />
        </Flex>
      </SimpleGrid>
    </Box>
  );
}
