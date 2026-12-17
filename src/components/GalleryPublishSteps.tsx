import { Box, Flex, Grid, Icon, Text } from '@chakra-ui/react';
import { LineCheck } from '../icons/adminLine';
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
 * does it. Short on a phone, so her photographs start on the first screen.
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
      borderColor="gray.200"
      borderRadius="lg"
      p={{ base: 4, md: 6 }}
      data-testid="publish-steps"
    >
      <Text as="h2" textStyle="adminSection" mb={{ base: 1, lg: 4 }}>
        {s.heading}
      </Text>
      <Grid templateColumns={{ base: 'minmax(0, 1fr)', lg: 'repeat(4, minmax(0, 1fr))' }} gap={{ base: 0, lg: 6 }}>
        <Step
          n={1}
          title={s.addTitle}
          note={s.addBody}
          action={driveFolderId ? (
            <CTAButton href={`https://drive.google.com/drive/folders/${driveFolderId}`} variant="outline" size="sm" aria-label={s.openDrive}>
              {s.openDriveShort}
            </CTAButton>
          ) : undefined}
        />
        <Step
          n={2}
          title={s.syncTitle}
          note={syncSummary ?? s.syncBody}
          action={
            <Box data-testid="step-sync">
              <CTAButton onClick={onSync} variant="outline" size="sm" isLoading={syncing} isDisabled={!driveConnected} aria-label={t.gallery.syncFromDrive}>
                {s.syncShort}
              </CTAButton>
            </Box>
          }
        />
        <Step
          n={3}
          title={s.reviewTitle}
          done={draftCount === 0}
          status={draftCount > 0 ? t.gallery.draftsWaitingTitle(draftCount) : s.reviewNone}
          note={draftCount > 0 ? s.reviewBody : undefined}
          action={draftCount > 0 ? (
            <CTAButton onClick={onReviewDrafts} variant="solid" size="sm" aria-label={t.gallery.draftsWaitingAction}>{s.reviewShort}</CTAButton>
          ) : undefined}
        />
        <Step
          n={4}
          title={s.siteTitle}
          done={siteDone}
          status={<Box as="span" color={line.color} data-testid="step-site-line">{line.text}</Box>}
          note={!siteDone && !building ? s.siteBody : undefined}
          action={!siteDone && !building ? (
            <Box data-testid="step-update">
              <CTAButton onClick={site.run} variant="solid" size="sm" isLoading={site.busy} isDisabled={status === null} aria-label={t.rebuild.action}>
                {t.rebuild.actionShort}
              </CTAButton>
            </Box>
          ) : undefined}
        >
          {building && <Box mt={2}><SiteUpdateBar progress={site.progress} /></Box>}
        </Step>
      </Grid>
    </Box>
  );
}

/** One numbered step: a row with its button at the end on a phone, a column on a computer, where there is room to explain. */
function Step({
  n,
  title,
  done = false,
  status,
  note,
  action,
  children,
}: {
  n: number;
  title: string;
  done?: boolean;
  /** Where it stands, shown at every width. */
  status?: React.ReactNode;
  /** What it does. A phone leaves it out. */
  note?: string;
  action?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <Flex
      direction={{ base: 'row', lg: 'column' }}
      align={{ base: 'center', lg: 'flex-start' }}
      gap={3}
      py={{ base: 3, lg: 0 }}
      borderTop={{ base: n > 1 ? '1px solid' : 'none', lg: 'none' }}
      borderColor="gray.100"
    >
      <Flex
        boxSize="32px"
        borderRadius="full"
        align="center"
        justify="center"
        flexShrink={0}
        fontSize="sm"
        fontWeight="500"
        bg={done ? '#e6f2ea' : 'admin.tint'}
        color={done ? '#1d6139' : 'brand.accentText'}
      >
        {done ? <Icon as={LineCheck} boxSize="17px" /> : n}
      </Flex>
      <Box flex={{ base: 1, lg: 'none' }} minW={0}>
        <Text fontWeight="500" color="gray.800" lineHeight="1.35">{title}</Text>
        {status && <Text fontSize="sm" color="gray.600" lineHeight="1.4" mt={0.5}>{status}</Text>}
        {note && <Text fontSize="sm" color="gray.500" lineHeight="1.5" mt={1} display={{ base: 'none', lg: 'block' }}>{note}</Text>}
        {children}
      </Box>
      {action && <Box flexShrink={0} mt={{ lg: 'auto' }}>{action}</Box>}
    </Flex>
  );
}
