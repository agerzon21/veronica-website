import { useEffect, useId, useRef, useState } from 'react';
import { Box, Flex, HStack, Icon, Image, Text, VisuallyHidden, chakra, useMediaQuery } from '@chakra-ui/react';
import { ChevronLeftIcon, ChevronRightIcon } from '@chakra-ui/icons';
import { AnimatePresence, m, useIsPresent, useReducedMotion } from 'framer-motion';
import FaExternalLinkAlt from '../icons/fa/FaExternalLinkAlt';
import FaStar from '../icons/fa/FaStar';
import FaTimes from '../icons/fa/FaTimes';
import CTAButton, { PillButtons } from './ui/CTAButton';
import { NavArrow } from './IgPostModal';
import { toDirectImageUrl } from '../utils/driveImage';
import { reviewSite, verifyLabel, type ReviewSource } from '../utils/reviewSource';

/**
 * The full view of the homepage reviews: the whole text, the photos the
 * client attached, and a button to the review where it was posted, so a
 * visitor can check it is real. Arrows (and swipes, and the arrow keys) move
 * through every review, the way the Instagram popup moves through posts.
 *
 * Built like IgPostModal (plain m.div, not Chakra's Modal) for the reason that
 * file gives, plus one of its own: the public site runs framer-motion under
 * <LazyMotion strict>, and Chakra's modal uses the full `motion` component,
 * which throws there. What IgPostModal lacks, this adds: it is announced as a
 * dialog, keeps Tab inside itself, and hands focus back to the card that
 * opened it.
 *
 * Loaded lazily by GoogleReviewsSection, so the homepage does not ship it
 * until someone reaches for a review.
 *
 * Set like a photo page (2026-12-17, Alex: "more in tune with the individual
 * photo pages"): cream paper, the session photograph as a print with a soft
 * shadow, a small-caps eyebrow, the name large in Cormorant and the words as
 * an italic pull quote. On a computer the print stands on the left and the
 * words on the right; on a phone the print comes first. The photograph always
 * fits: it is never cropped or enlarged past the space it is given.
 */

export interface PublicReview {
  id: string;
  author_name: string;
  author_photo_url: string | null;
  rating: number;
  text: string;
  publish_date: string | null;
  source?: ReviewSource;
  review_url?: string | null;
  photo_urls?: string[];
}

interface Props {
  reviews: PublicReview[];
  index: number;
  onNavigate: (index: number) => void;
  onClose: () => void;
}

const MotionDiv = m.div;

// Noon, not midnight: a bare YYYY-MM-DD parses as UTC midnight, which is the
// previous evening anywhere west of London.
const formatDate = (ymd: string): string => {
  const d = new Date(`${ymd}T12:00:00`);
  if (Number.isNaN(d.getTime())) return ymd;
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
};

const firstName = (name: string): string => name.trim().split(/\s+/)[0] || name;

const initialsOf = (name: string): string => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
};

const PAPER = '#f4f0e9';
const PAPER_SUNKEN = '#ebe4d8';
const HAIRLINE = '#e4dccd';
const GOLD = '#c9a96e';
const PRINT_SHADOW = '0 2px 4px rgba(30,24,16,.12), 0 30px 60px -30px rgba(30,24,16,.6)';

const Stars = ({ rating }: { rating: number }) => {
  const filled = Math.max(0, Math.min(5, Math.round(rating || 0)));
  return (
    <HStack spacing="3px" role="img" aria-label={`${filled} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Icon key={n} as={FaStar} boxSize="11px" color={n <= filled ? GOLD : '#d9cfbe'} />
      ))}
    </HStack>
  );
};

/**
 * The small round controls, as on the /gallery covers and the photo page's
 * "More like this": white, a warm hairline, gold on hover. Used for the
 * photos' prev/next, the reviews' prev/next on smaller screens, and Close.
 */
const RoundButton = ({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) => (
  <chakra.button
    type="button"
    onClick={onClick}
    aria-label={label}
    flex="none"
    w={{ base: '40px', md: '38px' }}
    h={{ base: '40px', md: '38px' }}
    borderRadius="full"
    border="1px solid #d9cfbe"
    bg="white"
    color="#25211d"
    display="flex"
    alignItems="center"
    justifyContent="center"
    transition="border-color 0.2s, color 0.2s"
    _focusVisible={{ outline: `2px solid ${GOLD}`, outlineOffset: '2px' }}
    sx={{
      WebkitTapHighlightColor: 'transparent',
      '@media (hover: hover)': { '&:hover': { borderColor: GOLD, color: '#8a6e35' } },
    }}
  >
    {children}
  </chakra.button>
);

const Prev = () => <Icon as={ChevronLeftIcon} boxSize={5} />;
const Next = () => <Icon as={ChevronRightIcon} boxSize={5} />;

/** "01 / 04": tabular lining figures in Cormorant, as the lightbox counts. */
const Counter = ({ at, of, live }: { at: number; of: number; live?: boolean }) => (
  <Text
    as="span"
    fontFamily="heading"
    fontSize="1.05rem"
    lineHeight="1"
    color="#25211d"
    minW="3.6em"
    textAlign="center"
    aria-live={live ? 'polite' : undefined}
    sx={{ fontVariantNumeric: 'tabular-nums lining-nums' }}
  >
    {String(at).padStart(2, '0')}
    <Box as="span" color="#b8ad9b" mx="0.35em">
      /
    </Box>
    {String(of).padStart(2, '0')}
  </Text>
);

/**
 * One review's photos. Its own component, keyed by review, so moving to the
 * next review starts back at that review's first photo.
 */
const ReviewPhotos = ({ review, fill = false }: { review: PublicReview; fill?: boolean }) => {
  const photos = (review.photo_urls ?? []).filter(Boolean);
  const [active, setActive] = useState(0);
  const [failed, setFailed] = useState<Record<number, boolean>>({});
  // Each photograph's own shape, learned as it loads, so on a phone the
  // stage is only as tall as the print needs (a landscape print should not
  // sit in a tall empty box and push the words off the screen).
  const [ratios, setRatios] = useState<Record<number, number>>({});

  const step = (d: 1 | -1) => {
    if (photos.length < 2) return;
    setActive((i) => (i + d + photos.length) % photos.length);
  };

  // Swipes on the stage change the photo. With more than one photo, touches
  // anywhere in the photo block (the stage, or the thumbnail strip being
  // scrolled sideways) are kept from reaching the popup, where a swipe
  // changes the review. A single photo passes swipes through.
  const pages = photos.length > 1;
  const stop = pages ? (e: React.TouchEvent) => e.stopPropagation() : undefined;
  const touchX = useRef<number | null>(null);
  const onTouchStart = (e: React.TouchEvent) => {
    touchX.current = e.touches.length === 1 ? e.touches[0]?.clientX ?? null : null;
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const start = touchX.current;
    touchX.current = null;
    if (start == null) return;
    const dx = (e.changedTouches[0]?.clientX ?? start) - start;
    if (Math.abs(dx) < 50) return;
    step(dx > 0 ? -1 : 1);
  };

  if (photos.length === 0) return null;

  return (
    <Flex
      direction="column"
      h={fill ? '100%' : undefined}
      minH={0}
      onTouchStart={stop}
      onTouchEnd={stop}
      data-review-photos
    >
      {/* The print: the photograph at its own shape, centred in the space it
          has, with the shadow on the photograph itself rather than on a box
          around it. Neutral on purpose: the photos may be the ones the client
          attached on Google, or Vero's originals from the same session. */}
      <Box
        position="relative"
        flex={fill ? '1' : 'none'}
        minH={0}
        w="100%"
        sx={
          fill
            ? undefined
            : {
                aspectRatio: String(ratios[active] ?? 4 / 3),
                maxHeight: 'min(52vh, 440px)',
                '@supports (height: 1dvh)': { maxHeight: 'min(52dvh, 440px)' },
              }
        }
        onTouchStart={pages ? onTouchStart : undefined}
        onTouchEnd={pages ? onTouchEnd : undefined}
      >
        {failed[active] ? (
          <Flex h="100%" align="center" justify="center" px={6} bg={PAPER_SUNKEN}>
            <Text textStyle="bodyCopy" color="brand.mutedText" textAlign="center">
              This photo could not be loaded.
            </Text>
          </Flex>
        ) : (
          <Image
            key={photos[active]}
            src={toDirectImageUrl(photos[active], 1600)}
            alt={`Photo ${active + 1} of ${photos.length} from the session with ${review.author_name}`}
            position="absolute"
            inset={0}
            m="auto"
            w="auto"
            h="auto"
            maxW="100%"
            maxH="100%"
            boxShadow={PRINT_SHADOW}
            referrerPolicy="no-referrer"
            draggable={false}
            onLoad={(e: React.SyntheticEvent<HTMLImageElement>) => {
              const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
              if (w && h) setRatios((r) => (r[active] ? r : { ...r, [active]: w / h }));
            }}
            onError={() => setFailed((f) => ({ ...f, [active]: true }))}
          />
        )}
      </Box>

      {/* Beneath the print: the other photographs as small prints, and the
          count with its arrows, as "More like this" pages on the photo page. */}
      {photos.length > 1 && (
        <Flex flex="none" mt={{ base: 4, lg: 5 }} align="center" gap={4}>
          <Flex flex="1" minW={0} gap="10px" overflowX="auto" py="6px" px="4px" mx="-4px">
            {photos.map((url, i) => (
              <chakra.button
                key={`${i}-${url}`}
                type="button"
                onClick={() => setActive(i)}
                aria-label={`Show photo ${i + 1} of ${photos.length}`}
                aria-current={i === active ? 'true' : undefined}
                flex="none"
                w={{ base: '48px', md: '54px' }}
                h={{ base: '48px', md: '54px' }}
                p={0}
                bg="white"
                border="3px solid white"
                boxShadow={i === active ? `0 0 0 1px ${GOLD}, 0 6px 14px -6px rgba(30,24,16,.5)` : '0 4px 10px -6px rgba(30,24,16,.45)'}
                opacity={i === active ? 1 : 0.7}
                transition="opacity 0.2s, box-shadow 0.2s"
                _focusVisible={{ outline: `2px solid ${GOLD}`, outlineOffset: '2px' }}
                sx={{ WebkitTapHighlightColor: 'transparent', '@media (hover: hover)': { '&:hover': { opacity: 1 } } }}
              >
                <Image
                  src={toDirectImageUrl(url, 200)}
                  alt=""
                  w="100%"
                  h="100%"
                  objectFit="cover"
                  loading="lazy"
                  referrerPolicy="no-referrer"
                />
              </chakra.button>
            ))}
          </Flex>
          <Flex flex="none" align="center" gap={1} data-photo-counter>
            <RoundButton label="Previous photo" onClick={() => step(-1)}>
              <Prev />
            </RoundButton>
            <Counter at={active + 1} of={photos.length} live />
            <RoundButton label="Next photo" onClick={() => step(1)}>
              <Next />
            </RoundButton>
          </Flex>
        </Flex>
      )}
    </Flex>
  );
};

const ReviewModal = ({ reviews, index, onNavigate, onClose }: Props) => {
  const reduceMotion = useReducedMotion();
  // False while the popup plays its closing animation; keys are ignored then,
  // or an arrow press would page the list and reopen it.
  const isPresent = useIsPresent();
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const footerRef = useRef<HTMLDivElement | null>(null);
  const photoRef = useRef<HTMLDivElement | null>(null);
  const count = reviews.length;
  const safeIndex = ((index % count) + count) % count;
  const review = reviews[safeIndex];
  const canPage = count > 1;
  const [dir, setDir] = useState<1 | -1>(1);
  const site = reviewSite(review.source, review.review_url);
  const name = firstName(review.author_name);
  const avatar = toDirectImageUrl(review.author_photo_url, 240);
  const hasPhotos = (review.photo_urls ?? []).some(Boolean);
  // The spread (print left, words right) needs a computer's width; below it
  // the print comes first and everything scrolls as one column.
  const [roomy] = useMediaQuery('(min-width: 62em)', { ssr: false, fallback: false });
  const spread = roomy && hasPhotos;

  const go = (d: 1 | -1) => {
    if (!canPage) return;
    // Focus on something that is about to be swapped out (a photo control,
    // the footer link) would fall to <body>; park it on the text region,
    // which stays.
    const a = document.activeElement;
    if (
      a &&
      a !== bodyRef.current &&
      (bodyRef.current?.contains(a) || footerRef.current?.contains(a) || photoRef.current?.contains(a))
    ) {
      bodyRef.current?.focus({ preventScroll: true });
    }
    setDir(d);
    onNavigate((safeIndex + d + count) % count);
  };

  // The key handler is installed once, so it reads the latest callbacks
  // through refs. Re-installing it on every render would also re-run the
  // focus grab below and lose track of what to return focus to.
  const onCloseRef = useRef(onClose);
  const goRef = useRef(go);
  const presentRef = useRef(isPresent);
  onCloseRef.current = onClose;
  goRef.current = go;
  presentRef.current = isPresent;

  useEffect(() => {
    const returnTo = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus({ preventScroll: true });
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKey = (e: KeyboardEvent) => {
      if (!presentRef.current) return;
      const modified = e.altKey || e.metaKey || e.ctrlKey;
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
      } else if (e.key === 'ArrowRight' && !modified) {
        // Modified arrows are left to the browser (Alt+Left is Back).
        e.preventDefault();
        goRef.current(1);
      } else if (e.key === 'ArrowLeft' && !modified) {
        e.preventDefault();
        goRef.current(-1);
      } else if (e.key === 'Tab') {
        const root = dialogRef.current;
        if (!root) return;
        // The scrolling body is in the cycle too, or a review with no links
        // pins Tab to Close and a long text can't be scrolled by keyboard.
        const items = Array.from(
          root.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        ).filter((el) => el.getClientRects().length > 0);
        if (items.length === 0) return;
        const first = items[0];
        const last = items[items.length - 1];
        const current = document.activeElement;
        // Focus that has fallen out of the dialog (its element was removed)
        // is brought back rather than let the browser continue from there.
        if (!current || current === root || !root.contains(current)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
          return;
        }
        if (e.shiftKey && current === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && current === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      returnTo?.focus?.({ preventScroll: true });
    };
  }, []);

  // Swipe anywhere on the card (the photo stage handles its own) to move
  // between reviews. Horizontal and deliberate only, so scrolling the text
  // never turns the page.
  const touch = useRef<{ x: number; y: number } | null>(null);
  // One finger only: a pinch is not a page turn.
  const onTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    touch.current = e.touches.length === 1 && t ? { x: t.clientX, y: t.clientY } : null;
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const start = touch.current;
    touch.current = null;
    const t = e.changedTouches[0];
    if (!start || !t || e.touches.length > 0) return;
    if (window.visualViewport && window.visualViewport.scale > 1.01) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
    go(dx > 0 ? -1 : 1);
  };
  const onTouchCancel = () => {
    touch.current = null;
  };

  const meta = [site ? `${site.name} review` : null, review.publish_date ? formatDate(review.publish_date) : null]
    .filter(Boolean)
    .join(' \u00b7 ');
  const swap = reduceMotion ? { duration: 0 } : { duration: 0.22, ease: [0.22, 1, 0.36, 1] };
  const turn = {
    custom: dir,
    variants: {
      enter: (d: number) => ({ opacity: 0, x: reduceMotion ? 0 : d * 28 }),
      center: { opacity: 1, x: 0 },
      exit: (d: number) => ({ opacity: 0, x: reduceMotion ? 0 : d * -28 }),
    },
    initial: 'enter',
    animate: 'center',
    exit: 'exit',
    transition: swap,
  };
  const resetScroll = () => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  };

  // The words: stars and where it was posted, the name, the pull quote.
  const words = (
    <>
      <Flex align="center" gap={3} wrap="wrap" rowGap={2}>
        <Stars rating={review.rating} />
        {meta && (
          <Text fontSize="11px" letterSpacing="0.28em" textTransform="uppercase" color="brand.accentText" lineHeight="1.4">
            {meta}
          </Text>
        )}
      </Flex>
      <Flex align="center" gap={4} mt={{ base: 5, lg: 6 }}>
        <Flex
          flex="none"
          boxSize={{ base: '52px', lg: '60px' }}
          borderRadius="full"
          bg="white"
          border="1px solid"
          borderColor="brand.accentBorder"
          p="3px"
          align="center"
          justify="center"
          overflow="hidden"
        >
          {avatar ? (
            <Image src={avatar} alt="" w="100%" h="100%" borderRadius="full" objectFit="cover" referrerPolicy="no-referrer" />
          ) : (
            <Text fontFamily="heading" fontWeight="300" fontSize="1.4rem" color="brand.accentText">
              {initialsOf(review.author_name)}
            </Text>
          )}
        </Flex>
        <Text
          as="h2"
          id={titleId}
          m={0}
          minW={0}
          fontFamily="heading"
          fontWeight="300"
          fontSize={{ base: '2.1rem', md: '2.5rem', lg: '2.8rem' }}
          lineHeight="1.05"
          color="gray.800"
          sx={{ textWrap: 'balance' }}
        >
          {review.author_name}
        </Text>
      </Flex>

      {/* The pull quote: a large gold opening mark set above her words, which
          follow in italic serif. pre-line keeps the paragraph breaks the
          client wrote. */}
      <Box mt={{ base: 6, lg: 8 }}>
        <Text
          aria-hidden="true"
          fontFamily="heading"
          fontSize={{ base: '4rem', lg: '4.75rem' }}
          lineHeight="0.5"
          h={{ base: '1.6rem', lg: '1.9rem' }}
          pt={{ base: '1.2rem', lg: '1.45rem' }}
          color="brand.accent"
          userSelect="none"
        >
          {'\u201c'}
        </Text>
        <Text
          mt={{ base: 3, lg: 4 }}
          fontFamily="heading"
          fontStyle="italic"
          fontSize={{ base: '1.25rem', md: '1.35rem', lg: '1.45rem' }}
          lineHeight="1.5"
          color="gray.700"
          whiteSpace="pre-line"
        >
          {review.text}
        </Text>
      </Box>
    </>
  );

  // Close, the count, and (where the screen's edges have no arrows) the way
  // through the reviews.
  const header = (
    <Flex flex="none" align="center" gap={2} px={{ base: 4, md: 6, lg: 8 }} py={3} borderBottom={`1px solid ${HAIRLINE}`}>
      <Text flex="1" minW={0} fontSize="10px" letterSpacing="0.26em" textTransform="uppercase" color="gray.600">
        Kind words
      </Text>
      {canPage && (
        <Flex align="center" gap={1}>
          <Box display={{ base: 'block', xl: 'none' }}>
            <RoundButton label="Previous review" onClick={() => go(-1)}>
              <Prev />
            </RoundButton>
          </Box>
          <Counter at={safeIndex + 1} of={count} />
          <Box display={{ base: 'block', xl: 'none' }}>
            <RoundButton label="Next review" onClick={() => go(1)}>
              <Next />
            </RoundButton>
          </Box>
        </Flex>
      )}
      <Box ml={{ base: 1, md: 3 }}>
        <RoundButton label="Close" onClick={onClose}>
          <Icon as={FaTimes} boxSize="13px" />
        </RoundButton>
      </Box>
    </Flex>
  );

  // The proof. Only when this review has its own link: the button has to open
  // THIS review (Alex, 2026-09-17), so a review without one gets no button
  // rather than a generic one. Pinned, because on a long review a button at
  // the end of the text is a button nobody sees.
  const footer = review.review_url ? (
    <Flex
      ref={footerRef}
      flex="none"
      direction={{ base: 'column', sm: 'row' }}
      align={{ base: 'flex-start', sm: 'center' }}
      gap={{ base: 2, sm: 4 }}
      px={{ base: 5, md: 7, lg: 10 }}
      py={4}
      borderTop={`1px solid ${HAIRLINE}`}
      bg={PAPER}
    >
      <PillButtons>
        <CTAButton href={review.review_url} icon={site?.icon ?? FaExternalLinkAlt} variant="outline" size="sm">
          {verifyLabel(review.source, review.review_url)}
        </CTAButton>
      </PillButtons>
      <Text fontSize="13px" lineHeight="1.5" color="brand.mutedText" sx={{ textWrap: 'pretty' }}>
        Opens the review{site ? ` on ${site.name}` : ''}, exactly as {name} posted it.
      </Text>
    </Flex>
  ) : null;

  const bodyProps = {
    ref: bodyRef,
    flex: '1',
    minH: 0,
    overflowY: 'auto' as const,
    overflowX: 'hidden' as const,
    tabIndex: 0,
    role: 'region',
    'aria-label': 'Review',
    outline: 'none',
    _focusVisible: { boxShadow: 'inset 0 0 0 1px rgba(201, 169, 110, 0.55)' },
    sx: { overscrollBehavior: 'contain' },
  };

  return (
    <MotionDiv
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      tabIndex={-1}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.2 }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 2000,
        backgroundColor: 'rgba(20, 17, 14, 0.86)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 12,
        outline: 'none',
      }}
      onClick={onClose}
    >
      {/* Arrows at the screen's edges where there is room beside the card
          (xl and up); smaller screens get the pair in the header instead, so
          nothing sits on top of the card. */}
      {canPage && (
        <Box display={{ base: 'none', xl: 'block' }}>
          <NavArrow direction="prev" onClick={() => go(-1)} label="Previous review" />
          <NavArrow direction="next" onClick={() => go(1)} label="Next review" />
        </Box>
      )}

      <MotionDiv
        initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 24 }}
        transition={{ duration: reduceMotion ? 0 : 0.3, ease: [0.22, 1, 0.36, 1] }}
        style={{ width: '100%', maxWidth: spread ? 1120 : 720 }}
        onClick={(e: React.MouseEvent) => e.stopPropagation()}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        onTouchCancel={onTouchCancel}
      >
        <VisuallyHidden aria-live="polite">
          {canPage ? `Review ${safeIndex + 1} of ${count}, from ${review.author_name}` : ''}
        </VisuallyHidden>
        {spread ? (
          // Computer, with photographs: the print on the left, the words on
          // the right, the way a photo page is set.
          <Flex
            bg={PAPER}
            borderRadius="2px"
            overflow="hidden"
            boxShadow="0 30px 80px rgba(0, 0, 0, 0.55)"
            sx={{ height: 'min(86vh, 780px)', '@supports (height: 1dvh)': { height: 'min(86dvh, 780px)' } }}
          >
            <Box ref={photoRef} w="54%" flex="none" bg={PAPER_SUNKEN} px={10} pt={10} pb={7}>
              <AnimatePresence mode="wait" initial={false} custom={dir}>
                <MotionDiv key={review.id} {...turn} style={{ height: '100%' }}>
                  <ReviewPhotos key={review.id} review={review} fill />
                </MotionDiv>
              </AnimatePresence>
            </Box>
            <Flex direction="column" flex="1" minW={0}>
              {header}
              <Box {...bodyProps} px={10} py={9}>
                <AnimatePresence mode="wait" initial={false} custom={dir} onExitComplete={resetScroll}>
                  <MotionDiv key={review.id} {...turn}>
                    {words}
                  </MotionDiv>
                </AnimatePresence>
              </Box>
              {footer}
            </Flex>
          </Flex>
        ) : (
          // A phone, or a review with no photographs: one column, the print
          // first, the words under it, the proof pinned at the foot.
          <Flex
            direction="column"
            bg={PAPER}
            borderRadius="2px"
            overflow="hidden"
            boxShadow="0 30px 80px rgba(0, 0, 0, 0.55)"
            // dvh, not vh: on iPhone vh is the height with Safari's bars hidden,
            // so a vh-sized sheet puts its own button behind the toolbar.
            sx={{
              maxHeight: 'calc(100vh - 24px)',
              '@supports (height: 1dvh)': { maxHeight: 'calc(100dvh - 24px)' },
              '@media (min-width: 48em)': {
                maxHeight: '88vh',
                '@supports (height: 1dvh)': { maxHeight: '88dvh' },
              },
            }}
          >
            {header}
            <Box {...bodyProps}>
              <AnimatePresence mode="wait" initial={false} custom={dir} onExitComplete={resetScroll}>
                <MotionDiv key={review.id} {...turn}>
                  {hasPhotos && (
                    <Box ref={photoRef} bg={PAPER_SUNKEN} px={{ base: 4, md: 8 }} pt={{ base: 5, md: 7 }} pb={{ base: 4, md: 5 }}>
                      <ReviewPhotos key={review.id} review={review} />
                    </Box>
                  )}
                  <Box px={{ base: 5, md: 8 }} pt={{ base: 6, md: 8 }} pb={{ base: 7, md: 9 }}>
                    {words}
                  </Box>
                </MotionDiv>
              </AnimatePresence>
            </Box>
            {footer}
          </Flex>
        )}
      </MotionDiv>
    </MotionDiv>
  );
};

export default ReviewModal;
