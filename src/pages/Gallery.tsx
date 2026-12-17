import { Box, Text, Flex, Spinner } from '@chakra-ui/react';
import { Link, useParams } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { ArrowBackIcon } from '@chakra-ui/icons';
import { Helmet } from 'react-helmet-async';
import PhotoHero from '../components/ui/PhotoHero';
import GalleryCategories from '../components/GalleryCategories';
import GalleryGrid from '../components/GalleryGrid';
import NotFound from './NotFound';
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

const GALLERY_HERO_IMAGE = '/assets/photos/portraits/sunset-sunflower-field-joy.webp';

/**
 * Each category's page: its hero, and the copy behind it. A coming-soon
 * category (src/data/gallery-categories.ts) has no hero yet, and no page.
 */
export const categoryDetails: Record<Category, {
  title: string;
  description: string;
  image: string | null;
  backgroundPosition: string;
}> = {
  portraits: {
    title: 'Portraits',
    description: 'Capturing the essence of individuals through stunning portrait photography.',
    image: '/assets/photos/portraits/shadow-play-portrait.webp',
    backgroundPosition: 'center 50%',
  },
  weddings: {
    title: 'Weddings',
    description: 'Documenting your special day with beautiful and timeless wedding photography.',
    image: '/assets/photos/weddings/newlyweds-running-sea.webp',
    backgroundPosition: 'center 25%',
  },
  family: {
    title: 'Family',
    description: 'Preserving precious family moments with heartfelt photography sessions.',
    image: '/assets/photos/family/elegant-family-studio-portrait-black.webp',
    backgroundPosition: 'center 40%',
  },
  maternity: {
    title: 'Maternity',
    description: 'Celebrating the beauty of pregnancy with elegant maternity photography.',
    image: '/assets/photos/maternity/couples-beach-baby-bump-moment.webp',
    backgroundPosition: 'center 35%',
  },
  proposals: {
    title: 'Proposals',
    description: 'The question, the answer, and the first photographs as an engaged couple.',
    image: '/assets/photos/proposals/lantern-festival-kiss.webp',
    // The couple and their lantern, not just the sky above them.
    backgroundPosition: 'center 62%',
  },
  aerial: {
    title: 'Aerial',
    description: 'Sessions and celebrations photographed from above.',
    image: null,
    backgroundPosition: 'center 50%',
  },
};

/** The other galleries, one tap away. The open one carries the gold rule. */
const CategoryNav = ({ current }: { current: Category }) => (
  <Flex as="nav" aria-label="Galleries" wrap="wrap" justify="center" columnGap={{ base: 5, md: 9 }} rowGap={1} pt={{ base: 1, md: 2 }}>
    {NAV_ORDER.filter((c) => !GALLERY_COMING_SOON.includes(c) && categoryDetails[c].image).map((c) => {
      const open = c === current;
      return (
        <Text
          key={c}
          as={Link}
          to={`/gallery/${c}`}
          aria-current={open ? 'page' : undefined}
          textStyle="ctaLabel"
          color={open ? 'white' : 'whiteAlpha.800'}
          borderBottom="1px solid"
          borderColor={open ? 'brand.accent' : 'transparent'}
          py={2.5}
          transition="color 0.3s, border-color 0.3s"
          _hover={{ color: 'white' }}
        >
          {categoryDetails[c].title}
        </Text>
      );
    })}
  </Flex>
);

/** The same order as the tiles on /gallery. */
const NAV_ORDER: Category[] = ['weddings', 'portraits', 'maternity', 'family', 'proposals', 'aerial'];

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
          <meta property="og:image" content={`https://vero.photography${GALLERY_HERO_IMAGE}`} />
        </Helmet>
        <PhotoHero
          photos={[{ src: GALLERY_HERO_IMAGE, alt: '', position: 'center 18%' }]}
          eyebrow="Portfolio"
          title="A collection of my recent work"
        />

        {/* Categories */}
        <GalleryCategories />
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
        photos={[{ src: heroImage, alt: '', position: categoryInfo.backgroundPosition }]}
        eyebrow="Gallery"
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
      >
        <CategoryNav current={category as Category} />
      </PhotoHero>

      {/* Images Grid */}
      <Box pt={{ base: 8, md: 12 }} pb={{ base: 12, md: 20 }} px={{ base: 4, md: 8, lg: 12 }}>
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
