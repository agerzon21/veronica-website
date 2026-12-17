import { LineRefresh } from '../../icons/adminLine';
import { Box, HStack, Text, VStack } from '@chakra-ui/react';
import CTAButton from './CTAButton';
import { useAdminLang, type AdminT } from '../../i18n/admin';
import { useSiteUpdate, type SiteUpdateNotice } from './useSiteUpdate';

/**
 * "Update website": starts a site build and shows it running until it is live.
 *
 * Used on Journal and Integrations, and by the Gallery tab's steps card
 * through the same hook. Three states, each said plainly: nothing waiting,
 * something waiting (with what), and an update running (with a bar), plus a
 * stalled update that says so instead of looking finished. See useSiteUpdate
 * for why the state comes from the server and not from the click.
 */
const RebuildSiteButton = ({
  adminPassword,
  compact = false,
  refreshToken = 0,
  onLive,
}: {
  adminPassword: string;
  compact?: boolean;
  refreshToken?: number;
  onLive?: () => void;
}) => {
  const { t } = useAdminLang();
  const site = useSiteUpdate({ adminPassword, refreshToken, onLive });
  const { status } = site;
  const building = status?.build.state === 'building';

  const button = (
    <CTAButton
      onClick={site.run}
      icon={LineRefresh}
      variant={status?.pending || status?.build.state === 'stalled' ? 'solid' : 'ghost'}
      size="sm"
      isLoading={site.busy || building}
      isDisabled={status === null || (!status.pending && status.build.state === 'idle')}
      loadingText={building ? t.rebuild.actionShort : t.rebuild.starting}
    >
      <Box as="span" display={{ base: 'none', sm: 'inline' }}>{t.rebuild.action}</Box>
      <Box as="span" display={{ base: 'inline', sm: 'none' }}>{t.rebuild.actionShort}</Box>
    </CTAButton>
  );

  const line = siteUpdateLine(t, site);
  const body = (
    <>
      <Text fontSize="xs" color={line.color} fontWeight="400" maxW={{ base: '100%', md: '52ch' }} data-testid="site-update-line">
        {line.text}
      </Text>
      {building && <SiteUpdateBar progress={site.progress} />}
    </>
  );

  if (compact) {
    return (
      <VStack align="stretch" spacing={2}>
        <HStack spacing={3} align="center" wrap="wrap">
          {button}
        </HStack>
        {body}
      </VStack>
    );
  }

  return (
    <VStack align="stretch" spacing={3}>
      <Text fontSize="sm" color="gray.500" fontWeight="400" maxW="52ch">
        {t.rebuild.subtitle}
      </Text>
      <Box>{button}</Box>
      {body}
    </VStack>
  );
};

/** The status sentence, shared with the Gallery steps card. */
export function siteUpdateLine(
  t: AdminT,
  site: ReturnType<typeof useSiteUpdate>,
): { text: string; color: string } {
  const { status, notice } = site;
  if (status?.build.state === 'building') {
    return {
      text: t.rebuild.building(Math.floor(site.elapsedSeconds / 60), Math.round(site.typicalSeconds / 60)),
      color: 'brand.accentText',
    };
  }
  const n = noticeLine(t, notice);
  if (n) return n;
  if (status === null) return { text: t.rebuild.checking, color: 'gray.500' };
  if (status.build.state === 'stalled') return { text: t.rebuild.stalled, color: 'red.500' };
  if (!status.pending) return { text: t.rebuild.upToDate, color: 'green.600' };
  return {
    text:
      status.delta && (status.delta.photos !== 0 || status.delta.journal !== 0)
        ? t.rebuild.waiting(status.delta.photos, status.delta.journal)
        : t.rebuild.waitingEdits,
    color: 'brand.accentText',
  };
}

function noticeLine(t: AdminT, notice: SiteUpdateNotice | null): { text: string; color: string } | null {
  if (!notice) return null;
  switch (notice.kind) {
    case 'done':
      return { text: t.rebuild.upToDate, color: 'green.600' };
    case 'nothing':
      return { text: t.rebuild.nothingToDo, color: 'gray.500' };
    case 'cooldown':
      return { text: t.rebuild.cooldown(notice.seconds), color: 'red.500' };
    case 'needsSetup':
      return { text: t.rebuild.needsSetup, color: 'red.500' };
    case 'failed':
      return { text: notice.error || t.rebuild.failed, color: 'red.500' };
    default:
      return null;
  }
}

/** The bar under a running update. Fills on time, finishes only when live. */
export function SiteUpdateBar({ progress }: { progress: number }) {
  return (
    <Box
      h="6px"
      w="100%"
      maxW={{ base: '100%', md: '420px' }}
      bg="brand.surfaceSunken"
      borderRadius="full"
      overflow="hidden"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(progress * 100)}
      data-testid="site-update-bar"
    >
      <Box h="100%" w={`${Math.max(4, Math.round(progress * 100))}%`} bg="brand.accent" transition="width 1s linear" />
    </Box>
  );
}

export default RebuildSiteButton;
