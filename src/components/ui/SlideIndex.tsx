import React from 'react';
import { Box, Flex } from '@chakra-ui/react';
import { m, AnimatePresence } from 'framer-motion';

/**
 * The 01 02 03 rail: one numeral per slide, each with a short line after it.
 * The current one's line fills as its slide runs, so the wait is visible
 * rather than a surprise.
 *
 * NOTHING IN THE ROW MOVES. The line used to grow out of nothing and push the
 * later numerals along with it; the owner asked for the spacing to be there
 * from the start (2026-12-17). So every slot is the same width, the track is
 * always drawn, faintly, and only the fill inside it changes.
 *
 * This file owns the SLOT and the plain row. The homepage rail is absolutely
 * positioned inside an element the hero scales and split around the scroll
 * cue, so it lays its slots out itself.
 */

/**
 * How many numerals a phone shows at once.
 *
 * Six on any phone made this decade. Four below 340px, where six plus the
 * gap measured 347px inside a 320px screen and hung off both edges: the
 * choice there is fewer numbers or smaller targets, and a target you cannot
 * hit is worth less than a number you cannot see.
 *
 * Exported because both rails page by these, and a phone that pages at six in
 * one place and seven in another is two bugs waiting to be found separately.
 */
export const WINDOW_SIZE = 6;
export const WINDOW_SIZE_NARROW = 4;
export const NARROW_VW = 340;

/** One numeral and its line. Shrinks where the row is tight (home, small phones). */
const SLOT_W = { compact: 52, full: 80 };

export interface SlideIndexSlotProps {
  /** Zero-based index of this slot. */
  i: number;
  /** Total number of slides, for the accessible label. */
  total: number;
  /** Zero-based index of the slide currently on screen. */
  index: number;
  /** Is the slideshow actually advancing right now? See rotating below. */
  rotating: boolean;
  /** One slide's time on screen, in ms. Must match the caller's interval. */
  slideMs: number;
  onPick: (i: number) => void;
  /** Tighten type and targets so a row of numerals fits a phone. */
  compact: boolean;
  /**
   * Animate the numeral itself in and out on change. Only the homepage needs
   * it, because its phone rail PAGES: the same six slots stay put and their
   * numerals turn over, so without this the change is invisible.
   */
  swapNumerals?: boolean;
  /** Overridden by the journal rail, whose label is not about photos. */
  label?: (i: number, total: number) => string;
}

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * One numeral and its line, as one button, so the line is part of the target.
 */
export const SlideIndexSlot: React.FC<SlideIndexSlotProps> = ({
  i,
  total,
  index,
  rotating,
  slideMs,
  onPick,
  compact,
  swapNumerals = false,
  label = (n, t) => `Show photo ${n + 1} of ${t}`,
}) => {
  const active = i === index;
  // Not a promise about time when nothing is going to happen at the end of it
  // (reduced motion, or a paused slideshow): then the line is simply full.
  const still = prefersReducedMotion() || !rotating;
  const numeral = String(i + 1).padStart(2, '0');

  return (
    <Box
      as="button"
      type="button"
      onClick={() => onPick(i)}
      aria-label={label(i, total)}
      aria-current={active ? 'true' : undefined}
      flex={`0 1 ${compact ? SLOT_W.compact : SLOT_W.full}px`}
      minW={0}
      bg="transparent"
      border="none"
      p={0}
      cursor="pointer"
      // Explicit, because the journal rail's wrapper sets pointerEvents none so
      // its full-width band stops covering the slide underneath.
      pointerEvents="auto"
      lineHeight="1"
      minH={compact ? '44px' : '28px'}
      display="flex"
      alignItems="center"
      gap={compact ? '6px' : '10px'}
      pr={compact ? '6px' : '10px'}
      fontSize={compact ? '15px' : '17px'}
      letterSpacing="0.06em"
      fontWeight="400"
      color={active ? 'white' : 'rgba(255,255,255,0.62)'}
      transition="color 0.35s ease"
      _hover={{ color: 'white' }}
      _focusVisible={{ outline: '2px solid white', outlineOffset: '3px' }}
      sx={{ WebkitTapHighlightColor: 'transparent', textShadow: '0 1px 6px rgba(0,0,0,0.45)', fontVariantNumeric: 'tabular-nums' }}
    >
      <Box as="span" position="relative" flex="none" w={compact ? '20px' : '23px'} h="1em" textAlign="left">
        {swapNumerals ? (
          <AnimatePresence initial={false}>
            <m.span
              key={i}
              initial={{ opacity: 0, y: 7 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -7 }}
              transition={{ duration: 0.3, ease: 'easeOut' }}
              style={{ position: 'absolute', left: 0, lineHeight: 1 }}
            >
              {numeral}
            </m.span>
          </AnimatePresence>
        ) : (
          numeral
        )}
      </Box>
      <Box as="span" aria-hidden position="relative" flex="1 1 0" minW="6px" h="1px" bg="whiteAlpha.400" overflow="hidden">
        {active && (
          <m.span
            key={`fill-${index}-${still}`}
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={still ? { duration: 0.25 } : { duration: slideMs / 1000, ease: 'linear' }}
            style={{ position: 'absolute', inset: 0, background: 'white', transformOrigin: '0 50%' }}
          />
        )}
      </Box>
    </Box>
  );
};

export interface SlideIndexRailProps
  // swapNumerals is not a caller's choice here: it is exactly "is this row
  // paging", and the rail is the only thing that knows.
  extends Omit<SlideIndexSlotProps, 'i' | 'index' | 'swapNumerals'> {
  index: number;
  /**
   * Page the row instead of showing every numeral. 0 shows them all.
   *
   * Pass WINDOW_SIZE_NARROW below NARROW_VW and WINDOW_SIZE on any other
   * phone; desktop has the room and should pass 0.
   */
  windowSize?: number;
}

/**
 * A plain left-aligned row of slots.
 *
 * IT PAGES, it does not slide. The same numerals sit still while the
 * highlight walks across them, and only when it reaches the end does the set
 * turn over. Advancing by one every slide would change every numeral every
 * few seconds, so instead of reading as a position in a set it reads as one
 * number churning. The last page is clamped to a full row rather than left
 * ragged, so a count that does not divide evenly overlaps the previous page
 * instead of showing one numeral and a gap.
 */
export const SlideIndexRail: React.FC<SlideIndexRailProps> = ({
  total,
  index,
  compact,
  windowSize = 0,
  ...slot
}) => {
  const windowed = windowSize > 0 && total > windowSize;
  const pageStart = windowed
    ? Math.max(0, Math.min(Math.floor(index / windowSize) * windowSize, total - windowSize))
    : 0;
  const count = windowed ? windowSize : total;

  return (
    <Flex align="center" justify="flex-start">
      {Array.from({ length: count }, (_, k) => {
        const i = pageStart + k;
        return (
          <SlideIndexSlot
            // Keyed by SLOT, not by numeral, so a page turn animates the
            // numerals inside slots that stay put rather than remounting the
            // whole row.
            key={windowed ? `slot-${k}` : i}
            i={i}
            total={total}
            index={index}
            compact={compact}
            swapNumerals={windowed}
            {...slot}
          />
        );
      })}
    </Flex>
  );
};
