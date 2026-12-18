import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getDb } from '../_db.js';
import { lookupEnvAccount, requireAdmin } from '../_admin-auth.js';
import {
  PUSH_CATEGORIES,
  allowedEndpoint,
  normalizePrefs,
  pushConfigured,
  sendToAdmins,
  vapidPublicKey,
  type PushPrefs,
} from '../_push.js';

/**
 * Notification settings for the admin app (2026-12-18). See api/_push.ts for
 * how a notification travels; these are the six routes the settings screen
 * (src/components/AdminNotifications.tsx) talks to. All POST, all signed in.
 *
 *   push-public-key   → { success, configured, publicKey }
 *   push-subscribe    { subscription: {endpoint, keys:{p256dh, auth}}, lang }
 *                     → { success }   this device, for the signed-in person
 *   push-unsubscribe  { endpoint }    → { success }
 *   push-prefs-get    { endpoint? }   → { success, configured, prefs, devices, thisDevice }
 *   push-prefs-set    { prefs, endpoint?, lang? } → { success, prefs }
 *   push-test         { endpoint? }   → { success, sent, failed, removed }
 *
 * Preferences belong to the PERSON (admin_users.notification_prefs) and apply
 * to all their devices; permission and subscription belong to the DEVICE.
 */

type Sql = ReturnType<typeof getDb>;

/**
 * The admin_users row behind this request. A session token carries it; the
 * old env-password sign-in does not, so that one is matched by its email.
 */
async function signedInUser(req: VercelRequest, res: VercelResponse): Promise<string | null> {
  if (req.method !== 'POST') {
    res.status(405).json({ success: false, error: 'Method not allowed' });
    return null;
  }
  const auth = await requireAdmin(req.body?.password);
  if (!auth.ok) {
    res.status(auth.status).json({ success: false, error: auth.error });
    return null;
  }
  const userId = auth.userId ?? (await lookupEnvAccount(auth.level))?.id ?? null;
  if (!userId) {
    res.status(409).json({ success: false, error: 'This sign-in has no admin user to attach notifications to.' });
    return null;
  }
  return userId;
}

const langOf = (v: unknown): 'en' | 'ru' => (v === 'ru' ? 'ru' : 'en');

export async function publicKeyHandler(req: VercelRequest, res: VercelResponse) {
  const userId = await signedInUser(req, res);
  if (!userId) return;
  return res.status(200).json({ success: true, configured: pushConfigured(), publicKey: vapidPublicKey() });
}

export async function subscribeHandler(req: VercelRequest, res: VercelResponse) {
  const userId = await signedInUser(req, res);
  if (!userId) return;
  const sub = req.body?.subscription;
  const endpoint = allowedEndpoint(sub?.endpoint);
  const p256dh = typeof sub?.keys?.p256dh === 'string' ? sub.keys.p256dh.slice(0, 200) : '';
  const auth = typeof sub?.keys?.auth === 'string' ? sub.keys.auth.slice(0, 100) : '';
  if (!endpoint || !p256dh || !auth) {
    return res.status(400).json({ success: false, error: 'That is not a push subscription this server can use.' });
  }
  const ua = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'].slice(0, 300) : null;
  try {
    const sql = getDb();
    // The same device subscribing again, or signing in as someone else,
    // moves its one row rather than adding a second.
    await sql`
      INSERT INTO admin_push_subscriptions (user_id, endpoint, p256dh, auth, user_agent, lang)
      VALUES (${userId}, ${endpoint}, ${p256dh}, ${auth}, ${ua}, ${langOf(req.body?.lang)})
      ON CONFLICT (endpoint) DO UPDATE SET
        user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth,
        user_agent = EXCLUDED.user_agent, lang = EXCLUDED.lang, failures = 0
    `;
    return res.status(200).json({ success: true });
  } catch (err) {
    console.error('[admin/push-subscribe] failed:', err);
    return res.status(500).json({ success: false, error: 'Could not save this device.' });
  }
}

export async function unsubscribeHandler(req: VercelRequest, res: VercelResponse) {
  const userId = await signedInUser(req, res);
  if (!userId) return;
  const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint : '';
  if (!endpoint) return res.status(400).json({ success: false, error: 'Which device?' });
  try {
    await getDb()`DELETE FROM admin_push_subscriptions WHERE endpoint = ${endpoint} AND user_id = ${userId}`;
    return res.status(200).json({ success: true });
  } catch (err) {
    console.error('[admin/push-unsubscribe] failed:', err);
    return res.status(500).json({ success: false, error: 'Could not turn this device off.' });
  }
}

async function readPrefs(sql: Sql, userId: string) {
  const rows = (await sql`SELECT notification_prefs FROM admin_users WHERE id = ${userId}`) as Array<{
    notification_prefs: unknown;
  }>;
  return normalizePrefs(rows[0]?.notification_prefs);
}

export async function prefsGetHandler(req: VercelRequest, res: VercelResponse) {
  const userId = await signedInUser(req, res);
  if (!userId) return;
  const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint : null;
  try {
    const sql = getDb();
    const prefs = await readPrefs(sql, userId);
    const devices = (await sql`
      SELECT id::text, user_agent, created_at, last_success_at, endpoint = ${endpoint ?? ''} AS this_device
      FROM admin_push_subscriptions WHERE user_id = ${userId}
      ORDER BY created_at
    `) as Array<{ id: string; user_agent: string | null; created_at: string; last_success_at: string | null; this_device: boolean }>;
    return res.status(200).json({
      success: true,
      configured: pushConfigured(),
      prefs,
      devices,
      thisDevice: devices.some((d) => d.this_device),
    });
  } catch (err) {
    console.error('[admin/push-prefs-get] failed:', err);
    return res.status(500).json({ success: false, error: 'Could not load the notification settings.' });
  }
}

export async function prefsSetHandler(req: VercelRequest, res: VercelResponse) {
  const userId = await signedInUser(req, res);
  if (!userId) return;
  const asked = req.body?.prefs;
  if (!asked || typeof asked !== 'object') return res.status(400).json({ success: false, error: 'No settings sent.' });
  // Only known keys, only booleans: this column is read by every send.
  const clean: PushPrefs = {};
  for (const c of PUSH_CATEGORIES) if (typeof asked[c] === 'boolean') clean[c] = asked[c];
  if (typeof asked.quiet === 'boolean') clean.quiet = asked.quiet;
  try {
    const sql = getDb();
    const rows = (await sql`
      UPDATE admin_users SET notification_prefs = notification_prefs || ${JSON.stringify(clean)}::jsonb, updated_at = NOW()
      WHERE id = ${userId}
      RETURNING notification_prefs
    `) as Array<{ notification_prefs: unknown }>;
    // The language the admin is showing now, for this device's notifications.
    const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint : null;
    if (endpoint && (req.body?.lang === 'ru' || req.body?.lang === 'en')) {
      await sql`UPDATE admin_push_subscriptions SET lang = ${req.body.lang} WHERE endpoint = ${endpoint} AND user_id = ${userId}`;
    }
    return res.status(200).json({ success: true, prefs: normalizePrefs(rows[0]?.notification_prefs) });
  } catch (err) {
    console.error('[admin/push-prefs-set] failed:', err);
    return res.status(500).json({ success: false, error: 'Could not save the notification settings.' });
  }
}

export async function testHandler(req: VercelRequest, res: VercelResponse) {
  const userId = await signedInUser(req, res);
  if (!userId) return;
  if (!pushConfigured()) {
    return res.status(503).json({ success: false, error: 'Notifications are not set up on the server yet.' });
  }
  const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint : undefined;
  try {
    const result = await sendToAdmins(
      'attention',
      {
        title: { en: 'Vero Admin', ru: 'Vero Admin' },
        body: { en: 'Notifications are on. This is what they look like.', ru: 'Уведомления включены. Вот так они выглядят.' },
        url: '/admin?tab=notifications',
        tag: 'push-test',
      },
      { userId, endpoint, ignorePrefs: true },
    );
    return res.status(200).json({ success: true, ...result });
  } catch (err) {
    console.error('[admin/push-test] failed:', err);
    return res.status(500).json({ success: false, error: 'Could not send the test.' });
  }
}
