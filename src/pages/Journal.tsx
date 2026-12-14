import ToastHost from '../components/ui/ToastHost';
import {
  Box, VStack, Text, Icon, Flex, Spinner, Image, Grid,
} from '@chakra-ui/react';
import { Helmet } from 'react-helmet-async';
import PageHeader from '../components/ui/PageHeader';
import { lazy, Suspense, useEffect, useState } from 'react';
import { Link as RouterLink, useParams } from 'react-router-dom';
import FaBookOpen from '../icons/fa/FaBookOpen';
import CTAButton from '../components/ui/CTAButton';
import { pageHeroSrcSet, pageHeroFallback } from '../utils/heroSrcSet';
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
 * What the timeline's photographs actually ask Drive for.
 *
 * Every preview url arrives from api/_drive.ts at a fixed sz=w800, which is
 * right for the lightbox and wrong for a strip cell painted 81px wide. Measured
 * at the Lighthouse mobile profile: Chrome loads 15 of these before any
 * scrolling, 2,825 KiB, and 12 of the 15 are strip cells at 81x121 CSS px.
 * api/_drive.ts is left alone, because its w2000 viewUrl and the admin preview
 * both depend on it. The ladder is chosen here instead, where the geometry is.
 *
 * w800 stays the top candidate on purpose. A lead frame at 573 CSS px on a DPR
 * 2 laptop already needs 1569 device px and gets 800, so w800 is not generous,
 * it is today's behaviour, and keeping it last means no frame on any device is
 * served smaller than it is today. Everything below it is new headroom.
 *
 * THE STRIP NUMBERS ARE COVER OVERSCALE, not cell width. The cells have no
 * fixed height: each grid row grows to the tallest frame in it, so a landscape
 * frame sharing a row with portraits is cropped hard, and object-fit: cover
 * then scales it by height. Measured worst cases: 191 CSS px of source for an
 * 81px mobile cell, 515 for a 174px desktop one. Hence 220 and 560 rather than
 * anything resembling the painted width.
 */
const THUMB_WIDTHS = [200, 400, 600, 800];
const LEAD_SIZES = '(min-width: 48em) 800px, 100vw';
// The middle range is not cosmetic. The strip cell scales continuously with
// the viewport up to 48em, so a two-stop ladder served w400 where the frame
// needs 443 to 763 device px between about 540 and 767 CSS px, which is a
// softer photograph than today ships. Measured over 4,620 renders.
const STRIP_SIZES = '(min-width: 48em) 560px, (min-width: 28em) 400px, 220px';

/** Also the source for a 358x84 bar on the homepage, via CardBar. */
const JOURNAL_HERO = '/assets/photos/site/journal-hero.webp';

/**
 * Journal, Vero's periodic long-form recaps of recent photoshoots
 * (5-15 photos + narrative). Two routes share this component:
 *
 *   /journal          → the timeline index (this file's default)
 *   /journal/:slug    → the individual post (delegates to JournalPost)
 *
 * The timeline is a vertical center-rail on desktop with year markers
 * and cards alternating left/right off the rail, feels editorial and
 * distinctive, matches the site's understated gold-on-white palette.
 * On mobile it collapses to a single-column left-rail so the cards
 * get the full width instead of trying to squeeze into a half.
 *
 * Clicking a card inline-expands to reveal the excerpt + a
 * "Read full post →" link that navigates to /journal/:slug.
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

  const grouped = groupByYear(posts ?? []);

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
      {/* One hero height across the whole site. These were 45/53 here, 46/50
          on the journal, 45/50 and 40/45 across the two gallery views and
          52/58 on weddings, five different first impressions for one site.
          About's is the reference. */}
      <Box position="relative" h={{ base: '45vh', md: '53vh' }} overflow="hidden">
        <Image
          src={pageHeroFallback(JOURNAL_HERO)}
          srcSet={pageHeroSrcSet(JOURNAL_HERO)}
          sizes="100vw"
          alt="A couple outside a stone building, the bride leaning back across a bench as the groom watches."
          w="100%"
          h="100%"
          objectFit="cover"
          objectPosition="center 60%"
          fetchPriority="high"
        />
        <Box position="absolute" inset={0} bg="rgba(0,0,0,0.45)" />
        <Flex position="absolute" inset={0} align="center" justify="center" px={6} pt={{ base: "64px", md: "72px" }}>
          <Box maxW="46ch">
            <PageHeader
              onDark
              eyebrow="Journal"
              title="Behind the lens"
              lead="Stories from recent sessions, and the occasional thought about photographing people."
            />
          </Box>
        </Flex>
      </Box>

      <Box bg="white" minH="100vh" pt={{ base: 12, md: 16 }} pb={{ base: 20, md: 24 }} px={4}>

        {/* Timeline body */}
        <Box maxW="1000px" mx="auto">
          {error ? (
            <ErrorState message={error} />
          ) : posts === null ? (
            <Flex justify="center" py={16}>
              <Spinner color="brand.accent" />
            </Flex>
          ) : posts.length === 0 ? (
            <EmptyState />
          ) : (
            <Timeline grouped={grouped} />
          )}
        </Box>
      </Box>
    </>
  );
}

/**
 * The vertical center-rail timeline. Desktop: rail down the middle
 * with cards alternating left/right. Mobile: rail on the left with
 * everything to the right (single column).
 */
function Timeline({ grouped }: { grouped: Array<[number, PostSummary[]]> }) {
  // Rail lives at 12px from the container's left edge on mobile and
  // dead-center on desktop. Children (dots, year markers, cards) all
  // position against this same origin, so no `pl` on the container,
  // otherwise absolute-positioned children inside child Flexes end up
  // shifted right by that padding and drift off the rail.
  return (
    <Box position="relative">
      {/* The rail itself. Absolutely positioned so cards can flow past
          it without disturbing layout. */}
      <Box
        position="absolute"
        top={0}
        bottom={0}
        left="22px"
        w="1px"
        bg="rgba(201, 169, 110, 0.35)"
        transform="none"
        zIndex={0}
      />

      {grouped.map(([year, yearPosts]) => (
        <Box key={year} position="relative" pt={{ base: 8, md: 12 }} pb={2}>
          <YearMarker year={year} />
          <VStack spacing={0} align="stretch">
            {yearPosts.map((post, i) => (
              <Box key={post.slug}>
                {/* A hairline between entries, never above the first. It sits
                    inside the content column (pl matches the card) so the rail
                    stays the only thing crossing the left gutter. */}
                {i > 0 && (
                  <Box
                    pl={{ base: '52px', md: '76px' }}
                    my={{ base: 7, md: 10 }}
                  >
                    <Box h="1px" bg="brand.accentBorder" />
                  </Box>
                )}
                <TimelineEntry post={post} />
              </Box>
            ))}
          </VStack>
        </Box>
      ))}
    </Box>
  );
}

function YearMarker({ year }: { year: number }) {
  // On mobile the badge sits centered ON the rail (at x=12px) so the
  // rail visually threads through it. Absolute positioning + a -50%
  // translate keeps the badge center pinned to the rail even as the
  // badge width changes with year length ("2026" vs "2025", etc.).
  // Desktop keeps the older flex-center behavior, the rail is at
  // 50% and the badge naturally centers over it.
  return (
    <Flex
      position="relative"
      justify={{ base: 'flex-start', md: 'center' }}
      mb={{ base: 6, md: 8 }}
      align="center"
      zIndex={1}
      minH="28px"
    >
      <Box
        bg="white"
        border="1px solid"
        borderColor="rgba(201, 169, 110, 0.5)"
        px={{ base: 3, md: 5 }}
        py={{ base: 1, md: 1.5 }}
        borderRadius="full"
        position={{ base: 'absolute', md: 'static' }}
        left={{ base: '22px', md: 'auto' }}
        transform={{ base: 'translateX(-50%)', md: 'none' }}
      >
        <Text textStyle="eyebrow">{year}</Text>
      </Box>
    </Flex>
  );
}

/**
 * A single post on the rail.
 *
 * This used to be a CENTRE-rail timeline with entries alternating left and
 * right at w="50%". That is the right shape for a company history or a CV
 * many short entries, where the alternation carries the eye. For six
 * photograph-led posts it meant half the page was blank on every row, by
 * construction, which is why the journal read as empty no matter how much the
 * spacing was tuned.
 *
 * The rail now runs down the left on every breakpoint and each entry takes the
 * full column, so the covers get roughly twice the width they had. The rail,
 * the dots and the year markers stay, that was the characterful part; the
 * alternation was the part costing half the canvas.
 */
function TimelineEntry({ post }: { post: PostSummary }) {
  const marked = markerDate(post.published_at);

  return (
    <Flex position="relative" align="stretch" zIndex={1}>
      {/* A dated marker on the rail, not a 9px dot.
          The dot said "something happened here"; it did not say WHEN, so the
          rail read as decoration rather than a timeline. The day sits in the
          disc and the month above it, the two together are what make the
          spine legible as chronology while scrolling.

          published_at is nullable, so a post without one falls back to a plain
          dot rather than printing a wrong-but-plausible date. */}
      <Flex
        position="absolute"
        top={0}
        left="22px"
        transform="translateX(-50%)"
        direction="column"
        align="center"
        zIndex={2}
      >
        {marked ? (
          <>
            <Text
              textStyle="metaCaption"
              color="brand.accentText"
              fontSize="0.5625rem"
              letterSpacing="0.1em"
              mr="-0.1em"
              mb={1}
              bg="white"
              px={1}
            >
              {marked.month}
            </Text>
            <Flex
              w={{ base: '34px', md: '38px' }}
              h={{ base: '34px', md: '38px' }}
              borderRadius="full"
              bg="white"
              border="1px solid"
              borderColor="brand.accent"
              align="center"
              justify="center"
            >
              <Text
                fontFamily="heading"
                fontSize={{ base: '1rem', md: '1.125rem' }}
                fontWeight="400"
                lineHeight={1}
                color="brand.accentText"
              >
                {marked.day}
              </Text>
            </Flex>
          </>
        ) : (
          <Box
            mt="18px"
            w="9px"
            h="9px"
            borderRadius="full"
            bg="brand.accent"
            border="2px solid white"
          />
        )}
      </Flex>

      {/* pl clears the 44px marker with a gutter. */}
      <Box w="100%" pl={{ base: '52px', md: '76px' }}>
        <TimelineCard post={post} />
      </Box>
    </Flex>
  );
}
/**
 * One post: a dense cluster of its photographs, then the words.
 *
 * This replaced an accordion. Each post ships FIVE photos in the list payload
 * and the card showed one, the other four sat behind a chevron, so a page
 * about photography displayed six photographs and a lot of cream.
 *
 * The reference site Alex keeps pointing at (jovanarikalo.com) is dense:
 * "minimal spacing between grid items, creating a dense, compact
 * presentation". That is the thing his does that ours did not. Six posts now
 * put thirty photographs on the page at a 2px gutter, which reads as one
 * composed block per post rather than a row of cards floating in space.
 *
 * The accordion is gone entirely. It existed to preview without navigating,
 * but the cluster IS the preview, and the whole block is one link to the post.
 */
function TimelineCard({ post }: { post: PostSummary }) {
  const photos = post.photos ?? [];
  const lead = photos[0];
  // Up to four supporting frames. Fewer is fine, the grid just gets shorter,
  // and a post with a single photo still reads correctly as one image.
  const rest = photos.slice(1, 5);

  return (
    <Box
      as={RouterLink}
      to={`/journal/${post.slug}`}
      display="block"
      textDecoration="none"
      // data-group, NOT role="group": this renders as an <a>, and an
      // explicit ARIA role overrides the implicit link role, dropping every
      // card out of a screen reader's links list. Chakra's _groupHover matches
      // data-group just as well, the pattern already used elsewhere here.
      data-group
      _hover={{ textDecoration: 'none' }}
      // The reader's chunk, started on intent rather than on click. A pointer
      // arriving over a card (or a finger landing on one) precedes the
      // navigation by long enough that the chunk is usually already there.
      onPointerEnter={warmPostReader}
      onPointerDown={warmPostReader}
    >
      {/* The cluster. 2px gutters on purpose: at this spacing the photographs
          read as one object, which is what stops the page feeling scattered. */}
      {lead && (
        <Flex
          gap="2px"
          mb={4}
          align="stretch"
          // Column on phones. Side by side, the four supporting frames would
          // share the 38% left over from the lead, roughly 60px each on a
          // 375px screen, which is a swatch rather than a photograph. Stacked,
          // the lead runs full width and the rest become a strip beneath it at
          // about 85px.
          direction={{ base: 'column', md: 'row' }}
        >
          <Box
            flex={{ base: '1 1 auto', md: rest.length ? '0 0 62%' : '1 1 100%' }}
            overflow="hidden"
            bg="gray.100"
            sx={{ aspectRatio: '4 / 3' }}
          >
            <Image
              src={thumbAt(lead.url, 800, true)}
              srcSet={driveThumbSrcSet(lead.url, THUMB_WIDTHS, true)}
              sizes={LEAD_SIZES}
              alt={lead.alt ?? post.title}
              w="100%"
              h="100%"
              objectFit="cover"
              loading="lazy"
              transition="transform 0.7s ease"
              _groupHover={{ transform: 'scale(1.03)' }}
            />
          </Box>

          {rest.length > 0 && (
            <Grid
              flex="1 1 auto"
              // Full width on phones, and columns allowed to shrink below the
              // photos' natural size. Without both, WebKit (Safari, and Chrome on
              // iPhone) sized the strip from the images and its aspect ratio
              // instead of the card: 600px wide in a 306px card, so the whole
              // Journal page scrolled sideways on every iPhone (found 2026-12-14).
              // Chrome on a computer fitted it either way.
              w={{ base: '100%', md: 'auto' }}
              minW={0}
              // A strip across the bottom on phones, a block beside the lead
              // from md up. On phones its height comes from the cells' 2:3.
              templateColumns={{
                base: `repeat(${rest.length}, minmax(0, 1fr))`,
                md: rest.length > 2 ? 'repeat(2, 1fr)' : '1fr',
              }}
              gap="2px"
            >
              {rest.map((ph, i) => (
                <Box
                  key={i}
                  overflow="hidden"
                  bg="gray.100"
                  minH={0}
                  // On phones each frame is 2:3, the shape of the thumbnails,
                  // which is the strip Chrome already drew: it sized the row
                  // from the photos and ignored the old strip-level 16:3 ratio.
                  // WebKit honoured that ratio instead and widened the strip to
                  // 600px to keep it, which is what pushed the page sideways.
                  // Stating the cell shape gives both engines the same 113px.
                  sx={{ '@media (max-width: 47.99em)': { aspectRatio: '2 / 3' } }}
                >
                  {/* Hidden from assistive tech, not from sight. The list
                      endpoint hands every supporting frame the post title as
                      its alt, so a screen reader reading this link announced
                      that title five times over. The lead frame and the h2
                      below already name the link, and an aria-hidden subtree
                      is left out of name-from-contents.

                      alt itself stays exactly as it is: Chrome keys its
                      broken-image painting on whether alt is empty, and an
                      empty one would outline all four cells with a hairline
                      border whenever Drive rate-limits the thumbnails. */}
                  <Image
                    src={thumbAt(ph.url, 800, true)}
                    srcSet={driveThumbSrcSet(ph.url, THUMB_WIDTHS, true)}
                    sizes={STRIP_SIZES}
                    alt={ph.alt ?? ''}
                    aria-hidden="true"
                    w="100%"
                    h="100%"
                    objectFit="cover"
                    loading="lazy"
                    transition="transform 0.7s ease"
                    _groupHover={{ transform: 'scale(1.03)' }}
                  />
                </Box>
              ))}
            </Grid>
          )}
        </Flex>
      )}

      {/* The words sit under the pictures, held to a readable measure rather
          than stretching the full width of the cluster. */}
      {/* Full width of the cluster, and it has been narrowed twice before:
          first to a 46ch reading measure, then to the lead frame's 62%. Both
          still stopped short of the photographs above, which is what reads as
          an arbitrary cut. Measured on the live page: the cluster is 924px at
          every viewport from 1280 up, and at 62% the text ran 573px, which put
          a long title onto two lines with an orphan while a third of the row
          sat empty beside it.

          The reading-measure objection is real but does not apply here. 924px
          is about 116 characters per line, past the comfortable 45-75, EXCEPT
          that every excerpt in the database is 160-166 characters, so it sets
          as one or two lines rather than a paragraph. A teaser is scanned, not
          read. If excerpts ever get long, this is the first thing to revisit. */}
      <Box maxW="100%">
        {post.session_type && (
          <Text textStyle="metaCaption" color="brand.accentText" mb={1.5}>
            {post.session_type}
          </Text>
        )}

        <Text
          as="h2"
          textStyle="cardTitle"
          m={0}
          mb={2}
          transition="color 0.3s"
          _groupHover={{ color: 'brand.accentText' }}
        >
          {post.title}
        </Text>

        {/* No clamp on the excerpt. Every one in the database is 126-151
            characters, which fits in two or three lines at this measure, the
            ellipsis was truncating text that had room to finish. */}
        {post.excerpt && (
          <Text textStyle="bodyCopy" mb={3}>
            {post.excerpt}
          </Text>
        )}

        {/* Reads as the whole block's affordance, not a link inside it.
            On a pointer device it is driven by _groupHover on the card
            wrapper, so hovering the photographs, or the title, or anywhere
            else in the entry, slides the arrow in and draws the rule. The
            movement is what says the whole block is the target.
            
            TOUCH HAS NO HOVER, so that reveal never fires on a phone, which
            is exactly where the large tap target matters most. Under
            (hover: none) the arrow and rule are simply drawn at rest instead
same affordance, no interaction needed to see it. Querying hover
            capability rather than width is the point: a small laptop window
            still gets the animation, a large tablet still gets the static
            version. */}
        <Flex
          align="center"
          gap={2}
          color="brand.accentText"
          transition="gap 0.3s ease"
          _groupHover={{ gap: 3 }}
          sx={{ '@media (hover: none)': { gap: 'var(--chakra-space-3)' } }}
        >
          <Text textStyle="ctaLabel">Read the post</Text>
          <Box
            h="1px"
            bg="currentColor"
            w={0}
            opacity={0.5}
            transition="width 0.35s ease, opacity 0.35s ease"
            _groupHover={{ w: '38px', opacity: 1 }}
            sx={{ '@media (hover: none)': { width: '28px', opacity: 1 } }}
          />
          <Box
            as="span"
            fontSize="0.7rem"
            lineHeight={1}
            transform="translateX(-4px)"
            opacity={0}
            transition="transform 0.35s ease, opacity 0.35s ease"
            _groupHover={{ transform: 'translateX(0)', opacity: 1 }}
            sx={{ '@media (hover: none)': { transform: 'translateX(0)', opacity: 1 } }}
            aria-hidden
          >
            →
          </Box>
        </Flex>
      </Box>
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
 * Group posts by year, preserving newest-first order within each
 * year (posts come in sorted DESC from the endpoint).
 */
function groupByYear(posts: PostSummary[]): Array<[number, PostSummary[]]> {
  const map = new Map<number, PostSummary[]>();
  for (const p of posts) {
    const year = new Date(p.published_at).getFullYear();
    if (!Number.isFinite(year)) continue;
    if (!map.has(year)) map.set(year, []);
    map.get(year)!.push(p);
  }
  // Years descending, newest year first.
  return [...map.entries()].sort((a, b) => b[0] - a[0]);
}

/**
 * The rail marker's month and day.
 *
 * journal_posts.published_at is NULLABLE. `new Date(null)` is the epoch rather
 * than Invalid Date, so an unset date would quietly render "JAN / 1", a wrong
 * answer that looks like a right one. Both return null instead, and the marker
 * falls back to a plain dot.
 */
function markerDate(iso: string | null | undefined): { month: string; day: string } | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return {
    month: d.toLocaleDateString('en-US', { month: 'short' }).toUpperCase(),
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
