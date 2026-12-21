import ToastHost from '../components/ui/ToastHost';
import {
  Box,
  VStack,
  Text,
  Input,
  Flex,
  Spinner,
  ThemeProvider,
  useDisclosure,
  useToast,
} from '@chakra-ui/react';
import { useEffect, useRef, useState, useCallback } from 'react';
import { Helmet } from 'react-helmet-async';
import CTAButton from '../components/ui/CTAButton';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import SignInStage from '../components/SignInStage';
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
import AdminMessages, { REFINE_SESSION_KEY, waitingForReply, type ConversationSummary } from '../components/AdminMessages';
import AdminToday from '../components/AdminToday';
import AdminCalendarView from '../components/AdminCalendarView';
import { AdminMore, AdminPhoneBar, AdminRail, RAIL_W } from '../components/AdminNav';
import AdminQuickFind from '../components/AdminQuickFind';
import { ADMIN_GROUND, useAdminAppHead } from '../components/useAdminAppHead';
import type { DashTab } from '../components/adminTabs';
import type { ClientFilter } from '../components/adminClients';
import { todoItems } from '../components/adminFollowUps';
import adminTheme from '../theme/admin';
import { clearAllDrafts } from '../components/draftStore';
import AdminAssistant from '../components/AdminAssistant';
import AdminCrons from '../components/AdminCrons';
import AdminDroneLicense from '../components/AdminDroneLicense';
import AdminTax from '../components/AdminTax';
import AdminAnalytics from '../components/AdminAnalytics';
import AdminMoney from '../components/AdminMoney';
import AdminUsers from '../components/AdminUsers';
import AdminNotifications, { AdminPushPrompt } from '../components/AdminNotifications';
import { refreshWorker, setBadge } from '../utils/adminPush';
import { MAIN_TABS, WEBSITE_TABS, BUSINESS_TABS, SETUP_TABS } from '../components/adminTabs';
import { AdminI18nProvider, useAdminLang, readAdminLang, adminDict } from '../i18n/admin';

/** The pages that show bookings, and so fetch them again when they open. */
const READS_BOOKINGS: DashTab[] = ['today', 'clients', 'calendar'];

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

/**
 * Where the session lives. A browser tab keeps it in sessionStorage, so it
 * dies with the tab, as above. The home-screen app (Add to Home Screen on
 * Vero's iPhone) keeps it in localStorage: iOS throws an installed app's
 * sessionStorage away every time the app is closed, which would mean signing
 * in on every open. It is her own phone, and the server ends a session after
 * 30 days whatever the device holds.
 */
const isInstalledApp = (): boolean => {
  if (typeof window === 'undefined') return false;
  try {
    return window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  } catch {
    return false;
  }
};
const sessionStore = (): Storage => (isInstalledApp() ? localStorage : sessionStorage);

/**
 * A code that was sent and not used yet (2026-12-20). iOS often reloads a
 * home-screen app that sat in the background, and she leaves it for Mail to
 * read the code. The step lived only in React state, so she came back to the
 * email box, asked again, and the new code spent the one she had just read.
 * Kept for the code's own life on the server (CODE_TTL_MS in _login-code.ts).
 * localStorage, not the session store: a tab's sessionStorage survives a
 * reload anyway, and the app's is what iOS throws away.
 */
const CODE_PENDING_KEY = 'vg:adminCodePending';
const CODE_PENDING_MS = 10 * 60 * 1000;
const readCodePending = (): { email: string; sentAt: number } | null => {
  try {
    const raw = localStorage.getItem(CODE_PENDING_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { email?: unknown; sentAt?: unknown };
    const age = typeof v.sentAt === 'number' ? Date.now() - v.sentAt : Infinity;
    if (typeof v.email === 'string' && v.email && age >= 0 && age < CODE_PENDING_MS) return { email: v.email, sentAt: v.sentAt as number };
    localStorage.removeItem(CODE_PENDING_KEY);
  } catch {
    /* blocked or unreadable: start at the email box */
  }
  return null;
};
const saveCodePending = (email: string) => {
  try {
    localStorage.setItem(CODE_PENDING_KEY, JSON.stringify({ email, sentAt: Date.now() }));
  } catch {
    /* private-mode Safari: the step just will not survive a reload */
  }
};
const clearCodePending = () => {
  try {
    localStorage.removeItem(CODE_PENDING_KEY);
  } catch {
    /* ignore */
  }
};

/** Back in the app after this long away, the booking lists are fetched again. */
const STALE_AFTER_MS = 15_000;

/** Session tokens are 64 hex chars; a typed password is not. */
const looksLikeSessionToken = (v: string) => /^[a-f0-9]{64}$/.test(v);

const Admin = () => {
  const toast = useToast();
  // Add to Home Screen opens the admin as its own app.
  useAdminAppHead();
  // Email is lazy-initialized from localStorage so a returning
  // admin sees their address already filled in, a real quality-of-
  // life win for Vero, who signs in daily. hasSavedEmail gates the
  // "Welcome back" line on the login screen (new visitors see the
  // stock form). Both use the same read helper so they can't drift.
  // A code sent before a reload brings its address back with it.
  const [codePending] = useState(readCodePending);
  const [email, setEmail] = useState(() => codePending?.email ?? readSavedEmail());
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
      return sessionStore().getItem(ADMIN_SESSION_KEY) ?? '';
    } catch {
      return '';
    }
  });
  // What the user types on the login screen. Separate state, deliberately.
  // The two steps of signing in: the email, then the code that was sent to it.
  const [codeStep, setCodeStep] = useState(() => codePending !== null);
  const [code, setCode] = useState('');
  const [codeNote, setCodeNote] = useState<'' | 'resent'>('');
  // True while we are trying a stored token, so the login form does not flash
  // before we know whether the session is still good.
  const [restoring, setRestoring] = useState(() => {
    try {
      return looksLikeSessionToken(sessionStore().getItem(ADMIN_SESSION_KEY) ?? '');
    } catch {
      return false;
    }
  });
  const restoreAttempted = useRef(false);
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
  // Today is the normal landing page, but an open refine session outranks it:
  // if she was mid-refine on a reply and the page reloaded (a phone
  // pull-to-refresh is the way this actually happens), coming back to Today
  // strands the panel AdminMessages is about to restore.
  // A thread to open when Messages next mounts: the Email button on a
  // client's record hands one over (messages-open-client).
  const [openConversation, setOpenConversation] = useState<string | null>(null);
  // With it, a request for that thread's Assistant (Send follow-up).
  const [openAssistantPrompt, setOpenAssistantPrompt] = useState<string | null>(null);
  const [dashTab, setDashTab] = useState<DashTab>(() => {
    try {
      return localStorage.getItem(REFINE_SESSION_KEY) ? 'messages' : 'today';
    } catch {
      return 'today';
    }
  });
  // The chip Clients opens on, when Today sent her there for one group. A key
  // beside it, because the list reads it once, when it mounts.
  const [clientsFilter, setClientsFilter] = useState<ClientFilter>('all');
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
  const findDisclosure = useDisclosure();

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
            sessionStore().setItem(ADMIN_SESSION_KEY, data.session_token);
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

  /**
   * Sign-in by emailed code (2026-12-17): the email box sends a code
   * (api/admin/_login-code.ts), the code box exchanges it for a session.
   * There is no password anywhere on this screen.
   */
  const rememberEmail = () => {
    try {
      localStorage.setItem(SAVED_EMAIL_KEY, email.trim());
      setHasSavedEmail(true);
    } catch {
      /* localStorage blocked, no-op */
    }
  };
  const requestCode = async (again = false) => {
    if (!email.trim()) return;
    setSubmitting(true);
    setError('');
    setCodeNote('');
    try {
      const res = await fetch('/api/admin/login-code-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        rememberEmail();
        saveCodePending(email.trim());
        setCodeStep(true);
        setCode('');
        if (again) setCodeNote('resent');
      } else {
        setError(data.error || adminDict.auth.signInFailed[readAdminLang('en')]);
      }
    } catch {
      setError('Could not reach the server.');
    }
    setSubmitting(false);
  };
  const verifyCode = async () => {
    const digits = code.replace(/\D/g, '');
    if (digits.length !== 6) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch('/api/admin/login-code-verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), code: digits }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success && typeof data.session_token === 'string') {
        setPassword(data.session_token);
        try {
          sessionStore().setItem(ADMIN_SESSION_KEY, data.session_token);
        } catch {
          // Private-mode Safari can throw; this tab still works.
        }
        const r = await loadPortals({ password: data.session_token });
        if (!r.ok) setError(r.error || 'Sign in failed.');
        else {
          clearCodePending();
          setCodeStep(false);
          setCode('');
        }
      } else {
        setError(data.error || 'Sign in failed.');
      }
    } catch {
      setError('Could not reach the server.');
    }
    setSubmitting(false);
  };
  const handleLogin = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (codeStep) await verifyCode();
    else await requestCode();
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
    // A code sent to the old address goes with it, or a reload brings it back.
    clearCodePending();
    setCodeStep(false);
    setCode('');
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
      sessionStore().removeItem(ADMIN_SESSION_KEY);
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

    clearCodePending();
    setPortals(null);
    setEmail('');
    setPassword('');
    setCodeStep(false);
    setCode('');
    setError('');
    setView({ kind: 'dashboard' });
    setDashTab('today');
    setAdminLevel('admin');
    menuDisclosure.onClose();
    // Bounce to the marketing home. If someone else picks up the
    // laptop, there's nothing on-screen telling them the URL that
    // reveals the sign-in form. Not in the home-screen app: '/' is outside
    // its scope, so it opened in a browser sheet and the app then reopened
    // on the public site. It is her own phone, so the app stays on sign-in.
    window.location.href = isInstalledApp() ? '/admin' : '/';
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
          sessionStore().removeItem(ADMIN_SESSION_KEY);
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
      // The new-client forms have no draft to come back to, so leaving one is
      // always asked about.
      if ((view.kind === 'detail' && detailDirty.length > 0) || view.kind === 'new-full' || view.kind === 'new-gallery') {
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
        setClientsFilter('all');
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
    if (READS_BOOKINGS.includes(dashTab) && portals && password) void loadPortals({ password });
    // loadPortals closes over stable setters; password and portals are read
    // at the moment the tab opens, which is the point.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dashTab]);

  // The home-screen app has no reload and no pull-to-refresh, so coming back
  // to it is the refresh: after 15 seconds away (it was a minute, 2026-12-20),
  // and on a page restored from the back-forward cache.
  useEffect(() => {
    if (!READS_BOOKINGS.includes(dashTab) || !password) return;
    let hiddenAt = 0;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
        return;
      }
      if (hiddenAt && Date.now() - hiddenAt > STALE_AFTER_MS) void loadPortals({ password });
      hiddenAt = 0;
    };
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) void loadPortals({ password });
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pageshow', onPageShow);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dashTab, password]);

  /**
   * Who is waiting for an answer, for Today and the number on Messages. The
   * Messages page keeps its own list fresh, so this rests while it is open.
   */
  const [threads, setThreads] = useState<ConversationSummary[] | null>(null);
  const signedIn = portals !== null;
  // Quick find: Cmd+K on a Mac, Ctrl+K elsewhere, from anywhere in the admin.
  const openFind = findDisclosure.onOpen;
  useEffect(() => {
    if (!signedIn) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openFind();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [signedIn, openFind]);
  useEffect(() => {
    if (!signedIn || !password || dashTab === 'messages') return;
    let gone = false;
    const load = async () => {
      if (document.visibilityState === 'hidden') return;
      try {
        const res = await fetch('/api/admin/messages-list', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password }),
        });
        const data = await res.json();
        if (!gone && res.ok && data.success) setThreads(data.conversations);
      } catch {
        // A number on a menu item is not worth an error message.
      }
    };
    void load();
    const every = setInterval(() => void load(), 90_000);
    // A poll skipped while hidden used to wait up to 90 seconds more.
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void load();
    };
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) void load();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      gone = true;
      clearInterval(every);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, [signedIn, password, dashTab]);
  const unread = threads?.filter(waitingForReply) ?? null;

  /**
   * Notifications on the admin app (2026-12-18). A tap on one lands here with
   * where it points: /admin?conversation=, ?client= or ?tab=. Cold, that is
   * the address the app opened at (?client= is read where the view starts);
   * warm, public/admin-sw.js posts it to the open window instead of
   * reloading, so nothing half typed is lost, and it goes through the same
   * unsaved-work guard as a tab tap.
   */
  const [launchSearch] = useState(() => (typeof window === 'undefined' ? '' : window.location.search));
  const openPushTarget = useCallback(
    (url: string) => {
      let q: URLSearchParams;
      try {
        q = new URL(url, window.location.origin).searchParams;
      } catch {
        return;
      }
      const conversation = q.get('conversation');
      const client = q.get('client');
      const tab = q.get('tab') as DashTab | null;
      if (conversation) {
        requestNav(() => {
          setOpenConversation(conversation);
          setDashTab('messages');
          setView({ kind: 'dashboard' });
        });
      } else if (client) {
        requestNav(() => setView({ kind: 'detail', id: client }));
      } else if (tab && [...MAIN_TABS, ...WEBSITE_TABS, ...BUSINESS_TABS, ...SETUP_TABS].some((d) => d.id === tab)) {
        navigateToTab(tab);
      }
    },
    [requestNav, navigateToTab],
  );
  const launchHandled = useRef(false);
  useEffect(() => {
    if (!signedIn || launchHandled.current) return;
    launchHandled.current = true;
    if (/[?&](conversation|tab)=/.test(launchSearch)) openPushTarget(launchSearch);
    refreshWorker();
  }, [signedIn, launchSearch, openPushTarget]);
  useEffect(() => {
    if (!signedIn || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type === 'admin-push-open' && typeof e.data.url === 'string') openPushTarget(e.data.url);
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, [signedIn, openPushTarget]);
  // The number on the app icon follows the number on Messages.
  const unreadCount = unread?.length ?? null;
  useEffect(() => {
    if (unreadCount !== null) setBadge(unreadCount);
  }, [unreadCount]);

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
    // The Money page keeps its month in the address (?tab=money&month=), so
    // Back walks the months and a link opens one; it clears it on leaving.
    if (view.kind !== 'detail' && /^\?tab=money&month=\d{4}-\d{2}$/.test(window.location.search)) return;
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
    // A booking, or a new one being typed in, belongs to Clients wherever it was opened from.
    const here: DashTab = view.kind === 'dashboard' ? dashTab : 'clients';
    const navCounts = { today: todoItems(portals).filter((i) => !i.done).length, messages: unread?.length ?? 0 };
    return (
      <ThemeProvider theme={adminTheme}>
      <AdminI18nProvider adminLevel={adminLevel}>
        <Helmet>
          <title>Admin | Vero Photography</title>
          <meta name="robots" content="noindex, nofollow" />
        </Helmet>
        <Box
          bg="admin.ground"
          color="gray.800"
          minH="100vh"
          // Admin panel hides the site-wide Navbar + Footer (App.tsx +
          // login-only Navbar/Footer in this file), so the top gap
          // just clears the iOS status bar / notch. Bottom gap clears
          // our fixed bottom-nav bar + iOS home indicator.
          pt={{ base: 'calc(env(safe-area-inset-top) + 18px)', md: 9 }}
          pb={{ base: 'calc(92px + env(safe-area-inset-bottom))', md: 12 }}
          // The side insets matter in landscape, where an iPhone's notch and
          // rounded corners sit on the left and right (iOS ignores the
          // manifest's orientation, so landscape happens).
          pr={{ base: 'max(16px, env(safe-area-inset-right))', md: 'max(32px, env(safe-area-inset-right))' }}
          pl={{
            base: 'max(16px, env(safe-area-inset-left))',
            md: `calc(${RAIL_W.md} + 32px + env(safe-area-inset-left))`,
            xl: `calc(${RAIL_W.xl} + 32px + env(safe-area-inset-left))`,
          }}
          // For the bars inside a page that are fixed to the window.
          sx={{ '--admin-rail': { base: RAIL_W.base, md: RAIL_W.md, xl: RAIL_W.xl } }}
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
              {dashTab === 'today' && (
                <AdminToday
                  portals={portals}
                  unread={unread}
                  onOpenPortal={(id) => setView({ kind: 'detail', id })}
                  onOpenConversation={(id) => {
                    setOpenConversation(id);
                    setDashTab('messages');
                  }}
                  onOpenMessages={() => setDashTab('messages')}
                  onOpenCalendar={() => setDashTab('calendar')}
                  onOpenClients={(filter) => {
                    setClientsFilter(filter);
                    setDashTab('clients');
                  }}
                  onFollowUp={startFollowUp}
                  onNewClient={() => setView({ kind: 'mode-chooser' })}
                  notice={<AdminPushPrompt adminPassword={password} onOpenSettings={() => setDashTab('notifications')} />}
                  adminPassword={password}
                  onOpenMoney={() => setDashTab('money')}
                />
              )}
              {dashTab === 'calendar' && (
                <AdminCalendarView portals={portals} onOpenPortal={(id) => setView({ kind: 'detail', id })} />
              )}
              {dashTab === 'clients' && (
                <AdminDashboard
                  portals={portals}
                  onNewClient={() => setView({ kind: 'mode-chooser' })}
                  onOpenPortal={(id) => setView({ kind: 'detail', id })}
                  onRefresh={handleRefresh}
                  initialFilter={clientsFilter}
                  onVisibleOrderChange={setVisibleOrder}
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
                <AdminLeads
                  adminPassword={password}
                  adminLevel={adminLevel}
                  onOpenConversation={(conversationId) => {
                    setOpenConversation(conversationId);
                    setDashTab('messages');
                  }}
                />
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
              {dashTab === 'notifications' && <AdminNotifications adminPassword={password} adminLevel={adminLevel} />}
              {dashTab === 'drone' && <AdminDroneLicense adminPassword={password} />}
              {dashTab === 'tax' && adminLevel === 'super' && <AdminTax adminPassword={password} />}
              {/* Both levels: the numbers are Vero's as much as Alex's. */}
              {dashTab === 'money' && <AdminMoney adminPassword={password} />}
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
        <AdminRail
          active={here}
          isSuper={adminLevel === 'super'}
          counts={navCounts}
          onGo={navigateToTab}
          onMore={menuDisclosure.onOpen}
          onNew={() => requestNav(() => setView({ kind: 'mode-chooser' }))}
          onFind={findDisclosure.onOpen}
        />
        {/* Out of the way of the new-client forms, which have their own way back
            and their own button at the foot of the screen. */}
        {(view.kind === 'dashboard' || view.kind === 'detail') && (
          <AdminPhoneBar active={here} counts={navCounts} onGo={navigateToTab} onMore={menuDisclosure.onOpen} />
        )}

        {/* The same question the Back button asks, for the exits that are now
            possible from the bottom of the screen. ConfirmDialog rather than a
            second inline panel: the nav bar is fixed at the bottom and an
            inline warning anchored at the top of a very long page would be off
            screen at the moment it fires. */}
        <LeaveDetailDialog
          isOpen={pendingNav !== null}
          fields={view.kind === 'detail' ? detailDirty : null}
          onConfirm={() => {
            const go = pendingNav;
            setPendingNav(null);
            setDetailDirty([]);
            go?.();
          }}
          onCancel={() => setPendingNav(null)}
        />

        <AdminMore
          isOpen={menuDisclosure.isOpen}
          onClose={menuDisclosure.onClose}
          active={here}
          isSuper={adminLevel === 'super'}
          onGo={navigateToTab}
          onSignOut={handleSignOut}
          onFind={findDisclosure.onOpen}
        />

        <AdminQuickFind
          isOpen={findDisclosure.isOpen}
          onClose={findDisclosure.onClose}
          isSuper={adminLevel === 'super'}
          password={password}
          portals={portals}
          onTab={navigateToTab}
          onNew={() => requestNav(() => setView({ kind: 'mode-chooser' }))}
          onClient={(id) => requestNav(() => setView({ kind: 'detail', id }))}
          onConversation={(id) =>
            requestNav(() => {
              setOpenConversation(id);
              setDashTab('messages');
              setView({ kind: 'dashboard' });
            })
          }
        />
      </AdminI18nProvider>
      </ThemeProvider>
    );
  }

  // Restoring a stored session. Shown INSTEAD of the login form so a returning
  // admin does not see a sign-in screen flash before landing on the dashboard.
  // Bounded by the restore effect, which always clears this flag.
  if (restoring) {
    return (
      // The admin's ground, so a launch goes cream splash, cream, cream (it
      // was black in between).
      <Box minH="100vh" bg={ADMIN_GROUND} display="flex" alignItems="center" justifyContent="center" data-testid="admin-restoring">
        <Spinner color="#1d1a17" emptyColor="rgba(29,26,23,0.12)" size="lg" thickness="2px" speed="0.8s" />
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
    codeIntro: adminDict.auth.codeIntro[loginLang],
    sendCode: adminDict.auth.sendCode[loginLang],
    sendingCode: adminDict.auth.sendingCode[loginLang],
    codeSent: adminDict.auth.codeSent[loginLang],
    codeLabel: adminDict.auth.codeLabel[loginLang],
    verifyCta: adminDict.auth.verifyCta[loginLang],
    verifying: adminDict.auth.verifying[loginLang],
    resendCode: adminDict.auth.resendCode[loginLang],
    codeResent: adminDict.auth.codeResent[loginLang],
    otherEmail: adminDict.auth.otherEmail[loginLang],
    signInCta: adminDict.auth.signInCta[loginLang],
    signingIn: adminDict.auth.signingIn[loginLang],
    adminKicker: adminDict.common.adminKicker[loginLang],
  };
  const hour = new Date().getHours();
  const greeting = adminDict.auth[hour < 12 ? 'goodMorning' : hour < 18 ? 'goodAfternoon' : 'goodEvening'][loginLang];
  const today = new Date().toLocaleDateString(loginLang === 'ru' ? 'ru-RU' : 'en-US', {
    weekday: 'long', month: 'long', day: 'numeric',
  });
  const loginField = {
    h: '52px',
    bg: 'white',
    border: '1px solid',
    borderColor: 'brand.field',
    borderRadius: 0,
    color: 'gray.800',
    // 16px keeps iOS Safari from zooming the whole page in on focus.
    fontSize: '16px',
    fontWeight: '400',
    _placeholder: { color: 'gray.500' },
    _hover: { borderColor: 'brand.accentText' },
    _focus: { borderColor: 'brand.accentText', boxShadow: '0 0 0 1px #8a6e35' },
  };
  return (
    <>
      {/* Inside the home-screen app the site's own menu would lead out of the app. */}
      {!isInstalledApp() && <Navbar />}
      <Helmet>
        <title>Admin | Vero Photography</title>
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
      {/* The cursor starts in the email box, so typing does not stop the
          photographs here: they would never move. */}
      <SignInStage
        eyebrow={today}
        title={greeting}
        pauseLabel={adminDict.auth.photosPause[loginLang]}
        playLabel={adminDict.auth.photosPlay[loginLang]}
        holdWhileTyping={false}
        noHeader={isInstalledApp()}
      >
        <Box px={{ base: 6, md: 10 }} py={{ base: 8, md: 10 }}>
          <Text textStyle="eyebrow">{loginT.adminKicker}</Text>
          <Text as="h2" textStyle="contentTitle" fontSize={{ base: '1.875rem', md: '2.25rem' }} mt={4} mb={0}>
            {loginT.signInTitle}
          </Text>
          <Box w="40px" h="1px" bg="brand.accent" mt={5} mb={8} />

          {/* Only when this browser remembers an email. The second line
              clears it, so another person here has a way out. */}
          {hasSavedEmail && email && (
            <Box mb={6}>
              <Text fontSize="sm" color="gray.700" wordBreak="break-word">
                Welcome back, {email}
              </Text>
              <Box
                as="button"
                type="button"
                onClick={handleClearSavedEmail}
                fontSize="sm"
                color="brand.accentText"
                py={1}
                _hover={{ textDecoration: 'underline' }}
                sx={{ WebkitTapHighlightColor: 'transparent' }}
              >
                Sign in as different user
              </Box>
            </Box>
          )}

          <Box as="form" onSubmit={handleLogin} w="100%" data-testid="admin-login-form">
            <VStack spacing={5} w="100%" align="stretch">
              {!codeStep ? (
                <>
                  <Text fontSize="sm" color="gray.600" mt={-2}>
                    {loginT.codeIntro}
                  </Text>
                  <Box>
                    <Text textStyle="fieldLabel" as="label" htmlFor="admin-email" display="block" mb={2}>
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
                      inputMode="email"
                      {...loginField}
                    />
                  </Box>
                </>
              ) : (
                <>
                  <Text fontSize="sm" color="gray.700" mt={-2} wordBreak="break-word" data-testid="admin-code-sent">
                    {codeNote === 'resent' ? loginT.codeResent : loginT.codeSent(email.trim())}
                  </Text>
                  <Box>
                    <Text textStyle="fieldLabel" as="label" htmlFor="admin-code" display="block" mb={2}>
                      {loginT.codeLabel}
                    </Text>
                    <Input
                      id="admin-code"
                      value={code}
                      onChange={(e) => {
                        const v = e.target.value.replace(/\D/g, '').slice(0, 6);
                        setCode(v);
                      }}
                      placeholder="000000"
                      autoFocus
                      // iOS offers the code from Mail or Messages right above the keyboard.
                      autoComplete="one-time-code"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={6}
                      {...loginField}
                      fontSize="24px"
                      letterSpacing="0.4em"
                      textAlign="center"
                      sx={{ fontVariantNumeric: 'tabular-nums' }}
                    />
                  </Box>
                </>
              )}
              {error && (
                <Text role="alert" fontSize="sm" color="red.600">
                  {error}
                </Text>
              )}
              <CTAButton
                type="submit"
                variant="solid"
                size="lg"
                fullWidth
                isLoading={submitting}
                isDisabled={codeStep ? code.length !== 6 : !email.trim()}
                loadingText={codeStep ? loginT.verifying : loginT.sendingCode}
              >
                {codeStep ? loginT.verifyCta : loginT.sendCode}
              </CTAButton>
              {codeStep && (
                <Flex justify="space-between" gap={3} flexWrap="wrap">
                  {[
                    { label: loginT.resendCode, onClick: () => void requestCode(true), id: 'admin-resend-code' },
                    {
                      label: loginT.otherEmail,
                      onClick: () => {
                        clearCodePending();
                        setCodeStep(false);
                        setCode('');
                        setError('');
                      },
                      id: 'admin-other-email',
                    },
                  ].map((b) => (
                    <Box
                      key={b.id}
                      as="button"
                      type="button"
                      data-testid={b.id}
                      onClick={b.onClick}
                      fontSize="sm"
                      color="brand.accentText"
                      py={2}
                      _hover={{ textDecoration: 'underline' }}
                      sx={{ WebkitTapHighlightColor: 'transparent' }}
                    >
                      {b.label}
                    </Box>
                  ))}
                </Flex>
              )}
            </VStack>
          </Box>
        </Box>
      </SignInStage>
      {!isInstalledApp() && <Footer />}
    </>
  );
};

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
  /** The unsaved fields of a client's record, or null for a new-client form. */
  fields: string[] | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { t } = useAdminLang();
  return (
    <ConfirmDialog
      isOpen={isOpen}
      title={fields ? t.clientDetail.unsavedHeading : t.nav.leaveForm.title}
      body={fields ? t.clientDetail.unsavedBody(fields.join(', ')) : t.nav.leaveForm.body}
      confirmLabel={fields ? t.clientDetail.unsavedLeave : t.nav.leaveForm.leave}
      cancelLabel={fields ? t.clientDetail.unsavedStay : t.nav.leaveForm.stay}
      danger
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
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
