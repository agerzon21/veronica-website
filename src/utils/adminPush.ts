/**
 * The browser side of notifications on the admin app (2026-12-18). The
 * server side is api/_push.ts; the worker that shows them is
 * public/admin-sw.js. Used by the Notifications page and the one-time card on
 * Today.
 *
 * Permission belongs to the DEVICE: Vero's iPhone and her laptop each say yes
 * (or no) on their own. On an iPhone, Web Push exists only inside an app added
 * to the Home Screen, from iOS 16.4: a Safari tab has no PushManager at all.
 */

export type PushSupport =
  /** Ready to ask. */
  | 'ok'
  /** An iPhone or iPad in Safari: add the admin to the Home Screen first. */
  | 'needs-install'
  /** This browser cannot do it (an old iOS, a webview). */
  | 'unsupported';

const SW_URL = '/admin-sw.js';
const SW_SCOPE = '/admin';

export const isIOS = (): boolean => {
  if (typeof navigator === 'undefined') return false;
  // iPadOS reports itself as a Mac; touch gives it away.
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
};

export const isStandalone = (): boolean => {
  if (typeof window === 'undefined') return false;
  try {
    return window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  } catch {
    return false;
  }
};

export function pushSupport(): PushSupport {
  if (typeof window === 'undefined') return 'unsupported';
  const has = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (has) return 'ok';
  if (isIOS() && !isStandalone()) return 'needs-install';
  return 'unsupported';
}

export function permission(): NotificationPermission {
  return typeof Notification === 'undefined' ? 'default' : Notification.permission;
}

async function registration(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration(SW_SCOPE);
  if (existing) return existing;
  return navigator.serviceWorker.register(SW_URL, { scope: SW_SCOPE });
}

/** This device's subscription, if it has one. Never throws. */
export async function currentSubscription(): Promise<PushSubscription | null> {
  if (pushSupport() !== 'ok') return null;
  try {
    const reg = await navigator.serviceWorker.getRegistration(SW_SCOPE);
    return (await reg?.pushManager.getSubscription()) ?? null;
  } catch {
    return null;
  }
}

async function post<T = Record<string, unknown>>(action: string, body: Record<string, unknown>): Promise<T & { success?: boolean; error?: string }> {
  const res = await fetch(`/api/admin/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T & { success?: boolean; error?: string };
  if (!res.ok || data.success === false) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export type EnableResult = 'on' | 'denied' | 'dismissed';

/**
 * Ask, subscribe, and tell the server. Call it straight from a tap: iOS only
 * shows the permission prompt for a user gesture, so the prompt comes FIRST,
 * before any network wait could make the browser forget the tap.
 */
export async function enablePush(password: string, lang: 'en' | 'ru'): Promise<EnableResult> {
  const answer = await Notification.requestPermission();
  if (answer === 'denied') return 'denied';
  if (answer !== 'granted') return 'dismissed';
  const reg = await registration();
  const { publicKey, configured } = await post<{ publicKey: string | null; configured: boolean }>('push-public-key', { password });
  if (!configured || !publicKey) throw new Error('not-configured');
  let sub = await reg.pushManager.getSubscription();
  // A subscription made with a different server key cannot be reused.
  if (sub && sub.options.applicationServerKey) {
    const had = new Uint8Array(sub.options.applicationServerKey);
    const want = keyBytes(publicKey);
    if (had.length !== want.length || had.some((b, i) => b !== want[i])) {
      await sub.unsubscribe().catch(() => {});
      sub = null;
    }
  }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
  await post('push-subscribe', { password, subscription: sub.toJSON(), lang });
  return 'on';
}

/** Turn this device off, on both ends. */
export async function disablePush(password: string): Promise<void> {
  const sub = await currentSubscription();
  if (!sub) return;
  await post('push-unsubscribe', { password, endpoint: sub.endpoint }).catch(() => {});
  await sub.unsubscribe().catch(() => {});
}

export interface PushCategories {
  messages: boolean;
  leads: boolean;
  bookings: boolean;
  contracts: boolean;
  payments: boolean;
  attention: boolean;
  quiet: boolean;
}

export interface PushState {
  configured: boolean;
  prefs: PushCategories;
  devices: Array<{ id: string; user_agent: string | null; created_at: string; last_success_at: string | null; this_device: boolean }>;
  thisDevice: boolean;
}

/** Whether the server has its keys. False on any error: a card offering a button that cannot work is worse than no card. */
export async function pushServerReady(password: string): Promise<boolean> {
  try {
    const r = await post<{ configured: boolean; publicKey: string | null }>('push-public-key', { password });
    return Boolean(r.configured && r.publicKey);
  } catch {
    return false;
  }
}

export const loadPushState = (password: string, endpoint: string | null) =>
  post<PushState>('push-prefs-get', { password, endpoint });

export const savePushPrefs = (password: string, prefs: Partial<PushCategories>, endpoint: string | null, lang: 'en' | 'ru') =>
  post<{ prefs: PushCategories }>('push-prefs-set', { password, prefs, endpoint, lang });

export const sendTestPush = (password: string, endpoint: string | null) =>
  post<{ sent: number; failed: number; removed: number }>('push-test', { password, endpoint });

/** Keep the worker registered whenever the admin opens, so a new version of it is picked up. */
export function refreshWorker(): void {
  if (pushSupport() !== 'ok') return;
  navigator.serviceWorker.getRegistration(SW_SCOPE).then((reg) => reg?.update()).catch(() => {});
}

/** The number on the app icon, where the device supports one. */
export function setBadge(count: number): void {
  const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
  try {
    if (count > 0) nav.setAppBadge?.(count)?.catch(() => {});
    else nav.clearAppBadge?.()?.catch(() => {});
  } catch {
    /* not supported */
  }
}
