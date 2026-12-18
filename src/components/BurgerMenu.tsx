import { Box, type BoxProps } from '@chakra-ui/react';
import { m, useReducedMotion } from 'framer-motion';

const MotionBox = m(Box);

/**
 * The site's burger, and now the client portal's too.
 *
 * Three 24x2 bars in a 24x20 box. Opening (2026-12-18), the outer two slide
 * together onto the middle one, which folds away, and only then turn into a
 * cross; closing runs the same two steps backwards. With reduced motion it is
 * a plain short cross-fade of the same shapes. That morph is the site's, and the
 * portal header reuses THIS component rather than growing a second one: two
 * hand-rolled burgers would drift apart on the first tweak to either, and a
 * client crossing from the public site into their portal would feel it.
 *
 * Everything the portal needed is an OPTIONAL prop with today's value as its
 * default, so Navbar.tsx is untouched by its existence:
 *
 *   - `barColor` / `barColorOpen` for a portal burger that stays dark when
 *     open, because it opens an anchored white panel rather than the site's
 *     full screen gray.900 overlay, where white bars are the only readable
 *     choice.
 *   - `frame` for the button itself, which the portal makes a bordered 40px
 *     square and shows at a different breakpoint (the site hands over to its
 *     desktop nav at `lg`, the portal header at `md`).
 */
interface BurgerMenuProps {
  isOpen: boolean;
  onClick: () => void;
  /** Bar colour while the menu is closed. Default: the site navbar's. */
  barColor?: string;
  /** Bar colour while it is open. Default: white, for the dark site overlay. */
  barColorOpen?: string;
  /**
   * Merged onto the button, after the defaults, so a caller can restyle the
   * frame the bars sit in (size, border, breakpoint, aria-label) without
   * touching the bars or the morph.
   */
  frame?: BoxProps;
  /** The id of the menu it opens, for aria-controls. */
  controls?: string;
}

const BurgerMenu = ({
  isOpen,
  onClick,
  barColor = 'gray.800',
  barColorOpen = 'white',
  frame,
  controls,
}: BurgerMenuProps) => {
  const reduce = useReducedMotion();
  const bar = isOpen ? barColorOpen : barColor;
  // Each outer bar is drawn on the centre line and moved 9px off it, so the
  // two steps are just y then rotate: meet in the middle, then turn.
  const step = { duration: reduce ? 0.15 : 0.46, ease: [0.65, 0, 0.35, 1], times: reduce ? undefined : [0, 0.45, 1] };
  const outer = (dir: 1 | -1) =>
    reduce
      ? { y: isOpen ? 0 : 9 * dir, rotate: isOpen ? 45 * dir : 0 }
      : {
          y: isOpen ? [9 * dir, 0, 0] : [0, 0, 9 * dir],
          rotate: isOpen ? [0, 0, 45 * dir] : [45 * dir, 0, 0],
        };
  const line = {
    position: 'absolute',
    left: 0,
    top: '50%',
    mt: '-1px',
    w: '24px',
    h: '2px',
    borderRadius: '1px',
    bg: bar,
    transition: 'background-color .3s',
  } as const;

  return (
    <Box
      as="button"
      type="button"
      aria-label={isOpen ? 'Close menu' : 'Open menu'}
      aria-expanded={isOpen}
      aria-controls={controls}
      display={{ base: 'block', lg: 'none' }}
      onClick={onClick}
      cursor="pointer"
      zIndex={2000}
      p={2}
      position="relative"
      bg="transparent"
      border="none"
      // No box and no flash on a tap or a click (Alex, 2026-12-18: "a big blue
      // box around it"). A keyboard still gets a ring, a thin gold one, from
      // :focus-visible, which a tap or a click never sets.
      borderRadius="full"
      sx={{
        WebkitTapHighlightColor: 'transparent',
        outline: 'none',
        '&:focus': { outline: 'none', boxShadow: 'none' },
        '&:focus-visible': { boxShadow: '0 0 0 2px #c9a96e' },
      }}
      {...frame}
    >
      <Box position="relative" w="24px" h="20px">
        <MotionBox {...line} initial={false} animate={outer(-1)} transition={step} />
        <MotionBox
          {...line}
          initial={false}
          animate={{ opacity: isOpen ? 0 : 1, scaleX: isOpen ? 0 : 1 }}
          transition={{ duration: reduce ? 0.15 : 0.2, ease: 'easeOut', delay: isOpen || reduce ? 0 : 0.2 }}
        />
        <MotionBox {...line} initial={false} animate={outer(1)} transition={step} />
      </Box>
    </Box>
  );
};

export default BurgerMenu;
