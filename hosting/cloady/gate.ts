/**
 * The gate (gerz.dev's kind, docs/CLOADY.md): on our own server nothing leaves for a person, a client or a paid service
 * until OUTBOUND=on. That is set on move day only, in the same step as SITE_ENV=production and TIMER=on.
 *
 * Closed (the default), the server process starts without every key that sends: mail (Resend), Instagram and WhatsApp
 * replies, pushes, AI drafts, Drive (contract copies are written there), redeploys, Blob, and a live card key (a test key
 * stays). The clock stays off and every answer says noindex. So a copy of the site with real keys and a copy of the real
 * data can be tried on its *.cloady.io name and still reach nobody. Scripts run by hand in the container (dbcopy,
 * copy-blobs, migrate) are separate processes and keep what they need.
 *
 * PREVIEW=1 (the app vero-preview: stand-in data, a client request's branch) keeps the gate closed for good: it refuses to
 * start with OUTBOUND=on or SITE_ENV=production.
 */
export const SENDING_KEYS = [
  'RESEND_API_KEY',
  'IG_ACCESS_TOKEN',
  'WHATSAPP_ACCESS_TOKEN',
  'OPENAI_API_KEY',
  'VAPID_PRIVATE_KEY',
  'GOOGLE_SERVICE_ACCOUNT_JSON',
  'CLOADY_DEPLOY_TOKEN',
  'VERCEL_DEPLOY_HOOK_URL',
  'BLOB_READ_WRITE_TOKEN',
] as const;

const yes = (v: string | undefined) => /^(on|1|true|yes)$/i.test((v ?? '').trim());

export type Gate = { open: boolean; preview: boolean; dropped: string[]; stop?: string };

/** Reads the settings and, when closed, takes the sending keys out of them. Never prints a value. */
export function applyGate(env: NodeJS.ProcessEnv): Gate {
  const preview = yes(env.PREVIEW), open = yes(env.OUTBOUND);
  if (preview && open) return { open: false, preview, dropped: [], stop: 'PREVIEW=1 and OUTBOUND=on: a preview never sends. Stopping.' };
  if (preview && env.SITE_ENV === 'production') return { open: false, preview, dropped: [], stop: 'PREVIEW=1 and SITE_ENV=production: a preview is never the real site. Stopping.' };
  if (open) return { open, preview, dropped: [] };
  const dropped: string[] = [];
  for (const k of SENDING_KEYS) if (env[k]) { delete env[k]; dropped.push(k); }
  if (env.STRIPE_SECRET_KEY && !/^[sr]k_test_/.test(env.STRIPE_SECRET_KEY.trim())) { delete env.STRIPE_SECRET_KEY; dropped.push('STRIPE_SECRET_KEY'); }
  if (yes(env.TIMER)) { env.TIMER = 'off'; dropped.push('TIMER'); }
  return { open, preview, dropped };
}
