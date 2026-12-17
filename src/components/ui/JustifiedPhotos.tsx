import { Box, Flex, Image, useBreakpointValue } from '@chakra-ui/react';
import { driveThumbSrcSet, thumbAt } from '../../utils/driveImage';
import { justifyRows, useAspects, type SizedPhoto } from '../../utils/justify';

/** Photographs in full rows at their own shape. See utils/justify. */
export interface RowPhoto extends SizedPhoto {
  alt: string;
}

interface JustifiedPhotosProps {
  photos: RowPhoto[];
  /** Row width over row height: lower means bigger photographs. */
  target: { base: number; lg: number };
  /** How much of the screen's width the block takes on a computer, 0 to 1. */
  share?: number;
  onOpen: (index: number) => void;
}

const WIDTHS = [400, 600, 800, 1200, 1600, 2400, 3200];
const GAP = 4;
/** A lone upright photograph would otherwise run taller than the screen. */
const MAX_ROW_VH = 92;

const JustifiedPhotos = ({ photos, target, share = 1, onOpen }: JustifiedPhotosProps) => {
  const { aspects, learn } = useAspects(photos);
  const wide = useBreakpointValue({ base: false, lg: true }, { ssr: false }) ?? false;
  const rows = justifyRows(aspects, wide ? target.lg : target.base);

  return (
    <Flex direction="column" gap={`${GAP}px`} w="100%">
      {rows.map((row) => {
        const sum = row.reduce((n, i) => n + aspects[i], 0);
        return (
          <Flex
            key={row[0]}
            gap={`${GAP}px`}
            w="100%"
            maxW={wide ? `calc(${MAX_ROW_VH}vh * ${sum.toFixed(3)})` : undefined}
            mx="auto"
          >
            {row.map((i) => (
              <Box
                key={photos[i].url}
                as="button"
                type="button"
                onClick={() => onOpen(i)}
                aria-label={`Open photo ${i + 1} of ${photos.length}`}
                // Width in proportion to shape, so every photograph in the row
                // comes out the same height.
                flex={`${aspects[i]} 1 0%`}
                minW={0}
                aspectRatio={aspects[i]}
                overflow="hidden"
                bg="brand.surfaceSunken"
                cursor="zoom-in"
                _focusVisible={{ outline: '3px solid', outlineColor: 'brand.accent', outlineOffset: '-3px' }}
                sx={{
                  WebkitTapHighlightColor: 'transparent',
                  '& > img': { transition: 'transform 1.4s cubic-bezier(0.22, 1, 0.36, 1)' },
                  '@media (hover: hover)': { '&:hover > img': { transform: 'scale(1.03)' } },
                }}
              >
                <Image
                  src={thumbAt(photos[i].url, 800, true)}
                  srcSet={driveThumbSrcSet(photos[i].url, WIDTHS, true)}
                  sizes={`${Math.ceil(((wide ? share : 1) * 100 * aspects[i]) / sum)}vw`}
                  alt={photos[i].alt}
                  loading="lazy"
                  decoding="async"
                  w="100%"
                  h="100%"
                  objectFit="cover"
                  display="block"
                  onLoad={(e) => learn(photos[i].url, e.currentTarget)}
                />
              </Box>
            ))}
          </Flex>
        );
      })}
    </Flex>
  );
};

export default JustifiedPhotos;
