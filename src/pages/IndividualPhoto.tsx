import React, { useEffect, useState } from 'react';
import { Box, Flex, Text } from '@chakra-ui/react';
import FaRegCopy from '../icons/fa/FaRegCopy';
import FaShareAlt from '../icons/fa/FaShareAlt';
import { useCopyNotification } from '../components/CopyNotification';
import LoadingImage from '../components/ui/LoadingImage';
import Reveal from '../components/ui/Reveal';
import CTAButton from '../components/ui/CTAButton';
import PhotoInspector from '../components/PhotoInspector';
import RelatedPrints from '../components/RelatedPrints';
import { SITE_HEADER_H } from '../components/siteHeader';
import { useParams, Link } from 'react-router-dom';
import { useSmartBack } from '../components/ui/useSmartBack';
import { Helmet } from 'react-helmet-async';
import { AnimatePresence } from 'framer-motion';
import { gridSrcSet } from '../utils/gridSrcSet';
import { GALLERIES, issueNo } from '../data/gallery-issues';
import type { GalleryCategory } from '../data/gallery-categories';

// Photo shape mirrors what /api/gallery/post returns. Kept local so
// this component doesn't need photos.ts at all (which used to
// import the whole CSV synchronously at module load).
interface Photo {
  id: string;
  slug: string;
  category: GalleryCategory;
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

/** The print on a computer: as tall as the window under the header allows, never wider than its column. */
const PRINT_W = (aspect: number) =>
  `min(calc(100vw - 96px - var(--tw) - var(--gap)), calc(max(380px, 100svh - ${SITE_HEADER_H + 104}px) * ${aspect}), calc(1264px - var(--tw) - var(--gap)))`;

/** Four corners, the usual sign for "make this bigger". */
const ExpandGlyph = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
    <path d="M1 5V1h4M9 1h4v4M13 9v4H9M5 13H1V9" />
  </svg>
);

const IndividualPhoto: React.FC = () => {
  const { category, photoId } = useParams<{ category: string; photoId: string }>();
  // Called up here, before any early return, because hooks cannot be
  // conditional, the label is derived from the route param rather than the
  // fetched photo for the same reason.
  const back = useSmartBack({
    to: `/gallery/${category}`,
    label: `Back to ${category ? category.charAt(0).toUpperCase() + category.slice(1) : 'Gallery'}`,
  });
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [loading, setLoading] = useState(true);
  // True only when the API said 404, the slug genuinely doesn't exist.
  // A transient failure (5xx, network) also leaves photo null, but must NOT
  // send noindex: Googlebot rendering a live page during an API hiccup would
  // otherwise see a noindex on a perfectly good URL.
  const [gone, setGone] = useState(false);
  const [relatedPhotos, setRelatedPhotos] = useState<Photo[]>([]);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const { show: showCopied, Notification: CopyNotification } = useCopyNotification();

  // Fetch the main photo and its related photos in parallel from the
  // gallery API. The related endpoint runs the same keyword-overlap
  // scoring the old client-side findRelatedPhotos did, just on the
  // server, so we don't ship the entire photo set to the browser.
  useEffect(() => {
    if (!category || !photoId) return;
    let cancelled = false;
    setLoading(true);
    setPhoto(null);
    setGone(false);
    setRelatedPhotos([]);
    (async () => {
      try {
        const [postRes, relatedRes] = await Promise.all([
          fetch(
            `/api/gallery/post?category=${encodeURIComponent(category)}&slug=${encodeURIComponent(photoId)}`,
          ),
          fetch(`/api/gallery/related?slug=${encodeURIComponent(photoId)}&limit=6`),
        ]);
        if (cancelled) return;
        const postData = await postRes.json();
        if (postRes.ok && postData.success) {
          setPhoto(postData.photo);
        } else {
          setPhoto(null);
          if (postRes.status === 404) setGone(true);
        }
        if (relatedRes.ok) {
          const relatedData = await relatedRes.json();
          if (relatedData.success) setRelatedPhotos(relatedData.photos);
        }
      } catch {
        // Silent fail, the render below shows a "photo not found"
        // state when `photo` is null after loading.
        if (!cancelled) setPhoto(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [category, photoId]);

  const handleCopyLink = () => {
    if (photo) {
      navigator.clipboard.writeText(window.location.href).then(() => showCopied());
    }
  };

  const handleShare = async () => {
    if (navigator.share && photo) {
      try {
        // `text` is deliberately omitted. WhatsApp (and most chat apps) only
        // render a link preview when the URL is the prominent part of the
        // message; with a description in front of it the link is treated as
        // plain text and the og:image never appears. Pasting the same URL by
        // hand previewed correctly, which is what gave this away. The photo IS
        // the point of sharing here, so the preview matters more than the
        // caption. `title` stays: apps use it to label the share, not to pad
        // the message body.
        await navigator.share({
          title: photo.title,
          url: window.location.href,
        });
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') return;
        await navigator.clipboard.writeText(window.location.href);
        showCopied();
      }
    } else {
      await navigator.clipboard.writeText(window.location.href);
      showCopied();
    }
  };

  if (loading) {
    return (
      <Flex minH="100vh" bg="white" align="center" justify="center">
        <Text textStyle="metaCaption">Loading...</Text>
      </Flex>
    );
  }

  if (!photo) {
    return (
      <Box minH="100vh" bg="white">
        {/* A dead slug is served the SPA shell with a 200 (the static 404 can't
            exist behind the catch-all rewrite), so noindex here is the only
            signal telling Google this URL is gone, NotFound and JournalPost
            already send it; this branch was the one hole. Gated on the API's
            404 so a transient 5xx/network failure never noindexes a live page. */}
        {gone && (
          <Helmet>
            <title>Photo Not Found | Vero Photography</title>
            <meta name="robots" content="noindex, nofollow" />
          </Helmet>
        )}
        <Flex minH="100vh" align="center" justify="center" direction="column" gap={6}>
          <Text as="h1" textStyle="sectionTitle" m={0}>Photo not found</Text>
          <CTAButton to={`/gallery/${category}`} size="sm">
            Back to Gallery
          </CTAButton>
        </Flex>
      </Box>
    );
  }

  const categoryLabel = category ? category.charAt(0).toUpperCase() + category.slice(1) : '';
  const titleNoSuffix = photo.title.replace(' | Vero Photography', '');
  // Build the canonical URL from route params instead of window.location.href
  // so it's stable across SSR/prerender and never includes query strings.
  const photoUrl = `https://vero.photography/photo/${category}/${photoId}`;
  const photoImage = `https://vero.photography${photo.url}`;

  // The three grid rungs PLUS the untouched original, carrying its real width.
  //
  // The original has to stay in the candidate list. At 1440x900 DPR 2 this
  // photograph is painted 1080 CSS px wide and wants 2160 device px, and the
  // largest rung is 1600, so a desktop and a high-DPR phone still need the full
  // file. The point of the srcset is only that a 412px phone at DPR 1.75 stops
  // pulling a 3000x2000 original into a 412x275 box: it lands on the 800 rung,
  // which measured 261.9 KiB -> 22.7 KiB on the page this was built against.
  //
  // No srcset at all if the width is unknown, rather than a set topping out at
  // 1600: a candidate list whose largest rung is smaller than the desktop needs
  // is exactly how you soften a photograph, and the original alone is correct.
  const gridRungs = gridSrcSet(photo.url, photo.width);
  // gridSrcSet already carries the original as the top candidate, because it
  // was handed photo.width. Appending it here as well listed it twice.
  const mainSrcSet = photo.width ? gridRungs : undefined;

  // BreadcrumbList schema, makes the page eligible for breadcrumb rich results
  // and tells Google how the photo fits in the site hierarchy. Helps with
  // indexing thin photo pages by establishing internal-link context.
  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://vero.photography' },
      { '@type': 'ListItem', position: 2, name: 'Gallery', item: 'https://vero.photography/gallery' },
      { '@type': 'ListItem', position: 3, name: categoryLabel, item: `https://vero.photography/gallery/${category}` },
      { '@type': 'ListItem', position: 4, name: titleNoSuffix, item: photoUrl },
    ],
  };

  // The photograph's proportions, for the print's shape before it loads.
  const aspect = photo.width && photo.height ? +(photo.width / photo.height).toFixed(4) : 1.5;
  // "No. 01, Weddings": each gallery is an issue, as on /gallery.
  const issueOf = GALLERIES.find((x) => x.key === photo.category || x.key === category);
  const issue = issueOf ? `No. ${issueNo(issueOf.key)} \u00b7 ${issueOf.title}` : categoryLabel;

  return (
    <>
      <Helmet>
        <title>{photo.title}</title>
        <meta name="description" content={photo.description} />
        <meta property="og:title" content={photo.title} />
        <meta property="og:description" content={photo.description} />
        <meta property="og:image" content={photoImage} />
        <meta property="og:url" content={photoUrl} />
        <meta property="og:type" content="article" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={photo.title} />
        <meta name="twitter:description" content={photo.description} />
        <meta name="twitter:image" content={photoImage} />
        <link rel="canonical" href={photoUrl} />
        <script type="application/ld+json">{JSON.stringify(breadcrumbSchema)}</script>
      </Helmet>

      {/* The spread: the photograph as a print, the page set beside it. On a
          phone and a tablet the print comes first and the words under it. */}
      <Box
        as="article"
        bg="#f4f0e9"
        pt={{ base: `${SITE_HEADER_H}px`, md: `${SITE_HEADER_H + 32}px`, lg: `${SITE_HEADER_H + 40}px` }}
        // Room under the print for its shadow, so it never crosses into the
        // white of "More like this".
        pb={{ base: 12, md: 16, lg: 20 }}
        sx={{
          '--tw': '360px',
          '--gap': '56px',
          '@media (min-width: 80em)': { '--tw': '400px', '--gap': '88px' },
        }}
      >
        <Flex
          direction={{ base: 'column', lg: 'row' }}
          align={{ base: 'stretch', lg: 'center' }}
          justify="center"
          gap={{ base: 0, lg: 'var(--gap)' }}
          maxW="1360px"
          mx="auto"
          px={{ base: 0, md: 8, lg: 12 }}
        >
          {/* The print. Sized from the photograph's own proportions so it has
              its final shape BEFORE the file arrives, which is what lets the
              cream placeholder and the gold spinner show while the Drive proxy
              warms its cache. 3:2 if the size is not known. */}
          <Box
            position="relative"
            flex="none"
            mx={{ base: 'auto', lg: 0 }}
            w={{
              // A phone: the whole first screen under the header, at most.
              base: `min(100%, calc((100svh - ${SITE_HEADER_H}px) * ${aspect}))`,
              md: `min(100%, calc(74svh * ${aspect}))`,
              lg: PRINT_W(aspect),
            }}
            sx={{ aspectRatio: `${aspect}` }}
            boxShadow={{ base: 'none', md: '0 2px 4px rgba(30,24,16,.1), 0 40px 70px -34px rgba(30,24,16,.6)' }}
          >
            <LoadingImage
              src={photo.url}
              srcSet={mainSrcSet}
              // The print is at most 62vw wide on a computer (less for a tall
              // photograph, which is held to the window's height) and the full
              // width on a phone. Overstating costs bytes, understating costs
              // sharpness: at 1440 DPR 2 this asks for 1786 device px, past the
              // 1600 rung, so a desktop still gets the original, as before.
              sizes="(min-width: 62em) 62vw, 100vw"
              alt={photo.alt}
              title={photo.title}
              w="100%"
              h="100%"
              imgObjectFit="contain"
              spinnerSize="lg"
              loading="eager"
              // The LCP element on this page, and it was competing with six
              // lazy related thumbnails for the same connection.
              fetchPriority="high"
              imgStyle={{ cursor: 'zoom-in' }}
              onClick={() => setIsFullscreen(true)}
            />
            <Flex
              as="button"
              type="button"
              aria-label="View full screen"
              onClick={() => setIsFullscreen(true)}
              position="absolute"
              right={{ base: 3, md: 4 }}
              bottom={{ base: 3, md: 4 }}
              align="center"
              justify="center"
              w="38px"
              h="38px"
              borderRadius="full"
              bg="rgba(20,17,14,.62)"
              color="rgba(255,255,255,.92)"
              border="1px solid rgba(255,255,255,.22)"
              transition="background .2s, border-color .2s"
              _hover={{ bg: 'rgba(20,17,14,.82)', borderColor: 'brand.accent' }}
              _focusVisible={{ outline: '2px solid', outlineColor: 'brand.accent', outlineOffset: '2px' }}
            >
              <ExpandGlyph />
            </Flex>
          </Box>

          {/* The page beside it. */}
          <Box
            flex={{ base: '1', lg: 'none' }}
            w={{ base: 'auto', lg: 'var(--tw)' }}
            maxW={{ base: '600px', lg: 'none' }}
            mx={{ base: 0, md: 'auto', lg: 0 }}
            px={{ base: 5, md: 0 }}
            pt={{ base: 7, md: 10, lg: 0 }}
          >
            {/* `immediate`: play on arrival, not on scroll. The gate comes
                with it because this block carries links, and a mount fade is
                invisible and tappable while it runs. */}
            <Reveal immediate from={{ opacity: 0, y: 16 }} duration={0.7}>
              {/* Breadcrumb, small, semantic. Real <a href> tags so they're
                  crawlable and provide internal links INTO the photo pages
                  from the perspective of Googlebot crawling the gallery,
                  category, photo. */}
              <Box as="nav" aria-label="Breadcrumb">
                <Flex
                  as="ol"
                  listStyleType="none"
                  m={0}
                  columnGap={2}
                  rowGap={1}
                  flexWrap="wrap"
                  fontSize="12px"
                  letterSpacing="0.04em"
                  color="gray.600"
                  sx={{ a: { color: 'inherit', transition: 'color .2s' }, 'a:hover': { color: 'brand.accentText', textDecoration: 'none' } }}
                >
                  <Box as="li"><Link to="/">Home</Link></Box>
                  <Box as="li" aria-hidden="true" color="#c8bba5">/</Box>
                  <Box as="li"><Link to="/gallery">Gallery</Link></Box>
                  <Box as="li" aria-hidden="true" color="#c8bba5">/</Box>
                  <Box as="li"><Link to={`/gallery/${category}`}>{categoryLabel}</Link></Box>
                  <Box as="li" aria-hidden="true" color="#c8bba5">/</Box>
                  <Box as="li" aria-current="page" color="brand.mutedText" maxW="16em" overflow="hidden" textOverflow="ellipsis" whiteSpace="nowrap">
                    {titleNoSuffix}
                  </Box>
                </Flex>
              </Box>

              <Text
                mt={{ base: 6, lg: 10 }}
                fontSize="11px"
                letterSpacing="0.28em"
                textTransform="uppercase"
                color="brand.accentText"
              >
                {issue}
              </Text>
              <Text
                as="h1"
                fontFamily="heading"
                fontWeight="300"
                fontSize={{ base: '2.5rem', md: '3rem', xl: '3.6rem' }}
                lineHeight="1.04"
                color="gray.800"
                mt={3}
                mb={0}
                sx={{ textWrap: 'balance' }}
              >
                {titleNoSuffix}
              </Text>
              <Text
                fontFamily="heading"
                fontStyle="italic"
                fontSize={{ base: '1.2rem', md: '1.3rem', xl: '1.4rem' }}
                lineHeight="1.45"
                color="gray.700"
                mt={5}
              >
                {photo.description}
              </Text>

              {/* Keywords: display-only, never links (there is no
                  per-keyword page yet). Read as a caption, not as buttons. */}
              {photo.keywords.length > 0 && (
                <Box mt={7}>
                  <Flex align="center" gap={3} fontSize="10px" letterSpacing="0.26em" textTransform="uppercase" color="gray.600">
                    <Box w="28px" h="1px" bg="brand.accent" />
                    Filed under
                  </Flex>
                  <Text mt={2} fontSize="14px" lineHeight="1.7" color="brand.mutedText">
                    {/* Each word keeps its dot, so a line never ends on one. */}
                    {photo.keywords.map((k, i) => (
                      <React.Fragment key={k}>
                        {i > 0 && ' '}
                        <Box as="span" whiteSpace="nowrap">
                          {i > 0 && <Box as="span" color="#c8bba5" mr="0.3em">&middot;</Box>}
                          {k.replace(/-/g, ' ')}
                        </Box>
                      </React.Fragment>
                    ))}
                  </Text>
                </Box>
              )}

              <Box mt={{ base: 8, lg: 10 }}>
                <CTAButton to="/contact" variant="solid" fullWidth={{ base: true, md: false }}>
                  Book a session like this
                </CTAButton>
              </Box>

              <Flex mt={4} gap={2} align="center" wrap="wrap" ml={{ base: -2, md: -3 }}>
                <CTAButton onClick={handleCopyLink} icon={FaRegCopy} variant="ghost" size="sm">
                  Copy link
                </CTAButton>
                <CTAButton onClick={handleShare} icon={FaShareAlt} variant="ghost" size="sm">
                  Share
                </CTAButton>
              </Flex>

              {/* Was always /gallery/<category>, even when the visitor arrived
                  from a related-photo link or another page. */}
              <Flex
                as="button"
                type="button"
                onClick={back.onClick}
                align="center"
                gap={2}
                mt={{ base: 6, lg: 8 }}
                pt={{ base: 6, lg: 8 }}
                w="100%"
                borderTop="1px solid #e4dccd"
                fontSize="11px"
                letterSpacing="0.24em"
                textTransform="uppercase"
                color="gray.600"
                transition="color .2s"
                _hover={{ color: 'brand.accentText' }}
              >
                &larr; {back.label}
              </Flex>
            </Reveal>
          </Box>
        </Flex>
      </Box>

      {relatedPhotos.length > 0 && <RelatedPrints photos={relatedPhotos} current={photo.category} />}

      <AnimatePresence>
        {isFullscreen && (
          <PhotoInspector
            src={photo.url}
            alt={photo.alt}
            width={photo.width}
            height={photo.height}
            caption={`${issue} \u00b7 ${titleNoSuffix}`}
            onClose={() => setIsFullscreen(false)}
          />
        )}
      </AnimatePresence>
      <CopyNotification />
    </>
  );
};

export default IndividualPhoto;
