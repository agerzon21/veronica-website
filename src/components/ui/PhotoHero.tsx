import { Box, Flex, Image, type ResponsiveValue } from '@chakra-ui/react';
import type { ReactNode } from 'react';
import PageHeader from './PageHeader';
import Reveal from './Reveal';
import { FOOT_SHADE, FOOT_TEXT_SHADOW } from './photoShade';
import { SITE_HEADER_H } from '../siteHeader';
import { pageHeroFallback, pageHeroSrcSet } from '../../utils/heroSrcSet';

/**
 * How every page opens: a tall photograph with its title set on it.
 *
 * THE WORDS STAY ON THE PHOTOGRAPH (the owner's rule, 2026-12-17, after a
 * version that moved them onto white underneath). What changed from the
 * original is where they sit and what is under them: the flat 45% black film
 * greyed the whole picture and the title ran across faces. Now the words stand
 * at the foot of the frame on a shade that rises only as far as they do, so
 * the rest of the photograph keeps its own light.
 *
 * One height for every page. It is the height of the PHOTOGRAPH: the box
 * starts below the fixed header, not behind it.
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
  /** 'left' where the subject stands on the right of the frame. */
  align?: 'center' | 'left';
  /** Sits in the top left corner of the photograph. */
  back?: ReactNode;
  /** Under the title. On the photograph too, so light text. */
  children?: ReactNode;
}

const PhotoHero = ({ photos, eyebrow, title, lead, titleMaxW, align = 'center', back, children }: PhotoHeroProps) => (
  <Box bg="white" pt={`${SITE_HEADER_H}px`}>
    <Flex
      position="relative"
      // A minimum, with the words in flow: where they do not fit (a 320px
      // phone), the photograph grows instead of clipping them.
      minH={{ base: 'max(400px, 60vh)', md: 'max(460px, 66vh)' }}
      overflow="hidden"
      bg="#2b2520"
      align="flex-end"
    >
      {photos.map((photo) => (
        <Image
          key={photo.src}
          src={pageHeroFallback(photo.src)}
          srcSet={pageHeroSrcSet(photo.src)}
          sizes="100vw"
          alt={photo.alt}
          display={photo.display}
          position="absolute"
          inset={0}
          w="100%"
          h="100%"
          objectFit="cover"
          objectPosition={photo.position ?? 'center'}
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
      <Box position="absolute" inset={0} bg={FOOT_SHADE} pointerEvents="none" />
      {align === 'left' && (
        <Box
          position="absolute"
          inset={0}
          bg="linear-gradient(90deg, rgba(12,9,5,0.5) 0%, rgba(12,9,5,0.28) 34%, rgba(12,9,5,0) 62%)"
          pointerEvents="none"
        />
      )}
      {back && (
        <Box position="absolute" left={{ base: 4, md: 8, lg: 12 }} top={{ base: 3, md: 5 }} zIndex={2}>
          {back}
        </Box>
      )}
      <Box
        position="relative"
        w="100%"
        px={{ base: 6, md: align === 'left' ? '7vw' : 12 }}
        pt={{ base: 20, md: 24 }}
        pb={{ base: 9, md: 14 }}
        textShadow={FOOT_TEXT_SHADOW}
      >
        {/* `immediate`: it fades in on arrival, not on scroll. */}
        <Reveal immediate from={{ opacity: 0, y: 16 }} duration={0.8}>
          <PageHeader onDark align={align} eyebrow={eyebrow} title={title} lead={lead} titleMaxW={titleMaxW}>
            {children}
          </PageHeader>
        </Reveal>
      </Box>
    </Flex>
  </Box>
);

export default PhotoHero;
