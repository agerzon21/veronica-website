import ReactGA from 'react-ga4';

const GA_ID = 'G-T769KRMR0E';
const ADS_ID = 'AW-18082198928';

// Snapshot the landing URL at module evaluation, BEFORE react-router gets a
// chance to rewrite it with pushState. This is the crux of the whole file: no
// gclid is persisted anywhere in this codebase, so Google Ads attribution
// depends entirely on gtag reading the click id off the URL when it executes.
// If gtag boots late and the visitor has already tapped a nav link, the query
// string is gone, the _gcl_aw cookie is never written, and the conversion
// still fires but arrives UNATTRIBUTED, a silent revenue-reporting failure
// with no error anywhere. Capturing it here makes deferral safe.
//
// PRIVATE PAGES (2026-12-15). The admin, the client portal and the pay page are
// never measured, and their addresses never reach Google: a gallery link
// carries its password in the query string (/portal/pass?password=...) and a
// setup or reset link carries a token, and every page view used to send the
// full href. It also counted Vero's and Alex's own time in /admin as visitors.
const PRIVATE_PATH = /^\/(admin|portal|pay)(\/|$)/;
export const isPrivatePath = (path: string) => PRIVATE_PATH.test(path);
const LANDING_PATH = typeof window !== 'undefined' ? window.location.pathname : '/';
const LANDED_PRIVATE = isPrivatePath(LANDING_PATH);
const LANDING_URL =
  typeof window === 'undefined'
    ? ''
    : LANDED_PRIVATE
      ? window.location.origin + LANDING_PATH
      : window.location.href;
// Same leak by the side door: a client who opens the public site in a new tab
// from their gallery arrives with the gallery's full address as the referrer.
const PRIVATE_REFERRER = (() => {
  if (typeof document === 'undefined' || !document.referrer) return null;
  try {
    const from = new URL(document.referrer);
    return from.origin === window.location.origin && isPrivatePath(from.pathname) ? from.origin + from.pathname : null;
  } catch {
    return null;
  }
})();
const IS_PAID_CLICK = /[?&](gclid|gbraid|wbraid|msclkid|dclid)=/.test(LANDING_URL);

let booted = false;
// Buffers the full href, not just the path. A pageview flushed after a late
// boot would otherwise fall back to gtag's auto-collected page_location, which
// by then is whatever page the visitor has since navigated to.
const pendingPageViews: { path: string; location: string }[] = [];

let adsConfigured = false;

/**
 * Configure the Google Ads destination. Assumes gtag already exists.
 *
 * Deliberately NOT part of the default boot. `gtag('config', 'AW-…')` makes
 * gtag.js fetch and evaluate a whole second container, and measured on the
 * throttled profile that is 157.8 KB and 709 ms of script evaluation, which is
 * 53% of the page's entire Total Blocking Time. Every organic visitor was
 * paying that for a destination most of them will never trigger.
 *
 * The three cases that DO need it, all preserved:
 *  - a paid click (IS_PAID_CLICK) configures it immediately, so the click id is
 *    read off the landing URL and attribution is never lost;
 *  - the /contact funnel, which ends in the conversion, configures it on entry;
 *  - any real interaction configures it, which is what keeps remarketing
 *    audiences working for organic visitors who actually engage.
 *
 * What is genuinely given up: an organic visitor who lands, never touches the
 * page, and leaves is no longer added to a remarketing audience. Conversions
 * and attribution are unaffected, because both require one of the three above.
 */
const configureAds = () => {
  if (adsConfigured || typeof window === 'undefined') return;
  const gtag = (window as any).gtag;
  if (typeof gtag !== 'function') return;
  adsConfigured = true;
  // The pinned landing URL is what lets the conversion linker read the click id
  // even on a late boot.
  gtag('config', ADS_ID, { page_location: LANDING_URL });
};

/**
 * Bring up gtag AND the Ads destination. Use before anything that must reach
 * Google Ads; ensureAnalytics alone no longer guarantees it.
 */
export const ensureAdsDestination = () => {
  if (typeof window === 'undefined') return;
  ensureAnalytics();
  configureAds();
};

/**
 * Load gtag now. Idempotent and synchronous, safe to call from anywhere,
 * including immediately before sending a conversion.
 */
export const ensureAnalytics = () => {
  if (booted || typeof window === 'undefined') return;
  booted = true;

  // send_page_view false because ScrollToTop already sends one per route
  // without it the landing page gets counted twice.
  //
  // page_location is deliberately NOT set here. A gtag config parameter is a
  // sticky default merged into every later event for that measurement ID, so
  // pinning it would report the landing URL for the whole session: /gallery,
  // /photo/*, and /contact/thank-you would all show up as the landing page in
  // GA4, and every paid click would spawn a unique gclid-bearing row. It goes
  // on each page_view event instead, see trackPageView.
  //
  // The one exception is a visit that STARTED on a private page. gtag would
  // otherwise read the address bar itself, password and all, for anything sent
  // from there (a chunk-load error report, say), so it is pinned to the bare path.
  ReactGA.initialize(GA_ID, {
    gtagOptions: {
      send_page_view: false,
      ...(LANDED_PRIVATE ? { page_location: LANDING_URL } : {}),
      ...(PRIVATE_REFERRER ? { page_referrer: PRIVATE_REFERRER } : {}),
    },
  });

  // The Ads destination is configured separately, and NOT on every load. See
  // configureAds below.
  if (IS_PAID_CLICK || LANDING_PATH.startsWith('/contact')) configureAds();

  // Flush anything ScrollToTop queued while we were waiting, each with the URL
  // it was actually captured at.
  pendingPageViews.splice(0).forEach(({ path, location }) => {
    ReactGA.send({ hitType: 'pageview', page: path, location });
  });
};

/**
 * Defer gtag out of the critical window, with two hard exemptions.
 * Returns a cleanup function.
 */
export const scheduleAnalytics = () => {
  if (typeof window === 'undefined') return () => {};

  // Nothing to measure on a private page. If the visitor moves on to the
  // public site, trackPageView brings analytics up then.
  if (LANDED_PRIVATE) return () => {};

  // Never defer money paths. A lost gclid costs more than 356KB saves, and
  // the /contact funnel ends in the Ads conversion.
  if (IS_PAID_CLICK || LANDING_PATH.startsWith('/contact')) {
    ensureAnalytics();
    return () => {};
  }

  // Anchored to navigation start, not to when this effect happened to mount
  // mount is already ~4s in on a throttled phone, so a naive delay would push
  // gtag LATER than it loads today and make TBT worse.
  const delay = Math.max(0, 1500 - performance.now());
  const timer = window.setTimeout(ensureAnalytics, delay);

  // Any real interaction means a session worth measuring, and worth
  // remarketing to, so this brings up the Ads destination as well.
  const boot = () => ensureAdsDestination();
  const events = ['pointerdown', 'keydown'] as const;
  events.forEach((e) => window.addEventListener(e, boot, { once: true, passive: true }));

  return () => {
    clearTimeout(timer);
    events.forEach((e) => window.removeEventListener(e, boot));
  };
};

// Google Ads conversion, fires when a contact-form submission actually
// lands on /contact/thank-you (guarded by ThankYou's autoReplyPayload
// check so direct visits / refreshes / back-navs don't inflate).
//
// The send_to value pairs the Ads account with the specific conversion
// action; both together identify which conversion this event belongs to.
// value + currency are for reporting only, we hard-code $1 USD because
// a contact-form lead has no inherent monetary value at submission time.
export const trackAdsLeadConversion = () => {
  if (typeof window === 'undefined') return;
  // Force gtag AND the Ads destination up before sending. Without the second,
  // the event reaches dataLayer ahead of its config and gtag.js drops it on the
  // floor, which is a silent revenue-reporting failure.
  ensureAdsDestination();
  const gtag = (window as any).gtag;
  if (typeof gtag === 'function') {
    gtag('event', 'conversion', {
      send_to: `${ADS_ID}/2-7CCNim4tMcEJDroa5D`,
      value: 1.0,
      currency: 'USD',
    });
  }
};

// Track page views. Buffered rather than sent blind: react-ga4 does NOT no-op
// before initialize, it would push into dataLayer ahead of the js/config
// pair, and gtag.js drops events that precede a destination's config.
export const trackPageView = (path: string) => {
  if (isPrivatePath(path)) return;
  const location = typeof window !== 'undefined' ? window.location.href : '';
  if (!booted) {
    pendingPageViews.push({ path, location });
    if (LANDED_PRIVATE) ensureAnalytics();
    return;
  }
  ReactGA.send({ hitType: 'pageview', page: path, location });
};

// Track events. Every caller is user-initiated, so booting here is free
// the pointerdown listener in scheduleAnalytics has almost always fired
// already, and ensureAnalytics is idempotent.
export const trackEvent = (category: string, action: string, label?: string) => {
  ensureAnalytics();
  ReactGA.event({
    category,
    action,
    label,
  });
};

// Track social media clicks
export const trackSocialClick = (platform: string) => {
  trackEvent('Social', 'Click', platform);
};

// Track gallery interactions
export const trackGalleryInteraction = (action: string, category?: string) => {
  trackEvent('Gallery', action, category);
};

// Track contact form submissions (WhatsApp/Email/Instagram clicks).
// Form submission conversions are tracked on the /contact/thank-you page.
export const trackContactSubmission = (method: string) => {
  trackEvent('Contact', 'Submit', method);
};

/**
 * What a visitor tapped, as an event name Google Analytics can count.
 *
 * The kind is IN the name (click_whatsapp, click_instagram) rather than in a
 * parameter, because a parameter only becomes reportable after someone
 * registers it by hand in the GA4 console, while event names always are. The
 * admin Analytics page (api/admin/_analytics.ts) reads exactly these names.
 */
export const clickKind = (href: string, origin: string): string | null => {
  let url: URL;
  try {
    url = new URL(href, origin);
  } catch {
    return null;
  }
  if (url.protocol === 'mailto:') return 'email';
  if (url.protocol === 'tel:' || url.protocol === 'sms:') return 'phone';
  if (url.protocol === 'whatsapp:') return 'whatsapp';
  if (url.origin === origin) {
    if (url.pathname === '/contact') return 'contact_page';
    return null;
  }
  const host = url.hostname.replace(/^www\./, '');
  const on = (domain: string) => host === domain || host.endsWith(`.${domain}`);
  if (on('wa.me') || on('whatsapp.com')) return 'whatsapp';
  if (on('instagram.com') || on('ig.me')) return 'instagram';
  if (on('facebook.com') || on('m.me')) return 'facebook';
  if (on('yelp.com')) return 'yelp';
  if (on('google.com') || on('g.page') || on('maps.app.goo.gl')) return 'google_reviews';
  return null;
};

/**
 * One listener for the whole site, instead of an onClick on every link.
 *
 * The helpers above existed for years and nothing but the thank-you page ever
 * called them, so the site had no idea whether anyone tapped WhatsApp. A single
 * delegated listener cannot be forgotten when a button is added.
 */
export const watchInteractions = () => {
  if (typeof window === 'undefined') return () => {};

  const onClick = (e: MouseEvent) => {
    if (isPrivatePath(window.location.pathname)) return;
    const link = (e.target as Element | null)?.closest?.('a[href]');
    const kind = link && clickKind(link.getAttribute('href') || '', window.location.origin);
    if (!kind) return;
    ensureAnalytics();
    ReactGA.event(`click_${kind}`, { page_location: window.location.href });
  };

  // Once per load: how many people who open the contact form begin filling it
  // in. Against generate_lead it says how many give up halfway.
  let started = false;
  const onFocus = (e: FocusEvent) => {
    if (started || window.location.pathname !== '/contact') return;
    if (!(e.target as Element | null)?.closest?.('form')) return;
    started = true;
    ensureAnalytics();
    ReactGA.event('inquiry_start', { page_location: window.location.href });
  };

  // Capture, so a handler that stops propagation cannot hide a tap.
  document.addEventListener('click', onClick, true);
  document.addEventListener('focusin', onFocus);
  return () => {
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('focusin', onFocus);
  };
};
