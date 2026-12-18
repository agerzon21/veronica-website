/**
 * Notifications on the admin app (Web Push), from 2026-12-18.
 *
 * Alex: the admin saved as an app on the iPhone should "send me notifications
 * whenever people send me an email or a new message or there's a new client
 * or anything that needs my attention", with the settings inside the admin.
 *
 * HOW IT FITS TOGETHER
 *   - The phone (or a browser) asks permission, subscribes through
 *     public/admin-sw.js, and posts the subscription to push-subscribe. One
 *     row per device in admin_push_subscriptions (migration 061).
 *   - Something happens (a message, an enquiry, a signature, a payment) and
 *     its handler calls notifyAdmins(category, ...). This module finds every
 *     device whose owner has that category on, encrypts a small JSON payload
 *     to each, and hands it to the push service (Apple, Google, Mozilla).
 *   - The service worker shows it; a tap opens the admin at payload.url.
 *
 * NEVER IN THE WAY. A notification is a courtesy on top of something that has
 * already happened, so nothing here may fail or slow the request that
 * triggered it: notifyAdmins never throws, and the caller waits at most
 * NOTIFY_CAP_MS for it (the rest carries on under waitUntil). Without the
 * three VAPID_* variables it logs once and does nothing.
 *
 * WHAT A NOTIFICATION MAY SAY. It shows on a lock screen, so: a name, a short
 * preview of a message (~80 characters), the kind of thing that happened.
 * Never a money amount, a password, a code or card details.
 *
 * Underscore-prefixed so Vercel does not expose it as a route.
 */

import { sendNotification, setVapidDetails } from 'web-push';
import { waitUntil } from '@vercel/functions';
import { getDb } from './_db.js';
import { countsAsNew, needsClassification, threadFacts, unreadClientThreads } from './_client-thread.js';

export const PUSH_CATEGORIES = ['messages', 'leads', 'bookings', 'contracts', 'payments', 'attention'] as const;
export type PushCategory = (typeof PUSH_CATEGORIES)[number];

/** Stored per person in admin_users.notification_prefs. A missing key is ON, except quiet. */
export type PushPrefs = Partial<Record<PushCategory, boolean>> & { quiet?: boolean };

export type PushLang = 'en' | 'ru';
/** Plain text, or one line per language. */
export type Localized = string | { en: string; ru: string };

export interface PushMessage {
  title: Localized;
  body: Localized;
  /** Where a tap goes. Always inside /admin. */
  url: string;
  /** Same tag replaces the older notification instead of stacking: one per conversation. */
  tag?: string;
  /** The app icon's number, when the sender knows it. */
  badge?: number;
}

export interface SendOptions {
  /** Only super admins (Alex): for the problems only he handles. Default: everyone. */
  superOnly?: boolean;
  /** Only this person's devices. */
  userId?: string;
  /** Only this one device. */
  endpoint?: string;
  /** A test from the settings screen: ignores the category switches and quiet hours. */
  ignorePrefs?: boolean;
}

export interface SendResult {
  sent: number;
  failed: number;
  removed: number;
  skipped?: 'not-configured' | 'no-devices';
}

/** How long a triggering request waits for the push services before moving on. */
export const NOTIFY_CAP_MS = 2000;
/** A device that has failed this many times in a row (not 404/410, those go at once) is dropped. */
const MAX_FAILURES = 15;
/** Quiet hours, Eastern time, where Vero works: nothing from 22:00 to 06:59. */
const QUIET_FROM = 22;
const QUIET_TO = 7;
const QUIET_TZ = 'America/New_York';
const PREVIEW_CHARS = 80;
const ICON = '/assets/images/admin-icon-192.png';

// ── Configuration ──────────────────────────────────────────────────────────

let configured: boolean | null = null;
let warned = false;

/** The public half of the VAPID pair, for the browser's subscribe call. Null when unset. */
export function vapidPublicKey(): string | null {
  return process.env.VAPID_PUBLIC_KEY?.trim() || null;
}

export function pushConfigured(): boolean {
  if (configured !== null) return configured;
  const pub = vapidPublicKey();
  const priv = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim();
  if (!pub || !priv || !subject) {
    if (!warned) {
      console.warn('[push] VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY or VAPID_SUBJECT is not set; notifications are off');
      warned = true;
    }
    configured = false;
    return false;
  }
  try {
    setVapidDetails(subject, pub, priv);
    configured = true;
  } catch (err) {
    console.error('[push] the VAPID details were refused; notifications are off:', (err as Error).message);
    configured = false;
  }
  return configured;
}

// ── Small helpers, shared with the handlers ────────────────────────────────

/** Missing keys are on; quiet is off unless set. */
export function normalizePrefs(raw: unknown): Required<PushPrefs> {
  const p = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out = {} as Required<PushPrefs>;
  for (const c of PUSH_CATEGORIES) out[c] = p[c] !== false;
  out.quiet = p.quiet === true;
  return out;
}

export function isQuietHour(now = new Date()): boolean {
  const hour = Number(
    new Intl.DateTimeFormat('en-US', { timeZone: QUIET_TZ, hour: 'numeric', hourCycle: 'h23' }).format(now),
  );
  return hour >= QUIET_FROM || hour < QUIET_TO;
}

/** First line of a message, squeezed and cut to fit a lock screen. */
export function preview(text: string | null | undefined, max = PREVIEW_CHARS): string {
  const flat = String(text ?? '').replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}

const pick = (v: Localized, lang: PushLang): string => (typeof v === 'string' ? v : v[lang] ?? v.en);

/**
 * Push services an admin device can actually be subscribed to. The server
 * POSTs to whatever URL a subscription names, so anything else is refused at
 * subscribe time rather than fetched later. A local address is allowed only
 * off Vercel, for the tests.
 */
const PUSH_HOSTS = [
  'web.push.apple.com',
  'fcm.googleapis.com',
  'updates.push.services.mozilla.com',
  'notify.windows.com',
  'push.services.mozilla.com',
];
export function allowedEndpoint(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length > 1000) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  const host = url.hostname.toLowerCase();
  if (PUSH_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) return url.toString();
  if (!process.env.VERCEL && (host === '127.0.0.1' || host === 'localhost')) return url.toString();
  return null;
}

// ── Sending ────────────────────────────────────────────────────────────────

interface DeviceRow {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  lang: PushLang;
  prefs: unknown;
}

/**
 * Send one notification to every device that wants it. Resolves with counts;
 * rejects only on a database error (notifyAdmins swallows that).
 */
export async function sendToAdmins(
  category: PushCategory,
  msg: PushMessage,
  opts: SendOptions = {},
): Promise<SendResult> {
  if (!pushConfigured()) return { sent: 0, failed: 0, removed: 0, skipped: 'not-configured' };
  const sql = getDb();
  const rows = (await sql`
    SELECT s.id, s.user_id, s.endpoint, s.p256dh, s.auth, s.lang, u.notification_prefs AS prefs
    FROM admin_push_subscriptions s
    JOIN admin_users u ON u.id = s.user_id
    WHERE u.is_active
      AND (${opts.superOnly === true}::boolean = FALSE OR u.level = 'super')
      AND (${opts.userId ?? null}::uuid IS NULL OR s.user_id = ${opts.userId ?? null}::uuid)
      AND (${opts.endpoint ?? null}::text IS NULL OR s.endpoint = ${opts.endpoint ?? null}::text)
  `) as DeviceRow[];

  const quiet = isQuietHour();
  const targets = opts.ignorePrefs
    ? rows
    : rows.filter((r) => {
        const prefs = normalizePrefs(r.prefs);
        return prefs[category] && !(prefs.quiet && quiet);
      });
  if (targets.length === 0) return { sent: 0, failed: 0, removed: 0, skipped: 'no-devices' };

  const result: SendResult = { sent: 0, failed: 0, removed: 0 };
  await Promise.all(
    targets.map(async (row) => {
      const lang: PushLang = row.lang === 'ru' ? 'ru' : 'en';
      const payload = JSON.stringify({
        title: pick(msg.title, lang),
        body: pick(msg.body, lang),
        url: msg.url.startsWith('/admin') ? msg.url : '/admin',
        tag: msg.tag,
        badge: msg.badge,
        icon: ICON,
        category,
      });
      try {
        await sendNotification({ endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } }, payload, {
          TTL: 24 * 60 * 60,
          urgency: category === 'messages' || category === 'leads' || category === 'bookings' ? 'high' : 'normal',
          timeout: NOTIFY_CAP_MS + 3000,
        });
        result.sent++;
        await sql`UPDATE admin_push_subscriptions SET last_success_at = NOW(), failures = 0 WHERE id = ${row.id}`;
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          // The device unsubscribed, the app was deleted, or the browser reset
          // its push registration. That subscription will never work again.
          result.removed++;
          await sql`DELETE FROM admin_push_subscriptions WHERE id = ${row.id}`;
          return;
        }
        result.failed++;
        console.error(`[push] device ${row.id} refused (${status ?? 'network'}):`, (err as Error).message);
        const left = (await sql`
          UPDATE admin_push_subscriptions SET failures = failures + 1 WHERE id = ${row.id} RETURNING failures
        `) as Array<{ failures: number }>;
        if ((left[0]?.failures ?? 0) >= MAX_FAILURES) {
          result.removed++;
          await sql`DELETE FROM admin_push_subscriptions WHERE id = ${row.id}`;
        }
      }
    }),
  );
  console.log(`[push] ${category}: sent=${result.sent} failed=${result.failed} removed=${result.removed}`);
  return result;
}

/**
 * The call for triggers. Never throws, and waits at most NOTIFY_CAP_MS; past
 * that the send carries on under waitUntil, after the response has gone.
 */
export async function notifyAdmins(category: PushCategory, msg: PushMessage, opts: SendOptions = {}): Promise<void> {
  try {
    if (!pushConfigured()) return;
    const sending = sendToAdmins(category, msg, opts).then(
      () => undefined,
      (err) => console.error(`[push] ${category} failed:`, err),
    );
    try {
      waitUntil(sending);
    } catch {
      /* off Vercel: nothing to extend */
    }
    await Promise.race([sending, new Promise<void>((r) => setTimeout(r, NOTIFY_CAP_MS))]);
  } catch (err) {
    console.error(`[push] ${category} failed:`, err);
  }
}

// ── Triggers that need a little reading first ──────────────────────────────

const CHANNEL: Record<string, Localized> = {
  email: { en: 'Email', ru: 'Почта' },
  instagram: { en: 'Instagram', ru: 'Instagram' },
  whatsapp: { en: 'WhatsApp', ru: 'WhatsApp' },
};

/**
 * How long a new message from an unknown sender may wait for its thread to be
 * classified (client or not) before the notification goes out anyway. The
 * summary that does the classifying keeps running past this and is cached for
 * when Vero opens the thread; only the decision stops waiting. api/inbox.ts
 * runs for up to 60 s, so this sits well inside it.
 */
export const CLASSIFY_WAIT_MS = 20_000;

type Classifier = (sql: ReturnType<typeof getDb>, conversationId: string) => Promise<string | null>;

/** Builds (or reuses) the thread summary and returns its classification. */
const summaryClassifier: Classifier = async (sql, conversationId) => {
  const { ensureSummary } = await import('./admin/_messages-summary.js');
  const out = await ensureSummary(sql, conversationId);
  return out.status === 'ok' ? out.summary.classification : null;
};

let classifier: Classifier = summaryClassifier;
let classifyWaitMs = CLASSIFY_WAIT_MS;

/** Tests swap the model call out (and shorten the wait); pass nothing to restore both. */
export function setClassifierForTests(fn?: Classifier, waitMs?: number): void {
  classifier = fn ?? summaryClassifier;
  classifyWaitMs = waitMs ?? CLASSIFY_WAIT_MS;
}

/** The classification, or null when it failed or took too long (fail open). */
async function classifyWithin(sql: ReturnType<typeof getDb>, conversationId: string): Promise<string | null> {
  const running = classifier(sql, conversationId).catch((err) => {
    console.warn('[push] classification failed, notifying anyway:', err);
    return null;
  });
  try {
    waitUntil(running);
  } catch {
    /* off Vercel: nothing to extend */
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((r) => {
    timer = setTimeout(() => r(null), classifyWaitMs);
  });
  try {
    return await Promise.race([running, late]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * A new message from a person. Reads the stored row back so every channel
 * goes through the same checks: inbound only (an echo of Vero's own reply is
 * not news), and only a thread that counts as from a client
 * (api/_client-thread.ts): never one Vero marked Personal or Promotional,
 * never a likely scam, never one the summary calls personal, spam or a
 * collaboration pitch. A known client always gets through. An unknown sender
 * with no verdict yet is classified first; if that fails or is slow, it
 * notifies anyway.
 */
export async function notifyInboundMessage(messageId: string): Promise<void> {
  try {
    if (!pushConfigured()) return;
    const sql = getDb();
    const rows = (await sql`
      SELECT m.direction, m.channel, m.body, m.conversation_id,
             c.contact_name, c.contact_handle, c.external_user_id
      FROM messages m
      JOIN conversations c ON c.id = m.conversation_id
      WHERE m.id = ${messageId}
      LIMIT 1
    `) as Array<{
      direction: string;
      channel: string | null;
      body: string | null;
      conversation_id: string;
      contact_name: string | null;
      contact_handle: string | null;
      external_user_id: string | null;
    }>;
    const m = rows[0];
    if (!m || m.direction !== 'inbound') return;
    const facts = await threadFacts(sql, m.conversation_id);
    if (!facts) return;
    if (needsClassification(facts)) {
      const verdict = await classifyWithin(sql, m.conversation_id);
      if (verdict) facts.classification = verdict;
    }
    if (!countsAsNew(facts)) return;

    const who = m.contact_name?.trim() || m.contact_handle?.trim() || m.external_user_id?.trim() || '';
    const channel = CHANNEL[m.channel ?? ''] ?? { en: 'Message', ru: 'Сообщение' };
    const badge = await unreadThreads(sql);
    await notifyAdmins('messages', {
      title: who
        ? { en: `${who} · ${pick(channel, 'en')}`, ru: `${who} · ${pick(channel, 'ru')}` }
        : { en: `New message · ${pick(channel, 'en')}`, ru: `Новое сообщение · ${pick(channel, 'ru')}` },
      body: preview(m.body) || { en: 'Open to read it.', ru: 'Открой, чтобы прочитать.' },
      url: `/admin?conversation=${m.conversation_id}`,
      tag: `conversation-${m.conversation_id}`,
      badge: badge ?? undefined,
    });
  } catch (err) {
    console.error('[push] inbound message notification failed:', err);
  }
}

/** The same count the admin's Messages tab shows: unread threads that count as from a client. */
async function unreadThreads(sql: ReturnType<typeof getDb>): Promise<number | null> {
  try {
    return await unreadClientThreads(sql);
  } catch {
    return null;
  }
}

/**
 * A new enquiry from the contact form ('leads'), or a signed-in client asking
 * for another session ('bookings'). The name, the kind of session and the
 * date they asked about; never the package line, which carries a price.
 */
export async function notifyNewEnquiry(
  category: 'leads' | 'bookings',
  lead: { name: string; shootType?: string | null; date?: string | null; message?: string | null },
  conversationId: string | null,
): Promise<void> {
  const name = preview(lead.name, 40);
  const facts = [preview(lead.shootType, 40), preview(lead.date, 40)].filter(Boolean).join(', ');
  const body = preview([facts, lead.message].filter(Boolean).join('. '));
  await notifyAdmins(category, {
    title:
      category === 'leads'
        ? { en: `New enquiry · ${name}`, ru: `Новая заявка · ${name}` }
        : { en: `${name} wants another session`, ru: `${name} хочет ещё одну съёмку` },
    body: body || { en: 'Open to read it.', ru: 'Открой, чтобы прочитать.' },
    url: conversationId ? `/admin?conversation=${conversationId}` : '/admin?tab=messages',
    tag: conversationId ? `conversation-${conversationId}` : undefined,
  });
}

/** The name a booking goes by on a lock screen: the display name, else the first name. */
async function bookingName(portalId: string): Promise<string> {
  try {
    const rows = (await getDb()`
      SELECT client_display_name, partner_1_first_name FROM client_portals WHERE id = ${portalId} LIMIT 1
    `) as Array<{ client_display_name: string | null; partner_1_first_name: string | null }>;
    return preview(rows[0]?.client_display_name || rows[0]?.partner_1_first_name || '', 40);
  } catch {
    return '';
  }
}

/** A client signed their contract. */
export async function notifyContractSigned(portalId: string, name?: string | null): Promise<void> {
  try {
    const who = preview(name ?? '', 40) || (await bookingName(portalId));
    await notifyAdmins('contracts', {
      title: { en: 'Contract signed', ru: 'Договор подписан' },
      body: who
        ? { en: `${who} signed their contract.`, ru: `${who}: договор подписан.` }
        : { en: 'A client signed their contract.', ru: 'Клиент подписал договор.' },
      url: `/admin?client=${portalId}`,
      tag: `contract-${portalId}`,
    });
  } catch (err) {
    console.error('[push] contract notification failed:', err);
  }
}

/** A card payment was recorded. Never the amount: this shows on a lock screen. */
export async function notifyPaymentReceived(portalId: string, kind: 'retainer' | 'balance' | 'tip'): Promise<void> {
  try {
    const who = await bookingName(portalId);
    const en = { retainer: 'paid the retainer', balance: 'made a payment', tip: 'left a tip' }[kind];
    const ru = { retainer: 'задаток оплачен картой', balance: 'оплата картой', tip: 'чаевые картой' }[kind];
    await notifyAdmins('payments', {
      title: { en: 'Payment received', ru: 'Оплата получена' },
      body: who
        ? { en: `${who} ${en} by card.`, ru: `${who}: ${ru}.` }
        : { en: `A client ${en} by card.`, ru: `Клиент: ${ru}.` },
      url: `/admin?client=${portalId}`,
      tag: `payment-${portalId}`,
    });
  } catch (err) {
    console.error('[push] payment notification failed:', err);
  }
}

/**
 * A payment or contract problem that needs a person (api/_payment-alerts.ts).
 * Alex's only, like the email it rides beside; the details stay in the admin,
 * since the summary names amounts.
 */
export async function notifyNeedsAttention(source: 'contract' | 'payment'): Promise<void> {
  await notifyAdmins(
    'attention',
    {
      title: { en: 'Needs your attention', ru: 'Нужно твоё внимание' },
      body:
        source === 'contract'
          ? { en: 'A contract signing went wrong. Details are in the admin and your email.', ru: 'Подписание договора прошло с ошибкой. Подробности в админке и в почте.' }
          : { en: 'A payment could not be recorded. Details are in the admin and your email.', ru: 'Оплату не удалось записать. Подробности в админке и в почте.' },
      url: '/admin?tab=integrations',
      tag: 'payment-issue',
    },
    { superOnly: true },
  );
}
