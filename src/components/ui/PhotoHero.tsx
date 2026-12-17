import { Box, Flex, Image, type ResponsiveValue } from '@chakra-ui/react';
import type { ReactNode } from 'react';
import PageHeader from './PageHeader';
import Reveal from './Reveal';
import { PhotoShade } from './FocusShade';
import { FOOT_TEXT_SHADOW } from './photoShade';
import heroFraming from '../../data/hero-framing.json';
import { softPhoto } from '../../utils/softPhoto';
import { SITE_HEADER_H } from '../siteHeader';
import { pageHeroFallback, pageHeroSrcSet } from '../../utils/heroSrcSet';

/**
 * How every page opens: a wide, short photograph with its title in the middle.
 *
 * THE WORDS STAY ON THE PHOTOGRAPH, centred, and the photograph is a little
 * darker under them (PhotoShade), never blurred. The height is ten
 * percent under what the site always had, 53% of the screen (both the owner's
 * calls, 2026-12-17). HERO_MIN_H is
 * exported for a photograph further down a page that should match.
 *
 * WHERE THE PICTURE SITS is src/data/hero-framing.json, per photograph: `zoom`
 * makes it wider than the page and `pan` slides it (0 shows its left end, 100
 * its right), so the people stand beside the centred words instead of under
 * them; `y` is the height of the crop. The prerender works out the same `sizes`
 * from the same file, or the page would download its largest image twice.
 */
export interface HeroPhoto {
  src: string;
  alt: string;
  /** For a page that shows a different photograph on phones. */
  display?: ResponsiveValue<string>;
}

interface PhotoHeroProps {
  photos: HeroPhoto[];
  eyebrow?: string;
  title: ReactNode;
  lead?: ReactNode;
  /** Wider than the default measure, for a title that is a sentence or two. */
  titleMaxW?: string;
  /** 'left' where the subject stands on the right of the frame. */
  align?: 'center' | 'left';
  /** Only where a page needs a different height from the rest. */
  minH?: ResponsiveValue<string>;
  /** Sits in the top left corner of the photograph. */
  back?: ReactNode;
  /** Under the title. On the photograph too, so light text. */
  children?: ReactNode;
}

interface Frame { zoom: number; pan: number; y: number }
const FRAMING = heroFraming as Record<string, { base: Frame; md: Frame; lg?: Frame } | undefined>;
const PLAIN: Frame = { zoom: 1, pan: 50, y: 50 };

const frameOf = (src: string) => {
  const { base, md, lg = md } = FRAMING[src] ?? { base: PLAIN, md: PLAIN };
  const each = <T,>(f: (frame: Frame) => T) => ({ base: f(base), md: f(md), lg: f(lg) });
  const vw = (f: Frame) => `${Math.round(f.zoom * 100)}vw`;
  return {
    // Kept in step with heroSizes in scripts/prerender-photos.mjs.
    sizes: `(min-width: 62em) ${vw(lg)}, (min-width: 48em) ${vw(md)}, ${vw(base)}`,
    w: each((f) => `${f.zoom * 100}%`),
    left: each((f) => `${-(f.zoom - 1) * f.pan}%`),
    objectPosition: each((f) => `${f.pan}% ${f.y}%`),
  };
};

/** The photograph itself, so a band further down a page matches the opening. */
export const HERO_MIN_H = {
  base: `max(270px, calc(40.5vh - ${SITE_HEADER_H}px))`,
  md: `max(330px, calc(47.7vh - ${SITE_HEADER_H}px))`,
};

const PhotoHero = ({ photos, eyebrow, title, lead, titleMaxW, align = 'center', minH = HERO_MIN_H, back, children }: PhotoHeroProps) => (
  <Box bg="white" pt={`${SITE_HEADER_H}px`}>
    <Flex
      position="relative"
      // A minimum, with the words in flow: where they do not fit (a 320px
      // phone), the photograph grows instead of clipping them.
      minH={minH}
      overflow="hidden"
      bg="#2b2520"
      align="center"
      justify={align === 'center' ? 'center' : 'flex-start'}
    >
      {photos.map((photo) => (
        <Image
          key={photo.src}
          src={pageHeroFallback(photo.src)}
          srcSet={pageHeroSrcSet(photo.src)}
          alt={photo.alt}
          display={photo.display}
          position="absolute"
          top={0}
          h="100%"
          maxW="none"
          objectFit="cover"
          {...frameOf(photo.src)}
          // style, not a style prop: Chakra mangles a data URI.
          style={{ backgroundImage: softPhoto(photo.src), backgroundSize: 'cover' }}
          backgroundPosition={frameOf(photo.src).objectPosition}
          fetchPriority="high"
          // It eases back by a few percent as the page opens, then is still.
          sx={{
            '@keyframes heroSettle': { from: { transform: 'scale(1.06)' }, to: { transform: 'none' } },
            '@media (prefers-reduced-motion: no-preference)': {
              animation: 'heroSettle 2.6s cubic-bezier(0.16, 1, 0.3, 1) both',
            },
          }}
        />
      ))}
      <PhotoShade words={align} />
      {back && (
        <Box position="absolute" left={{ base: 4, md: 8, lg: 12 }} top={{ base: 3, md: 5 }} zIndex={2}>
          {back}
        </Box>
      )}
      <Box position="relative" px={{ base: 6, md: align === 'left' ? '7vw' : 12 }} py={{ base: back ? 14 : 10, md: 12 }} maxW="100%">
        {/* `immediate`: it fades in on arrival, not on scroll. */}
        <Reveal immediate from={{ opacity: 0 }} duration={1}>
          <Box textShadow={FOOT_TEXT_SHADOW}>
            <PageHeader onDark align={align} eyebrow={eyebrow} title={title} lead={lead} titleMaxW={titleMaxW}>
              {children}
            </PageHeader>
          </Box>
        </Reveal>
      </Box>
    </Flex>
  </Box>
);

export default PhotoHero;
