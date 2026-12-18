import { useCallback, useEffect, useRef, useState } from 'react';
import { Box, Flex, Text } from '@chakra-ui/react';
import { Link } from 'react-router-dom';
import LoadingImage from './ui/LoadingImage';
import { gridSrcSet } from '../utils/gridSrcSet';
import { GALLERIES, issueNo } from '../data/gallery-issues';
import ScrollEdges, { useScrollEnds } from './ui/ScrollEdges';
import type { GalleryCategory } from '../data/gallery-categories';

/**
 * "More like this" on a photo page (2026-12-17): a shelf of whole prints, every
 * one at the same height and its own width, so nothing is cropped, each with
 * its title under it in italic serif. It scrolls sideways and snaps to a print;
 * on a computer the two round arrows beside the heading move it, the same
 * arrows as the covers shelf on /gallery. The titles sit UNDER the prints, so
 * a phone, which has no hover, reads them too.
 */
export interface RelatedPhoto {
  id: string;
  category: GalleryCategory;
  url: string;
  alt: string;
  title: string;
  width: number | null;
  height: number | null;
}

/** Print height in CSS px: phone, tablet, computer. */
const H = { base: 240, md: 300, lg: 340 };

/**
 * Ask for 8% more than the print paints, so no print is rasterised 1:1. The
 * same call, and the same number, as the old grid's TILE_SUPERSAMPLE (see
 * scripts/build-grid-variants.mjs for why matching the device pixels exactly
 * loses the supersampling). A print here is exactly H * aspect wide at every
 * viewport, so `sizes` is a fixed width per breakpoint, in em like Chakra's own.
 */
const SUPERSAMPLE = 1.08;
const sizesFor = (aspect: number) => {
  const px = (h: number) => `${Math.ceil(h * aspect * SUPERSAMPLE)}px`;
  return `(min-width: 62em) ${px(H.lg)}, (min-width: 48em) ${px(H.md)}, ${px(H.base)}`;
};

const strip = (t: string) => t.replace(' | Vero Photography', '');

/** `current`: the gallery of the photo page; a print from it needs no issue line. */
export default function RelatedPrints({ photos, current }: { photos: RelatedPhoto[]; current?: GalleryCategory }) {
  const rail = useRef<HTMLDivElement>(null);
  const [ends, setEnds] = useState({ start: true, end: false });
  const more = useScrollEnds(rail, [photos]);

  const sync = useCallback(() => {
    const r = rail.current;
    if (!r) return;
    setEnds({ start: r.scrollLeft < 4, end: r.scrollLeft + r.clientWidth >= r.scrollWidth - 4 });
  }, []);

  useEffect(() => {
    sync();
    window.addEventListener('resize', sync);
    return () => window.removeEventListener('resize', sync);
  }, [sync, photos]);

  const step = (dir: 1 | -1) => {
    const r = rail.current;
    if (!r) return;
    r.scrollBy({ left: dir * r.clientWidth * 0.8, behavior: 'smooth' });
  };

  const arrow = {
    w: '38px',
    h: '38px',
    borderRadius: 'full',
    border: '1px solid #d9cfbe',
    bg: 'white',
    color: '#25211d',
    fontSize: '15px',
    display: 'grid',
    placeItems: 'center',
    transition: 'border-color .2s, opacity .2s',
    _hover: { borderColor: 'brand.accent' },
    _disabled: { opacity: 0.35, cursor: 'default', _hover: { borderColor: '#d9cfbe' } },
  } as const;

  return (
    <Box as="section" aria-labelledby="more-like-this" bg="white" pt={{ base: 12, md: 16 }} pb={{ base: 6, md: 10 }}>
      <Flex maxW="1360px" mx="auto" px={{ base: 5, md: 8, lg: 12 }} align="flex-end" justify="space-between" gap={6}>
        <Box>
          <Text fontSize="11px" letterSpacing="0.28em" textTransform="uppercase" color="brand.accentText">
            Also in the collection
          </Text>
          <Text
            as="h2"
            id="more-like-this"
            fontFamily="heading"
            fontWeight="300"
            fontSize={{ base: '2.25rem', md: '2.9rem' }}
            lineHeight="1"
            color="gray.800"
            mt={3}
            mb={0}
          >
            More like this
          </Text>
        </Box>
        <Flex display={{ base: 'none', md: 'flex' }} gap={2.5} flex="none" pb={1}>
          <Box as="button" type="button" aria-label="Previous photographs" disabled={ends.start} onClick={() => step(-1)} {...arrow}>
            &larr;
          </Box>
          <Box as="button" type="button" aria-label="More photographs" disabled={ends.end} onClick={() => step(1)} {...arrow}>
            &rarr;
          </Box>
        </Flex>
      </Flex>

      <Box position="relative" mt={{ base: 7, md: 10 }}>
      {/* On a phone, arrows on the prints themselves; a computer has them by the heading. */}
      <Box display={{ base: 'block', md: 'none' }}>
        <ScrollEdges target={rail} more={more} labels={{ left: 'Previous photographs', right: 'More photographs' }} height={`${H.base}px`} />
      </Box>
      <Box
        ref={rail}
        onScroll={sync}
        overflowX="auto"
        overflowY="hidden"
        sx={{
          scrollSnapType: 'x mandatory',
          scrollPaddingInline: 'var(--rp-pad)',
          '--rp-pad': 'max(1.25rem, calc((100vw - 1360px) / 2 + 1.25rem))',
          '@media (min-width: 48em)': { '--rp-pad': 'max(2rem, calc((100vw - 1360px) / 2 + 2rem))' },
          '@media (min-width: 62em)': { '--rp-pad': 'max(3rem, calc((100vw - 1360px) / 2 + 3rem))' },
          scrollbarWidth: 'none',
          '&::-webkit-scrollbar': { display: 'none' },
          overscrollBehaviorX: 'contain',
        }}
      >
        <Flex as="ul" listStyleType="none" m={0} gap={{ base: 5, md: 8, lg: 10 }} px="var(--rp-pad)" w="max-content" align="flex-start" pb={8}>
          {photos.map((rp) => {
            const aspect = rp.width && rp.height ? rp.width / rp.height : 1.5;
            const g = GALLERIES.find((x) => x.key === rp.category);
            const w = {
              // A wide print on a phone is held to the screen less a margin,
              // so the whole of it can be seen; it is then a little shorter.
              base: `min(${Math.round(H.base * aspect)}px, calc(100vw - 3.5rem))`,
              md: `${Math.round(H.md * aspect)}px`,
              lg: `${Math.round(H.lg * aspect)}px`,
            };
            return (
              <Box as="li" key={rp.id} flex="none" w={w} sx={{ scrollSnapAlign: 'start' }}>
                <Box
                  as={Link}
                  to={`/photo/${rp.category}/${rp.id}`}
                  display="block"
                  role="group"
                  _hover={{ textDecoration: 'none' }}
                  _focusVisible={{ outline: '2px solid', outlineColor: 'brand.accent', outlineOffset: '4px' }}
                >
                  <Box
                    boxShadow="0 2px 4px rgba(30,24,16,.08), 0 26px 44px -28px rgba(30,24,16,.55)"
                    transition="transform .45s cubic-bezier(.2,.7,.2,1), box-shadow .45s"
                    _groupHover={{ transform: 'translateY(-6px)', boxShadow: '0 2px 4px rgba(30,24,16,.08), 0 38px 54px -30px rgba(30,24,16,.6)' }}
                  >
                    <LoadingImage
                      src={rp.url}
                      srcSet={gridSrcSet(rp.url)}
                      sizes={sizesFor(aspect)}
                      alt={rp.alt}
                      w="100%"
                      sx={{ aspectRatio: `${aspect}` }}
                      imgObjectFit="cover"
                      spinnerSize="sm"
                    />
                  </Box>
                  {rp.category !== current && (
                    <Text mt={4} fontSize="10px" letterSpacing="0.24em" textTransform="uppercase" color="brand.accentText">
                      {g ? `No. ${issueNo(rp.category)} \u00b7 ${g.title}` : rp.category}
                    </Text>
                  )}
                  <Text
                    mt={rp.category !== current ? 1.5 : 4}
                    fontFamily="heading"
                    fontStyle="italic"
                    fontSize={{ base: '1.1rem', md: '1.2rem' }}
                    lineHeight="1.3"
                    color="gray.700"
                    noOfLines={2}
                    transition="color .25s"
                    _groupHover={{ color: 'brand.accentText' }}
                  >
                    {strip(rp.title)}
                  </Text>
                </Box>
              </Box>
            );
          })}
        </Flex>
      </Box>
      </Box>
    </Box>
  );
}
