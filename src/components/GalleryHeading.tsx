/**
 * The words on the cover of a client's gallery, for the admin's "What the
 * client sees" preview: the masthead (galleryMasthead()), the italic line and
 * the "Available until" date, set the way ClientGalleryOpening sets them.
 *
 * Its own module (2026-10-19) so the admin chunk does not pull in the whole
 * gallery to show it. The cover itself moved to ClientGalleryOpening on
 * 2026-12-17; this preview follows it.
 */

import { Box, Text } from '@chakra-ui/react';

/**
 * Format the gallery expiration date. Same UTC-safe idiom used
 * elsewhere in the app (see ClientPortalView.formatDate) so the
 * displayed day matches what Veronika typed regardless of the
 * viewer's timezone.
 */
export function formatGalleryExpiry(iso: string): string {
  const datePart = iso.split('T')[0];
  const [y, m, d] = datePart.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

/** A small espresso card with the masthead and line, then the date below it. */
export function GalleryCoverPreview({
  masthead,
  line,
  expiresAt,
}: {
  masthead: string;
  line: string;
  expiresAt?: string | null;
}) {
  return (
    <Box textAlign="center">
      <Box bg="#2a241e" color="white" borderRadius="2px" px={5} pt={6} pb={5} mx="auto" maxW="22rem">
        <Text
          fontFamily="heading"
          fontWeight="300"
          textTransform="uppercase"
          letterSpacing="0.02em"
          lineHeight="0.95"
          fontSize="2.25rem"
          sx={{ textWrap: 'balance', fontVariantNumeric: 'lining-nums' }}
        >
          {masthead}
        </Text>
        <Box h="1px" bg="rgba(255,255,255,.55)" my={3} />
        <Text fontSize="9px" letterSpacing="0.3em" textTransform="uppercase" opacity={0.85}>
          Private gallery
        </Text>
        <Text fontFamily="heading" fontStyle="italic" fontSize="lg" mt={4}>
          {line}
        </Text>
      </Box>
      {expiresAt && (
        <Box mt={4}>
          <Text fontSize="10px" letterSpacing="0.26em" textTransform="uppercase" color="brand.accentText">
            Available until
          </Text>
          <Text fontFamily="heading" fontSize="1.4rem" lineHeight="1.2" color="gray.800" mt={1}>
            {formatGalleryExpiry(expiresAt)}
          </Text>
        </Box>
      )}
    </Box>
  );
}
