/**
 * Does this message look like a scam: a link built to steal a password, or
 * someone pretending to be a company?
 *
 * WHY THIS EXISTS
 * On 2026-09-28 and 2026-10-09 a "wedding client" called James Brian sent
 * "SharePoint Shared Wedding Events ... SEE DOCUMENT" with a link to
 * ashrodgx.com carrying vero@vero.photography inside it. The page behind it
 * asked for a Microsoft login. Nothing in the inbox said a word, the
 * Assistant drafted him a friendly follow-up, and it was sent.
 *
 * Used in three places: the thread and the conversation list warn Vero
 * (src/components/AdminMessages.tsx, api/admin/_messages-list.ts), and the
 * reply engine will not write to a flagged thread (api/_ai-reply.ts).
 *
 * DELIBERATELY NARROW. A warning that fires on real couples teaches her to
 * ignore it, which is worse than none. Nearly every rule needs a LINK, plus a
 * reason the link is not what it claims to be; the two that do not (a login
 * code, a check with money to pass on) are asking for something no couple
 * asks for. Run it over the whole stored inbox
 * before loosening anything: it must catch both James Brian messages and not
 * one client or genuine company.
 *
 * It cannot catch everything, and the copy beside it must never suggest that
 * an unmarked message is safe.
 *
 * No imports: api/ reaches this file, see reference_api_esm_extensions.
 */

export type SuspicionReason =
  /** The link carries Vero's own address, so a fake login page is pre-filled. */
  | 'your_address'
  /** "Shared document" or a sign-in brand, but the link goes somewhere else. */
  | 'fake_document'
  /** "Your account will be suspended", with a link that is not the company's. */
  | 'account_threat'
  /** The sender's name is a company's; the address is not. */
  | 'impersonation'
  /** The address is disguised: raw numbers, look-alike letters, name@host. */
  | 'disguised_link'
  /** The link downloads a program. */
  | 'program_download'
  /** Asks her to pass on a login code: that is how an Instagram is stolen. */
  | 'code_request'
  /** Pays by check and wants part of it sent on to somebody else. */
  | 'overpayment';

export interface MessageSender {
  name?: string | null;
  /** The email address, for email threads. Empty on Instagram and WhatsApp. */
  address?: string | null;
}

const OUR_DOMAIN = 'vero.photography';

/** Who really owns which addresses. A subdomain of any of these counts. */
const BRANDS: Array<{
  word: RegExp;
  domains: string[];
  /** Shares files or asks for sign-ins, so "see document" is its bait. */
  document?: boolean;
  /** The name as it appears inside a look-alike address: instagram-help.com. */
  inHost?: RegExp;
}> = [
  { word: /share\s?point|one\s?drive|microsoft|office\s?365/i, document: true, inHost: /sharepoint|onedrive|microsoft|office365/,
    domains: ['microsoft.com', 'sharepoint.com', 'onedrive.com', 'live.com', 'office.com', 'office365.com', 'outlook.com', '1drv.ms', 'aka.ms', 'microsoftonline.com', 'onedrive.live.com'] },
  { word: /docu\s?sign/i, document: true, inHost: /docusign/, domains: ['docusign.com', 'docusign.net'] },
  { word: /drop\s?box/i, document: true, inHost: /dropbox/, domains: ['dropbox.com', 'db.tt', 'dropboxusercontent.com', 'hellosign.com'] },
  { word: /google\s+(?:docs?|drive|forms?|sheets?)/i, document: true, domains: ['google.com', 'goo.gl', 'forms.gle'] },
  { word: /we\s?transfer/i, document: true, inHost: /wetransfer/, domains: ['wetransfer.com', 'we.tl'] },
  { word: /adobe/i, document: true, domains: ['adobe.com', 'adobe.ly', 'adobesign.com', 'echosign.com', 'behance.net'] },
  { word: /instagram|facebook|\bmeta\b/i, inHost: /instagram|facebook/, domains: ['instagram.com', 'facebook.com', 'facebookmail.com', 'meta.com', 'metamail.com', 'fb.com', 'fb.me', 'fb.watch', 'ig.me', 'instagr.am', 'threads.net', 'threads.com', 'whatsapp.com', 'wa.me'] },
  { word: /pay\s?pal/i, inHost: /paypal/, domains: ['paypal.com', 'paypal.me', 'paypal-communication.com', 'paypalobjects.com'] },
  { word: /\bstripe\b/i, domains: ['stripe.com'] },
  { word: /\bvenmo\b/i, domains: ['venmo.com'] },
  { word: /\bzelle\b/i, domains: ['zellepay.com', 'zelle.com'] },
  { word: /\bvercel\b/i, domains: ['vercel.com', 'vercel.app'] },
  { word: /\bgo\s?daddy\b/i, domains: ['godaddy.com'] },
  // Never the bare word: Chase is also a groom's first name.
  { word: /\bchase\W+(?:bank|research|fraud|support|security|alerts?|card|sapphire|customer)\b|jp\s?morgan/i, domains: ['chase.com', 'jpmorgan.com', 'jpmchase.com'] },
];

/** Two-part endings where the owner is the third part from the end. */
const DOUBLE_ENDINGS = /\.(?:co|com|org|net|gov|ac)\.[a-z]{2}$/;

function ownerOf(host: string): string {
  const parts = host.toLowerCase().replace(/\.$/, '').split('.');
  return parts.slice(DOUBLE_ENDINGS.test(host) ? -3 : -2).join('.');
}

const belongsTo = (host: string, domains: readonly string[]) =>
  domains.some((d) => host === d || host.endsWith(`.${d}`));

function decode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

interface Link {
  raw: string;
  host: string;
  /** Where it sits in the text, to read the words around it. */
  at: number;
  end: number;
}

function hostOf(raw: string): string | null {
  const m = /^https?:\/\/([^/?#\s]+)/i.exec(raw);
  if (!m) return null;
  return m[1].split('@').pop()!.replace(/:\d+$/, '').toLowerCase();
}

/**
 * Outlook and Google wrap every link in an address of their own, and Outlook's
 * carries the RECIPIENT's address too, so a venue's ordinary email would trip
 * the your_address rule. Judge the address inside the wrapper.
 */
function unwrap(raw: string): string {
  const host = hostOf(raw) ?? '';
  const wrapped =
    belongsTo(host, ['safelinks.protection.outlook.com']) || (belongsTo(host, ['google.com']) && /\/url\?/.test(raw));
  if (!wrapped) return raw;
  const inner = /[?&](?:url|q)=([^&\s]+)/i.exec(raw);
  const target = inner ? decode(inner[1]) : '';
  return /^https?:/i.test(target) ? target : raw;
}

function linksIn(text: string): Link[] {
  const out: Link[] = [];
  for (const m of text.matchAll(/https?:\/\/[^\s<>"')\]]+/gi)) {
    const raw = unwrap(m[0]);
    const host = hostOf(raw);
    if (host && !belongsTo(host, [OUR_DOMAIN])) out.push({ raw, host, at: m.index!, end: m.index! + m[0].length });
  }
  return out;
}

const DOCUMENT_CALL =
  /\b(?:see|view|open|review|access|download|sign)\s+(?:the\s+|your\s+|shared\s+)*(?:documents?|files?|pdf|attachment|invoice)\b|\bshared\s+(?:a\s+)?(?:document|file|folder)/i;

/** The subject is "you", something bad is about to happen to your account. */
const ACCOUNT_THREAT =
  /\b(?:account|page|profile|mailbox|domain|password)\b[^.!?\n]{0,80}\b(?:suspend|disabl|deactivat|terminat|restrict|expir|delet|locked|violat)|\b(?:copyright|trademark|community (?:standards|guidelines))\b[^.!?\n]{0,60}\b(?:violat|infring|complaint|report)|\b(?:verify|confirm|validate)\s+your\s+(?:account|identity|password|mailbox|email)/i;

const CODE_REQUEST =
  /\b(?:send|share|forward|give|tell|screenshot)\b[^.!?\n]{0,50}\b(?:verification|security|login|log-in|confirmation|(?:6|six)[-\s]digit)\s+code\b/i;

/**
 * Not "never share your code", which is what the real companies say. Read as
 * the words before the match rather than a lookbehind: iPhones before iOS 16.4
 * cannot parse one, and it would take the whole admin page down with it.
 */
function asksForCode(text: string): boolean {
  const m = CODE_REQUEST.exec(text);
  if (!m) return false;
  return !/\b(?:never|not|don['\u2019]?t)\s+(?:\w+\s+)?$/i.test(text.slice(Math.max(0, m.index - 30), m.index));
}

const CHECK = /\b(?:certified|cashier['\u2019]?s?|bank)\s+che(?:ck|que)\b|\b(?:mail|send|issue)\s+(?:you\s+)?(?:a|the)\s+che(?:ck|que)\b/i;
const PASS_IT_ON =
  /\b(?:excess|overpa\w+|remaining\s+(?:funds|balance)|rest\s+of\s+the\s+(?:money|funds))\b[^.!?\n]{0,80}\b(?:to|for)\s+(?:the|my|our)\b|\b(?:forward|transfer|wire|send|pay)\b[^.!?\n]{0,60}\bto\s+(?:the|my|our)\s+(?:event\s+|wedding\s+)?(?:planner|coordinator|consultant|agent|caterer|mover|decorator)\b/i;

const PROGRAM = /\.(?:exe|msi|scr|bat|cmd|apk|dmg|pkg|iso|vbs|jar)(?:$|[?#])/i;

export function suspiciousMessage(text: string, sender: MessageSender = {}): SuspicionReason | null {
  const address = (sender.address ?? '').trim().toLowerCase();
  const senderHost = address.includes('@') ? address.split('@').pop()! : '';
  if (senderHost && belongsTo(senderHost, [OUR_DOMAIN])) return null;
  const senderOwner = senderHost ? ownerOf(senderHost) : '';
  const fromBrand = (domains: readonly string[]) => Boolean(senderHost) && belongsTo(senderHost, domains);
  // A real company's newsletter talks about accounts, rivals and Facebook all
  // day. The mail server's own address is the evidence that it is really them.
  const fromAnyBrand = BRANDS.some((b) => fromBrand(b.domains));

  if (!fromAnyBrand && asksForCode(text)) return 'code_request';
  if (CHECK.test(text) && PASS_IT_ON.test(text)) return 'overpayment';

  const links = linksIn(text);
  if (links.length === 0) return null;

  for (const link of links) {
    if (/^https?:\/\/[^/?#\s]*@/i.test(link.raw)) return 'disguised_link';
    if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(link.host) || /(?:^|\.)xn--/.test(link.host)) return 'disguised_link';
    if (PROGRAM.test(link.raw)) return 'program_download';
    for (const brand of BRANDS) {
      if (brand.inHost?.test(ownerOf(link.host)) && !belongsTo(link.host, brand.domains)) return 'disguised_link';
    }
  }

  for (const link of links) {
    // A company's own unsubscribe link carries her address too, so a link back
    // to whoever sent the message is not the sign. One to a stranger is.
    if (decode(link.raw).toLowerCase().includes(`@${OUR_DOMAIN}`) && ownerOf(link.host) !== senderOwner) {
      return 'your_address';
    }
  }

  for (const link of links) {
    const around = text.slice(Math.max(0, link.at - 90), link.at);
    for (const brand of BRANDS) {
      if (!brand.document || !brand.word.test(around)) continue;
      if (belongsTo(link.host, brand.domains) || fromBrand(brand.domains)) continue;
      if (DOCUMENT_CALL.test(around)) return 'fake_document';
    }
  }

  if (fromAnyBrand) return null;

  // The threat has to be what the message is about, so it is looked for at the
  // top; terms and conditions at the bottom of a newsletter mention all of it.
  const threat = ACCOUNT_THREAT.test(text.slice(0, 1200));
  for (const brand of BRANDS) {
    if (!links.some((l) => !belongsTo(l.host, brand.domains))) continue;
    if (senderHost && brand.word.test(sender.name ?? '')) return 'impersonation';
    if (threat && brand.word.test(text.slice(0, 1200))) return 'account_threat';
    // In a direct message "your account" already means this one.
    if (threat && !senderHost && /instagram|facebook/.test(brand.domains.join())) return 'account_threat';
  }

  return null;
}
