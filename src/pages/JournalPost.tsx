import {
  Box, HStack,
  VStack, Text, Icon, Flex, Spinner, Image, SimpleGrid, Grid, useToast,
} from '@chakra-ui/react';
import { Helmet } from 'react-helmet-async';
import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { Link as RouterLink, useLocation } from 'react-router-dom';
import FaArrowLeft from '../icons/fa/FaArrowLeft';
import FaArrowRight from '../icons/fa/FaArrowRight';
import FaBookOpen from '../icons/fa/FaBookOpen';
import FaChevronLeft from '../icons/fa/FaChevronLeft';
import FaChevronRight from '../icons/fa/FaChevronRight';
import FaShareAlt from '../icons/fa/FaShareAlt';
import FaTimes from '../icons/fa/FaTimes';
import ReactMarkdown from 'react-markdown';
import JustifiedPhotos from '../components/ui/JustifiedPhotos';
import Reveal from '../components/ui/Reveal';
import { FOOT_TEXT_SHADOW } from '../components/ui/photoShade';
import { SITE_HEADER_H } from '../components/siteHeader';
import { driveThumbSrcSet, thumbAt } from '../utils/driveImage';
import { useAspects } from '../utils/justify';
import CTAButton from '../components/ui/CTAButton';
import { useSmartBack } from '../components/ui/useSmartBack';
// The VP reading-progress coin. It lives in components/ now because the
// client portal is every bit as long a read and shows the same one; the
// defaults there are exactly this page's old behaviour.
import ReadingProgress from '../components/ReadingProgress';
import { partWord } from '../utils/seriesWords';

/**
 * Individual journal post page, rendered when the URL is
 * /journal/:slug. Fetches the post + its resolved photo list from
 * /api/journal/post, renders the markdown body, hero image, photo
 * gallery, tags, share button, and chronological prev/next post
 * navigation.
 *
 * The first photo in the Drive folder is the cover (rendered as the
 * hero above the body); the gallery below is everything AFTER the
 * cover, so the same image doesn't render twice.
 *
 * Cover is used for og:image so link previews on Instagram / Facebook /
 * iMessage render correctly.
 *
 * LAYOUT: the post opens on a full-width row of its photographs with the title
 * on them, then runs as chapters, one per heading: the words on one side and
 * that chapter's photographs on the other, swapping sides as it goes, whichever
 * is shorter staying in view beside the longer. It ends on a wall of the rest.
 * A session can have 8 photographs or 31, so nothing here assumes a number:
 * utils/justify lays out whatever there is, at its own shape.
 */

interface Photo {
  url: string;
  fullUrl: string;
  alt: string;
  caption?: string;
  width?: number | null;
  height?: number | null;
}

interface PostFull {
  slug: string;
  title: string;
  excerpt: string;
  body_markdown: string;
  cover_image_url: string | null;
  cover_image_alt: string | null;
  cover_photo: Photo | null;
  photos: Photo[];               // gallery (does NOT include cover)
  session_type: string | null;
  series_slug?: string | null;
  series_part?: number | null;
  series_label?: string | null;
  series?: Array<{ slug: string; title: string; excerpt: string; part: number | null; cover: string | null }>;
  tags: string[];
  published_at: string;
  updated_at: string;
}

interface SiblingSummary {
  slug: string;
  title: string;
  published_at: string;
  cover_image_url?: string | null;
  cover_image_alt?: string | null;
}

interface Chapter {
  md: string;
  /** This chapter's photographs, as a range of the post's. */
  start: number;
  count: number;
}

/**
 * Splits a post into chapters at its headings, and shares the photographs out
 * between them, keeping some back for the closing wall.
 *
 * Where a post has more headings than it can give two photographs each, the
 * neighbouring ones are joined, so no chapter is left as words beside nothing.
 * A post with no headings is split every few paragraphs instead.
 */
function planChapters(md: string, photoCount: number): { chapters: Chapter[]; wallStart: number } {
  const blocks = md.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  const hasHeadings = blocks.some((b) => /^#{1,6}\s/.test(b));
  const sections: string[][] = [];
  blocks.forEach((block, i) => {
    const opens = hasHeadings ? /^#{1,6}\s/.test(block) : i % 3 === 0;
    // A heading straight after a heading belongs with it.
    const last = sections[sections.length - 1];
    const onlyHeadings = last?.every((b) => /^#{1,6}\s/.test(b));
    if (!last || (opens && !onlyHeadings)) sections.push([block]);
    else last.push(block);
  });

  const reserve = photoCount >= 12 ? Math.min(9, Math.round(photoCount * 0.28)) : photoCount >= 7 ? 3 : 0;
  const toShare = photoCount - reserve;
  const groups = Math.min(sections.length, Math.max(1, Math.floor(toShare / 2)));

  // Join neighbours evenly by length, so a long chapter is not joined to another.
  const words = sections.map((x) => x.join(' ').split(/\s+/).length);
  const total = words.reduce((n, w) => n + w, 0);
  const joined: string[][] = [];
  let done = 0;
  sections.forEach((section, i) => {
    const left = sections.length - i;
    const open = joined.length;
    const due = open === 0 || (done / total) * groups >= open || left <= groups - open;
    if (due && open < groups) joined.push([...section]);
    else joined[open - 1].push(...section);
    done += words[i];
  });

  const each = Math.floor(toShare / Math.max(1, joined.length));
  let extra = toShare - each * joined.length;
  let start = 0;
  const chapters = joined.map((section) => {
    const count = each + (extra-- > 0 ? 1 : 0);
    const chapter = { md: section.join('\n\n'), start, count };
    start += count;
    return chapter;
  });
  return { chapters, wallStart: start };
}

const JournalPost = ({ slug }: { slug: string }) => {
  const [post, setPost] = useState<PostFull | null>(null);
  const [status, setStatus] = useState<'loading' | 'loaded' | 'notfound' | 'error'>('loading');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [siblings, setSiblings] = useState<{ prev: SiblingSummary | null; next: SiblingSummary | null }>({
    prev: null,
    next: null,
  });
  // Contextual back target: the weddings page passes { back } in router
  // state so the top link returns visitors where they came from.
  const location = useLocation();
  const back =
    (location.state as { back?: { to: string; label: string } } | null)?.back ?? DEFAULT_BACK;
  // One lightbox for the whole page, bands and the closing grid both open
  // it with a global photo index, so arrow keys walk EVERY photo in order
  // no matter where the visitor clicked in.
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const articleRef = useRef<HTMLDivElement>(null);
  const toast = useToast();

  const { chapters, wallStart } = useMemo(
    () => planChapters(post?.body_markdown ?? '', post?.photos.length ?? 0),
    [post?.body_markdown, post?.photos.length],
  );

  /**
   * Take the reader to the list of parts at the foot of the page.
   *
   * Not an href="#series-parts": this is a single-page app and a hash
   * navigation pushes an entry onto history, so Back would return the reader
   * to the top of the same article instead of where they came from.
   */
  const scrollToSeries = useCallback(() => {
    const el = document.getElementById(SERIES_ANCHOR_ID);
    if (!el) return;
    const reduce =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }, []);

  const photoCount = post?.photos.length ?? 0;
  const navLightbox = useCallback(
    (dir: -1 | 1) => {
      setLightboxIdx((i) => {
        if (i === null) return i;
        const n = i + dir;
        if (n < 0) return photoCount - 1;
        if (n >= photoCount) return 0;
        return n;
      });
    },
    [photoCount],
  );

  // Fetch this post
  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    (async () => {
      try {
        const res = await fetch(`/api/journal/post?slug=${encodeURIComponent(slug)}`);
        const data = await res.json();
        if (cancelled) return;
        if (res.status === 404) {
          setStatus('notfound');
          return;
        }
        if (res.ok && data.success) {
          setPost(data.post);
          setStatus('loaded');
        } else {
          setErrorMessage(data.error || 'Could not load the post.');
          setStatus('error');
        }
      } catch {
        if (cancelled) return;
        setErrorMessage('Could not reach the server.');
        setStatus('error');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [slug]);

  // Fetch the sibling list for prev/next navigation. Done separately
  // (and can fail silently) so a list-fetch hiccup doesn't break the
  // main post render.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/journal/list');
        const data = await res.json();
        if (cancelled || !res.ok || !data.success) return;
        const list = data.posts as SiblingSummary[];
        const idx = list.findIndex((p) => p.slug === slug);
        if (idx === -1) return;
        // List is sorted newest-first: `next` chronologically = older
        // post = idx + 1; `prev` = newer post = idx - 1. We reverse
        // the mental model here so the UI reads "← previous / next →"
        // in reading order rather than in date order.
        setSiblings({
          prev: list[idx - 1] ?? null, // newer post
          next: list[idx + 1] ?? null, // older post
        });
      } catch {
        // ignore, nav is a bonus, not required
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [slug]);

  const handleShare = async () => {
    if (!post) return;
    const url = `${window.location.origin}/journal/${post.slug}`;
    // Prefer the native share sheet on mobile, much nicer than a
    // copy toast when the user is on their phone.
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: post.title,
          text: post.excerpt || post.title,
          url,
        });
        return;
      } catch {
        // User cancelled, fall through to clipboard as a fallback
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      toast({
        title: 'Link copied to clipboard',
        status: 'success',
        duration: 2500,
        isClosable: true,
      });
    } catch {
      toast({
        title: `Could not copy. The URL is ${url}`,
        status: 'warning',
        duration: 5000,
        isClosable: true,
      });
    }
  };

  if (status === 'loading') {
    return (
      <>
        <Helmet>
          <title>Loading… | Vero Photography Journal</title>
        </Helmet>
        <Flex minH="80vh" align="center" justify="center">
          <Spinner color="brand.accent" />
        </Flex>
      </>
    );
  }

  if (status === 'notfound') {
    return (
      <>
        <Helmet>
          <title>Post not found | Vero Photography Journal</title>
          <meta name="robots" content="noindex" />
        </Helmet>
        <Flex minH="80vh" align="center" justify="center" direction="column" gap={5} px={4}>
          <Icon as={FaBookOpen} boxSize={8} color="brand.accent" />
          <Text textStyle="bodyLead">
            That post doesn't exist (yet).
          </Text>
          <BackToJournalLink back={back} />
        </Flex>
      </>
    );
  }

  if (status === 'error' || !post) {
    return (
      <>
        <Helmet>
          <title>Journal | Vero Photography</title>
        </Helmet>
        <Flex minH="80vh" align="center" justify="center" px={4}>
          <Text color="red.500" fontSize="sm">{errorMessage ?? 'Something went wrong.'}</Text>
        </Flex>
      </>
    );
  }

  const dateLabel = formatDate(post.published_at);
  const canonicalUrl = `https://vero.photography/journal/${post.slug}`;
  const coverPhoto = post.cover_photo ?? (post.cover_image_url
    ? {
        url: post.cover_image_url,
        // Stored cover URLs are the w800 thumb. The cover renders at full
        // column width, so derive the w2000 variant the same way the API
        // builds fullUrl for gallery photos.
        fullUrl: post.cover_image_url.replace(/([?&]sz=)w\d+/, '$1w2000'),
        alt: post.cover_image_alt ?? post.title,
      }
    : null);
  const ogImage = coverPhoto?.url ?? '';

  return (
    <>
      <Helmet>
        <title>{post.title} | Vero Photography Journal</title>
        <meta name="description" content={post.excerpt || `${post.title}, a recent recap from behind the lens.`} />
        <link rel="canonical" href={canonicalUrl} />
        <meta property="og:type" content="article" />
        <meta property="og:title" content={post.title} />
        <meta property="og:description" content={post.excerpt} />
        <meta property="og:url" content={canonicalUrl} />
        {ogImage && <meta property="og:image" content={ogImage} />}
        <meta property="article:published_time" content={post.published_at} />
        {post.updated_at && post.updated_at !== post.published_at && (
          <meta property="article:modified_time" content={post.updated_at} />
        )}
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={post.title} />
        <meta name="twitter:description" content={post.excerpt} />
        {ogImage && <meta name="twitter:image" content={ogImage} />}
      </Helmet>

      <ReadingProgress articleRef={articleRef} />

      <Box ref={articleRef} bg="white" minH="100vh" pb={{ base: '3.5rem', md: '6rem' }} overflowX="clip">
        <Opening
          cover={coverPhoto}
          others={post.photos}
          back={back}
          title={post.title}
          meta={
            <HStack spacing={3} justify="center" flexWrap="wrap">
              <Text textStyle="eyebrow" color="white">{dateLabel}</Text>
              {post.session_type && (
                <>
                  <Box w="4px" h="4px" borderRadius="full" bg="brand.accent" />
                  <Text textStyle="eyebrow" color="white">{post.session_type === 'article' ? 'Advice' : post.session_type}</Text>
                </>
              )}
              {/* The chapter marker. It names a story that has other parts, and
                  the list of them is at the foot of the page, so it is a
                  button, with a dotted rule so it reads as one before anyone
                  hovers it. */}
              {post.series_part != null && (post.series?.length ?? 0) > 1 && (
                <>
                  <Box w="4px" h="4px" borderRadius="full" bg="brand.accent" />
                  <Text
                    as="button"
                    type="button"
                    onClick={scrollToSeries}
                    textStyle="eyebrow"
                    color="white"
                    cursor="pointer"
                    borderBottom="1px dotted"
                    borderColor="whiteAlpha.800"
                    pb="4px"
                    _hover={{ borderBottomStyle: 'solid' }}
                    _focusVisible={{ outline: '2px solid white', outlineOffset: '3px' }}
                    aria-label={`Part ${partWord(post.series_part)} of ${partWord(post.series!.length)}. See every part of this story.`}
                  >
                    {`Part ${partWord(post.series_part)} of ${partWord(post.series!.length)}`}
                  </Text>
                </>
              )}
            </HStack>
          }
        />

        {post.excerpt && (
          <Box px={{ base: 7, md: 12 }} pt={{ base: 12, md: 20 }} pb={{ base: 4, md: 8 }}>
            <Text
              fontFamily="heading"
              fontWeight="300"
              fontSize="statement"
              lineHeight="1.5"
              color="gray.800"
              textAlign="center"
              maxW="34ch"
              mx="auto"
              sx={{ textWrap: 'balance' }}
            >
              {post.excerpt}
            </Text>
          </Box>
        )}

        {chapters.map((chapter, i) => (
          <ChapterSpread
            key={i}
            index={i}
            md={chapter.md}
            photos={post.photos.slice(chapter.start, chapter.start + chapter.count)}
            onOpen={(n) => setLightboxIdx(chapter.start + n)}
          />
        ))}

        {/* The closing wall: every photograph the chapters did not use. */}
        {post.photos.length > wallStart && (
          <Box mt={{ base: 10, md: 20 }}>
            <JustifiedPhotos
              photos={post.photos.slice(wallStart)}
              target={{ base: 1.35, lg: 3 }}
              onOpen={(n) => setLightboxIdx(wallStart + n)}
            />
          </Box>
        )}

        <Box maxW="content" mx="auto" px={{ base: 4, md: 6 }}>
          {/* Footer block, back to the reading measure */}
          <Box maxW="contentNarrow" mx="auto">
            {/* Tags footer */}
            {post.tags.length > 0 && (
              <HStack spacing={2} wrap="wrap" justify="center" mt={{ base: 8, md: 12 }} pt={6} borderTop="1px solid" borderColor="gray.100">
                {post.tags.map((tag) => (
                  <Text
                    key={tag}
                    textStyle="metaCaption"
                    bg="brand.surface"
                    border="1px solid"
                    borderColor="brand.accentBorder"
                    px={2}
                    py={1}
                    borderRadius="sm"
                  >
                    {tag}
                  </Text>
                ))}
              </HStack>
            )}

            {/* Share row */}
            <Flex justify="center" mt={{ base: 6, md: 8 }}>
              <CTAButton onClick={handleShare} icon={FaShareAlt} variant="outline" size="sm">
                Share this post
              </CTAButton>
            </Flex>

            {/* The other half of the story.
                ABOVE the chronological nav on purpose: those two are
                "whatever I published either side of this", which is a weaker
                relationship than "this is the same wedding". Putting the
                stronger link second would bury it. */}
            {(post.series?.length ?? 0) > 1 && (
              <SeriesCompanion
                label={post.series_label}
                parts={post.series!}
                currentSlug={post.slug}
              />
            )}

            {/* Chronological navigation, prev (newer) + next (older) posts.
                Hidden entirely if neither exists. */}
            {(siblings.prev || siblings.next) && (
              <SimpleGrid
                columns={{ base: 1, md: 2 }}
                spacing={{ base: 3, md: 4 }}
                mt={{ base: 8, md: 12 }}
                pt={6}
                borderTop="1px solid"
                borderColor="gray.100"
              >
                <SiblingNavCard sibling={siblings.prev} direction="prev" />
                <SiblingNavCard sibling={siblings.next} direction="next" />
              </SimpleGrid>
            )}

            {/* Back-to-journal button */}
            <Flex justify="center" mt={{ base: 6, md: 8 }}>
              <CTAButton to="/journal" icon={FaArrowLeft} variant="ghost" size="sm">
                All journal posts
              </CTAButton>
            </Flex>
          </Box>
        </Box>
      </Box>

      {lightboxIdx !== null && post.photos.length > 0 && (
        <Lightbox
          photos={post.photos}
          activeIdx={lightboxIdx}
          onClose={() => setLightboxIdx(null)}
          onNav={navLightbox}
        />
      )}
    </>
  );
};

/**
 * The post's opening: its cover in the middle at full height with its other
 * photographs either side, running off both edges, and the title on them.
 *
 * A single upright cover stretched across a wide screen shows a strip of
 * somebody's face; this shows all of it. The words sit at the foot, under the
 * faces, on a patch of shade no wider than they are.
 */
function Opening({
  cover,
  others,
  back,
  title,
  meta,
}: {
  cover: Photo | null;
  others: Photo[];
  back: { to: string; label: string };
  title: string;
  meta: React.ReactNode;
}) {
  // From the end of the set, so the chapters do not open on a repeat.
  const flank = others.slice(-6);
  const half = Math.ceil(flank.length / 2);
  const row = cover ? [...flank.slice(0, half), cover, ...flank.slice(half)] : flank;
  const { aspects, learn } = useAspects(row);

  return (
    <Box pt={`${SITE_HEADER_H}px`}>
      <Flex
        position="relative"
        align="flex-end"
        justify="center"
        minH={{ base: 'max(440px, 64svh)', md: 'max(480px, 70vh)' }}
        overflow="hidden"
        bg="#2b2520"
      >
        <Flex
          position="absolute"
          top={0}
          bottom={0}
          left="50%"
          transform="translateX(-50%)"
          gap="4px"
          w="max-content"
          minW="100%"
          // The cover stays in the middle even when the sides are uneven.
          justify="center"
        >
          {row.map((photo, i) => (
            <Box key={photo.url} flex={photo === cover ? '1 0 auto' : 'none'} h="100%" aspectRatio={aspects[i]} overflow="hidden">
              <Image
                src={thumbAt(photo.url, 1200, true)}
                srcSet={driveThumbSrcSet(photo.url, OPENING_WIDTHS, true)}
                sizes={`${Math.round(72 * aspects[i])}vh`}
                alt={photo === cover ? photo.alt : ''}
                fetchPriority={photo === cover ? 'high' : 'low'}
                w="100%"
                h="100%"
                objectFit="cover"
                onLoad={(e) => learn(photo.url, e.currentTarget)}
                onError={(e) => {
                  (e.target as HTMLImageElement).style.visibility = 'hidden';
                }}
              />
            </Box>
          ))}
        </Flex>
        <Box
          position="absolute"
          inset="22% 0 0"
          bg="radial-gradient(62% 100% at 50% 100%, rgba(12,9,5,0.88) 0%, rgba(12,9,5,0.74) 36%, rgba(12,9,5,0.36) 66%, rgba(12,9,5,0) 100%)"
          pointerEvents="none"
        />
        <Box
          position="absolute"
          left={0}
          top={0}
          w="300px"
          h="130px"
          bg="radial-gradient(100% 100% at 0% 0%, rgba(12,9,5,0.6) 0%, rgba(12,9,5,0.34) 48%, rgba(12,9,5,0) 100%)"
          pointerEvents="none"
        />
        <Box position="absolute" left={{ base: 4, md: 8, lg: 12 }} top={{ base: 3, md: 5 }} zIndex={2}>
          <BackToJournalLink back={back} onDark />
        </Box>
        <Box position="relative" px={{ base: 6, md: 12 }} pt={{ base: 24, md: 28 }} pb={{ base: 9, md: 12 }} textShadow={FOOT_TEXT_SHADOW} textAlign="center">
          {meta}
          <Box w="40px" h="1px" bg="brand.accent" mx="auto" mt={{ base: 4, md: 5 }} />
          <Text as="h1" textStyle="contentTitle" color="white" maxW="24ch" mx="auto" mt={{ base: 4, md: 5 }} mb={0} sx={{ textWrap: 'balance' }}>
            {title}
          </Text>
        </Box>
      </Flex>
    </Box>
  );
}

const OPENING_WIDTHS = [600, 900, 1200, 1600, 2400, 3200];

/**
 * Where a sticky column stops. Normally just under the header; a column taller
 * than the screen scrolls up until its END is in view and holds there, so a
 * long chapter can always be read to the bottom.
 */
function useStickyTop(ref: React.RefObject<HTMLElement>) {
  const [top, setTop] = useState<number>(SITE_HEADER_H);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => setTop(Math.min(SITE_HEADER_H, window.innerHeight - el.offsetHeight));
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);
    measure();
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [ref]);
  return `${top}px`;
}

/** One chapter: words one side, its photographs the other, out to the screen's edge. */
function ChapterSpread({
  index,
  md,
  photos,
  onOpen,
}: {
  index: number;
  md: string;
  photos: Photo[];
  onOpen: (n: number) => void;
}) {
  const words = useRef<HTMLDivElement>(null);
  const pictures = useRef<HTMLDivElement>(null);
  const wordsTop = useStickyTop(words);
  const picturesTop = useStickyTop(pictures);
  const flipped = index % 2 === 1;

  const text = (
    <Box className="journal-body" maxW="31rem" w="100%" mx="auto" sx={index === 0 ? DROP_CAP_SX : undefined}>
      <Text as="div" aria-hidden="true" fontFamily="heading" fontWeight="300" fontSize="1.375rem" color="brand.accentText" lineHeight="1" sx={{ fontVariantNumeric: 'lining-nums' }}>
        {index + 1}
      </Text>
      <Box w="40px" h="1px" bg="brand.accent" mt={3} mb={{ base: 5, md: 7 }} />
      <ReactMarkdown components={mdComponents}>{md}</ReactMarkdown>
    </Box>
  );

  if (photos.length === 0) return <Box px={{ base: 7, md: 12 }} pt={{ base: 12, md: 16 }}>{text}</Box>;

  return (
    <Grid
      templateColumns={{ base: 'minmax(0, 1fr)', lg: flipped ? 'minmax(0, 60fr) minmax(0, 40fr)' : 'minmax(0, 40fr) minmax(0, 60fr)' }}
      alignItems="start"
      mt={{ base: 12, md: 20 }}
      rowGap={8}
    >
      <Flex
        ref={words}
        direction="column"
        justify="center"
        order={{ base: 0, lg: flipped ? 1 : 0 }}
        position={{ base: 'static', lg: 'sticky' }}
        top={wordsTop}
        minH={{ lg: `min(760px, calc(100vh - ${SITE_HEADER_H}px))` }}
        px={{ base: 7, md: 12, xl: 16 }}
        py={{ lg: 12 }}
      >
        <Reveal amount="some" from={{ opacity: 0, y: 24 }} duration={0.8}>{text}</Reveal>
      </Flex>
      <Box ref={pictures} order={{ base: 1, lg: flipped ? 0 : 1 }} position={{ base: 'static', lg: 'sticky' }} top={picturesTop}>
        <JustifiedPhotos photos={photos} target={{ base: 1.35, lg: 1.5 }} share={0.6} onOpen={onOpen} />
      </Box>
    </Grid>
  );
}

/**
 * Markdown renderers, hoisted so every text chunk shares one instance.
 * These are stateless, keeping them inline meant a fresh object per
 * render for no benefit once the body split into multiple chunks.
 */
/** Space above a heading, except one that opens its chapter. */
const HEADING_GAP = { '&:not(:first-child)': { mt: 12 }, '.journal-body > div + &': { mt: 0 } } as const;

const mdComponents = {
  h1: ({ children }: { children?: React.ReactNode }) => (
    <Text as="h2" textStyle="sectionTitle" sx={HEADING_GAP} mb={4}>
      {children}
    </Text>
  ),
  h2: ({ children }: { children?: React.ReactNode }) => (
    <Text as="h2" textStyle="sectionTitle" sx={HEADING_GAP} mb={4}>
      {children}
    </Text>
  ),
  h3: ({ children }: { children?: React.ReactNode }) => (
    <Text as="h4" textStyle="cardTitle" mt={6} mb={2}>
      {children}
    </Text>
  ),
  p: ({ children }: { children?: React.ReactNode }) => (
    <Text textStyle="bodyCopy" mb={5}>
      {children}
    </Text>
  ),
  a: ({ children, href }: { children?: React.ReactNode; href?: string }) => (
    <Box
      as="a"
      href={href}
      color="brand.accentText"
      textDecoration="underline"
      textDecorationColor="brand.accentBorder"
      textUnderlineOffset="3px"
      _hover={{ textDecorationColor: 'brand.accentText' }}
      target={href?.startsWith('http') ? '_blank' : undefined}
      rel={href?.startsWith('http') ? 'noopener noreferrer' : undefined}
    >
      {children}
    </Box>
  ),
  em: ({ children }: { children?: React.ReactNode }) => (
    <Box as="em" fontStyle="italic">{children}</Box>
  ),
  strong: ({ children }: { children?: React.ReactNode }) => (
    <Box as="strong" fontWeight="600" color="gray.800">{children}</Box>
  ),
  ul: ({ children }: { children?: React.ReactNode }) => (
    <Box as="ul" textStyle="bodyCopy" pl={5} mb={5} sx={{ 'li': { mb: 1.5 } }}>
      {children}
    </Box>
  ),
  ol: ({ children }: { children?: React.ReactNode }) => (
    <Box as="ol" textStyle="bodyCopy" pl={5} mb={5} sx={{ 'li': { mb: 1.5 } }}>
      {children}
    </Box>
  ),
  blockquote: ({ children }: { children?: React.ReactNode }) => (
    <Box
      as="blockquote"
      borderLeft="3px solid"
      borderColor="brand.accent"
      pl={5}
      py={1}
      my={6}
      fontStyle="italic"
    >
      {children}
    </Box>
  ),
  hr: () => <Box as="hr" my={8} borderColor="gray.200" />,
};

/**
 * Editorial drop cap on the opening paragraph only. The serif initial is
 * the one flourish the text gets, everything else stays the site's
 * reading measure.
 */
const DROP_CAP_SX = {
  '& > p:first-of-type::first-letter': {
    float: 'left',
    fontFamily: 'heading',
    fontSize: { base: '3.3em', md: '3.8em' },
    lineHeight: '0.82',
    pr: '0.13em',
    pt: '0.06em',
    color: 'gray.800',
  },
} as const;

/** Where the top back link leads when nothing sent us here explicitly. */
const DEFAULT_BACK = { to: '/journal', label: 'Back to the journal' };

/**
 * The one top back link. Contextual: pages that link into a post (the
 * weddings page's From the Journal section) pass router state
 * `{ back: { to, label } }`, and the link takes you back where you
 * actually came from. Direct visits and journal-internal navigation
 * (prev/next cards deliberately do NOT pass state) fall back to the
 * journal. Used twice, header and the not-found screen.
 */
/**
 * The other half of the story.
 *
 * Built because the Boston courthouse post already promised it in its own
 * excerpt, "the first half of a two-part wedding story", and nothing in the
 * site could keep that promise. A reader finished part one and the story
 * stopped.
 *
 * Every part is listed, not just the next one. With two entries that is the
 * same thing, but a wedding that becomes three (engagement, courthouse, the
 * whole day) should not need this rewritten, and a reader who lands on part
 * two deserves the way back as much as the way on.
 *
 * The current entry is shown too, marked and not a link. A list of chapters
 * with one silently missing makes a reader count them to work out which one
 * they are on.
 */
/** The id the chapter marker scrolls to. One constant, two call sites. */
const SERIES_ANCHOR_ID = 'series-parts';

function SeriesCompanion({
  label,
  parts,
  currentSlug,
}: {
  label?: string | null;
  parts: Array<{ slug: string; title: string; excerpt: string; part: number | null; cover: string | null }>;
  currentSlug: string;
}) {
  return (
    <Box
      id={SERIES_ANCHOR_ID}
      // So the chapter marker at the top can land it below any sticky chrome
      // rather than under it.
      scrollMarginTop={{ base: '72px', md: '96px' }}
      mt={{ base: 10, md: 16 }}
      pt={{ base: 8, md: 10 }}
      borderTop="1px solid"
      borderColor="brand.accent"
    >
      <VStack spacing={1} mb={{ base: 6, md: 8 }} textAlign="center">
        <Text textStyle="metaCaption" color="brand.accent">
          {label || 'One story, in two parts'}
        </Text>
        <Text fontSize={{ base: 'xs', md: 'sm' }} color="gray.500" fontWeight="300">
          Read them in either order.
        </Text>
      </VStack>

      <SimpleGrid columns={{ base: 1, md: parts.length > 1 ? 2 : 1 }} spacing={{ base: 4, md: 6 }}>
        {parts.map((p) => {
          const here = p.slug === currentSlug;
          const body = (
            <Box
              h="100%"
              borderRadius="sm"
              overflow="hidden"
              border="1px solid"
              borderColor={here ? 'brand.accent' : 'gray.200'}
              bg={here ? 'brand.accentTint' : 'white'}
              transition="border-color 0.2s ease, transform 0.2s ease"
              _hover={here ? undefined : { borderColor: 'brand.accent', transform: 'translateY(-2px)' }}
            >
              {p.cover && (
                <Box
                  as="img"
                  src={p.cover}
                  alt=""
                  w="100%"
                  h={{ base: '160px', md: '200px' }}
                  objectFit="cover"
                  display="block"
                  // Decorative: the title underneath already names the post, so
                  // a screen reader announcing the cover as well would read the
                  // same entry twice.
                  aria-hidden="true"
                  loading="lazy"
                />
              )}
              <Box p={{ base: 4, md: 5 }}>
                <Text textStyle="metaCaption" color={here ? 'brand.accent' : 'gray.400'} mb={1}>
                  {p.part != null ? `Part ${partWord(p.part)}` : 'Also'}
                  {here ? ' · You are here' : ''}
                </Text>
                <Text
                  fontSize={{ base: 'md', md: 'lg' }}
                  fontWeight="400"
                  color="gray.800"
                  lineHeight="1.3"
                  mb={2}
                >
                  {p.title}
                </Text>
                <Text fontSize="xs" color="gray.600" fontWeight="300" noOfLines={2} lineHeight="1.6">
                  {p.excerpt}
                </Text>
              </Box>
            </Box>
          );

          // The current entry is not a link to itself. A card that looks
          // clickable and reloads the page you are on is a small betrayal.
          return here ? (
            <Box key={p.slug}>{body}</Box>
          ) : (
            <Box
              key={p.slug}
              as={RouterLink}
              to={`/journal/${p.slug}`}
              _hover={{ textDecoration: 'none' }}
              display="block"
            >
              {body}
            </Box>
          );
        })}
      </SimpleGrid>
    </Box>
  );
}

function BackToJournalLink({ back = DEFAULT_BACK, onDark }: { back?: { to: string; label: string }; onDark?: boolean }) {
  // Pushing `back.to` as a NEW entry landed the visitor at the top of the page
  // they came from and left the old entry stranded in history. A real back
  // step returns them to the exact spot instead. useSmartBack keeps the
  // explicit label this component is already given, and only falls back to
  // pushing when there is no in-site entry behind us (a cold link-share).
  const smart = useSmartBack(back);
  return (
    <Box as="button" type="button" onClick={smart.onClick} bg="transparent" border="none" p={0}>
      <HStack
        as="span"
        display="inline-flex"
        spacing={2}
        textStyle="ctaLabel"
        color={onDark ? 'white' : 'gray.600'}
        py={2}
        textShadow={onDark ? '0 1px 8px rgba(12,9,5,0.7)' : undefined}
        _hover={{ color: onDark ? 'brand.accentSoft' : 'brand.accentText' }}
        transition="color 0.2s"
      >
        <Icon as={FaArrowLeft} boxSize={3} />
        <Text as="span">{smart.label}</Text>
      </HStack>
    </Box>
  );
}

/**
 * One prev/next card in the chronological nav row. If `sibling` is
 * null (no post in that direction), renders a placeholder that keeps
 * the row balanced but reads as "no more" so the user isn't confused.
 */
function SiblingNavCard({
  sibling,
  direction,
}: {
  sibling: SiblingSummary | null;
  direction: 'prev' | 'next';
}) {
  const isNext = direction === 'next';
  const label = isNext ? 'Older post' : 'Newer post';

  if (!sibling) {
    return (
      <Box
        p={{ base: 4, md: 5 }}
        border="1px dashed"
        borderColor="gray.200"
        borderRadius="sm"
        bg="gray.50"
        opacity={0.6}
      >
        <Text textStyle="metaCaption" mb={2}>
          {label}
        </Text>
        <Text textStyle="bodyCopy">
          {isNext ? 'You’ve reached the beginning.' : 'This is the most recent one.'}
        </Text>
      </Box>
    );
  }

  return (
    <RouterLink to={`/journal/${sibling.slug}`}>
      <Box
        data-group
        position="relative"
        h={{ base: '150px', md: '230px' }}
        borderRadius="sm"
        overflow="hidden"
        bg="brand.surface"
        transition="box-shadow 0.25s"
        _hover={{ boxShadow: '0 10px 28px -12px rgba(15, 15, 15, 0.45)' }}
        cursor="pointer"
      >
        {/* That post's own cover, quietly zooming on hover. The gradient
            keeps white text readable over any photograph. Drive thumbnails
            occasionally rate-limit under a burst (this page loads a lot of
            them), on error the img hides itself so the card degrades to
            gradient-on-surface instead of a broken-image glyph. */}
        {sibling.cover_image_url && (
          <Image
            src={thumbAt(sibling.cover_image_url, 1200, true)}
            alt=""
            position="absolute"
            inset={0}
            w="100%"
            h="100%"
            objectFit="cover"
            transition="transform 0.6s ease"
            _groupHover={{ transform: 'scale(1.05)' }}
            loading="lazy"
            onError={(e) => {
              (e.target as HTMLImageElement).style.display = 'none';
            }}
          />
        )}
        <Box
          position="absolute"
          inset={0}
          bg="linear-gradient(180deg, rgba(15,15,15,0.16) 0%, rgba(15,15,15,0.35) 45%, rgba(15,15,15,0.66) 100%)"
        />
        <Flex
          position="relative"
          direction="column"
          justify="space-between"
          h="100%"
          p={{ base: 3.5, md: 4 }}
          textAlign={isNext ? 'right' : 'left'}
        >
          <HStack
            spacing={2}
            justify={isNext ? 'flex-end' : 'flex-start'}
            color="whiteAlpha.900"
          >
            {!isNext && <Icon as={FaArrowLeft} boxSize={2.5} />}
            <Text textStyle="metaCaption" color="whiteAlpha.900">
              {label}
            </Text>
            {isNext && <Icon as={FaArrowRight} boxSize={2.5} />}
          </HStack>
          <Text
            textStyle="cardTitle"
            color="white"
            noOfLines={2}
            textShadow="0 1px 10px rgba(0, 0, 0, 0.45)"
          >
            {sibling.title}
          </Text>
        </Flex>
      </Box>
    </RouterLink>
  );
}

/**
 * The photographs at full size. A custom fixed-position overlay (not a Chakra
 * Modal) so:
 *   - Close button sits above the site nav header, not underneath it
 *   - We control the z-index precisely (2100 = above nav's 1500)
 *   - Prev/next chevrons + keyboard nav are wired in one place
 *   - No modal focus-trap fights with the arrow-key handlers
 *
 * Client-only affordances (download, save-to-Photos, favorites) are
 * intentionally left out, this is a public showcase, not a gallery
 * where visitors need to take files with them.
 */
function Lightbox({
  photos,
  activeIdx,
  onClose,
  onNav,
}: {
  photos: Photo[];
  activeIdx: number;
  onClose: () => void;
  onNav: (dir: -1 | 1) => void;
}) {
  const photo = photos[activeIdx];

  // Keyboard: ESC to close, arrow keys to navigate. Registered on
  // window so the user doesn't need to click the overlay first for
  // keys to work.
  const handleKey = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft') onNav(-1);
      else if (e.key === 'ArrowRight') onNav(1);
    },
    [onClose, onNav],
  );

  // Body scroll lock while lightbox is open + keyboard listener.
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [handleKey]);

  if (!photo) return null;

  return (
    <Box
      position="fixed"
      inset={0}
      bg="rgba(15, 15, 15, 0.94)"
      zIndex={2100}
      onClick={onClose}
      sx={{ WebkitTapHighlightColor: 'transparent' }}
    >
      {/* Close button, top-right, always above the site header */}
      <Box
        as="button"
        type="button"
        onClick={(e: React.MouseEvent) => {
          e.stopPropagation();
          onClose();
        }}
        aria-label="Close"
        position="absolute"
        top={{ base: 3, md: 5 }}
        right={{ base: 3, md: 5 }}
        w={{ base: '40px', md: '44px' }}
        h={{ base: '40px', md: '44px' }}
        borderRadius="full"
        bg="rgba(255,255,255,0.1)"
        border="1px solid rgba(255,255,255,0.15)"
        color="white"
        display="flex"
        alignItems="center"
        justifyContent="center"
        cursor="pointer"
        _hover={{ bg: 'rgba(255,255,255,0.2)' }}
        transition="background 0.15s"
        zIndex={2}
      >
        <Icon as={FaTimes} boxSize={4} />
      </Box>

      {/* Prev arrow */}
      {photos.length > 1 && (
        <Box
          as="button"
          type="button"
          onClick={(e: React.MouseEvent) => {
            e.stopPropagation();
            onNav(-1);
          }}
          aria-label="Previous image"
          position="absolute"
          left={{ base: 2, md: 6 }}
          top="50%"
          transform="translateY(-50%)"
          w={{ base: '40px', md: '52px' }}
          h={{ base: '40px', md: '52px' }}
          borderRadius="full"
          bg="rgba(255,255,255,0.1)"
          border="1px solid rgba(255,255,255,0.15)"
          color="white"
          display="flex"
          alignItems="center"
          justifyContent="center"
          cursor="pointer"
          _hover={{ bg: 'rgba(255,255,255,0.2)' }}
          transition="background 0.15s"
          zIndex={2}
        >
          <Icon as={FaChevronLeft} boxSize={4} />
        </Box>
      )}

      {/* Next arrow */}
      {photos.length > 1 && (
        <Box
          as="button"
          type="button"
          onClick={(e: React.MouseEvent) => {
            e.stopPropagation();
            onNav(1);
          }}
          aria-label="Next image"
          position="absolute"
          right={{ base: 2, md: 6 }}
          top="50%"
          transform="translateY(-50%)"
          w={{ base: '40px', md: '52px' }}
          h={{ base: '40px', md: '52px' }}
          borderRadius="full"
          bg="rgba(255,255,255,0.1)"
          border="1px solid rgba(255,255,255,0.15)"
          color="white"
          display="flex"
          alignItems="center"
          justifyContent="center"
          cursor="pointer"
          _hover={{ bg: 'rgba(255,255,255,0.2)' }}
          transition="background 0.15s"
          zIndex={2}
        >
          <Icon as={FaChevronRight} boxSize={4} />
        </Box>
      )}

      {/* Image + caption + counter */}
      <Flex
        w="100vw"
        h="100vh"
        align="center"
        justify="center"
        direction="column"
        gap={4}
        p={{ base: 4, md: 8 }}
        onClick={(e) => {
          // Click on empty space closes; click on image itself doesn't.
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <Image
          key={photo.url}
          src={photo.fullUrl}
          srcSet={driveThumbSrcSet(photo.url, [1200, 2000, 3200], true)}
          sizes="(min-width: 62em) 85vw, 92vw"
          alt={photo.alt}
          maxH={{ base: '78vh', md: '85vh' }}
          maxW={{ base: '92vw', md: '85vw' }}
          objectFit="contain"
          onClick={(e) => e.stopPropagation()}
          cursor="default"
        />
        {photo.caption && (
          <Text
            textStyle="bodyCopy"
            color="whiteAlpha.800"
            textAlign="center"
            maxW="measure"
            px={4}
            onClick={(e) => e.stopPropagation()}
          >
            {photo.caption}
          </Text>
        )}
        <Text
          textStyle="metaCaption"
          color="whiteAlpha.600"
          onClick={(e) => e.stopPropagation()}
        >
          {activeIdx + 1} / {photos.length}
        </Text>
      </Flex>
    </Box>
  );
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}

export default JournalPost;
