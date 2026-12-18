import { Box, Text, Flex, Spinner } from '@chakra-ui/react';
import { useParams } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { Helmet } from 'react-helmet-async';
import GalleryIssueHeader from '../components/GalleryIssueHeader';
import GalleryCovers from '../components/GalleryCovers';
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

/** What a shared link to /gallery shows. The page itself opens on the gallery tiles. */
const GALLERY_SHARE = '/assets/photos/site/gallery-hero.webp';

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
      <Box minH="100vh" bg="#f4f0e9">
        <Helmet>
          <meta property="og:image" content={`https://vero.photography${GALLERY_SHARE}`} />
        </Helmet>
        <GalleryCovers />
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
    <Box minH="100vh" bg="#f4f0e9">
      <Helmet>
        <meta property="og:image" content={`https://vero.photography${heroImage}`} />
      </Helmet>
      <GalleryIssueHeader category={category as Category} count={images ? images.length : null} back={{ label: 'All galleries', onClick: back.onClick }} />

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
