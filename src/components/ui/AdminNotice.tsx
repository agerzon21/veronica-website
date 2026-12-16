import { Box, type BoxProps } from '@chakra-ui/react';

const TONES = {
  error: { bg: 'red.50', borderColor: 'red.200', color: 'red.700' },
  warn: { bg: 'orange.50', borderColor: 'orange.200', color: 'orange.800' },
} as const;

/** The strip a page shows when something did not load, or needs attention first. */
const AdminNotice = ({ tone = 'error', children, ...rest }: BoxProps & { tone?: keyof typeof TONES }) => (
  <Box role={tone === 'error' ? 'alert' : undefined} border="1px solid" borderRadius="md" px={4} py={3} mb={4} fontSize="sm" {...TONES[tone]} {...rest}>
    {children}
  </Box>
);

export default AdminNotice;
