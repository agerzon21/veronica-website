import { Box, HStack, Icon, Text } from '@chakra-ui/react';
import type { IconType } from 'react-icons';

/**
 * One segment of a segmented control: the AI panel's Summary / Reply /
 * Assistant strip.
 *
 * Restyled 2026-12-17 (Alex: the panel "still looks old and outdated") from a
 * row of underlined tabs to the admin's darkroom look: segments sit in a warm
 * track (SubTabTrack below) and the chosen one is an espresso pill with cream
 * words and a gold icon, the same treatment as the chosen item in the phone's
 * bottom bar. Full-width segments; 44px tall on a phone, 38px on a computer.
 */
export default function SubTabButton({
  active,
  icon,
  label,
  onClick,
  disabled = false,
  badge,
  'aria-label': ariaLabel,
  testId,
}: {
  active: boolean;
  icon: IconType;
  label: string;
  onClick: () => void;
  /** Rendered muted and inert. Used for a tab with nothing in it yet. */
  disabled?: boolean;
  /** Small marker after the label, e.g. that a draft is waiting. */
  badge?: React.ReactNode;
  'aria-label'?: string;
  testId?: string;
}) {
  return (
    <Box
      as="button"
      type="button"
      onClick={disabled ? undefined : onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      aria-current={active ? 'true' : undefined}
      data-testid={testId}
      flex="1 1 0"
      minW={0}
      px={2}
      h={{ base: '44px', md: '38px' }}
      bg={active ? 'admin.ink' : 'transparent'}
      color={active ? 'admin.cream' : 'gray.600'}
      border="none"
      borderRadius="full"
      boxShadow={active ? '0 1px 2px rgba(29, 26, 23, 0.25), 0 6px 14px -8px rgba(29, 26, 23, 0.5)' : 'none'}
      cursor={disabled ? 'default' : 'pointer'}
      opacity={disabled ? 0.45 : 1}
      transition="background 0.2s ease, color 0.2s ease, box-shadow 0.2s ease"
      sx={{
        WebkitTapHighlightColor: 'transparent',
        '@media (hover: hover)': {
          '&:hover': active || disabled ? {} : { color: 'gray.800', bg: 'rgba(255, 255, 255, 0.7)' },
        },
      }}
      _focusVisible={{ outline: '2px solid', outlineColor: 'brand.accent', outlineOffset: '2px' }}
    >
      <HStack spacing={2} justify="center" minW={0}>
        {/* Words only on a phone: three icons and three labels in ~310px cut
            "Summary" to "Summ...". The words are what she reads. */}
        <Icon as={icon} boxSize={3.5} color={active ? 'admin.gold' : 'gray.500'} flexShrink={0} display={{ base: 'none', md: 'inline-block' }} />
        <Text textStyle="tabLabel" color="inherit" noOfLines={1} minW={0}>
          {label}
        </Text>
        {badge}
      </HStack>
    </Box>
  );
}

/** The warm track the segments sit in. */
export function SubTabTrack({ children, label }: { children: React.ReactNode; label?: string }) {
  return (
    <Box
      role="group"
      aria-label={label}
      display="flex"
      gap="4px"
      p="4px"
      bg="#ece5d8"
      borderRadius="full"
      boxShadow="inset 0 1px 2px rgba(29, 26, 23, 0.08)"
      flex="1"
      minW={0}
    >
      {children}
    </Box>
  );
}
