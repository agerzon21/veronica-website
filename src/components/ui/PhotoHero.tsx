import { Box, Image, type ResponsiveValue } from '@chakra-ui/react';
import type { ReactNode } from 'react';
import PageHeader from './PageHeader';
import Reveal from './Reveal';
import { SITE_HEADER_H } from '../siteHeader';
import { pageHeroFallback, pageHeroSrcSet } from '../../utils/heroSrcSet';

/**
 * How every page opens: a photograph in full colour, then its title on white.
 *
 * NOTHING IS PRINTED OVER THE PHOTOGRAPH. Until 2026-12 each page laid a
 * 45 to 50% black film over its hero so white type could sit on it, which
 * greyed the one thing the site is selling and put the words across faces. The
 * words moved down and the film went. The eyebrow, gold rule and title are the
 * same PageHeader as before, in the same order.
 *
 * One height for every page (the owner's rule). It is the height of the
 * PHOTOGRAPH: the box starts below the fixed header, not behind it.
 *
 * The <img> keeps the srcset and sizes the prerender preloads. If one changes
 * here, change it there, or the page downloads its largest image twice.
 */
export interface HeroPhoto {
  src: string;
  alt: string;
  position?: ResponsiveValue<string>;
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
  /** Sits at the top left of the words, level with the eyebrow. */
  back?: ReactNode;
  /** Under the title. */
  children?: ReactNode;
}

const PhotoHero = ({ photos, eyebrow, title, lead, titleMaxW, back, children }: PhotoHeroProps) => (
  <Box bg="white" pt={`${SITE_HEADER_H}px`}>
    <Box h={{ base: '38vh', md: '54vh' }} minH={{ base: '240px', md: '340px' }} overflow="hidden" bg="brand.surfaceSunken">
      {photos.map((photo) => (
        <Image
          key={photo.src}
          src={pageHeroFallback(photo.src)}
          srcSet={pageHeroSrcSet(photo.src)}
          sizes="100vw"
          alt={photo.alt}
          display={photo.display}
          w="100%"
          h="100%"
          objectFit="cover"
          objectPosition={photo.position ?? 'center'}
          fetchPriority="high"
        />
      ))}
    </Box>
    <Box position="relative" px={{ base: 6, md: 12 }} pt={{ base: 10, md: 14 }}>
      {back && (
        <Box position="absolute" left={{ base: 4, md: 8, lg: 12 }} top={{ base: '30px', md: '46px' }} zIndex={1}>
          {back}
        </Box>
      )}
      {/* `immediate`: it fades in on arrival, not on scroll. */}
      <Reveal immediate from={{ opacity: 0, y: 16 }} duration={0.8}>
        <PageHeader eyebrow={eyebrow} title={title} lead={lead} titleMaxW={titleMaxW}>
          {children}
        </PageHeader>
      </Reveal>
    </Box>
  </Box>
);

export default PhotoHero;
