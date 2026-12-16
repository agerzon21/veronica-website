import { Box, Icon, Text } from '@chakra-ui/react';
import FaChevronLeft from '../../icons/fa/FaChevronLeft';

/**
 * Standard 44×44 back button used at the top of every drill-in admin
 * view (client detail, mode chooser, new-client forms, journal editor,
 * mobile Messages conversation view). Replaces the hand-rolled
 * `Box as="button"` back links that were showing up on every screen
 * with 14-22px tap targets, impossible to hit reliably on a phone.
 *
 * Aligns visually with the section it's inside by using ml={-2} so the
 * chevron sits flush with body text below.
 */

interface Props {
  onClick: () => void;
  label?: string;
  // Optional aria-label override for icon-only usage (rare, most back
  // buttons want the visible text).
  'aria-label'?: string;
  /**
   * Sitting on the dark strip at the top of the client screen rather than on
   * the page ground. gray.500 on #2c2925 is about 2.6:1 and unreadable, so
   * the one thing that changes is the colour pair.
   */
  onDark?: boolean;
  /** Beside a page title, a phone shows the chevron alone so the title keeps its line. */
  iconOnPhone?: boolean;
}

const AdminBackButton = ({ onClick, label = 'Back', 'aria-label': ariaLabel, onDark = false, iconOnPhone = false }: Props) => {
  return (
    <Box
      as="button"
      type="button"
      onClick={onClick}
      aria-label={ariaLabel || label}
      display="inline-flex"
      alignItems="center"
      gap={2}
      // The negative margin pulls the icon back to align with body text
      // below, but only where the parent has enough padding to absorb it.
      // If a caller doesn't have that room they can wrap us in a spacer.
      ml={{ base: -2, md: -2 }}
      px={2}
      py={2}
      minH="44px"
      bg="transparent"
      color={onDark ? '#d5cec4' : 'gray.700'}
      border="1px solid transparent"
      borderRadius="sm"
      cursor="pointer"
      transition="all 0.15s"
      _hover={
        onDark
          ? { color: 'white', bg: 'whiteAlpha.200' }
          : { color: 'gray.800', bg: 'gray.100' }
      }
      _active={onDark ? { bg: 'whiteAlpha.300' } : { bg: 'gray.200' }}
      sx={{ WebkitTapHighlightColor: 'transparent' }}
    >
      <Icon as={FaChevronLeft} boxSize={{ base: 3.5, md: 3 }} />
      <Text
        as="span"
        textStyle="tabLabel"
        display={iconOnPhone ? { base: 'none', md: 'inline' } : undefined}
      >
        {label}
      </Text>
    </Box>
  );
};

export default AdminBackButton;
