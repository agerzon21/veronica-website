import { useCallback, useEffect, useState } from 'react';
import { Box, Flex, Spinner, Switch, Text, VStack, useToast } from '@chakra-ui/react';
import AdminPageHeader from './ui/AdminPageHeader';
import AdminCard from './ui/AdminCard';
import AdminNotice from './ui/AdminNotice';
import CTAButton from './ui/CTAButton';
import { LineBell, LineCheck, LineRefresh } from '../icons/adminLine';
import { useAdminLang } from '../i18n/admin';
import {
  currentSubscription,
  disablePush,
  enablePush,
  isIOS,
  isStandalone,
  loadPushState,
  permission,
  pushSupport,
  savePushPrefs,
  sendTestPush,
  pushServerReady,
  type PushCategories,
  type PushState,
} from '../utils/adminPush';

/**
 * Admin, More, Notifications (2026-12-18). Alex: "make sure you can control
 * the notification settings from within /admin, the app itself."
 *
 * Two layers, and the page keeps them apart:
 *   - THIS DEVICE: whether it may show notifications at all (the browser's
 *     permission, and a subscription the server knows about). Turned on and
 *     off here, one device at a time.
 *   - WHAT ABOUT: the kinds of thing worth a notification. Those belong to the
 *     person and follow them to every device they have turned on.
 *
 * The states, in the order they are checked: an iPhone in Safari (add to Home
 * Screen first), a browser that cannot, the server without its keys, blocked,
 * off, on.
 */

type Mode = 'loading' | 'needs-install' | 'unsupported' | 'not-configured' | 'denied' | 'off' | 'on' | 'error';

const CATEGORY_ORDER = ['messages', 'leads', 'bookings', 'contracts', 'payments', 'attention'] as const;

interface Props {
  adminPassword: string;
  adminLevel: 'admin' | 'super';
}

const AdminNotifications = ({ adminPassword, adminLevel }: Props) => {
  const { t, lang } = useAdminLang();
  const n = t.notifications;
  const toast = useToast();
  const [mode, setMode] = useState<Mode>('loading');
  const [state, setState] = useState<PushState | null>(null);
  const [endpoint, setEndpoint] = useState<string | null>(null);
  const [busy, setBusy] = useState<'on' | 'off' | 'test' | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const check = useCallback(async () => {
    setNote(null);
    const support = pushSupport();
    if (support !== 'ok') {
      setMode(support);
      return;
    }
    try {
      const sub = await currentSubscription();
      const ep = sub?.endpoint ?? null;
      setEndpoint(ep);
      const s = await loadPushState(adminPassword, ep);
      setState(s);
      if (!s.configured) setMode('not-configured');
      else if (permission() === 'denied') setMode('denied');
      else if (permission() === 'granted' && sub && s.thisDevice) setMode('on');
      else setMode('off');
    } catch {
      setMode('error');
    }
  }, [adminPassword]);

  useEffect(() => {
    void check();
  }, [check]);

  const turnOn = async () => {
    setBusy('on');
    setNote(null);
    try {
      const result = await enablePush(adminPassword, lang);
      if (result === 'denied') setMode('denied');
      else if (result === 'dismissed') setNote(n.dismissed);
      else await check();
    } catch (err) {
      if ((err as Error).message === 'not-configured') setMode('not-configured');
      else toast({ title: n.failed, status: 'error', duration: 4000, isClosable: true });
    } finally {
      setBusy(null);
    }
  };

  const turnOff = async () => {
    setBusy('off');
    try {
      await disablePush(adminPassword);
      await check();
    } catch {
      toast({ title: n.failed, status: 'error', duration: 4000, isClosable: true });
    } finally {
      setBusy(null);
    }
  };

  const test = async () => {
    setBusy('test');
    try {
      const r = await sendTestPush(adminPassword, endpoint);
      if (r.sent > 0) toast({ title: n.testSent, status: 'success', duration: 4000 });
      else {
        toast({ title: n.testNone, status: 'warning', duration: 6000, isClosable: true });
        await check();
      }
    } catch {
      toast({ title: n.failed, status: 'error', duration: 4000, isClosable: true });
    } finally {
      setBusy(null);
    }
  };

  const toggle = async (key: keyof PushCategories, value: boolean) => {
    if (!state) return;
    const before = state.prefs;
    // Optimistic: a switch that lags behind the thumb feels broken.
    setState({ ...state, prefs: { ...before, [key]: value } });
    try {
      const r = await savePushPrefs(adminPassword, { [key]: value }, endpoint, lang);
      setState((s) => (s ? { ...s, prefs: r.prefs } : s));
    } catch {
      setState((s) => (s ? { ...s, prefs: before } : s));
      toast({ title: n.failed, status: 'error', duration: 4000, isClosable: true });
    }
  };

  const others = state ? state.devices.filter((d) => !d.this_device).length : 0;
  // Alex's only (api/_payment-alerts.ts sends those to the super admin).
  const categories = CATEGORY_ORDER.filter((c) => c !== 'attention' || adminLevel === 'super');

  return (
    <Box maxW="admin" mx="auto" sx={{ '& > *': { maxW: '40rem' } }} data-testid="admin-notifications" data-mode={mode}>
      <AdminPageHeader title={t.nav.notifications} sub={n.sub} />

      {mode === 'loading' && (
        <Flex align="center" gap={3} py={10} color="gray.500">
          <Spinner size="sm" color="brand.accent" />
          <Text fontSize="sm">{n.loading}</Text>
        </Flex>
      )}

      {mode === 'error' && (
        <AdminNotice>
          {t.common.couldNotReach}{' '}
          <Box as="button" type="button" textDecoration="underline" onClick={() => void check()}>
            {n.checkAgain}
          </Box>
        </AdminNotice>
      )}

      {mode === 'needs-install' && (
        <AdminCard>
          <Text textStyle="adminSection" mb={2}>{n.installTitle}</Text>
          <Text fontSize="sm" color="gray.600" mb={4}>{n.installIntro}</Text>
          <Steps items={n.installSteps} />
          <Text textStyle="metaCaption" mt={4}>{n.installIos}</Text>
        </AdminCard>
      )}

      {mode === 'unsupported' && (
        <AdminCard>
          <Text textStyle="adminSection" mb={2}>{n.unsupportedTitle}</Text>
          <Text fontSize="sm" color="gray.600">{n.unsupportedBody}</Text>
        </AdminCard>
      )}

      {mode === 'not-configured' && <AdminNotice tone="warn">{n.notConfigured}</AdminNotice>}

      {mode === 'denied' && (
        <AdminCard>
          <Text textStyle="adminSection" mb={3}>{n.deniedTitle}</Text>
          {isIOS() ? <Steps items={n.deniedIos} /> : <Text fontSize="sm" color="gray.600">{n.deniedDesktop}</Text>}
          <Box mt={5}>
            <CTAButton variant="outline" size="sm" icon={LineRefresh} onClick={() => void check()}>
              {n.checkAgain}
            </CTAButton>
          </Box>
        </AdminCard>
      )}

      {mode === 'off' && (
        <AdminCard>
          <Flex gap={4} align="flex-start">
            <IconDisc on={false} />
            <Box flex="1" minW={0}>
              <Text textStyle="adminSection" mb={1}>{n.offTitle}</Text>
              <Text fontSize="sm" color="gray.600" mb={5}>{n.offBody}</Text>
              <CTAButton variant="solid" icon={LineBell} onClick={() => void turnOn()} isLoading={busy === 'on'} loadingText={n.turningOn} fullWidth={{ base: true, sm: false }}>
                {n.turnOn}
              </CTAButton>
              {note && <Text fontSize="sm" color="gray.600" mt={3}>{note}</Text>}
              {others > 0 && <Text textStyle="metaCaption" mt={4}>{n.otherDevices(others)}</Text>}
            </Box>
          </Flex>
        </AdminCard>
      )}

      {mode === 'on' && state && (
        <>
          <AdminCard>
            <Flex gap={4} align="center">
              <IconDisc on />
              <Box flex="1" minW={0}>
                <Text textStyle="adminSection">{n.onTitle}</Text>
                {others > 0 && <Text textStyle="metaCaption" mt={0.5}>{n.otherDevices(others)}</Text>}
              </Box>
            </Flex>
            <Flex mt={5} gap={2} wrap="wrap">
              <CTAButton variant="solid" size="sm" icon={LineBell} onClick={() => void test()} isLoading={busy === 'test'}>
                {n.sendTest}
              </CTAButton>
              <CTAButton variant="ghost" size="sm" onClick={() => void turnOff()} isLoading={busy === 'off'}>
                {n.turnOff}
              </CTAButton>
            </Flex>
          </AdminCard>

          <AdminCard py={{ base: 2, md: 3 }}>
            <Box pt={{ base: 3, md: 4 }} pb={2}>
              <Text textStyle="adminSection">{n.whatTitle}</Text>
              <Text textStyle="metaCaption" mt={0.5}>{n.whatNote}</Text>
            </Box>
            <VStack align="stretch" spacing={0}>
              {categories.map((c) => (
                <ToggleRow
                  key={c}
                  id={c}
                  label={n.categories[c]}
                  hint={n.categoryHints[c]}
                  isChecked={state.prefs[c]}
                  onChange={(v) => void toggle(c, v)}
                />
              ))}
              <ToggleRow id="quiet" label={n.quiet} hint={n.quietHint} isChecked={state.prefs.quiet} onChange={(v) => void toggle('quiet', v)} />
            </VStack>
          </AdminCard>
        </>
      )}
    </Box>
  );
};

/** Numbered steps, the gold numerals the rest of the admin uses for order. */
const Steps = ({ items }: { items: readonly string[] }) => (
  <VStack as="ol" align="stretch" spacing={3} m={0} p={0} listStyleType="none">
    {items.map((s, i) => (
      <Flex as="li" key={i} gap={3} align="baseline">
        <Text as="span" fontFamily="heading" fontSize="lg" color="brand.accentText" minW="1.25rem" lineHeight={1} sx={{ fontVariantNumeric: 'lining-nums' }}>
          {i + 1}
        </Text>
        <Text as="span" fontSize="sm" color="gray.700" lineHeight="1.55">
          {s}
        </Text>
      </Flex>
    ))}
  </VStack>
);

const IconDisc = ({ on }: { on: boolean }) => (
  <Flex
    flexShrink={0}
    boxSize="44px"
    borderRadius="full"
    align="center"
    justify="center"
    bg={on ? 'admin.ink' : 'admin.tint'}
    color={on ? 'admin.gold' : 'brand.accentText'}
    fontSize="22px"
  >
    {on ? <LineCheck /> : <LineBell />}
  </Flex>
);

const ToggleRow = ({ id, label, hint, isChecked, onChange }: { id: string; label: string; hint: string; isChecked: boolean; onChange: (v: boolean) => void }) => (
  <Flex
    as="label"
    htmlFor={`push-${id}`}
    align="center"
    gap={4}
    py={3.5}
    borderTop="1px solid"
    borderColor="gray.100"
    cursor="pointer"
    data-testid={`push-pref-${id}`}
  >
    <Box flex="1" minW={0}>
      <Text fontSize="sm" color="gray.800" fontWeight="500">
        {label}
      </Text>
      <Text textStyle="metaCaption">{hint}</Text>
    </Box>
    <Switch id={`push-${id}`} isChecked={isChecked} onChange={(e) => onChange(e.target.checked)} flexShrink={0} />
  </Flex>
);

const PROMPT_KEY = 'vero_admin_push_prompt_dismissed';

/**
 * The one-time card on Today: shown only in the installed app, only while
 * this device has neither said yes nor no, and only once the server can send.
 * "Not now" puts it away for good on this device; the page in More stays.
 */
export const AdminPushPrompt = ({ adminPassword, onOpenSettings }: { adminPassword: string; onOpenSettings: () => void }) => {
  const { t, lang } = useAdminLang();
  const n = t.notifications;
  const toast = useToast();
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let gone = false;
    void (async () => {
      try {
        if (localStorage.getItem(PROMPT_KEY)) return;
      } catch {
        return;
      }
      if (!isStandalone() || pushSupport() !== 'ok' || permission() === 'denied') return;
      if (permission() === 'granted' && (await currentSubscription())) return;
      if (!(await pushServerReady(adminPassword))) return;
      if (!gone) setShow(true);
    })();
    return () => {
      gone = true;
    };
  }, [adminPassword]);

  if (!show) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(PROMPT_KEY, new Date().toISOString());
    } catch {
      /* private mode: it comes back next time, which is fine */
    }
    setShow(false);
  };

  const turnOn = async () => {
    setBusy(true);
    try {
      const r = await enablePush(adminPassword, lang);
      if (r === 'on') {
        toast({ title: n.onTitle, status: 'success', duration: 4000 });
        setShow(false);
      } else if (r === 'denied') {
        dismiss();
        onOpenSettings();
      }
    } catch {
      toast({ title: n.failed, status: 'error', duration: 4000, isClosable: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box
      data-testid="push-prompt"
      bg="admin.ink"
      color="admin.cream"
      borderRadius="lg"
      px={{ base: 5, md: 7 }}
      py={{ base: 5, md: 6 }}
      mb={{ base: 4, md: 5 }}
    >
      <Flex gap={4} align="flex-start">
        <Flex flexShrink={0} boxSize="44px" borderRadius="full" align="center" justify="center" bg="admin.inkRaised" color="admin.gold" fontSize="22px">
          <LineBell />
        </Flex>
        <Box flex="1" minW={0}>
          <Text fontSize="lg" fontWeight="500" color="admin.cream" lineHeight={1.3}>
            {n.cardTitle}
          </Text>
          <Text fontSize="sm" color="admin.creamSoft" mt={1}>
            {n.cardBody}
          </Text>
          <Flex mt={4} gap={2} wrap="wrap" align="center">
            <CTAButton variant="solid" size="sm" icon={LineBell} onClick={() => void turnOn()} isLoading={busy} loadingText={n.turningOn}>
              {n.turnOn}
            </CTAButton>
            <Box
              as="button"
              type="button"
              onClick={dismiss}
              px={3}
              py={2}
              fontSize="sm"
              color="admin.creamSoft"
              borderRadius="full"
              _hover={{ color: 'admin.cream' }}
              sx={{ WebkitTapHighlightColor: 'transparent' }}
            >
              {n.cardLater}
            </Box>
          </Flex>
        </Box>
      </Flex>
    </Box>
  );
};

export default AdminNotifications;
