import { Box, Flex, HStack, Text } from '@chakra-ui/react';
import type { ReactNode } from 'react';
import FaSyncAlt from '../../icons/fa/FaSyncAlt';
import AdminBackButton from './AdminBackButton';
import AdminIconButton from './AdminIconButton';

interface Props {
  title: ReactNode;
  /** The count or the one line that says what the page is for. */
  sub?: ReactNode;
  /** Drill-in screens, which have no tab strip, carry their way out beside the title. */
  onBack?: () => void;
  backLabel?: string;
  onRefresh?: () => void;
  refreshLabel?: string;
  /** Actions, right of the title on every width. The main one goes last. */
  children?: ReactNode;
}

/**
 * The one header every admin page opens with. It was written out by hand on
 * fifteen pages, each with its own spacing, so the title moved when Vero moved.
 */
const AdminPageHeader = ({ title, sub, onBack, backLabel, onRefresh, refreshLabel, children }: Props) => {
  return (
  // Wraps before it breaks a word: "Сообщения" beside three controls on a phone.
  <Flex align="center" justify="space-between" flexWrap="wrap" columnGap={3} rowGap={2} mb={{ base: 4, md: 6 }}>
    <Flex align={sub ? 'flex-start' : 'center'} gap={{ base: 0, md: 2 }} flex="1 1 0" minW="min-content">
      {onBack && (
        // The button pulls itself 8px left to line its chevron up; this is what it pulls against.
        <Box pl={2} flexShrink={0}>
          <AdminBackButton onClick={onBack} label={backLabel} iconOnPhone />
        </Box>
      )}
      <Box minW="min-content">
        <Text as="h1" textStyle="adminTitle" m={0}>
          {title}
        </Text>
        {sub && (
          <Text fontSize="sm" color="gray.500" mt={0.5}>
            {sub}
          </Text>
        )}
      </Box>
    </Flex>
    {(children || onRefresh) && (
      <HStack spacing={{ base: 1, md: 2 }} flexShrink={0}>
        {onRefresh && <AdminIconButton icon={FaSyncAlt} label={refreshLabel || 'Refresh'} onClick={onRefresh} />}
        {children}
      </HStack>
    )}
  </Flex>
  );
};

export default AdminPageHeader;
