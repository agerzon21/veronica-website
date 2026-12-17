import { Box, Text, Flex, Spinner } from '@chakra-ui/react';
import { Link, useParams } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { ArrowBackIcon } from '@chakra-ui/icons';
import { Helmet } from 'react-helmet-async';
import PhotoHero, { HERO_MIN_H } from '../components/ui/PhotoHero';
import GalleryCategories from '../components/GalleryCategories';
import GalleryGrid from '../components/GalleryGrid';
import NotFound from './NotFound';
import { prefersReducedMotion } from '../utils/motion';
import ScrollCue from '../components/ui/ScrollCue';
import { SITE_HEADER_H } from '../components/siteHeader';
import { useSmartBack } from '../components/ui/useSmartBack';
import { GALLERY_COMING_SOON, isGalleryCategory, type GalleryCategory } from '../data/gallery-categories';

// Match the shape /api/gallery returns, kept local here (rather
// than a shared type file) since the API is the source of truth and
// the extra fields (originalUrl, driveViewUrl) are optional for
// consumers that don't need them.
export type Category = GalleryCategory;

interface PublicPhoto {
  id: string;
  slug: string;
  category: Category;
  url: string;
  originalUrl?: string;
  driveViewUrl?: string;
  alt: string;
  title: string;
  description: string;
  keywords: string[];
  width: number | null;
  height: number | null;
}

const GALLERY_HERO_PHONE = '/assets/photos/portraits/sunset-sunflower-field-joy.webp';
/** Wide by nature, with open water in the middle for the title. */
const GALLERY_HERO_WIDE = '/assets/photos/site/gallery-hero.webp';
/** Fifteen percent shorter than other pages on a phone, so it ends at her hand. */
const GALLERY_HERO_H = { base: `max(230px, calc(34.4vh - ${Math.round(SITE_HEADER_H * 0.85)}px))`, md: HERO_MIN_H.md };

/**
 * Each category's page: its hero, and the copy behind it. A coming-soon
 * category (src/data/gallery-categories.ts) has no hero yet, and no page.
 */
export const categoryDetails: Record<Category, {
  title: string;
  description: string;
  image: string | null;
}> = {
  portraits: {
    title: 'Portraits',
    description: 'Capturing the essence of individuals through stunning portrait photography.',
    image: '/assets/photos/portraits/woman-poppy-field-peaceful.webp',
  },
  weddings: {
    title: 'Weddings',
    description: 'Documenting your special day with beautiful and timeless wedding photography.',
    image: '/assets/photos/weddings/newlyweds-running-sea.webp',
  },
  family: {
    title: 'Family',
    description: 'Preserving precious family moments with heartfelt photography sessions.',
    image: '/assets/photos/family/large-family-beach-gathering.webp',
  },
  maternity: {
    title: 'Maternity',
    description: 'Celebrating the beauty of pregnancy with elegant maternity photography.',
    image: '/assets/photos/maternity/couples-beach-baby-bump-moment.webp',
  },
  proposals: {
    title: 'Proposals',
    description: 'The question, the answer, and the first photographs as an engaged couple.',
    image: '/assets/photos/proposals/lantern-festival-kiss.webp',
  },
  aerial: {
    title: 'Aerial',
    description: 'Sessions and celebrations photographed from above.',
    image: null,
  },
};

/** The other galleries, one tap away. The open one carries the gold rule. */
const CategoryNav = ({ current }: { current: Category }) => (
  <Flex as="nav" aria-label="Galleries" wrap="wrap" justify="center" columnGap={{ base: 5, md: 9 }} rowGap={0} px={4} pt={{ base: 4, md: 6 }}>
    {NAV_ORDER.filter((c) => !GALLERY_COMING_SOON.includes(c) && categoryDetails[c].image).map((c) => {
      const open = c === current;
      return (
        <Text
          key={c}
          as={Link}
          to={`/gallery/${c}`}
          aria-current={open ? 'page' : undefined}
          textStyle="ctaLabel"
          color={open ? 'gray.800' : 'gray.600'}
          borderBottom="1px solid"
          borderColor={open ? 'brand.accent' : 'transparent'}
          py={2.5}
          transition="color 0.3s, border-color 0.3s"
          _hover={{ color: 'brand.accentText' }}
        >
          {categoryDetails[c].title}
        </Text>
      );
    })}
  </Flex>
);

/** The same order as the tiles on /gallery. */
const NAV_ORDER: Category[] = ['weddings', 'portraits', 'maternity', 'family', 'proposals', 'aerial'];

/**
 * The home page's scroll cue, on screen from the first moment on a phone: the
 * deck of galleries fills the screen exactly, so nothing else says there is
 * more under it (Alex, 2026-12-17). It leaves once the page has moved.
 */
const PhoneCue = () => {
  const [top, setTop] = useState(true);
  useEffect(() => {
    const onScroll = () => setTop(window.scrollY < 40);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  return (
    <Flex
      display={{ base: 'flex', md: 'none' }}
      position="fixed"
      left={0}
      right={0}
      bottom="calc(env(safe-area-inset-bottom, 0px) + 22px)"
      justify="center"
      zIndex={5}
      pointerEvents="none"
      opacity={top ? 1 : 0}
      visibility={top ? 'visible' : 'hidden'}
      transition="opacity 0.35s ease, visibility 0.35s"
      sx={{ '& > button': { pointerEvents: top ? 'auto' : 'none' } }}
    >
      <ScrollCue onClick={() => window.scrollBy({ top: window.innerHeight * 0.75, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })} />
    </Flex>
  );
};

const Gallery = () => {
  const back = useSmartBack({ to: '/gallery', label: 'Back' });
  const { category } = useParams();
  const [images, setImages] = useState<PublicPhoto[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Fetch photos for the current category. Runs on category change
  // (initial mount + navigation between categories). We set the
  // array to `null` while loading so the JSX below can distinguish
  // "no data yet" from "loaded but empty".
  useEffect(() => {
    if (!category) return;
    let cancelled = false;
    setImages(null);
    setLoadError(null);
    (async () => {
      try {
        const res = await fetch(`/api/gallery/list?category=${encodeURIComponent(category)}`);
        const data = await res.json();
        if (cancelled) return;
        if (res.ok && data.success) {
          // Randomize order so gallery browsing feels fresh each
          // visit, matches the previous CSV-based behavior.
          const shuffled = [...(data.photos as PublicPhoto[])].sort(() => Math.random() - 0.5);
          setImages(shuffled);
        } else {
          setLoadError(data.error || 'Could not load photos.');
          setImages([]);
        }
      } catch {
        if (!cancelled) {
          setLoadError('Could not reach the server.');
          setImages([]);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [category]);

  if (!category) {
    return (
      <Box minH="100vh" bg="white">
        <Helmet>
          <meta property="og:image" content={`https://vero.photography${GALLERY_HERO_WIDE}`} />
        </Helmet>
        <PhotoHero
          photos={[
            { src: GALLERY_HERO_PHONE, alt: '', display: { base: 'block', md: 'none' } },
            { src: GALLERY_HERO_WIDE, alt: '', display: { base: 'none', md: 'block' } },
          ]}
          minH={GALLERY_HERO_H}
          // Lower on a phone, so the words are on her dress and not on her face.
          title={<Box as="span" display="block" pt={{ base: '68px', md: 0 }}>A collection of my recent work</Box>}
        />

        {/* Categories */}
        <GalleryCategories />
        <PhoneCue />
      </Box>
    );
  }

  const categoryInfo = isGalleryCategory(category) ? categoryDetails[category] : null;

  if (!categoryInfo || categoryInfo.image === null || GALLERY_COMING_SOON.includes(category as Category)) {
    // An unknown category used to render a blank 200 page with no meta at
    // all, indexable nothing. NotFound brings the standard 404 UI and its
    // noindex with it. A coming-soon category gets the same: its tile on
    // /gallery says so, and there is nothing behind it yet.
    return <NotFound />;
  }
  const heroImage = categoryInfo.image;

  return (
    <Box minH="100vh" bg="white">
      <Helmet>
        <meta property="og:image" content={`https://vero.photography${heroImage}`} />
      </Helmet>
      <PhotoHero
        photos={[{ src: heroImage, alt: '' }]}
        title={categoryInfo.title}
        back={
          // Goes back where the visitor came from, not always to /gallery.
          <Flex
            as="button"
            type="button"
            onClick={back.onClick}
            aria-label={back.label}
            align="center"
            gap={2}
            py={2}
            color="white"
            sx={{ textShadow: '0 1px 8px rgba(12,9,5,0.7)' }}
            transition="color 0.3s"
            _hover={{ color: 'brand.accentSoft' }}
          >
            <ArrowBackIcon />
            <Text textStyle="ctaLabel" display={{ base: 'none', md: 'block' }}>
              {back.label}
            </Text>
          </Flex>
        }
      />
      <CategoryNav current={category as Category} />

      {/* Images Grid */}
      <Box pt={{ base: 4, md: 6 }} pb={{ base: 12, md: 20 }} px={{ base: 4, md: 8, lg: 12 }}>
        {images === null ? (
          // Initial fetch, before we know how many tiles there are.
          // Center a spinner + subtle label so the empty space reads
          // as intentional loading rather than a broken page. Once
          // the API responds, GalleryGrid takes over and shows the
          // cream-placeholder tiles while individual Drive-proxy
          // images stream in.
          <Flex justify="center" align="center" direction="column" gap={3} py={20}>
            <Spinner color="brand.accent" size="lg" thickness="2px" />
            <Text
              textStyle="metaCaption"
              color="gray.400"
            >
              Loading gallery…
            </Text>
          </Flex>
        ) : loadError && images.length === 0 ? (
          <Flex justify="center" py={16}>
            <Text color="red.500" fontSize="sm">{loadError}</Text>
          </Flex>
        ) : (
          <GalleryGrid images={images} category={category} />
        )}
      </Box>
    </Box>
  );
};

export default Gallery;
