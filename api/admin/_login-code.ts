import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { getDb } from '../_db.js';
import { createAdminSession } from '../_admin-auth.js';
import { sendEmail } from '../_auto-reply.js';
import { emailCode, emailHeading, emailKicker, emailLayout, emailP } from '../_email-layout.js';
import { adminCodeKeys, adminVerifyKeys, clearFailures, recordFailure, throttled, tooManyAttempts } from '../portal/_throttle.js';

/**
 * Admin sign-in by emailed code (2026-12-17). Alex: "no username password
 * combos. Put in your email, get a code to that email, put in that code, and
 * then you're in."
 *
 *   POST /api/admin/login-code-request { email }
 *     → 200 { success: true }, ALWAYS, at a uniform pace. Sends a six-digit
 *       code if the address belongs to an active admin. The answer never says
 *       whether it did, same reasoning as the portal's reset request
 *       (api/portal/_request-reset.ts): the admin's address is not something
 *       to confirm to a stranger.
 *
 *   POST /api/admin/login-code-verify { email, code }
 *     → 200 { success: true, session_token, level } on the right code, then
 *       the panel carries on exactly as after a password sign-in: the token
 *       is an admin_sessions row (30 days).
 *     → 401 on a wrong, used or expired code; 429 past the throttle.
 *
 * A code lasts ten minutes, works once, and is spent after five wrong tries;
 * asking for a new one spends any older one. Only SHA-256(user:code) is
 * stored. Wrong codes are also counted per address and per network
 * (_throttle.ts), so a script cannot walk a million codes across many sends.
 *
 * The email goes from signin@ rather than Vero's own address: a mail app can
 * file mail "from yourself" under Sent. It carries Auto-Submitted, which is
 * what keeps it out of the admin's own Messages (_email-webhook.ts skips
 * auto-submitted mail).
 *
 * The old email + password sign-in (api/admin/_portals.ts) still works on the
 * server, as the way in if email is ever down; the panel no longer offers it.
 */

const CODE_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const MIN_RESPONSE_MS = 1500;
const WRONG_DELAY_MS = 750;
const SIGNIN_FROM = 'Vero Photography <signin@vero.photography>';

const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');
const codeHash = (userId: string, code: string) => sha256(`${userId}:${code}`);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const emailOf = (v: unknown) => (typeof v === 'string' ? v.trim().toLowerCase() : '');

interface AdminRow {
  id: string;
  level: 'admin' | 'super';
  display_name: string | null;
}

async function activeAdmin(sql: ReturnType<typeof getDb>, email: string): Promise<AdminRow | null> {
  const rows = (await sql`
    SELECT id, level, display_name FROM admin_users
    WHERE LOWER(email) = ${email} AND is_active
    LIMIT 1
  `) as AdminRow[];
  return rows[0] ?? null;
}

export async function requestHandler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method not allowed' });
  const email = emailOf(req.body?.email);
  if (!email || !email.includes('@')) return res.status(400).json({ success: false, error: 'Email is required' });

  const started = Date.now();
  const uniform = async () => {
    const wait = MIN_RESPONSE_MS - (Date.now() - started);
    if (wait > 0) await sleep(wait);
    return res.status(200).json({ success: true });
  };

  try {
    const sql = getDb();
    const keys = adminCodeKeys(req, email);
    const gate = await throttled(sql, keys);
    if (gate.blocked) {
      res.setHeader('Retry-After', String(gate.retryAfterSec));
      return res.status(429).json({ success: false, error: tooManyAttempts(gate.retryAfterSec) });
    }
    await recordFailure(sql, keys);

    const user = await activeAdmin(sql, email);
    if (!user) return uniform();

    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    // One live code at a time: a new one spends the old.
    await sql`UPDATE admin_login_codes SET used_at = NOW() WHERE user_id = ${user.id} AND used_at IS NULL`;
    await sql`
      INSERT INTO admin_login_codes (user_id, code_hash, expires_at)
      VALUES (${user.id}, ${codeHash(user.id, code)}, ${new Date(Date.now() + CODE_TTL_MS).toISOString()})
    `;

    // Vero reads the admin in Russian; the email says it both ways, code first.
    await sendEmail({
      from: SIGNIN_FROM,
      to: email,
      subject: `${code} is your Vero Photography sign-in code`,
      headers: { 'Auto-Submitted': 'auto-generated' },
      text:
        `${code}\n\n` +
        `Your code to sign in to the Vero Photography admin. It works once, for 10 minutes.\n` +
        `Код для входа в админку Vero Photography. Действует один раз, 10 минут.\n\n` +
        `If you did not ask for it, ignore this email: nobody can sign in without the code.\n`,
      html: buildLoginCodeHtml(code),
    });
    console.log(`[admin/login-code] code sent to admin ${user.id}`);
    return uniform();
  } catch (err) {
    console.error('[admin/login-code] request failed:', err);
    return uniform();
  }
}

/** The sign-in code email: the code first, then the same line in English and Russian. */
export function buildLoginCodeHtml(code: string): string {
  return emailLayout({
    audience: 'admin',
    title: 'Your sign-in code',
    preheader: 'Your code to sign in to the admin. It works once, for 10 minutes.',
    footnote: 'If you did not ask for it, ignore this email: nobody can sign in without the code.',
    body:
      emailKicker('Admin sign-in') +
      emailHeading('Your sign-in code') +
      emailCode(code) +
      emailP('Your code to sign in to the admin. It works once, for 10 minutes.', { tight: true }) +
      emailP('Код для входа в админку. Действует один раз, 10 минут.', { muted: true }),
  });
}

export async function verifyHandler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method not allowed' });
  const email = emailOf(req.body?.email);
  const code = typeof req.body?.code === 'string' ? req.body.code.replace(/\D/g, '') : '';
  if (!email || code.length !== 6) {
    await sleep(WRONG_DELAY_MS);
    return res.status(400).json({ success: false, error: 'Enter the 6-digit code' });
  }

  try {
    const sql = getDb();
    const keys = adminVerifyKeys(req, email);
    const gate = await throttled(sql, keys);
    if (gate.blocked) {
      res.setHeader('Retry-After', String(gate.retryAfterSec));
      return res.status(429).json({ success: false, error: tooManyAttempts(gate.retryAfterSec) });
    }

    const wrong = async () => {
      await recordFailure(sql, keys);
      await sleep(WRONG_DELAY_MS);
      return res.status(401).json({ success: false, error: 'That code is not right, or it has expired' });
    };

    const user = await activeAdmin(sql, email);
    if (!user) return wrong();

    const rows = (await sql`
      SELECT id, code_hash, attempts FROM admin_login_codes
      WHERE user_id = ${user.id} AND used_at IS NULL AND expires_at > NOW()
      ORDER BY created_at DESC
      LIMIT 1
    `) as Array<{ id: string; code_hash: string; attempts: number }>;
    const row = rows[0];
    if (!row || row.attempts >= MAX_ATTEMPTS) return wrong();

    const given = Buffer.from(codeHash(user.id, code), 'hex');
    const stored = Buffer.from(row.code_hash, 'hex');
    if (given.length !== stored.length || !timingSafeEqual(given, stored)) {
      await sql`
        UPDATE admin_login_codes
        SET attempts = attempts + 1,
            used_at = CASE WHEN attempts + 1 >= ${MAX_ATTEMPTS} THEN NOW() ELSE used_at END
        WHERE id = ${row.id}
      `;
      return wrong();
    }

    // Spend it first, and only go on if THIS request spent it: two requests
    // racing with the same code cannot both sign in.
    const spent = (await sql`
      UPDATE admin_login_codes SET used_at = NOW()
      WHERE id = ${row.id} AND used_at IS NULL
      RETURNING id
    `) as Array<{ id: string }>;
    if (spent.length === 0) return wrong();

    await clearFailures(sql, keys);
    await sql`UPDATE admin_users SET last_login_at = NOW() WHERE id = ${user.id}`;
    const token = await createAdminSession(user.id, typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined);
    return res.status(200).json({ success: true, session_token: token, level: user.level });
  } catch (err) {
    console.error('[admin/login-code] verify failed:', err);
    return res.status(500).json({ success: false, error: 'Could not sign in, please try again' });
  }
}
