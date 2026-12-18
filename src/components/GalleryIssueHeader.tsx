import { Box, Flex, Text } from '@chakra-ui/react';
import { Link } from 'react-router-dom';
import { GALLERY_COMING_SOON, type GalleryCategory } from '../data/gallery-categories';
import { GALLERIES, coverOf, issueNo } from '../data/gallery-issues';
import { gridSrcSet } from '../utils/gridSrcSet';
import { SITE_HEADER_H } from './siteHeader';

/**
 * The top of a gallery's own page (2026-12-17): it opens on the same magazine
 * cover that was clicked on /gallery, so going in reads as opening that issue.
 *
 * On a computer the cover stands as a print on the left and the page is set
 * beside it: the issue number, the title, its line, how many photographs, and
 * the other issues to turn to. On a phone the cover fills most of the first
 * screen, as on /gallery, with the other issues in a row under it.
 */
interface Props {
  category: GalleryCategory;
  /** Null while the list is loading. */
  count: number | null;
  back: { label: string; onClick: () => void };
}

const shade = 'linear-gradient(rgba(15,12,9,.42), rgba(15,12,9,0) 30%, rgba(15,12,9,0) 50%, rgba(15,12,9,.7))';

const Cover = ({ category, count, phone }: { category: GalleryCategory; count: number | null; phone: boolean }) => {
  const g = GALLERIES.find((x) => x.key === category);
  const cover = coverOf(category);
  if (!g || !cover) return null;
  const mast = `min(16cqw, ${(118 / g.title.length).toFixed(2)}cqw)`;
  return (
    <Box position="relative" overflow="hidden" color="white" bg={cover.tint} sx={{ containerType: 'inline-size' }} w="100%" h="100%">
      <Box
        as="img"
        src={cover.src}
        srcSet={gridSrcSet(cover.src, cover.width)}
        sizes={phone ? '100vw' : '(min-width: 62em) 460px, 40vw'}
        alt=""
        position="absolute"
        inset={0}
        w="100%"
        h="100%"
        objectFit="cover"
        objectPosition={cover.focus}
        fetchPriority="high"
      />
      <Box position="absolute" inset={0} bg={shade} />
      <Text
        aria-hidden="true"
        position="absolute"
        left={0}
        right={0}
        top={phone ? '3.5%' : '4.5%'}
        textAlign="center"
        fontFamily="heading"
        fontWeight="300"
        lineHeight="0.9"
        letterSpacing="0.02em"
        textTransform="uppercase"
        whiteSpace="nowrap"
        sx={{ fontSize: mast }}
      >
        {g.title}
      </Text>
      <Flex
        aria-hidden="true"
        position="absolute"
        left="6%"
        right="6%"
        justify="space-between"
        whiteSpace="nowrap"
        borderTop="1px solid rgba(255,255,255,.55)"
        pt="8px"
        fontSize="clamp(8px, 2.5cqw, 10px)"
        letterSpacing="0.26em"
        textTransform="uppercase"
        sx={{ top: `calc(${phone ? '3.5%' : '4.5%'} + ${mast} * .9 + 12px)` }}
      >
        <span>No. {issueNo(category)}</span>
        <span>Vero Photography</span>
        <span>{count ? `${count} photographs` : ''}</span>
      </Flex>
      {phone && (
        <Box position="absolute" left="8%" right="8%" bottom="22px" textAlign="center" textShadow="0 1px 14px rgba(0,0,0,.45)">
          <Text fontFamily="heading" fontStyle="italic" fontSize="1.35rem" lineHeight="1.25">
            {g.line}
          </Text>
          <Text mt={3} fontSize="10px" letterSpacing="0.26em" textTransform="uppercase" color="rgba(255,255,255,.85)">
            Scroll for the photographs
          </Text>
        </Box>
      )}
    </Box>
  );
};

/** The other issues, numbered, one tap away. */
const OtherIssues = ({ category, phone }: { category: GalleryCategory; phone: boolean }) => {
  const others = GALLERIES.filter((g) => g.key !== category && !GALLERY_COMING_SOON.includes(g.key) && coverOf(g.key));
  return (
    <Box as="nav" aria-label="Other galleries">
      <Text fontSize="10px" letterSpacing="0.26em" textTransform="uppercase" color="brand.accentText" mb={phone ? 3 : 4}>
        Also in the collection
      </Text>
      <Flex
        gap={phone ? 2 : 0}
        direction={phone ? 'row' : 'column'}
        overflowX={phone ? 'auto' : 'visible'}
        mx={phone ? -4 : 0}
        px={phone ? 4 : 0}
        sx={phone ? { scrollbarWidth: 'none', '&::-webkit-scrollbar': { display: 'none' } } : undefined}
      >
        {others.map((g) => (
          <Flex
            key={g.key}
            as={Link}
            to={`/gallery/${g.key}`}
            align="baseline"
            gap={3}
            flexShrink={0}
            py={phone ? 2 : 2.5}
            px={phone ? 4 : 0}
            borderRadius={phone ? 'full' : 0}
            border={phone ? '1px solid' : 'none'}
            borderBottom="1px solid"
            borderColor={phone ? '#d9cfbe' : '#e4dccd'}
            color="gray.700"
            transition="color 0.25s, padding 0.25s"
            _hover={{ color: 'brand.accentText', pl: phone ? 4 : 2, textDecoration: 'none' }}
          >
            <Text as="span" fontFamily="heading" fontSize={phone ? '0.95rem' : '1.05rem'} color="brand.accentText" sx={{ fontVariantNumeric: 'lining-nums' }}>
              {issueNo(g.key)}
            </Text>
            <Text as="span" fontFamily="heading" fontSize={phone ? '1.05rem' : '1.35rem'} whiteSpace="nowrap">
              {g.title}
            </Text>
          </Flex>
        ))}
      </Flex>
    </Box>
  );
};

export default function GalleryIssueHeader({ category, count, back }: Props) {
  const g = GALLERIES.find((x) => x.key === category);
  if (!g) return null;
  return (
    <Box bg="#f4f0e9" data-testid="gallery-issue-header">
      {/* Phone: the cover, then the other issues. */}
      <Box display={{ base: 'block', md: 'none' }} pt={`${SITE_HEADER_H}px`}>
        <Box h={`calc(86svh - ${SITE_HEADER_H}px)`} minH="460px">
          <Cover category={category} count={count} phone />
        </Box>
        <Text as="h1" position="absolute" w="1px" h="1px" overflow="hidden" sx={{ clip: 'rect(0 0 0 0)' }}>
          {g.title}
        </Text>
        <Box px={4} pt={5} pb={2}>
          <OtherIssues category={category} phone />
        </Box>
      </Box>

      {/* Computer: the cover as a print, the page set beside it. */}
      <Flex
        display={{ base: 'none', md: 'flex' }}
        maxW="1180px"
        mx="auto"
        px={{ md: 8, lg: 12 }}
        pt={`${SITE_HEADER_H + 48}px`}
        pb={14}
        gap={{ md: 10, lg: 20 }}
        align="center"
      >
        <Box
          flex="none"
          w={{ md: '38vw', lg: '420px' }}
          maxW="460px"
          sx={{ aspectRatio: '0.77', maxHeight: `calc(100svh - ${SITE_HEADER_H + 120}px)` }}
          boxShadow="0 2px 4px rgba(30,24,16,.1), 0 40px 70px -34px rgba(30,24,16,.6)"
        >
          <Cover category={category} count={count} phone={false} />
        </Box>
        <Box flex="1" minW={0} maxW="520px">
          <Flex
            as="button"
            type="button"
            onClick={back.onClick}
            align="center"
            gap={2}
            mb={8}
            fontSize="11px"
            letterSpacing="0.24em"
            textTransform="uppercase"
            color="gray.600"
            _hover={{ color: 'brand.accentText' }}
          >
            &larr; {back.label}
          </Flex>
          <Text fontSize="11px" letterSpacing="0.28em" textTransform="uppercase" color="brand.accentText">
            No. {issueNo(category)} &middot; Vero Photography
          </Text>
          <Text as="h1" fontFamily="heading" fontWeight="300" fontSize={{ md: '4rem', lg: '5.25rem' }} lineHeight="1" color="gray.800" mt={4} mb={0}>
            {g.title}
          </Text>
          <Text fontFamily="heading" fontStyle="italic" fontSize={{ md: '1.35rem', lg: '1.6rem' }} lineHeight="1.35" color="gray.700" mt={5}>
            {g.line}
          </Text>
          <Flex align="center" gap={3} mt={6} fontSize="11px" letterSpacing="0.24em" textTransform="uppercase" color="gray.600">
            <Box w="40px" h="1px" bg="brand.accent" />
            {count ? `${count} photographs below` : 'The photographs are below'}
          </Flex>
          <Box mt={12}>
            <OtherIssues category={category} phone={false} />
          </Box>
        </Box>
      </Flex>
    </Box>
  );
}
