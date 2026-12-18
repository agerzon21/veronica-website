import { useCallback, useEffect, useState, type RefObject } from 'react';
import { Box } from '@chakra-ui/react';
import { scrollBehavior } from '../../utils/motion';

/**
 * Arrows at the two ends of a row that scrolls sideways (2026-12-18), so a
 * phone shows there is more: the right one while there is more to the right,
 * the left one once you have moved along. Each sits on a short fade of the
 * page's own colour (no blur) and moves the row most of a screen when tapped.
 *
 * Used by the collection row on a gallery page and "More like this" on a
 * photo page. The row itself keeps its own swipe and snap.
 */

/** Which ends of a sideways row have more past them, kept up to date as it scrolls. */
export function useScrollEnds(ref: RefObject<HTMLElement>, deps: unknown[] = []) {
  const [more, setMore] = useState({ left: false, right: false });
  const measure = useCallback(() => {
    const r = ref.current;
    if (!r) return;
    const left = r.scrollLeft > 4;
    const right = r.scrollLeft + r.clientWidth < r.scrollWidth - 4;
    setMore((m) => (m.left === left && m.right === right ? m : { left, right }));
  }, [ref]);
  useEffect(() => {
    const r = ref.current;
    measure();
    r?.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure);
    return () => {
      r?.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [measure, ...deps]);
  return more;
}

interface Props {
  target: RefObject<HTMLElement>;
  more: { left: boolean; right: boolean };
  /** The page colour behind the row, for a fade under each arrow: an rgb triple like '244,240,233'. None over photographs. */
  ground?: string;
  labels: { left: string; right: string };
  /** Limit the arrows to part of the row's height, e.g. the prints and not their captions. */
  top?: string;
  height?: string;
}

const Edge = ({ side, on, ground, label, top, height, onClick }: { side: 'left' | 'right'; on: boolean; ground?: string; label: string; top: string; height: string; onClick: () => void }) => (
  <Box
    position="absolute"
    top={top}
    h={height}
    {...{ [side]: 0 }}
    w="64px"
    display="flex"
    alignItems="center"
    justifyContent={side === 'left' ? 'flex-start' : 'flex-end'}
    px="8px"
    pointerEvents="none"
    opacity={on ? 1 : 0}
    transition="opacity .25s"
    zIndex={1}
    bg={ground ? `linear-gradient(to ${side === 'left' ? 'right' : 'left'}, rgba(${ground},1) 30%, rgba(${ground},0))` : undefined}
  >
    <Box
      as="button"
      type="button"
      aria-label={label}
      tabIndex={on ? 0 : -1}
      aria-hidden={on ? undefined : true}
      onClick={onClick}
      pointerEvents={on ? 'auto' : 'none'}
      w="34px"
      h="34px"
      borderRadius="full"
      border="1px solid #d9cfbe"
      bg="white"
      color="#25211d"
      display="grid"
      placeItems="center"
      boxShadow="0 4px 12px rgba(30,24,16,.14)"
      sx={{ WebkitTapHighlightColor: 'transparent' }}
    >
      <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
        <path
          d={side === 'left' ? 'M7.5 2 3.5 6l4 4' : 'M4.5 2l4 4-4 4'}
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </Box>
  </Box>
);

/** Put inside a `position: relative` box that wraps the scrolling row. */
export default function ScrollEdges({ target, more, ground, labels, top = '0', height = '100%' }: Props) {
  const nudge = (dir: 1 | -1) => {
    const r = target.current;
    if (r) r.scrollBy({ left: dir * r.clientWidth * 0.7, behavior: scrollBehavior() });
  };
  return (
    <>
      <Edge side="left" on={more.left} ground={ground} label={labels.left} top={top} height={height} onClick={() => nudge(-1)} />
      <Edge side="right" on={more.right} ground={ground} label={labels.right} top={top} height={height} onClick={() => nudge(1)} />
    </>
  );
}
