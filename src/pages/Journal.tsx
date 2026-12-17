import ToastHost from '../components/ui/ToastHost';
import { Box, Flex, Icon, Image, Spinner, Text } from '@chakra-ui/react';
import { m, useScroll, type MotionValue } from 'framer-motion';
import { Helmet } from 'react-helmet-async';
import PhotoHero from '../components/ui/PhotoHero';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link as RouterLink, useParams } from 'react-router-dom';
import FaArrowRight from '../icons/fa/FaArrowRight';
import FaBookOpen from '../icons/fa/FaBookOpen';
import { SITE_HEADER_H } from '../components/siteHeader';
import { FOOT_SHADE, FOOT_TEXT_SHADOW } from '../components/ui/photoShade';
import { brand } from '../theme';
import { prefersReducedMotion, scrollBehavior } from '../utils/motion';
import CTAButton from '../components/ui/CTAButton';
import { prefetchChunk } from '../components/ChunkErrorBoundary';
import { driveThumbSrcSet, thumbAt } from '../utils/driveImage';

/**
 * The post reader is react-markdown, the reading-progress coin and six icons,
 * and /journal itself uses none of it. Statically imported it rode in on this
 * chunk, so the timeline paid for the reader on every visit: 44.1 KiB gzip for
 * this chunk against 3.5 KiB without it, and measured at the page, 65.1 KiB of
 * script and four requests that the timeline never needed.
 *
 * The cost is one extra round trip on a COLD DIRECT LOAD of a /journal/:slug
 * url, because the reader's own fetch cannot start until its chunk lands.
 * Measured at the Lighthouse mobile link (1.6 Mbps, 150 ms RTT), median of
 * three: 2,797 ms to the post's h1 before, 3,009 ms after. That is the price,
 * and it is paid only by someone arriving on a post from outside.
 *
 * The common path gets FASTER, not slower. warmPostReader starts the fetch on
 * the first scroll or touch of the timeline, which is seconds before any click,
 * so the reader is already in memory when the card is tapped and only its API
 * call is left: 789 ms to the h1 before, 441 ms after.
 */
const JournalPost = lazy(() => import('./JournalPost'));

/** Once per page. prefetchChunk swallows a miss and marks the load speculative
 *  so a stale-chunk failure here never triggers a reload. */
let postReaderWarmed = false;
const warmPostReader = () => {
  if (postReaderWarmed) return;
  postReaderWarmed = true;
  prefetchChunk(() => import('./JournalPost'));
};

/**
 * What the timeline's photographs ask Drive for. Every preview url arrives from
 * api/_drive.ts at a fixed sz=w800; the ladder is chosen here, where the size
 * on screen is known. `cover` scales by height, so a landscape frame needs more
 * than the width it is painted at.
 */
const STAGE_WIDTHS = [600, 800, 1200, 1600];
const STAGE_SIZES = '(min-width: 62em) 84vw, 105vw';

/** Also the source for a 358x84 bar on the homepage, via CardBar. */
const JOURNAL_HERO = '/assets/photos/site/journal-hero.webp';

/**
 * Journal, Vero's periodic long-form recaps of recent photoshoots
 * (5-15 photos + narrative). Two routes share this component:
 *
 *   /journal          → the timeline index (this file's default)
 *   /journal/:slug    → the individual post (delegates to JournalPost)
 *
 * The timeline is a run of full photographs, one per post, with the words on
 * them, beside a line of dates that follows the scroll and jumps to any of them.
 */

interface PreviewPhoto {
  url: string;
  fullUrl: string;
  alt: string;
}

interface PostSummary {
  slug: string;
  title: string;
  excerpt: string;
  cover_image_url: string | null;
  cover_image_alt: string | null;
  // Up to 5 photos from the Drive folder. First one is also the
  // cover (repeated in cover_image_url as a convenience so the
  // small header thumb doesn't have to reach into the array).
  photos: PreviewPhoto[];
  session_type: string | null;
  tags: string[];
  published_at: string;
}

const Journal = () => {
  const { slug } = useParams<{ slug?: string }>();

  // Single component, two behaviors. When a slug is in the URL, defer
  // entirely to JournalPost, it fetches its own data + owns its SEO.
  if (slug) {
    // The fallback is character for character JournalPost's own `loading`
    // state, so the handover from chunk-pending to data-pending paints
    // nothing at all: same spinner, same 80vh box holding the footer down,
    // no shift.
    return (
      <Suspense
        fallback={(
          <Flex minH="80vh" align="center" justify="center">
            <Spinner color="brand.accent" />
          </Flex>
        )}
      >
        <JournalPost slug={slug} />
      </Suspense>
    );
  }
  return <JournalIndex />;
};

function JournalIndex() {
  const [posts, setPosts] = useState<PostSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Reading the timeline at all means a post is plausible, and a scroll
  // happens seconds before any click, where a pointer landing on a card
  // happens milliseconds before it. Same trigger set App.tsx warms the public
  // route chunks on, and for the same reason. Nothing here is unconditional:
  // a visitor who opens no post fetches no reader.
  useEffect(() => {
    const events = ['pointerdown', 'keydown', 'touchstart', 'wheel'] as const;
    events.forEach((e) => window.addEventListener(e, warmPostReader, { once: true, passive: true }));
    // Scroll fires on the document rather than the window in some browsers.
    document.addEventListener('scroll', warmPostReader, { once: true, passive: true });
    return () => {
      events.forEach((e) => window.removeEventListener(e, warmPostReader));
      document.removeEventListener('scroll', warmPostReader);
    };
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch('/api/journal/list');
        const data = await res.json();
        if (res.ok && data.success) {
          setPosts(data.posts);
        } else {
          setError(data.error || 'Could not load posts.');
        }
      } catch {
        setError('Could not reach the server.');
      }
    })();
  }, []);

  return (
    <>
      <Helmet>
        <title>Journal | Vero Photography</title>
        <meta
          name="description"
          content="Long-form recaps from behind the lens: recent portrait, wedding, family, and maternity sessions with the stories, favorite frames, and small moments that made them."
        />
        <meta property="og:title" content="Journal | Vero Photography" />
        <meta property="og:description" content="Long-form recaps from behind the lens." />
        <meta property="og:type" content="website" />
        <meta property="og:image" content="https://vero.photography/assets/photos/site/journal-hero.webp" />
      </Helmet>

      {/* Hero, every other section of the site opens on a photograph;
          the journal was the one page that opened on white. Served from
          /assets (no Drive dependency, no layout shift). */}
      <PhotoHero
        photos={[
          {
            src: JOURNAL_HERO,
            alt: 'A couple outside a stone building, the bride leaning back across a bench as the groom watches.',
            position: 'center 68%',
          },
        ]}
        eyebrow="Journal"
        title="Behind the lens"
        lead="Stories from recent sessions, and the occasional thought about photographing people."
      />

      <Box bg="white" minH="100vh">
        {error ? (
          <ErrorState message={error} />
        ) : posts === null ? (
          <Flex justify="center" py={16}>
            <Spinner color="brand.accent" />
          </Flex>
        ) : posts.length === 0 ? (
          <Box py={16} px={4}>
            <EmptyState />
          </Box>
        ) : (
          <Timeline posts={posts} />
        )}
      </Box>
    </>
  );
}

/** How long each of a post's photographs stays up while that post is on screen. */
const STAGE_MS = 2800;
/** The phone's date bar, under the fixed header. */
const DATE_BAR_H = 52;

const entryId = (slug: string) => `entry-${slug}`;

/**
 * The timeline. Computers get the dates down the left, held in place while the
 * photographs go by; phones get them as a bar across the top. Either way the
 * gold line fills as you go, the post on screen is the one marked, and any date
 * takes you straight to its post.
 */
function Timeline({ posts }: { posts: PostSummary[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start center', 'end center'], layoutEffect: false });

  // The post crossing the middle of the screen is the current one.
  useEffect(() => {
    const root = ref.current;
    if (!root || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => {
        const hit = entries.find((e) => e.isIntersecting);
        if (hit) setActive(Number((hit.target as HTMLElement).dataset.index));
      },
      { rootMargin: '-50% 0px -50% 0px' },
    );
    root.querySelectorAll('[data-index]').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [posts]);

  const jump = (i: number) => {
    const el = document.getElementById(entryId(posts[i].slug));
    if (!el) return;
    const bar = window.matchMedia('(min-width: 62em)').matches ? 0 : DATE_BAR_H;
    window.scrollTo({
      top: el.getBoundingClientRect().top + window.scrollY - SITE_HEADER_H - bar,
      behavior: scrollBehavior(),
    });
  };

  return (
    <Box
      ref={ref}
      // The serif's everyday figures are old-style, where 1 looks like a capital I.
      sx={{ fontVariantNumeric: 'lining-nums' }}
      display={{ base: 'block', lg: 'grid' }}
      gridTemplateColumns={{ lg: '232px minmax(0, 1fr)' }}
    >
      <DateRail posts={posts} active={active} progress={scrollYProgress} onPick={jump} />
      <DateBar posts={posts} active={active} progress={scrollYProgress} onPick={jump} />
      <Flex direction="column" gap="3px" minW={0}>
        {posts.map((post, i) => (
          <Entry key={post.slug} post={post} index={i} active={i === active} />
        ))}
      </Flex>
    </Box>
  );
}

interface DatesProps {
  posts: PostSummary[];
  active: number;
  progress: MotionValue<number>;
  onPick: (i: number) => void;
}

/** More than this many dates down the side and only the current one is written out. */
const RAIL_LABELS_MAX = 24;

function DateRail({ posts, active, progress, onPick }: DatesProps) {
  const year = new Date(posts[active]?.published_at).getFullYear();
  return (
    <Flex
      as="nav"
      aria-label="Posts by date"
      display={{ base: 'none', lg: 'flex' }}
      direction="column"
      position="sticky"
      top={`${SITE_HEADER_H}px`}
      alignSelf="start"
      h={`calc(100svh - ${SITE_HEADER_H}px)`}
      pl={10}
      pt={9}
      pb={10}
    >
      <Text fontFamily="heading" fontWeight="300" fontSize="3.25rem" lineHeight="1" color="gray.800" h="3.25rem">
        {Number.isFinite(year) ? year : ''}
      </Text>
      <Box position="relative" flex="1" minH={0} mt={7}>
        <Box position="absolute" left={0} top={0} bottom={0} w="1px" bg="brand.accentBorder" />
        <m.div
          style={{
            position: 'absolute', left: 0, top: 0, bottom: 0, width: 2,
            background: brand.accent, transformOrigin: '50% 0', scaleY: progress,
          }}
        />
        <Flex as="ol" direction="column" h="100%" m={0} p={0} sx={{ listStyle: 'none' }}>
          {posts.map((post, i) => {
            const on = i === active;
            const date = markerDate(post.published_at);
            return (
              <Flex as="li" key={post.slug} flex="1 1 0" minH={0} maxH="44px">
                <Flex
                  as="button"
                  type="button"
                  onClick={() => onPick(i)}
                  aria-label={`${date ? `${date.month} ${date.day}: ` : ''}${post.title}`}
                  aria-current={on ? 'true' : undefined}
                  title={post.title}
                  data-group
                  align="center"
                  gap={3}
                  w="100%"
                  textAlign="left"
                  color={on ? 'brand.accentText' : 'gray.600'}
                  transition="color 0.3s ease"
                  _hover={{ color: 'brand.accentText' }}
                >
                  <Box
                    h="1px"
                    w={on ? '34px' : '12px'}
                    bg={on ? 'brand.accent' : 'brand.accentBorder'}
                    transition="width 0.5s cubic-bezier(0.22, 1, 0.36, 1), background 0.3s ease"
                    _groupHover={{ w: '34px', bg: 'brand.accent' }}
                  />
                  {(on || posts.length <= RAIL_LABELS_MAX) && (
                    <Text
                      fontFamily="heading"
                      fontWeight={on ? '500' : '400'}
                      fontSize={on ? '1.375rem' : '1rem'}
                      lineHeight="1"
                      whiteSpace="nowrap"
                      transition="font-size 0.4s cubic-bezier(0.22, 1, 0.36, 1)"
                    >
                      {date ? `${date.month} ${date.day}` : 'Undated'}
                    </Text>
                  )}
                </Flex>
              </Flex>
            );
          })}
        </Flex>
      </Box>
    </Flex>
  );
}

function DateBar({ posts, active, progress, onPick }: DatesProps) {
  const row = useRef<HTMLDivElement>(null);
  // Keeps the current date in the middle. Scrolls the ROW, never the page.
  useEffect(() => {
    const el = row.current;
    const item = el?.children[active] as HTMLElement | undefined;
    if (!el || !item) return;
    el.scrollTo({ left: item.offsetLeft - (el.clientWidth - item.offsetWidth) / 2, behavior: scrollBehavior() });
  }, [active]);

  return (
    <Box
      as="nav"
      aria-label="Posts by date"
      display={{ base: 'block', lg: 'none' }}
      position="sticky"
      top={`${SITE_HEADER_H}px`}
      zIndex={5}
      bg="white"
    >
      <Flex
        ref={row}
        position="relative"
        h={`${DATE_BAR_H}px`}
        px="42vw"
        overflowX="auto"
        sx={{ scrollbarWidth: 'none', '&::-webkit-scrollbar': { display: 'none' }, WebkitTapHighlightColor: 'transparent' }}
      >
        {posts.map((post, i) => {
          const on = i === active;
          const date = markerDate(post.published_at);
          return (
            <Box
              key={post.slug}
              as="button"
              type="button"
              flex="none"
              px={3.5}
              onClick={() => onPick(i)}
              aria-label={`${date ? `${date.month} ${date.day}: ` : ''}${post.title}`}
              aria-current={on ? 'true' : undefined}
              fontFamily="heading"
              fontSize={on ? '1.375rem' : '1.0625rem'}
              fontWeight={on ? '500' : '400'}
              lineHeight="1"
              whiteSpace="nowrap"
              color={on ? 'brand.accentText' : 'gray.600'}
              transition="color 0.3s ease, font-size 0.3s ease"
            >
              {date ? `${date.month} ${date.day}` : 'Undated'}
            </Box>
          );
        })}
      </Flex>
      <Box position="relative" h="2px" bg="brand.surfaceSunken">
        <m.div style={{ position: 'absolute', inset: 0, background: brand.accent, transformOrigin: '0 50%', scaleX: progress }} />
      </Box>
    </Box>
  );
}

/**
 * One post: its photograph, with its date and its words on it.
 *
 * While it is the one on screen it turns through the rest of the post's
 * photographs by itself. On a computer the five small frames in the corner pick
 * one; on a phone the five short lines across the top show where it is up to.
 * The other four are only fetched once the post has been on screen.
 */
function Entry({ post, index, active }: { post: PostSummary; index: number; active: boolean }) {
  const photos = (post.photos ?? []).slice(0, 5);
  const [shown, setShown] = useState(0);
  const [held, setHeld] = useState(false);
  const [seen, setSeen] = useState(false);
  const date = markerDate(post.published_at);
  const label = post.session_type === 'article' ? 'Advice' : post.session_type;

  useEffect(() => {
    if (active) setSeen(true);
    else {
      setShown(0);
      setHeld(false);
    }
  }, [active]);

  useEffect(() => {
    if (!active || held || photos.length < 2 || prefersReducedMotion()) return;
    const id = window.setInterval(() => {
      if (!document.hidden) setShown((n) => (n + 1) % photos.length);
    }, STAGE_MS);
    return () => window.clearInterval(id);
  }, [active, held, photos.length]);

  return (
    <Box
      as="article"
      id={entryId(post.slug)}
      data-index={index}
      data-group
      position="relative"
      h={{ base: `max(440px, calc(100svh - ${SITE_HEADER_H + DATE_BAR_H + 64}px))`, lg: `clamp(520px, calc(100svh - ${SITE_HEADER_H + 64}px), 980px)` }}
      overflow="hidden"
      bg="#2b2520"
      color="white"
    >
      {photos.map((photo, i) =>
        i === 0 || seen ? (
          <Image
            key={photo.url}
            src={thumbAt(photo.url, 800, true)}
            srcSet={driveThumbSrcSet(photo.url, STAGE_WIDTHS, true)}
            sizes={STAGE_SIZES}
            // The endpoint gives every frame the post's title as its alt, and
            // the heading already says it, so only the first one speaks.
            alt={i === 0 ? photo.alt ?? '' : ''}
            aria-hidden={i === 0 ? undefined : true}
            loading={i === 0 ? 'lazy' : undefined}
            decoding="async"
            position="absolute"
            inset={0}
            w="100%"
            h="100%"
            objectFit="cover"
            objectPosition="center 24%"
            opacity={i === shown ? 1 : 0}
            transform={active && i === shown ? 'scale(1.05)' : 'none'}
            transition="opacity 1s ease, transform 6s cubic-bezier(0.22, 1, 0.36, 1)"
            onError={(e) => {
              (e.target as HTMLImageElement).style.visibility = 'hidden';
            }}
          />
        ) : null,
      )}
      <Box position="absolute" inset={{ base: '30% 0 0', lg: '34% 0 0' }} bg={FOOT_SHADE} pointerEvents="none" />
      <Box
        position="absolute"
        inset="0 0 auto"
        h="190px"
        bg="linear-gradient(180deg, rgba(12,9,5,0.5) 0%, rgba(12,9,5,0.28) 50%, rgba(12,9,5,0) 100%)"
        pointerEvents="none"
      />

      {/* The whole photograph is the link; the small frames sit above it. */}
      <Flex
        as={RouterLink}
        to={`/journal/${post.slug}`}
        onPointerEnter={warmPostReader}
        onPointerDown={warmPostReader}
        position="absolute"
        inset={0}
        direction="column"
        justify="space-between"
        px={{ base: 5, md: 10, xl: 14 }}
        pt={{ base: 8, md: 10 }}
        pb={{ base: 8, md: 10, xl: 12 }}
        textShadow={FOOT_TEXT_SHADOW}
        _hover={{ textDecoration: 'none' }}
        _focusVisible={{ outline: '2px solid white', outlineOffset: '-8px' }}
        sx={{ WebkitTapHighlightColor: 'transparent' }}
      >
        <Box as="time" dateTime={post.published_at ?? undefined} display="block">
          {date && (
            <>
              <Text fontFamily="heading" fontWeight="300" fontSize={{ base: '4rem', md: '6rem' }} lineHeight="0.82">
                {date.day}
              </Text>
              <Text textStyle="eyebrow" color="white" mt={{ base: 3, md: 4 }}>
                {date.longMonth}
              </Text>
            </>
          )}
        </Box>
        <Box maxW={{ base: '100%', lg: 'calc(100% - 330px)' }}>
          {label && <Text textStyle="eyebrow" color="brand.accentSoft" mb={3}>{label}</Text>}
          <Text as="h2" textStyle="contentTitle" color="white" m={0} maxW="24ch" sx={{ textWrap: 'balance' }}>
            {post.title}
          </Text>
          {post.excerpt && (
            <Text textStyle="bodyCopy" color="whiteAlpha.900" mt={3} maxW="58ch" noOfLines={{ base: 2, md: 3 }}>
              {post.excerpt}
            </Text>
          )}
          <Flex align="center" gap={3} mt={{ base: 4, md: 5 }}>
            <Text textStyle="ctaLabel">Read the post</Text>
            <Icon as={FaArrowRight} boxSize={3} color="brand.accentSoft" transition="transform 0.3s ease" _groupHover={{ transform: 'translateX(5px)' }} />
          </Flex>
        </Box>
      </Flex>

      {photos.length > 1 && (
        <>
          <Flex display={{ base: 'flex', lg: 'none' }} position="absolute" top={3} left={5} right={5} gap={1.5} aria-hidden pointerEvents="none">
            {photos.map((photo, i) => (
              <Box key={photo.url} flex="1" h="2px" bg={i === shown ? 'white' : 'whiteAlpha.500'} transition="background 0.4s ease" />
            ))}
          </Flex>
          <Flex
            display={{ base: 'none', lg: 'flex' }}
            position="absolute"
            right={{ lg: 10, xl: 14 }}
            bottom={{ lg: 10, xl: 12 }}
            gap="6px"
            onMouseLeave={() => setHeld(false)}
          >
            {photos.map((photo, i) => (
              <Box
                key={photo.url}
                as="button"
                type="button"
                aria-label={`Show photo ${i + 1} of ${photos.length}`}
                aria-pressed={i === shown}
                onMouseEnter={() => {
                  setSeen(true);
                  setHeld(true);
                  setShown(i);
                }}
                onClick={() => {
                  setSeen(true);
                  setHeld(true);
                  setShown(i);
                }}
                w="54px"
                h="76px"
                overflow="hidden"
                opacity={i === shown ? 1 : 0.72}
                outline="1px solid"
                outlineColor={i === shown ? 'white' : 'whiteAlpha.500'}
                transition="opacity 0.3s ease, outline-color 0.3s ease"
              >
                <Image src={thumbAt(photo.url, 200, true)} alt="" loading="lazy" w="100%" h="100%" objectFit="cover" />
              </Box>
            ))}
          </Flex>
        </>
      )}
    </Box>
  );
}

function EmptyState() {
  return (
    <Box
      bg="white"
      border="1px dashed"
      borderColor="gray.300"
      borderRadius="sm"
      py={16}
      px={6}
      textAlign="center"
      maxW="500px"
      mx="auto"
    >
      <Flex
        w="72px"
        h="72px"
        mx="auto"
        borderRadius="full"
        bg="brand.surface"
        border="1px solid"
        borderColor="brand.accentBorder"
        align="center"
        justify="center"
        color="brand.accentText"
        mb={5}
      >
        <Icon as={FaBookOpen} boxSize={7} />
      </Flex>
      <Text as="h2" fontSize="md" fontWeight="500" color="gray.800" mb={2}>
        The journal is on its way
      </Text>
      <Text fontSize="sm" color="gray.500" fontWeight="300" maxW="380px" mx="auto" lineHeight="1.7">
        Vero is preparing the first recaps. Check back soon, or browse
        the gallery in the meantime.
      </Text>
      <Box pt={5}>
        <CTAButton to="/gallery" variant="outline" size="sm">
          Browse the Gallery
        </CTAButton>
      </Box>
    </Box>
  );
}

function ErrorState({ message }: { message: string }) {
  return (
    <Box maxW="500px" mx="auto" py={12} textAlign="center">
      <Text color="red.500" fontSize="sm">{message}</Text>
    </Box>
  );
}

// ── helpers ────────────────────────────────────────────────

/**
 * A post's date, for the dates and the photograph.
 *
 * journal_posts.published_at is NULLABLE. `new Date(null)` is the epoch rather
 * than Invalid Date, so an unset date would quietly render "JAN / 1", a wrong
 * answer that looks like a right one. Both return null instead, and the marker
 * says Undated.
 */
function markerDate(iso: string | null | undefined): { month: string; longMonth: string; day: string } | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return {
    month: d.toLocaleDateString('en-US', { month: 'short' }),
    longMonth: d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
    day: String(d.getDate()),
  };
}


/**
 * Wrapped so anything in this route can raise a toast. The app root uses
 * Chakra's toast-free provider to keep the toast component's framer-motion
 * import off the public bundle, so each route that needs toasts mounts the
 * machinery itself. Without this, useToast here would silently render nothing.
 */
export default function JournalWithToasts(props: Record<string, never>) {
  return (
    <ToastHost>
      <Journal {...props} />
    </ToastHost>
  );
}
