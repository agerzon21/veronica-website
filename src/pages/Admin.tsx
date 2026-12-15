import ToastHost from '../components/ui/ToastHost';
import {
  Box,
  Flex,
  HStack,
  VStack,
  Text,
  Input,
  Icon,
  InputGroup,
  InputRightElement,
  IconButton,
  Spinner,
  Drawer,
  DrawerBody,
  DrawerContent,
  DrawerOverlay,
  DrawerCloseButton,
  useDisclosure,
  useToast,
} from '@chakra-ui/react';
import { useEffect, useRef, useState, useCallback } from 'react';
import { Helmet } from 'react-helmet-async';
import { AnimatePresence, m } from 'framer-motion';
import FaBars from '../icons/fa/FaBars';
import FaBookOpen from '../icons/fa/FaBookOpen';
import FaChartBar from '../icons/fa/FaChartBar';
import FaClock from '../icons/fa/FaClock';
import FaHelicopter from '../icons/fa/FaHelicopter';
import FaFileInvoiceDollar from '../icons/fa/FaFileInvoiceDollar';
import FaCommentDots from '../icons/fa/FaCommentDots';
import FaEnvelopeOpenText from '../icons/fa/FaEnvelopeOpenText';
import FaExternalLinkAlt from '../icons/fa/FaExternalLinkAlt';
import FaEye from '../icons/fa/FaEye';
import FaEyeSlash from '../icons/fa/FaEyeSlash';
import FaFolder from '../icons/fa/FaFolder';
import FaHome from '../icons/fa/FaHome';
import FaImage from '../icons/fa/FaImage';
import FaInbox from '../icons/fa/FaInbox';
import FaPlug from '../icons/fa/FaPlug';
import FaRobot from '../icons/fa/FaRobot';
import FaSignOutAlt from '../icons/fa/FaSignOutAlt';
import FaStar from '../icons/fa/FaStar';
import FaHeart from '../icons/fa/FaHeart';
import FaUsers from '../icons/fa/FaUsers';
import FaUsersCog from '../icons/fa/FaUsersCog';
import CTAButton from '../components/ui/CTAButton';
import Reveal from '../components/ui/Reveal';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import AdminDashboard, { type AdminPortalSummary } from '../components/AdminDashboard';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import { type SameClientSeed } from '../components/AdminNewClient';
import AdminNewPackage from '../components/AdminNewPackage';
import type { ClientPrefill } from '../components/clientPrefill';
import AdminNewGalleryOnly from '../components/AdminNewGalleryOnly';
import AdminModeChooser from '../components/AdminModeChooser';
import AdminClientDetail from '../components/AdminClientDetail';
import AdminIntegrations from '../components/AdminIntegrations';
import AdminJournal from '../components/AdminJournal';
import AdminGallery from '../components/AdminGallery';
import AdminReviews from '../components/AdminReviews';
import AdminWeddings from '../components/AdminWeddings';
import AdminLeads from '../components/AdminLeads';
import AdminMessages, { REFINE_SESSION_KEY } from '../components/AdminMessages';
import { clearAllDrafts } from '../components/draftStore';
import AdminAssistant from '../components/AdminAssistant';
import AdminCrons from '../components/AdminCrons';
import AdminDroneLicense from '../components/AdminDroneLicense';
import AdminTax from '../components/AdminTax';
import AdminAnalytics from '../components/AdminAnalytics';
import AdminUsers from '../components/AdminUsers';
import { AdminI18nProvider, useAdminLang, readAdminLang, adminDict, type AdminLang } from '../i18n/admin';

// Which top-level dashboard tab is active. Only relevant when
// view.kind === 'dashboard'; deeper views (mode-chooser, new-*, detail)
// live outside the tab shell for now, they're modal-ish flows.
type DashTab = 'clients' | 'messages' | 'leads' | 'assistant' | 'journal' | 'gallery' | 'reviews' | 'weddings' | 'integrations' | 'crons' | 'users' | 'drone' | 'tax' | 'analytics';

// Sub-tab for the Clients group (Table / Calendar). Moved up here from
// AdminDashboard so the mobile bottom-nav sub-strip can drive it directly
// instead of having a duplicate toggle live inside the tab body.
type ClientsView = 'table' | 'calendar';

// Bottom-nav grouping used on mobile. Desktop keeps the flat 6-tab
// pill strip; mobile collapses the 6 tabs into 3 groups + a Menu
// button. Each group with >1 sub-tab shows a small pill strip
// directly above the bottom nav so switching between sub-tabs
// doesn't require opening a submenu.
type NavGroup = 'clients' | 'inbox' | 'studio' | 'menu';

// Integrations, Crons and Admin users are super-only, reached via the Menu
// drawer only, so they intentionally live outside the mobile bottom-nav groups.
const TAB_TO_GROUP: Record<
  Exclude<DashTab, 'integrations' | 'crons' | 'users' | 'drone' | 'tax' | 'analytics'>,
  Exclude<NavGroup, 'menu'>
> = {
  clients: 'clients',
  messages: 'inbox',
  leads: 'inbox',
  assistant: 'inbox',
  journal: 'studio',
  gallery: 'studio',
  reviews: 'studio',
  weddings: 'studio',
};

// (GROUP_DEFAULT_TAB was used by the old auto-navigate-on-group-tap
// behavior. Now that tapping a group only OPENS the sub-menu, the
// user picks the sub-tab explicitly, no default is needed. Kept as
// a comment for the archaeology.)

const MotionBox = m(Box);

// localStorage key + helper for the "remember last signed-in email"
// autofill on the login screen. Written on successful sign-in and
// read lazily by useState on next mount so the email field is
// prefilled and a "Welcome back, ..." line is shown. Wrapped in a
// try/catch because localStorage can throw in private-mode Safari
// and inside SSR/prerender there's no window at all.
const SAVED_EMAIL_KEY = 'vero_admin_last_email';
const readSavedEmail = (): string => {
  if (typeof window === 'undefined') return '';
  try {
    return localStorage.getItem(SAVED_EMAIL_KEY) || '';
  } catch {
    return '';
  }
};

type View =
  | { kind: 'dashboard' }
  | { kind: 'mode-chooser' }
  // `prefill` is set when Vero came here from a conversation rather than from
  // the Clients tab, carrying what the thread already established.
  // sameClient: "Add a session for this client" from a record (2026-10-22).
  | { kind: 'new-full'; prefill?: ClientPrefill; sameClient?: SameClientSeed }
  | { kind: 'new-gallery'; prefill?: ClientPrefill }
  | { kind: 'detail'; id: string };

// sessionStorage, not localStorage: the token should die with the tab. Vero
// often works on a shared laptop, and a persistent admin session there is worse
// than retyping a password.
const ADMIN_SESSION_KEY = 'vg:adminSession';

/** Session tokens are 64 hex chars; a typed password is not. */
const looksLikeSessionToken = (v: string) => /^[a-f0-9]{64}$/.test(v);

const Admin = () => {
  const toast = useToast();
  // Email is lazy-initialized from localStorage so a returning
  // admin sees their address already filled in, a real quality-of-
  // life win for Vero, who signs in daily. hasSavedEmail gates the
  // "Welcome back" line on the login screen (new visitors see the
  // stock form). Both use the same read helper so they can't drift.
  const [email, setEmail] = useState(readSavedEmail);
  const [hasSavedEmail, setHasSavedEmail] = useState(() => readSavedEmail() !== '');
  // The credential sent with every admin API call: a session token once one
  // has been issued, otherwise the raw password (env-var logins get no token).
  // Seeded from a previous page view, which is what lets a reload stay signed
  // in, see the restore effect below.
  //
  // This is NOT what the login form is bound to. It used to be, and the result
  // was that a stored 64-hex session token rendered as a pre-filled password
  // nobody recognised.
  const [password, setPassword] = useState(() => {
    try {
      return sessionStorage.getItem(ADMIN_SESSION_KEY) ?? '';
    } catch {
      return '';
    }
  });
  // What the user types on the login screen. Separate state, deliberately.
  const [loginPassword, setLoginPassword] = useState('');
  // True while we are trying a stored token, so the login form does not flash
  // before we know whether the session is still good.
  const [restoring, setRestoring] = useState(() => {
    try {
      return looksLikeSessionToken(sessionStorage.getItem(ADMIN_SESSION_KEY) ?? '');
    } catch {
      return false;
    }
  });
  const restoreAttempted = useRef(false);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [portals, setPortals] = useState<AdminPortalSummary[] | null>(null);
  const [adminLevel, setAdminLevel] = useState<'admin' | 'super'>('admin');
  const [view, setView] = useState<View>(() => {
    /**
     * Seeded from the URL so a reload, a shared link or a forward gesture
     * lands back on the same client. Without this the sync effect below sees
     * a dashboard view on mount and rewrites the address, wiping the id out
     * of a link that had just been opened.
     *
     * Safe when signed out: the login screen renders instead, and this view
     * is what appears once the password is accepted. AdminClientDetail
     * fetches its own portal by id, so it does not wait on the list.
     */
    try {
      const id = new URLSearchParams(window.location.search).get('client');
      if (id) return { kind: 'detail', id };
    } catch {
      /* no URL available, e.g. during a prerender */
    }
    return { kind: 'dashboard' };
  });
  // Clients is the normal landing tab, but an open refine session outranks it:
  // if she was mid-refine on a reply and the page reloaded (a phone
  // pull-to-refresh is the way this actually happens), coming back to Clients
  // strands the panel AdminMessages is about to restore.
  // A thread to open when Messages next mounts: the Email button on a
  // client's record hands one over (messages-open-client).
  const [openConversation, setOpenConversation] = useState<string | null>(null);
  // With it, a request for that thread's Assistant (Send follow-up).
  const [openAssistantPrompt, setOpenAssistantPrompt] = useState<string | null>(null);
  const [dashTab, setDashTab] = useState<DashTab>(() => {
    try {
      return localStorage.getItem(REFINE_SESSION_KEY) ? 'messages' : 'clients';
    } catch {
      return 'clients';
    }
  });
  // Clients sub-view (Table / Calendar) lives at the shell level so
  // the mobile sub-nav strip can toggle it. AdminDashboard reads it
  // as a prop instead of owning its own internal state.
  const [clientsView, setClientsView] = useState<ClientsView>('table');
  // The ids the Clients list is actually showing, in the order it shows them.
  // The client screen's Previous and Next walk this, not the raw API array:
  // the list sorts and filters now, so those two are the only place the two
  // orders could quietly disagree, and they are also the place where
  // disagreeing is worst (you press Next and land on a booking that is not
  // under the one you came from).
  const [visibleOrder, setVisibleOrder] = useState<string[]>([]);
  // Menu drawer (mobile + desktop). Opens when the user taps the
  // Menu button in the bottom nav (mobile) or the Menu icon in the
  // desktop tab strip. Contents: sign out, jump to public site,
  // integrations for super-admin.
  const menuDisclosure = useDisclosure();

  // Two-form fetcher. On INITIAL login (`credentials` includes email),
  // the endpoint validates the email+password pair, this is what makes
  // brute-force so much harder now. On subsequent REFRESH calls we send
  // password alone (bearer token pattern), no email.
  const loadPortals = async (
    credentials: { email?: string; password: string },
  ): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = await fetch('/api/admin/portals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(credentials),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setPortals(data.portals);
        if (data.level === 'super' || data.level === 'admin') setAdminLevel(data.level);

        // Swap the raw password for a session token as soon as one comes back.
        // Every later request sends the token instead, so the password exists
        // in memory only for the duration of the login itself.
        //
        // Persisted, which is the actual win: the panel used to hold the
        // password in React state alone, so any reload logged you straight out.
        if (data.session_token) {
          setPassword(data.session_token);
          try {
            sessionStorage.setItem(ADMIN_SESSION_KEY, data.session_token);
          } catch {
            // Private-mode Safari can throw. The session still works for this
            // tab; it just will not survive a reload.
          }
        } else if (credentials.email) {
          // No token came back, so this was an env-var login, there is no
          // admin_users row to attach a session to. The typed password has to
          // become the credential, or every later request goes out empty.
          // Guarded on `email` so a refresh call never overwrites a good token.
          setPassword(credentials.password);
        }
        return { ok: true };
      }
      return { ok: false, error: data.error || `Server error (${res.status})` };
    } catch {
      return { ok: false, error: 'Could not reach the server.' };
    }
  };

  const handleLogin = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!email.trim() || !loginPassword.trim()) return;
    setSubmitting(true);
    setError('');
    const r = await loadPortals({ email: email.trim(), password: loginPassword.trim() });
    setSubmitting(false);
    if (r.ok) {
      // Drop the typed password as soon as it has been exchanged. Nothing
      // downstream reads it, and leaving it in state keeps it in the DOM.
      setLoginPassword('');
      setShowPassword(false);
      // Remember this email for next time. Safe to swallow errors
      // localStorage can throw in Safari private mode, and losing
      // the autofill nicety is a strictly cosmetic regression.
      try {
        localStorage.setItem(SAVED_EMAIL_KEY, email.trim());
        setHasSavedEmail(true);
      } catch {
        /* localStorage blocked, no-op */
      }
    } else {
      setError(r.error || 'Sign in failed.');
    }
  };

  // "Sign in as different user", forgets the saved email and blanks
  // the input so a new address can be typed. Doesn't touch the password
  // field or focus anywhere in particular; the user's next tap decides.
  const handleClearSavedEmail = () => {
    try {
      localStorage.removeItem(SAVED_EMAIL_KEY);
    } catch {
      /* localStorage blocked, no-op */
    }
    setEmail('');
    setHasSavedEmail(false);
  };

  /**
   * Send follow-up (2026-10-26): find or start the client's email thread, then
   * open it in Messages with the Assistant asked for a draft. Used by the
   * Clients list and by a client's record.
   */
  const startFollowUp = async (portalId: string, prompt: string) => {
    try {
      const res = await fetch('/api/admin/messages-open-client', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password, portal_id: portalId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success || !data.conversation_id) {
        toast({ title: data.error || 'Could not open the conversation for this client.', status: 'warning', duration: 4000 });
        return;
      }
      requestNav(() => {
        setOpenConversation(data.conversation_id);
        setOpenAssistantPrompt(prompt);
        setDashTab('messages');
        setView({ kind: 'dashboard' });
      });
    } catch {
      toast({ title: 'Could not reach the server.', status: 'warning', duration: 4000 });
    }
  };

  const handleRefresh = async () => {
    await loadPortals({ password });
  };

  const handleCreated = async () => {
    setView({ kind: 'dashboard' });
    await loadPortals({ password });
  };

  /**
   * Sign out of the admin panel. Not a real "session", the password
   * lives in component state until reload, but this gives Vero a
   * clean way to lock the panel back down (e.g. handing her laptop
   * to a client mid-session) without needing to close the browser.
   * Clears state + navigates to the public home page (NOT back to
   * /admin's login form, Alex flagged that as a security concern
   * since it advertises the admin URL after logout).
   */
  const handleSignOut = () => {
    // Revoke server-side too, not just locally. A token cleared only in the
    // browser stays valid for its full 30 days if it was ever captured.
    // Fire-and-forget: sign-out must never be blocked by a network failure.
    const token = password;
    if (/^[a-f0-9]{64}$/.test(token)) {
      void fetch('/api/admin/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: token }),
      }).catch(() => {});
    }
    try {
      sessionStorage.removeItem(ADMIN_SESSION_KEY);
    } catch {
      // Private-mode Safari; the state reset below still signs them out here.
    }
    // Unsent reply text is customer correspondence sitting in localStorage,
    // which outlives the session by design. Handing the laptop to a client is
    // the exact scenario this button exists for, so it goes too.
    clearAllDrafts();
    try {
      localStorage.removeItem(REFINE_SESSION_KEY);
    } catch {
      /* ignore */
    }

    setPortals(null);
    setEmail('');
    setPassword('');
    setLoginPassword('');
    setShowPassword(false);
    setError('');
    setView({ kind: 'dashboard' });
    setDashTab('clients');
    setAdminLevel('admin');
    menuDisclosure.onClose();
    // Bounce to the marketing home. If someone else picks up the
    // laptop, there's nothing on-screen telling them the URL that
    // reveals the sign-in form.
    window.location.href = '/';
  };

  // When we transition from the login screen to the dashboard, scroll
  // to the very top of the page, the user just tapped Sign In in the
  // middle of the viewport, and without this the browser retains
  // whatever scroll position the login page had (which was often
  // scrolled down because the login card is centered vertically).
  // Also scroll to top on tab switch so each tab starts at its header.
  // Try the stored session token exactly once on mount. Without this the token
  // is restored into state and never used: the reload-stays-signed-in promise
  // silently did nothing, and the only visible effect was the login form
  // pre-filling with the token.
  useEffect(() => {
    if (restoreAttempted.current) return;
    restoreAttempted.current = true;
    if (!looksLikeSessionToken(password)) {
      setRestoring(false);
      return;
    }
    void (async () => {
      const r = await loadPortals({ password });
      if (!r.ok) {
        // Expired, revoked, or the account was disabled. Drop it rather than
        // leaving a dead token in storage to be retried on every load.
        try {
          sessionStorage.removeItem(ADMIN_SESSION_KEY);
        } catch {
          /* private-mode Safari, the state reset below is what matters */
        }
        setPassword('');
      }
      setRestoring(false);
    })();
    // Mount only. loadPortals closes over setters, all of which are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * Leaving the client detail screen, guarded.
   *
   * The bottom bar and the tab strip used to be hidden on this screen, so the
   * only way out was one Back button at the very top, and the only guard on
   * unsaved work sat behind it. Now that a tab tap is also an exit, every exit
   * has to meet the same guard, or a half typed contract variable is binned by
   * a tap that does not look like it leaves anything.
   */
  const [detailDirty, setDetailDirty] = useState<string[]>([]);
  const [pendingNav, setPendingNav] = useState<(() => void) | null>(null);
  const requestNav = useCallback(
    (go: () => void) => {
      if (view.kind === 'detail' && detailDirty.length > 0) {
        // Stored as a thunk. setState treats a bare function as an updater.
        setPendingNav(() => go);
        return;
      }
      go();
    },
    [view.kind, detailDirty],
  );
  /** A tab tap from inside a client is also a return to the dashboard. */
  const navigateToTab = useCallback(
    (tab: DashTab) => {
      requestNav(() => {
        setDashTab(tab);
        setView({ kind: 'dashboard' });
      });
    },
    [requestNav],
  );

  useEffect(() => {
    if (portals) window.scrollTo(0, 0);
  }, [portals]);

  /**
   * Back should land her where she was, not at the top of the list.
   *
   * The reset fired on every view change, so returning from the fourteenth
   * booking put her at the top of the Clients list to find it again. The
   * forward leg still resets, because a new screen starts at its beginning.
   */
  const listScrollRef = useRef(0);
  const prevViewKind = useRef(view.kind);
  useEffect(() => {
    const from = prevViewKind.current;
    prevViewKind.current = view.kind;
    if (from === view.kind) return;
    if (view.kind === 'detail') {
      // Leaving the list: remember where she was standing in it.
      if (from === 'dashboard') listScrollRef.current = window.scrollY;
      window.scrollTo(0, 0);
      return;
    }
    if (from === 'detail' && view.kind === 'dashboard') {
      // Returning to the list. After paint, or the browser restores 0.
      const y = listScrollRef.current;
      requestAnimationFrame(() => window.scrollTo(0, y));
      return;
    }
    window.scrollTo(0, 0);
  }, [view.kind]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [dashTab]);

  /**
   * The Clients list is fetched again whenever it is opened, and when the
   * browser tab comes back after a minute or more away.
   *
   * It loaded at sign-in, after creating a booking, on Back from a record and
   * on Refresh, and at no other time. Switching to Clients from Messages
   * showed the list as it was when the panel was opened, and the panel stays
   * signed in for days, so bookings made since were simply not there: on
   * 2026-10-19 a signed booking and a delivered one could only be reached
   * through Messages. The first run is skipped because the session restore
   * above already fetches on mount.
   */
  const firstTabRun = useRef(true);
  useEffect(() => {
    if (firstTabRun.current) {
      firstTabRun.current = false;
      return;
    }
    if (dashTab === 'clients' && portals && password) void loadPortals({ password });
    // loadPortals closes over stable setters; password and portals are read
    // at the moment the tab opens, which is the point.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dashTab]);

  useEffect(() => {
    if (dashTab !== 'clients' || !password) return;
    let hiddenAt = 0;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
        return;
      }
      if (hiddenAt && Date.now() - hiddenAt > 60_000) void loadPortals({ password });
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dashTab, password]);

  /**
   * The open client, in the URL.
   *
   * The panel held its screen in React state and never touched history, so a
   * phone back gesture did not return to the Clients list: it left /admin
   * altogether and threw the whole SPA away. Now opening a client PUSHES an
   * entry, so back pops it and lands on the list, and the address is also
   * something that can be reopened or sent.
   */
  const viewRef = useRef(view);
  viewRef.current = view;
  const dirtyRef = useRef<string[]>([]);
  dirtyRef.current = detailDirty;

  /**
   * The back gesture, guarded like every other exit.
   *
   * A popstate cannot be cancelled, so a back press with unsaved work is
   * undone by pushing the client straight back on, and THEN the question is
   * asked. Confirming calls history.back() a second time, which is allowed
   * through because the dirty list has been cleared by then.
   *
   * This matters more than it used to. Back used to eject her from the panel,
   * which is frightening and rare; now it is an ordinary return to the list,
   * so it is an easy and frequent way to lose a half typed contract field.
   */
  useEffect(() => {
    const onPop = () => {
      const id = new URLSearchParams(window.location.search).get('client');
      const apply = () => setView(id ? { kind: 'detail', id } : { kind: 'dashboard' });
      const current = viewRef.current;
      const leavingDetail = current.kind === 'detail' && id !== current.id;
      if (current.kind === 'detail' && leavingDetail && dirtyRef.current.length > 0) {
        const stay = current.id;
        window.history.pushState({ adminClient: stay }, '', `/admin?client=${stay}`);
        setPendingNav(() => () => window.history.back());
        return;
      }
      apply();
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  useEffect(() => {
    const want = view.kind === 'detail' ? `/admin?client=${view.id}` : '/admin';
    if (window.location.pathname + window.location.search === want) return;
    if (view.kind === 'detail') {
      window.history.pushState({ adminClient: view.id }, '', want);
    } else {
      // replace, not push: leaving by a control in the page should not leave
      // a forward entry that walks back INTO the client she just left.
      window.history.replaceState({}, '', want);
    }
  }, [view]);

  // Logged in → dashboard / chooser / new form / detail view.
  // Wrap the entire admin surface in the i18n provider so every child
  // component can read the current translation table via
  // useAdminLang(). Default language depends on adminLevel: Vero (admin)
  // gets RU, Alex (super) gets EN; either can override via the toggle
  // in the Menu drawer.
  if (portals) {
    return (
      <AdminI18nProvider adminLevel={adminLevel}>
        <Helmet>
          <title>Admin | Vero Photography</title>
          <meta name="robots" content="noindex, nofollow" />
        </Helmet>
        <Box
          bg="gray.50"
          minH="100vh"
          // Admin panel hides the site-wide Navbar + Footer (App.tsx +
          // login-only Navbar/Footer in this file), so the top gap
          // just clears the iOS status bar / notch. Bottom gap clears
          // our fixed bottom-nav bar + iOS home indicator.
          pt={{ base: 'calc(env(safe-area-inset-top) + 12px)', md: 8 }}
          pb={{ base: 'calc(80px + env(safe-area-inset-bottom))', md: 12 }}
          px={{ base: 4, md: 8 }}
          // Any single overflowing child would give the whole admin panel
          // a horizontal page scroll, a classic mobile bug. This is a safety
          // net; individual components should still be responsive.
          //
          // clip, NOT hidden. Setting one axis to hidden forces the other to
          // compute to auto, which quietly makes this Box the nearest
          // scrollport: a position:sticky child then sticks to a box that
          // never scrolls, so the tab strip simply did nothing. clip does the
          // same trimming without creating a scroll container.
          overflowX="clip"
        >
          {view.kind === 'dashboard' && (
            <>
              {/* Desktop tab strip. Sits above the active tab body. On
                  mobile we hide this entirely and use the fixed bottom
                  nav below instead, the pill row was overflowing 375px
                  viewports and blowing out the whole page.

                  Integrations tab is superadmin-only, Vero never sees
                  it, so she can't get confused (or worse, accidentally
                  paste something into a token box). */}
              <AdminTabStrip
                active={dashTab}
                onChange={setDashTab}
                isSuper={adminLevel === 'super'}
                onOpenMenu={menuDisclosure.onOpen}
              />
              {dashTab === 'clients' && (
                <AdminDashboard
                  portals={portals}
                  onNewClient={() => setView({ kind: 'mode-chooser' })}
                  onOpenPortal={(id) => setView({ kind: 'detail', id })}
                  onRefresh={handleRefresh}
                  viewMode={clientsView}
                  onChangeViewMode={setClientsView}
                  onVisibleOrderChange={setVisibleOrder}
                  onFollowUp={startFollowUp}
                />
              )}
              {dashTab === 'messages' && (
                <AdminMessages
                  adminPassword={password}
                  adminLevel={adminLevel}
                  // Lets a conversation hand off to the Assistant tab
                  // "this draft isn't right, help me fix it", without
                  // Vero having to navigate and re-explain which thread
                  // she means.
                  onOpenAssistant={() => setDashTab('assistant')}
                  // Hand a thread off to the full new-client form with
                  // everything the conversation already established.
                  onCreateFullClient={(prefill) => setView({ kind: 'new-full', prefill })}
                  onOpenClient={(id, fromConversation) => {
                    // Back from the client reopens this thread: Messages
                    // remounts on return and opens what is waiting here.
                    if (fromConversation) setOpenConversation(fromConversation);
                    setView({ kind: 'detail', id });
                  }}
                  openConversationId={openConversation}
                  openAssistantPrompt={openAssistantPrompt}
                  onOpenedConversation={() => {
                    setOpenConversation(null);
                    setOpenAssistantPrompt(null);
                  }}
                />
              )}
              {dashTab === 'leads' && adminLevel === 'super' && (
                <AdminLeads adminPassword={password} adminLevel={adminLevel} />
              )}
              {dashTab === 'assistant' && (
                <AdminAssistant adminPassword={password} />
              )}
              {dashTab === 'journal' && (
                <AdminJournal adminPassword={password} adminLevel={adminLevel} />
              )}
              {dashTab === 'gallery' && (
                <AdminGallery adminPassword={password} adminLevel={adminLevel} />
              )}
              {dashTab === 'reviews' && (
                <AdminReviews adminPassword={password} adminLevel={adminLevel} />
              )}
              {dashTab === 'weddings' && (
                <AdminWeddings adminPassword={password} adminLevel={adminLevel} />
              )}
              {dashTab === 'integrations' && adminLevel === 'super' && (
                <AdminIntegrations adminPassword={password} />
              )}
              {dashTab === 'crons' && adminLevel === 'super' && (
                <AdminCrons adminPassword={password} adminLevel={adminLevel} />
              )}
              {dashTab === 'users' && (
                <AdminUsers adminPassword={password} adminLevel={adminLevel} />
              )}
              {/* Both levels: it is Vero's checklist, and Alex helps with it. */}
              {dashTab === 'drone' && <AdminDroneLicense adminPassword={password} />}
              {dashTab === 'tax' && adminLevel === 'super' && <AdminTax adminPassword={password} />}
              {/* Both levels: the numbers are Vero's as much as Alex's. */}
              {dashTab === 'analytics' && <AdminAnalytics adminPassword={password} />}
            </>
          )}
          {view.kind === 'mode-chooser' && (
            <AdminModeChooser
              onPick={(mode) =>
                setView(mode === 'full' ? { kind: 'new-full' } : { kind: 'new-gallery' })
              }
              onCancel={() => setView({ kind: 'dashboard' })}
            />
          )}
          {view.kind === 'new-full' && (
            // New Client, which becomes a package when "+ Add another
            // session" is pressed (AdminNewPackage keeps every form alive).
            <AdminNewPackage
              adminPassword={password}
              prefill={view.prefill ?? null}
              sameClient={view.sameClient ?? null}
              onSwitchToGalleryOnly={
                view.prefill
                  ? () => setView({ kind: 'new-gallery', prefill: view.prefill })
                  : undefined
              }
              // Back goes where she came from: the inbox if this started in a
              // conversation, the client list if from a client's record, the
              // mode chooser otherwise.
              onCancel={() =>
                setView(view.prefill || view.sameClient ? { kind: 'dashboard' } : { kind: 'mode-chooser' })
              }
              onCreated={handleCreated}
            />
          )}
          {view.kind === 'new-gallery' && (
            <AdminNewGalleryOnly
              adminPassword={password}
              prefill={view.prefill ?? null}
              onCancel={() =>
                setView(view.prefill ? { kind: 'dashboard' } : { kind: 'mode-chooser' })
              }
              onCreated={handleCreated}
            />
          )}
          {view.kind === 'detail' && (
            <>
              {/* The same sticky band the dashboard has. This screen is the
                  LONGEST in the panel and was the one that opted out, so on a
                  desktop the only way anywhere else was one Back button at the
                  very top, reached by scrolling the whole page back up. The
                  band is already position:sticky with its own full bleed
                  margins; it just was not rendered here.
                  Every tab goes through the same guard the bottom bar uses. */}
              <AdminTabStrip
                active={dashTab}
                onChange={navigateToTab}
                isSuper={adminLevel === 'super'}
                onOpenMenu={() => requestNav(menuDisclosure.onOpen)}
              />
            </>
          )}
          {view.kind === 'detail' && (
            <AdminClientDetail
              portalId={view.id}
              adminPassword={password}
              onOpenClient={(id) => requestNav(() => setView({ kind: 'detail', id }))}
              onAddSession={(seed) => requestNav(() => setView({ kind: 'new-full', sameClient: seed }))}
              onFollowUp={startFollowUp}
              onEmailClient={(conversationId) =>
                requestNav(() => {
                  setOpenConversation(conversationId);
                  setDashTab('messages');
                  setView({ kind: 'dashboard' });
                })
              }
              adminLevel={adminLevel}
              onDirtyChange={setDetailDirty}
              {...(() => {
                /* The booking either side of this one, in the order the
                   Clients list renders them. That list sorts, filters and
                   searches, so it reports the order it is showing and this
                   walks THAT. Falling back to the raw array only for the case
                   where the list has not rendered yet (a deep link straight
                   to a client screen).
                   Routed through requestNav like every other exit, because
                   moving to the next client leaves this one. */
                const all = portals ?? [];
                const byId = new Map(all.map((p) => [p.id, p]));
                const ordered = visibleOrder
                  .map((id) => byId.get(id))
                  .filter((p): p is AdminPortalSummary => Boolean(p));
                const list = ordered.length > 0 ? ordered : all;
                const i = list.findIndex((p) => p.id === view.id);
                const at = (n: number) =>
                  i >= 0 && list[n] ? () => requestNav(() => setView({ kind: 'detail', id: list[n].id })) : null;
                return { onPrev: at(i - 1), onNext: at(i + 1) };
              })()}
              onBack={async () => {
                setView({ kind: 'dashboard' });
                await loadPortals({ password });
              }}
            />
          )}
        </Box>
        {/* Mobile-only bottom nav + sub-nav strip. Rendered once here
            at the shell level so it stays visible while Vero is
            reading a conversation, editing a photo, etc., the way
            iOS/Android tab bars work. Hidden during drill-in sub-flows
            (mode-chooser / new-client / client-detail) since those
            have their own back navigation. */}
        {(view.kind === 'dashboard' || view.kind === 'detail') && (
          <AdminMobileNav
            activeTab={dashTab}
            clientsView={clientsView}
            onChangeTab={navigateToTab}
            onChangeClientsView={setClientsView}
            onOpenMenu={menuDisclosure.onOpen}
            isSuper={adminLevel === 'super'}
          />
        )}

        {/* Menu drawer, the "More" panel behind the Menu bottom-nav
            slot. Sign out, public-site links, home, integrations for
            super. Reused on desktop via the Menu button in the top
            pill strip. */}
        {/* The same question the Back button asks, for the exits that are now
            possible from the bottom of the screen. ConfirmDialog rather than a
            second inline panel: the nav bar is fixed at the bottom and an
            inline warning anchored at the top of a very long page would be off
            screen at the moment it fires. */}
        <LeaveDetailDialog
          isOpen={pendingNav !== null}
          fields={detailDirty}
          onConfirm={() => {
            const go = pendingNav;
            setPendingNav(null);
            setDetailDirty([]);
            go?.();
          }}
          onCancel={() => setPendingNav(null)}
        />

        <AdminMenuDrawer
          isOpen={menuDisclosure.isOpen}
          onClose={menuDisclosure.onClose}
          adminLevel={adminLevel}
          onSignOut={handleSignOut}
          onGoIntegrations={() => {
            setDashTab('integrations');
            menuDisclosure.onClose();
          }}
          onGoCrons={() => {
            setDashTab('crons');
            menuDisclosure.onClose();
          }}
          onGoUsers={() => {
            setDashTab('users');
            menuDisclosure.onClose();
          }}
          onGoDrone={() => {
            setDashTab('drone');
            menuDisclosure.onClose();
          }}
          onGoTax={() => {
            setDashTab('tax');
            menuDisclosure.onClose();
          }}
          onGoAnalytics={() => {
            setDashTab('analytics');
            menuDisclosure.onClose();
          }}
        />
      </AdminI18nProvider>
    );
  }

  // Restoring a stored session. Shown INSTEAD of the login form so a returning
  // admin does not see a sign-in screen flash before landing on the dashboard.
  // Bounded by the restore effect, which always clears this flag.
  if (restoring) {
    return (
      <Box minH="100vh" bg="#0d0d0d" display="flex" alignItems="center" justifyContent="center">
        <Spinner color="brand.accent" size="lg" thickness="2px" speed="0.8s" />
      </Box>
    );
  }

  // Login screen, matches the Portal dark style. Renders the site
  // Navbar + Footer inline so anyone hitting /admin unauthenticated
  // has an obvious way back to the public site (App.tsx hides both
  // for /admin, so we bring our own here). Once logged in, the admin
  // panel above uses its own chrome and deliberately does NOT show
  // these.
  //
  // Login runs OUTSIDE the AdminI18nProvider (which only wraps the
  // logged-in surface), so translated login copy comes from a direct
  // read of the persisted language preference. Falls back to English
  // when no preference has been stored yet.
  const loginLang = readAdminLang('en');
  const loginT = {
    signInTitle: adminDict.auth.signInTitle[loginLang],
    emailLabel: adminDict.auth.emailLabel[loginLang],
    emailPlaceholder: adminDict.auth.emailPlaceholder[loginLang],
    passwordLabel: adminDict.auth.passwordLabel[loginLang],
    showPassword: adminDict.auth.showPassword[loginLang],
    hidePassword: adminDict.auth.hidePassword[loginLang],
    passwordPlaceholder: adminDict.auth.passwordPlaceholder[loginLang],
    signInCta: adminDict.auth.signInCta[loginLang],
    signingIn: adminDict.auth.signingIn[loginLang],
    adminKicker: adminDict.common.adminKicker[loginLang],
  };
  return (
    <>
      <Navbar />
      <Box position="relative" minH="100vh" overflow="hidden" bg="#0a0a0a">
        <Helmet>
          <title>Admin | Vero Photography</title>
          <meta name="robots" content="noindex, nofollow" />
        </Helmet>

      <Box
        position="absolute"
        inset={0}
        backgroundImage="url('/assets/photos/site/client-portal.webp')"
        backgroundSize="cover"
        backgroundPosition={{ base: 'center 30%', md: 'center' }}
        backgroundRepeat="no-repeat"
        filter="brightness(0.45)"
      />
      <Box position="absolute" inset={0} bgGradient="linear(to-b, rgba(0,0,0,0.6), rgba(0,0,0,0.8))" pointerEvents="none" />

      <Flex
        position="relative"
        zIndex={2}
        minH="100vh"
        align="center"
        justify="center"
        px={6}
        pt={{ base: 24, md: 20 }}
        pb={{ base: 16, md: 12 }}
      >
        <Box w="100%" maxW="420px">
          {/* `immediate`: an arrival fade, which is what the bare `animate`
              always meant. The gate matters because this card holds the
              password box: before it, every control here was hit-testable
              while the card was still invisible. */}
          <Reveal immediate from={{ opacity: 0, y: 20 }} duration={0.6}>
            <VStack spacing={8}>
              <VStack spacing={4}>
                <Text
                  fontSize="xs"
                  fontWeight="500"
                  textTransform="uppercase"
                  letterSpacing="0.25em"
                  color="brand.accent"
                >
                  {loginT.adminKicker}
                </Text>
                <Box w="40px" h="1px" bg="brand.accent" />
                <Text
                  as="h1"
                  fontSize={{ base: '2xl', md: '3xl' }}
                  fontWeight="200"
                  color="white"
                  textAlign="center"
                  letterSpacing="0.02em"
                  m={0}
                >
                  {loginT.signInTitle}
                </Text>
              </VStack>

              {/* "Welcome back..." affordance, only appears when
                  we've got a remembered email in localStorage. New
                  visitors see the stock form with an empty email
                  field. The "different user" link clears the memory
                  so a second admin on the same browser has an
                  obvious escape hatch. */}
              {hasSavedEmail && email && (
                <VStack spacing={1} w="100%">
                  <Text
                    fontSize="sm"
                    fontWeight="300"
                    color="whiteAlpha.800"
                    textAlign="center"
                  >
                    Welcome back, {email}
                  </Text>
                  <Box
                    as="button"
                    type="button"
                    onClick={handleClearSavedEmail}
                    fontSize="xs"
                    fontWeight="300"
                    color="whiteAlpha.500"
                    bg="transparent"
                    border="none"
                    p={0}
                    cursor="pointer"
                    transition="color 0.15s"
                    _hover={{ textDecoration: 'underline', color: 'whiteAlpha.700' }}
                    sx={{ WebkitTapHighlightColor: 'transparent' }}
                  >
                    Sign in as different user
                  </Box>
                </VStack>
              )}

              <Box
                as="form"
                onSubmit={handleLogin}
                w="100%"
                bg="rgba(0, 0, 0, 0.55)"
                border="1px solid"
                borderColor="whiteAlpha.200"
                borderRadius="sm"
                px={{ base: 5, md: 7 }}
                py={{ base: 6, md: 7 }}
                backdropFilter="blur(8px)"
              >
                <VStack spacing={4} w="100%">
                  <Text
                    as="label"
                    htmlFor="admin-email"
                    display="block"
                    w="100%"
                    fontSize="2xs"
                    fontWeight="500"
                    color="brand.accent"
                    letterSpacing="0.2em"
                    textTransform="uppercase"
                    mb={-2}
                  >
                    {loginT.emailLabel}
                  </Text>
                  <Input
                    id="admin-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={loginT.emailPlaceholder}
                    autoFocus
                    autoComplete="email"
                    h="48px"
                    bg="blackAlpha.500"
                    border="1px solid"
                    borderColor="whiteAlpha.300"
                    color="white"
                    // 16px keeps iOS Safari from zooming the whole page in
                    // when the field gets focus.
                    fontSize={{ base: '16px', md: 'sm' }}
                    fontWeight="300"
                    borderRadius="sm"
                    _placeholder={{ color: 'whiteAlpha.500', fontWeight: '300' }}
                    _hover={{ borderColor: 'whiteAlpha.500' }}
                    _focus={{
                      borderColor: 'brand.accent',
                      boxShadow: '0 0 0 1px #c9a96e',
                      bg: 'blackAlpha.600',
                    }}
                  />
                  <Text
                    as="label"
                    htmlFor="admin-password"
                    display="block"
                    w="100%"
                    fontSize="2xs"
                    fontWeight="500"
                    color="brand.accent"
                    letterSpacing="0.2em"
                    textTransform="uppercase"
                    mb={-2}
                  >
                    {loginT.passwordLabel}
                  </Text>
                  <InputGroup>
                    <Input
                      id="admin-password"
                      type={showPassword ? 'text' : 'password'}
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder={loginT.passwordPlaceholder}
                      autoComplete="current-password"
                      h="48px"
                      bg="blackAlpha.500"
                      border="1px solid"
                      borderColor="whiteAlpha.300"
                      color="white"
                      fontSize={{ base: '16px', md: 'sm' }}
                      fontWeight="300"
                      borderRadius="sm"
                      // Room for the reveal button, so a long password does not
                      // run underneath it.
                      pr="52px"
                      _placeholder={{ color: 'whiteAlpha.500', fontWeight: '300' }}
                      _hover={{ borderColor: 'whiteAlpha.500' }}
                      _focus={{
                        borderColor: 'brand.accent',
                        boxShadow: '0 0 0 1px #c9a96e',
                        bg: 'blackAlpha.600',
                      }}
                    />
                    <InputRightElement h="48px" w="52px">
                      <IconButton
                        aria-label={
                          showPassword ? loginT.hidePassword : loginT.showPassword
                        }
                        icon={<Icon as={showPassword ? FaEyeSlash : FaEye} boxSize={4} />}
                        onClick={() => setShowPassword((v) => !v)}
                        // Not a submit button, without this, Enter in the
                        // password field would toggle visibility instead of
                        // signing in.
                        type="button"
                        variant="ghost"
                        size="sm"
                        color="whiteAlpha.600"
                        _hover={{ color: 'brand.accent', bg: 'whiteAlpha.100' }}
                        _active={{ bg: 'whiteAlpha.200' }}
                        sx={{ WebkitTapHighlightColor: 'transparent' }}
                      />
                    </InputRightElement>
                  </InputGroup>
                  {error && (
                    <Text fontSize="sm" color="red.300" fontWeight="300" textAlign="center">
                      {error}
                    </Text>
                  )}
                  <CTAButton
                    type="submit"
                    variant="solid"
                    size="lg"
                    fullWidth
                    isLoading={submitting}
                    loadingText={loginT.signingIn}
                  >
                    {loginT.signInCta}
                  </CTAButton>
                </VStack>
              </Box>
            </VStack>
          </Reveal>
        </Box>
        </Flex>
      </Box>
      <Footer />
    </>
  );
};

/**
 * Shared tab definitions, used by both the desktop tab strip and
 * the mobile bottom nav so the two nav treatments can't drift.
 */
// Language-agnostic tab metadata. Each entry carries a labelKey that
// maps into t.nav.*, nav components read the current-language label
// via useAdminLang() at render time, so switching languages doesn't
// require a re-render of the tab list itself.
type NavLabelKey = 'clients' | 'messages' | 'leads' | 'assistant' | 'journal' | 'gallery' | 'reviews' | 'weddings' | 'integrations';
type TabDef = { id: DashTab; labelKey: NavLabelKey; icon: typeof FaUsers };

const TABS: TabDef[] = [
  { id: 'clients', labelKey: 'clients', icon: FaUsers },
  { id: 'messages', labelKey: 'messages', icon: FaCommentDots },
  { id: 'leads', labelKey: 'leads', icon: FaEnvelopeOpenText },
  { id: 'assistant', labelKey: 'assistant', icon: FaRobot },
  { id: 'journal', labelKey: 'journal', icon: FaBookOpen },
  { id: 'gallery', labelKey: 'gallery', icon: FaImage },
  { id: 'reviews', labelKey: 'reviews', icon: FaStar },
  { id: 'weddings', labelKey: 'weddings', icon: FaHeart },
];

function tabsFor(isSuper: boolean): TabDef[] {
  // Leads is super-only: it duplicates what Vero already does in Messages
  // (every submission lands there as a conversation), so for her it was a
  // second, worse copy of the inbox. The contact_submissions data stays
  // it is the structured record that survives thread deletion and the
  // export source, it just is not her daily surface.
  const base = isSuper ? TABS : TABS.filter((t) => t.id !== 'leads');
  return isSuper ? [...base, { id: 'integrations', labelKey: 'integrations', icon: FaPlug }] : base;
}

/**
 * DESKTOP tab strip. Same flat 6-tab pill row as before + a Menu
 * button on the right that opens the same drawer the mobile Menu
 * bottom-nav slot opens. Hidden on mobile, bottom nav takes over.
 */
/**
 * The unsaved-work question, for an exit triggered from the nav.
 *
 * Its own component only so it can call useAdminLang: the shell RENDERS the
 * i18n provider, so it sits above the context and cannot read `t` itself.
 * Same three strings the inline panel on the client screen already uses, so
 * the two exits cannot end up wording the same question differently.
 */
function LeaveDetailDialog({
  isOpen,
  fields,
  onConfirm,
  onCancel,
}: {
  isOpen: boolean;
  fields: string[];
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { t } = useAdminLang();
  return (
    <ConfirmDialog
      isOpen={isOpen}
      title={t.clientDetail.unsavedHeading}
      body={t.clientDetail.unsavedBody(fields.join(', '))}
      confirmLabel={t.clientDetail.unsavedLeave}
      cancelLabel={t.clientDetail.unsavedStay}
      danger
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}

function AdminTabStrip({
  active,
  onChange,
  isSuper,
  onOpenMenu,
}: {
  active: DashTab;
  onChange: (t: DashTab) => void;
  isSuper: boolean;
  onOpenMenu: () => void;
}) {
  const { t } = useAdminLang();
  const tabs = tabsFor(isSuper);
  if (tabs.length < 2) return null;

  return (
    // Sticky so the tabs stay reachable deep in a long client list or inbox,
    // which is where you most want to switch away. The band is full bleed and
    // painted, with negative side margins cancelling the shell's px padding,
    // so rows scrolling underneath are covered rather than showing through a
    // floating 1200px card. Needs overflowX="clip" on the shell above: with
    // hidden, this sticks to a box that never scrolls and appears inert.
    <Box
      position="sticky"
      top={0}
      zIndex={15}
      bg="gray.50"
      mx={{ md: -8 }}
      px={{ md: 8 }}
      pt={{ md: 2 }}
      pb={3}
      mb={3}
      display={{ base: 'none', md: 'block' }}
      borderBottom="1px solid"
      borderColor="blackAlpha.50"
    >
      <Flex maxW="1200px" mx="auto" align="center" justify="space-between" gap={4}>
        <HStack spacing={2}>
          {tabs.map((tab) => {
            const isActive = active === tab.id;
            return (
              <Box
                key={tab.id}
                as="button"
                type="button"
                onClick={() => onChange(tab.id)}
                display="inline-flex"
                alignItems="center"
                gap={2}
                px={5}
                py={2}
                fontSize="2xs"
                fontWeight="500"
                letterSpacing="0.2em"
                textTransform="uppercase"
                color={isActive ? 'white' : 'gray.700'}
                bg={isActive ? 'brand.accent' : 'transparent'}
                border="1px solid"
                borderColor={isActive ? 'brand.accent' : 'gray.200'}
                borderRadius="full"
                transition="all 0.2s ease"
                cursor="pointer"
                _hover={
                  isActive
                    ? { bg: 'brand.accentStrong', borderColor: 'brand.accentStrong' }
                    : {
                        borderColor: 'brand.accent',
                        color: 'brand.accent',
                        bg: 'rgba(201, 169, 110, 0.06)',
                      }
                }
                sx={{ WebkitTapHighlightColor: 'transparent' }}
              >
                <Icon as={tab.icon} boxSize={3} />
                <Box as="span">{t.nav[tab.labelKey]}</Box>
              </Box>
            );
          })}
        </HStack>
        {/* Menu on the far right, sign out + public-site jumps. */}
        <Box
          as="button"
          type="button"
          onClick={onOpenMenu}
          aria-label={t.nav.menu}
          display="inline-flex"
          alignItems="center"
          gap={2}
          px={4}
          py={2}
          fontSize="2xs"
          fontWeight="500"
          letterSpacing="0.2em"
          textTransform="uppercase"
          color="gray.500"
          bg="transparent"
          border="1px solid"
          borderColor="gray.200"
          borderRadius="full"
          cursor="pointer"
          transition="all 0.2s ease"
          _hover={{ borderColor: 'brand.accent', color: 'brand.accent' }}
          sx={{ WebkitTapHighlightColor: 'transparent' }}
        >
          <Icon as={FaBars} boxSize={3} />
          <Box as="span">{t.nav.menu}</Box>
        </Box>
      </Flex>
    </Box>
  );
}

/**
 * MOBILE bottom nav, 4 groups (Clients / Inbox / Studio / Menu). The
 * sub-nav (Table/Calendar, Messages/Assistant, Journal/Gallery) is
 * TAP-TO-OPEN and appears above the bar with a spring animation.
 * Tap anywhere outside the nav to close. Tapping a sub-tab navigates
 * AND closes the strip.
 *
 * A small chevron above each group icon signals that tapping opens
 * a sub-menu, so it doesn't look like a normal one-tap tab.
 *
 * Fixed to the bottom of the viewport, respects safe-area-inset so
 * it clears the iOS home indicator, always thumb-reachable.
 */
function AdminMobileNav({
  activeTab,
  clientsView,
  onChangeTab,
  onChangeClientsView,
  onOpenMenu,
  isSuper,
}: {
  activeTab: DashTab;
  clientsView: ClientsView;
  onChangeTab: (t: DashTab) => void;
  onChangeClientsView: (v: ClientsView) => void;
  onOpenMenu: () => void;
  isSuper: boolean;
}) {
  const { t } = useAdminLang();
  // Which group's sub-menu is currently open. Null = collapsed.
  // Tapping a group opens its sub-menu; tapping the same group again
  // closes it; tapping a sub-tab navigates and closes.
  const [openGroup, setOpenGroup] = useState<Exclude<NavGroup, 'menu'> | null>(null);
  const navRef = useRef<HTMLDivElement | null>(null);

  // Close the sub-menu when the user taps anywhere OUTSIDE the nav
  // (chat, header, sub-tab strip). Sub-tab clicks themselves navigate
  // + close via their own handler before this fires.
  useEffect(() => {
    if (!openGroup) return;
    const handler = (e: MouseEvent | TouchEvent) => {
      if (!navRef.current) return;
      if (navRef.current.contains(e.target as Node)) return;
      setOpenGroup(null);
    };
    // pointerdown fires before click, so submenu closes before other
    // handlers see the tap, feels snappier than click.
    window.addEventListener('pointerdown', handler);
    return () => window.removeEventListener('pointerdown', handler);
  }, [openGroup]);

  // iOS Safari keeps position:fixed elements pinned to the LAYOUT
  // viewport, which does NOT shrink when the software keyboard opens.
  // Result: while a textarea is focused (e.g. the Assistant chat
  // composer), the entire mobile nav is parked BEHIND the keyboard
  // taps on where the nav LOOKS to be actually hit the keyboard and
  // do nothing. This was the "Assistant page nav is broken" bug.
  // The visualViewport API measures the visible portion, so we can
  // translate the nav up by exactly the keyboard's height and it
  // re-enters the visible viewport.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const apply = () => {
      if (!navRef.current) return;
      const bottomInset = window.innerHeight - vv.height - vv.offsetTop;
      navRef.current.style.transform =
        bottomInset > 1 ? `translateY(-${bottomInset}px)` : '';
    };
    vv.addEventListener('resize', apply);
    vv.addEventListener('scroll', apply);
    apply();
    return () => {
      vv.removeEventListener('resize', apply);
      vv.removeEventListener('scroll', apply);
    };
  }, []);

  // Also close on route change (safety net, if something outside
  // this component changes activeTab, don't leave a stale panel open).
  useEffect(() => {
    setOpenGroup(null);
  }, [activeTab, clientsView]);

  // Derive the currently-active group purely for visual highlighting
  // (which tab in the bottom bar looks selected). Independent of
  // openGroup, the sub-menu can be open on Inbox while the active
  // group is Studio.
  // Integrations, Crons and Admin users are super-only, reached via the Menu
  // drawer, and the drone licence page is reached the same way by both
  // levels, so all four highlight the Menu slot in the bottom nav.
  const activeGroup: NavGroup =
    activeTab === 'integrations' || activeTab === 'crons' || activeTab === 'users' || activeTab === 'drone' || activeTab === 'tax' || activeTab === 'analytics'
      ? 'menu'
      : TAB_TO_GROUP[activeTab];

  // Sub-nav pill lookup for the open group. Menu never has one
  // (it opens a drawer instead).
  const subNav: Array<{ id: string; label: string; isActive: boolean; onClick: () => void }> =
    openGroup === 'clients'
      ? [
          { id: 'table', label: t.nav.table, isActive: clientsView === 'table', onClick: () => { onChangeClientsView('table'); if (activeGroup !== 'clients') onChangeTab('clients'); setOpenGroup(null); } },
          { id: 'calendar', label: t.nav.calendar, isActive: clientsView === 'calendar', onClick: () => { onChangeClientsView('calendar'); if (activeGroup !== 'clients') onChangeTab('clients'); setOpenGroup(null); } },
        ]
      : openGroup === 'inbox'
      ? [
          { id: 'messages', label: t.nav.messages, isActive: activeTab === 'messages', onClick: () => { onChangeTab('messages'); setOpenGroup(null); } },
          // Leads is super-only, see tabsFor.
          ...(isSuper
            ? [{ id: 'leads', label: t.nav.leads, isActive: activeTab === 'leads', onClick: () => { onChangeTab('leads'); setOpenGroup(null); } }]
            : []),
          { id: 'assistant', label: t.nav.assistant, isActive: activeTab === 'assistant', onClick: () => { onChangeTab('assistant'); setOpenGroup(null); } },
        ]
      : openGroup === 'studio'
      ? [
          { id: 'journal', label: t.nav.journal, isActive: activeTab === 'journal', onClick: () => { onChangeTab('journal'); setOpenGroup(null); } },
          { id: 'gallery', label: t.nav.gallery, isActive: activeTab === 'gallery', onClick: () => { onChangeTab('gallery'); setOpenGroup(null); } },
          { id: 'reviews', label: t.nav.reviews, isActive: activeTab === 'reviews', onClick: () => { onChangeTab('reviews'); setOpenGroup(null); } },
          { id: 'weddings', label: t.nav.weddings, isActive: activeTab === 'weddings', onClick: () => { onChangeTab('weddings'); setOpenGroup(null); } },
        ]
      : [];

  const toggleGroup = (g: Exclude<NavGroup, 'menu'>) => {
    setOpenGroup((cur) => (cur === g ? null : g));
  };

  const groups: Array<{ id: NavGroup; label: string; icon: typeof FaUsers; onClick: () => void; hasSubmenu: boolean }> = [
    { id: 'clients', label: t.nav.clients, icon: FaUsers, onClick: () => toggleGroup('clients'), hasSubmenu: true },
    { id: 'inbox', label: t.nav.inbox, icon: FaInbox, onClick: () => toggleGroup('inbox'), hasSubmenu: true },
    { id: 'studio', label: t.nav.studio, icon: FaFolder, onClick: () => toggleGroup('studio'), hasSubmenu: true },
    { id: 'menu', label: t.nav.menu, icon: FaBars, onClick: () => { setOpenGroup(null); onOpenMenu(); }, hasSubmenu: false },
  ];

  return (
    <Box
      ref={navRef}
      position="fixed"
      bottom={0}
      left={0}
      right={0}
      zIndex={30}
      display={{ base: 'block', md: 'none' }}
      pointerEvents="none"
    >
      {/* Sub-nav pill strip, appears ABOVE the bottom bar when a
          group's sub-menu is open. Cute spring animation (y +12→0
          with a slight scale bump) so it feels tappable, not just
          faded in. Pointer-events re-enabled on the pill itself so
          taps register but the surrounding padding doesn't intercept
          the outside-click close handler. */}
      <AnimatePresence initial={false} mode="wait">
        {subNav.length > 1 && (
          <MotionBox
            key={openGroup}
            initial={{ opacity: 0, y: 16, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.92 }}
            transition={{ type: 'spring', stiffness: 380, damping: 26, mass: 0.6 }}
            display="flex"
            justifyContent="center"
            px={3}
            mb={2}
            pointerEvents="none"
          >
            <HStack
              spacing={1}
              bg="white"
              border="1px solid"
              borderColor="rgba(201, 169, 110, 0.35)"
              borderRadius="full"
              p="4px"
              boxShadow="0 8px 24px -8px rgba(201, 169, 110, 0.35), 0 2px 6px -2px rgba(0, 0, 0, 0.08)"
              pointerEvents="auto"
            >
              {subNav.map((s) => (
                <Box
                  key={s.id}
                  as="button"
                  type="button"
                  onClick={s.onClick}
                  aria-pressed={s.isActive}
                  px={4}
                  py={2}
                  minH="36px"
                  fontSize="xs"
                  fontWeight="600"
                  letterSpacing="0.12em"
                  textTransform="uppercase"
                  color={s.isActive ? 'white' : 'gray.600'}
                  bg={s.isActive ? 'brand.accent' : 'transparent'}
                  borderRadius="full"
                  border="none"
                  cursor="pointer"
                  transition="all 0.15s"
                  _active={s.isActive ? { bg: 'brand.accentStrong' } : { bg: 'rgba(201, 169, 110, 0.08)' }}
                  sx={{ WebkitTapHighlightColor: 'transparent' }}
                >
                  {s.label}
                </Box>
              ))}
            </HStack>
          </MotionBox>
        )}
      </AnimatePresence>

      {/* Bottom nav bar, 4 groups, always visible. Chevron above the
          icon signals "tap opens a sub-menu"; the chevron rotates
          180° when its group's sub-menu is open. */}
      <Box
        bg="white"
        borderTop="1px solid"
        borderColor="gray.200"
        pb="env(safe-area-inset-bottom)"
        boxShadow="0 -2px 12px -6px rgba(0, 0, 0, 0.08)"
        pointerEvents="auto"
      >
        <Flex align="stretch" role="tablist">
          {groups.map((g) => {
            const isActive = activeGroup === g.id;
            const isOpen = openGroup === g.id;
            return (
              <Box
                key={g.id}
                as="button"
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-expanded={g.hasSubmenu ? isOpen : undefined}
                // Blur any focused input on pointerdown so the tap
                // reliably registers on iOS Safari, otherwise the
                // keyboard dismissal reflow can eat the synthesized
                // click. Complements the visualViewport translation.
                onPointerDown={() => {
                  const el = document.activeElement;
                  if (el instanceof HTMLElement && el !== document.body) el.blur();
                }}
                onClick={g.onClick}
                flex="1"
                minH="60px"
                position="relative"
                display="flex"
                flexDirection="column"
                alignItems="center"
                justifyContent="center"
                gap={1}
                bg="transparent"
                border="none"
                borderTop="2px solid"
                borderTopColor={isActive && g.id !== 'menu' ? 'brand.accent' : 'transparent'}
                color={isActive && g.id !== 'menu' ? 'brand.accent' : 'gray.500'}
                cursor="pointer"
                transition="color 0.15s, background 0.15s"
                _active={{ bg: 'rgba(201, 169, 110, 0.08)' }}
                sx={{ WebkitTapHighlightColor: 'transparent' }}
              >
                {/* Chevron affordance, signals the tab opens a submenu.
                    Small enough to not compete with the icon; rotates
                    when the submenu is open. */}
                {g.hasSubmenu && (
                  <Box
                    position="absolute"
                    top="4px"
                    left="50%"
                    transform={`translateX(-50%) rotate(${isOpen ? 180 : 0}deg)`}
                    transition="transform 0.2s ease"
                    color={isActive ? 'brand.accent' : 'gray.300'}
                    fontSize="8px"
                    lineHeight="1"
                    pointerEvents="none"
                    aria-hidden
                  >
                    ▲
                  </Box>
                )}
                <Icon as={g.icon} boxSize={5} mt={g.hasSubmenu ? '4px' : 0} />
                <Text
                  as="span"
                  fontSize="10px"
                  fontWeight={isActive ? '600' : '500'}
                  letterSpacing="0.06em"
                  textTransform="uppercase"
                  lineHeight="1"
                >
                  {g.label}
                </Text>
              </Box>
            );
          })}
        </Flex>
      </Box>
    </Box>
  );
}

/**
 * Menu drawer, the "More" panel behind the Menu bottom-nav slot.
 * Slides in from the right on both mobile + desktop (Chakra's default
 * for Drawer placement="right"). Holds the meta-actions that don't
 * belong in a tab: sign out, jump-to-public-site links, and (for
 * super only) a shortcut to the Integrations tab.
 *
 * Deliberately a Drawer rather than an inline dropdown so it can hold
 * arbitrarily many items in future without eating bottom-nav space.
 */
function AdminMenuDrawer({
  isOpen,
  onClose,
  adminLevel,
  onSignOut,
  onGoIntegrations,
  onGoCrons,
  onGoUsers,
  onGoDrone,
  onGoTax,
  onGoAnalytics,
}: {
  isOpen: boolean;
  onClose: () => void;
  adminLevel: 'admin' | 'super';
  onSignOut: () => void;
  onGoIntegrations: () => void;
  onGoCrons: () => void;
  onGoUsers: () => void;
  onGoDrone: () => void;
  onGoTax: () => void;
  onGoAnalytics: () => void;
}) {
  const { t, lang, setLang } = useAdminLang();
  return (
    <Drawer isOpen={isOpen} onClose={onClose} placement="right" size="xs">
      <DrawerOverlay />
      <DrawerContent>
        <DrawerCloseButton size="lg" top={3} right={3} />
        <Box px={6} pt={6} pb={2}>
          <Text
            fontSize="xs"
            fontWeight="500"
            textTransform="uppercase"
            letterSpacing="0.25em"
            color="brand.accent"
          >
            {t.common.adminKicker}
          </Text>
          <Text as="h2" fontSize="xl" fontWeight="300" color="gray.800" mt={1}>
            {t.menuDrawer.title}
          </Text>
        </Box>
        <DrawerBody
          pb="max(env(safe-area-inset-bottom), 24px)"
          px={0}
        >
          <VStack align="stretch" spacing={0} mt={4}>
            {/* Language toggle, sits at the top of the drawer so Vero
                can find it fast if the interface came up in the wrong
                language. Two-pill segmented switch, persists per
                browser (localStorage) once she picks explicitly. */}
            <MenuSectionLabel>{t.menuDrawer.language}</MenuSectionLabel>
            <Box px={6} py={3}>
              <MenuLanguageToggle value={lang} onChange={setLang} />
            </Box>

            {/* Public site jumps, Vero's own website links so she
                can preview what she's building. Opens in a new tab
                so the admin session stays intact. */}
            <MenuSectionLabel>{t.menuDrawer.publicSite}</MenuSectionLabel>
            <MenuLink href="/" icon={FaHome} label={t.menuDrawer.home} newTab />
            <MenuLink href="/gallery" icon={FaImage} label={t.nav.gallery} newTab />
            <MenuLink href="/journal" icon={FaBookOpen} label={t.nav.journal} newTab />
            <MenuLink href="/portal" icon={FaExternalLinkAlt} label={t.menuDrawer.clientPortal} newTab />

            <MenuSectionLabel>{t.menuDrawer.numbers}</MenuSectionLabel>
            <MenuButton icon={FaChartBar} label={t.nav.analytics} onClick={onGoAnalytics} />

            {/* Both levels. Out of the tab bar on purpose: it is a checklist
                worked through over a few weeks, not a daily surface. */}
            <MenuSectionLabel>{t.menuDrawer.licences}</MenuSectionLabel>
            <MenuButton icon={FaHelicopter} label={t.nav.drone} onClick={onGoDrone} />

            {adminLevel === 'super' && (
              <>
                <MenuSectionLabel>{t.menuDrawer.super}</MenuSectionLabel>
                <MenuButton icon={FaClock} label={t.nav.crons} onClick={onGoCrons} />
                <MenuButton icon={FaUsersCog} label={t.nav.users} onClick={onGoUsers} />
                <MenuButton icon={FaPlug} label={t.nav.integrations} onClick={onGoIntegrations} />
                <MenuButton icon={FaFileInvoiceDollar} label={t.nav.tax} onClick={onGoTax} />
              </>
            )}

            <MenuSectionLabel>{t.menuDrawer.session}</MenuSectionLabel>
            {adminLevel !== 'super' && (
              <MenuButton icon={FaUsersCog} label={t.users.selfTabTitle} onClick={onGoUsers} />
            )}
            <MenuButton icon={FaSignOutAlt} label={t.menuDrawer.signOut} onClick={onSignOut} danger />
          </VStack>
        </DrawerBody>
      </DrawerContent>
    </Drawer>
  );
}

/** Two-pill RU/EN switcher used in the Menu drawer. */
function MenuLanguageToggle({
  value,
  onChange,
}: {
  value: AdminLang;
  onChange: (l: AdminLang) => void;
}) {
  return (
    <HStack
      spacing={0}
      bg="gray.100"
      borderRadius="full"
      p="3px"
      w="fit-content"
    >
      {(['ru', 'en'] as const).map((l) => {
        const active = value === l;
        return (
          <Box
            key={l}
            as="button"
            type="button"
            onClick={() => onChange(l)}
            aria-pressed={active}
            px={4}
            py={2}
            minH="36px"
            minW="52px"
            fontSize="xs"
            fontWeight="600"
            letterSpacing="0.12em"
            color={active ? 'white' : 'gray.500'}
            bg={active ? 'brand.accent' : 'transparent'}
            borderRadius="full"
            border="none"
            cursor="pointer"
            transition="all 0.15s"
            sx={{ WebkitTapHighlightColor: 'transparent' }}
          >
            {l.toUpperCase()}
          </Box>
        );
      })}
    </HStack>
  );
}

function MenuSectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <Text
      fontSize="2xs"
      fontWeight="600"
      letterSpacing="0.2em"
      textTransform="uppercase"
      color="gray.400"
      px={6}
      pt={4}
      pb={2}
    >
      {children}
    </Text>
  );
}

function MenuLink({
  href,
  icon,
  label,
  newTab,
}: {
  href: string;
  icon: typeof FaHome;
  label: string;
  newTab?: boolean;
}) {
  return (
    <Box
      as="a"
      href={href}
      target={newTab ? '_blank' : undefined}
      rel={newTab ? 'noopener noreferrer' : undefined}
      display="flex"
      alignItems="center"
      gap={3}
      px={6}
      py={3.5}
      minH="52px"
      color="gray.700"
      textDecoration="none"
      transition="background 0.15s"
      _hover={{ bg: 'rgba(201, 169, 110, 0.06)', color: 'brand.accent' }}
      _active={{ bg: 'rgba(201, 169, 110, 0.12)' }}
      sx={{ WebkitTapHighlightColor: 'transparent' }}
    >
      <Icon as={icon} boxSize={4} color="brand.accent" />
      <Text fontSize="sm" fontWeight="400">{label}</Text>
      {newTab && <Icon as={FaExternalLinkAlt} boxSize={2.5} color="gray.400" ml="auto" />}
    </Box>
  );
}

function MenuButton({
  icon,
  label,
  onClick,
  danger = false,
}: {
  icon: typeof FaHome;
  label: string;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <Box
      as="button"
      type="button"
      onClick={onClick}
      display="flex"
      alignItems="center"
      gap={3}
      w="100%"
      textAlign="left"
      px={6}
      py={3.5}
      minH="52px"
      color={danger ? 'red.600' : 'gray.700'}
      bg="transparent"
      border="none"
      cursor="pointer"
      transition="background 0.15s"
      _hover={{ bg: danger ? 'red.50' : 'rgba(201, 169, 110, 0.06)' }}
      _active={{ bg: danger ? 'red.100' : 'rgba(201, 169, 110, 0.12)' }}
      sx={{ WebkitTapHighlightColor: 'transparent' }}
    >
      <Icon as={icon} boxSize={4} color={danger ? 'red.500' : 'brand.accent'} />
      <Text fontSize="sm" fontWeight="400">{label}</Text>
    </Box>
  );
}

/**
 * Wrapped so anything in this route can raise a toast. The app root uses
 * Chakra's toast-free provider to keep the toast component's framer-motion
 * import off the public bundle, so each route that needs toasts mounts the
 * machinery itself. Without this, useToast here would silently render nothing.
 */
export default function AdminWithToasts(props: Record<string, never>) {
  return (
    <ToastHost>
      <Admin {...props} />
    </ToastHost>
  );
}
