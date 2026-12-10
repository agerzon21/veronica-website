import { Box, Flex, Icon, Text, VStack } from '@chakra-ui/react';
import FaCheck from '../icons/fa/FaCheck';
import FaExternalLinkAlt from '../icons/fa/FaExternalLinkAlt';
import FaSyncAlt from '../icons/fa/FaSyncAlt';
import FaGlobe from '../icons/fa/FaGlobe';
import CTAButton from './ui/CTAButton';
import { useAdminLang } from '../i18n/admin';
import { useSiteUpdate } from './ui/useSiteUpdate';
import { siteUpdateLine, SiteUpdateBar } from './ui/RebuildSiteButton';

/**
 * Getting new photos onto the website, as four steps in order, at the top of
 * the Gallery tab.
 *
 * WHY (2026-12-10). Vero added photos, clicked the controls she could find and
 * still could not tell whether they were on the site. The four things that have
 * to happen were three controls in three places (an icon in the header, a
 * callout, a "Rebuild site" row with "+18" in it), none of them said what came
 * next, and the last one said a published photo was already live when it is
 * not: a photo is served only after a site update copies its file.
 *
 * Each step says what it is, whether it is done, and holds the one button that
 * does it. Mobile first: one column, full-width buttons, nothing side by side.
 */
export default function GalleryPublishSteps({
  adminPassword,
  driveFolderId,
  driveConnected,
  syncing,
  onSync,
  syncSummary,
  draftCount,
  onReviewDrafts,
  refreshToken,
  onLive,
}: {
  adminPassword: string;
  driveFolderId: string | null;
  driveConnected: boolean;
  syncing: boolean;
  onSync: () => void;
  /** What the last sync in this visit did, or null before one. */
  syncSummary: string | null;
  draftCount: number;
  onReviewDrafts: () => void;
  refreshToken: number;
  /** An update just went live: reload the photos so their state follows. */
  onLive: () => void;
}) {
  const { t } = useAdminLang();
  const site = useSiteUpdate({ adminPassword, refreshToken, onLive });
  const { status } = site;
  const building = status?.build.state === 'building';
  const siteDone = !!status && !status.pending && status.build.state === 'idle';
  const line = siteUpdateLine(t, site);
  const s = t.gallery.steps;

  return (
    <Box
      mb={{ base: 4, md: 6 }}
      bg="white"
      border="1px solid"
      borderColor="brand.accentBorder"
      borderRadius="md"
      p={{ base: 4, md: 5 }}
      data-testid="publish-steps"
    >
      <Text fontSize="2xs" fontWeight="500" textTransform="uppercase" letterSpacing="0.2em" color="brand.accentText" mb={3}>
        {s.heading}
      </Text>
      <VStack align="stretch" spacing={0}>
        <Step n={1} title={s.addTitle} last={false}>
          <Text fontSize="sm" color="gray.600" fontWeight="300">{s.addBody}</Text>
          {driveFolderId && (
            <Box mt={2}>
              <CTAButton
                href={`https://drive.google.com/drive/folders/${driveFolderId}`}
                icon={FaExternalLinkAlt}
                variant="ghost"
                size="sm"
              >
                {s.openDrive}
              </CTAButton>
            </Box>
          )}
        </Step>

        <Step n={2} title={s.syncTitle} last={false}>
          <Text fontSize="sm" color="gray.600" fontWeight="300">{syncSummary ?? s.syncBody}</Text>
          <Box mt={2} data-testid="step-sync">
            <CTAButton
              onClick={onSync}
              icon={FaSyncAlt}
              variant="outline"
              size="sm"
              isLoading={syncing}
              loadingText={t.gallery.syncing}
              isDisabled={!driveConnected}
            >
              {t.gallery.syncFromDrive}
            </CTAButton>
          </Box>
        </Step>

        <Step n={3} title={s.reviewTitle} done={draftCount === 0} last={false}>
          <Text fontSize="sm" color={draftCount > 0 ? 'gray.800' : 'gray.600'} fontWeight={draftCount > 0 ? '500' : '300'}>
            {draftCount > 0 ? t.gallery.draftsWaitingTitle(draftCount) : s.reviewNone}
          </Text>
          {draftCount > 0 && (
            <>
              <Text fontSize="xs" color="gray.500" fontWeight="300" mt={0.5}>{s.reviewBody}</Text>
              <Box mt={2}>
                <CTAButton onClick={onReviewDrafts} variant="solid" size="sm">
                  {t.gallery.draftsWaitingAction}
                </CTAButton>
              </Box>
            </>
          )}
        </Step>

        <Step n={4} title={s.siteTitle} done={siteDone} last>
          <Text fontSize="sm" color={line.color} fontWeight={siteDone ? '300' : '500'} data-testid="step-site-line">
            {line.text}
          </Text>
          {building && (
            <Box mt={2}>
              <SiteUpdateBar progress={site.progress} />
            </Box>
          )}
          {!siteDone && !building && (
            <>
              <Text fontSize="xs" color="gray.500" fontWeight="300" mt={0.5}>{s.siteBody}</Text>
              <Box mt={2} data-testid="step-update">
                <CTAButton
                  onClick={site.run}
                  icon={FaGlobe}
                  variant="solid"
                  size="sm"
                  isLoading={site.busy}
                  loadingText={t.rebuild.starting}
                  isDisabled={status === null}
                >
                  {t.rebuild.action}
                </CTAButton>
              </Box>
            </>
          )}
        </Step>
      </VStack>
    </Box>
  );
}

/** One numbered step, with a rail joining it to the next. */
function Step({
  n,
  title,
  done = false,
  last,
  children,
}: {
  n: number;
  title: string;
  done?: boolean;
  last: boolean;
  children: React.ReactNode;
}) {
  return (
    <Flex gap={3} align="stretch">
      <Flex direction="column" align="center" flexShrink={0}>
        <Flex
          w="26px"
          h="26px"
          borderRadius="full"
          align="center"
          justify="center"
          fontSize="xs"
          fontWeight="600"
          bg={done ? 'brand.success' : 'brand.surfaceSunken'}
          color={done ? 'white' : 'brand.accentText'}
          border="1px solid"
          borderColor={done ? 'brand.success' : 'brand.accentBorder'}
        >
          {done ? <Icon as={FaCheck} boxSize={2.5} /> : n}
        </Flex>
        {!last && <Box flex={1} w="1px" bg="brand.accentBorder" my={1} minH="12px" />}
      </Flex>
      <Box flex={1} minW={0} pb={last ? 0 : 4}>
        <Text fontSize="sm" fontWeight="500" color="gray.800" lineHeight="26px">
          {title}
        </Text>
        <Box mt={0.5}>{children}</Box>
      </Box>
    </Flex>
  );
}
