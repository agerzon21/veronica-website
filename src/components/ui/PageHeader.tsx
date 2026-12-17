import { Box, VStack, Text } from '@chakra-ui/react';
import type { ReactNode } from 'react';

/**
 * The one page header. Eyebrow → rule → title → lead.
 *
 * There was a PageHeader before this one, at src/components/PageHeader.tsx,
 * with zero imports, an earlier attempt at this that never got adopted. It is
 * deleted; this replaces it and is actually wired up.
 *
 * WHY IT EXISTS
 * Ten public pages each hand-rolled this block. The eyebrow appeared at four
 * letter-spacings and four sizes; the title was uppercase-tracked on Contact,
 * sentence case on Journal, a third ramp on Gallery, and hidden offscreen on
 * About. The 1px gold rule was 40px wide on nine pages and 35px on eleven
 * and sat ABOVE the title on five, BELOW it on three.
 *
 * THE RULE GOES ABOVE THE TITLE, always, directly under the eyebrow, so it
 * reads as the eyebrow's underline. That is the arrangement Alex singled out on
 * Journal as the one that looked right.
 *
 * ON DARK
 * `onDark` switches the eyebrow and the text to white. It is
 * a single flag rather than colour props because every page that got to pick
 * its own colours is how the drift started.
 */

interface PageHeaderProps {
  /** Small gold label above the rule. Optional, 404 has none. */
  eyebrow?: string;
  /** The h1. Sentence case; the token never uppercases it. */
  title: ReactNode;
  /** One paragraph under the title. Optional. */
  lead?: ReactNode;
  /** Over a photograph or dark panel. */
  onDark?: boolean;
  /** Left-aligns instead of centring. Gallery category headers use this. */
  align?: 'center' | 'left';
  /** Render the title as something other than h1, item pages that already have one. */
  as?: 'h1' | 'h2' | 'p';
  /** Step down to contentTitle: journal posts, policies, photo pages. */
  size?: 'page' | 'content';
  /** Home only, where the eyebrow is her name rather than a label. */
  largeEyebrow?: boolean;
  /** A longer measure, for a title that is a sentence or two. */
  titleMaxW?: string;
  children?: ReactNode;
}

const PageHeader = ({
  eyebrow,
  title,
  lead,
  onDark = false,
  align = 'center',
  as = 'h1',
  size = 'page',
  titleMaxW,
  largeEyebrow = false,
  children,
}: PageHeaderProps) => {
  const centred = align === 'center';
  // On a phone's photograph there is room for the title and nothing above it.
  const label = onDark ? { base: 'none', md: 'block' } : undefined;
  return (
    <VStack
      spacing={{ base: 4, md: 5 }}
      align={centred ? 'center' : 'flex-start'}
      textAlign={centred ? 'center' : 'left'}
      w="100%"
    >
      {eyebrow && (
        <Text
          textStyle="eyebrow"
          display={label}
          // White, with the rule under it in gold: the light gold vanished on
          // any photograph with a bright sky or a pale wall behind it.
          color={onDark ? 'white' : undefined}
          {...(largeEyebrow ? { fontSize: { base: '1rem', md: '1.125rem' }, letterSpacing: '0.26em', marginRight: '-0.26em' } : {})}
        >
          {eyebrow}
        </Text>
      )}

      {/* One width, one placement. Not a per-page decision any more. */}
      {(eyebrow || !onDark) && <Box w="40px" h="1px" bg="brand.accent" display={label} />}

      <Text
        as={as}
        textStyle={size === 'page' ? 'pageTitle' : 'contentTitle'}
        color={onDark ? 'white' : undefined}
        // ch rather than px: the measure should follow the type size, and this
        // replaces six different pixel widths that were all approximating it.
        maxW={titleMaxW ?? (size === 'page' ? '18ch' : '24ch')}
        m={0}
        sx={{ textWrap: 'balance' }}
      >
        {title}
      </Text>

      {lead && (
        <Text
          textStyle="bodyLead"
          color={onDark ? 'whiteAlpha.900' : undefined}
          maxW="46ch"
          sx={{ textWrap: 'balance' }}
        >
          {lead}
        </Text>
      )}

      {children}
    </VStack>
  );
};

export default PageHeader;
