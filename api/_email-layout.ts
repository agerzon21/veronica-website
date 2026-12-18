/**
 * The one look every email from the site wears (2026-12-18).
 *
 * Alex, after comparing the plain sign-in code email with gerz.dev's branded
 * one: "go through all the emails that we send out to people and make sure
 * that they're branded and just look nice, including like the signing codes
 * and anything else that we do."
 *
 * So every builder composes its body from the pieces below and hands it to
 * emailLayout(), which supplies the frame: a cream ground, an espresso band
 * with the logo and a thin gold rule, a white card, and a quiet footer. The
 * colours and type are the site's own (src/theme): cream #f4f0e9, espresso
 * #1c1916, gold #c9a96e (and #8a6a2f where gold has to be readable as text),
 * Cormorant Garamond for headings, Jost for the rest.
 *
 * EMAIL-SAFE ON PURPOSE. Tables and inline styles, because Gmail and Outlook
 * strip most of what a web page relies on. The <style> block only adds things
 * that are safe to lose (phone padding, link colours); everything must still
 * read without it. Fonts load where a client allows it (Apple Mail, iOS Mail)
 * and fall back to Georgia and Helvetica everywhere else, which is most of
 * Gmail. The logo is a PNG (Gmail does not render SVG) on its own espresso
 * ground, so it reads the same in dark mode and with images off the alt text
 * still says the name.
 *
 * What this deliberately does NOT wrap: Vero's own replies from Messages
 * (api/_email-signature.ts buildReplyHtml). Those are letters from a person,
 * and a branded card around them would make her sound like a newsletter.
 *
 * No gerz.dev credit in emails: Alex's standing rule (the credit lives in page
 * footers only, never contracts, invoices or emails).
 *
 * Plain-text bodies are not built here: each email keeps the text version it
 * already had, which is what plain-text clients and spam filters read.
 */

export const EMAIL_SITE = 'https://vero.photography';
/** 520x80 PNG of public/assets/images/logo-light.svg on espresso, shown at 260x40. */
export const EMAIL_LOGO_URL = `${EMAIL_SITE}/assets/images/email-logo.png`;

const CREAM = '#f4f0e9';
const ESPRESSO = '#1c1916';
const GOLD = '#c9a96e';
const GOLD_TEXT = '#8a6a2f';
const MUTED = '#6f665b';
const LINE = '#e6ddcf';
const PANEL = '#f7f2ea';

const SERIF = "'Cormorant Garamond',Georgia,'Times New Roman',serif";
const SANS = "Jost,'Helvetica Neue',Helvetica,Arial,sans-serif";

/** Escape text for HTML. Every value that came from a person goes through this. */
export function esc(s: string | null | undefined): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface EmailLayoutOptions {
  /** The body, built from the pieces below. Already HTML. */
  body: string;
  /** The grey line inbox lists show after the subject. Plain text. */
  preheader?: string;
  /** Document title, for the few clients that show it. Plain text. */
  title?: string;
  /** Small print under the card (why you got this, etc.). Already HTML. */
  footnote?: string;
  /** 'admin' marks the internal reminders and alerts as such. */
  audience?: 'client' | 'admin';
  lang?: string;
}

export function emailLayout(opts: EmailLayoutOptions): string {
  const admin = opts.audience === 'admin';
  const preheader = opts.preheader
    ? `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:${CREAM};opacity:0;">${esc(opts.preheader)}${'&#8199;&#847; '.repeat(40)}</div>`
    : '';
  const footnote = opts.footnote
    ? `<p style="margin:0 0 10px;font-family:${SANS};font-size:12px;line-height:1.6;color:${MUTED};">${opts.footnote}</p>`
    : '';
  const tagline = admin
    ? 'Vero Admin &middot; an automatic message from the site'
    : `Vero Photography &middot; <a href="${EMAIL_SITE}" style="color:${GOLD_TEXT};text-decoration:none;">vero.photography</a>`;

  return `<!DOCTYPE html>
<html lang="${esc(opts.lang || 'en')}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${esc(opts.title || 'Vero Photography')}</title>
<link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;1,500&family=Jost:wght@400;500&display=swap" rel="stylesheet">
<style>
  a { color: ${GOLD_TEXT}; }
  @media (max-width: 480px) {
    .vp-pad { padding: 30px 22px 28px !important; }
    .vp-outer { padding: 16px 8px 28px !important; }
    .vp-h1 { font-size: 30px !important; }
  }
</style>
</head>
<body style="margin:0;padding:0;background:${CREAM};-webkit-text-size-adjust:100%;">
${preheader}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${CREAM}" style="background:${CREAM};">
<tr><td class="vp-outer" align="center" style="padding:32px 12px 40px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;border-collapse:separate;">
  <tr><td align="center" bgcolor="${ESPRESSO}" style="background:${ESPRESSO};border-radius:14px 14px 0 0;padding:28px 24px 26px;">
    <a href="${EMAIL_SITE}" style="text-decoration:none;"><img src="${EMAIL_LOGO_URL}" width="260" height="40" alt="Vero Photography" style="display:block;border:0;width:260px;height:40px;color:${CREAM};font-family:${SERIF};font-size:24px;"></a>
  </td></tr>
  <tr><td height="3" bgcolor="${GOLD}" style="background:${GOLD};height:3px;line-height:3px;font-size:0;">&nbsp;</td></tr>
  <tr><td class="vp-pad" bgcolor="#ffffff" style="background:#ffffff;border:1px solid ${LINE};border-top:0;border-radius:0 0 14px 14px;padding:40px 44px 38px;font-family:${SANS};font-size:16px;line-height:1.65;color:${ESPRESSO};">
${opts.body}
  </td></tr>
  <tr><td align="center" style="padding:24px 20px 0;">
    ${footnote}
    <p style="margin:0;font-family:${SANS};font-size:12px;line-height:1.6;letter-spacing:0.04em;color:${MUTED};">${tagline}</p>
  </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;
}

// ── Pieces ──────────────────────────────────────────────────────────────────

/** The small letter-spaced gold line above a heading. Plain text. */
export function emailKicker(text: string): string {
  return `<p style="margin:0 0 10px;font-family:${SANS};font-size:11px;font-weight:500;letter-spacing:0.24em;text-transform:uppercase;color:${GOLD_TEXT};">${esc(text)}</p>`;
}

/** The serif heading. Plain text. */
export function emailHeading(text: string): string {
  return `<h1 class="vp-h1" style="margin:0 0 20px;font-family:${SERIF};font-size:34px;line-height:1.12;font-weight:500;color:${ESPRESSO};">${esc(text)}</h1>`;
}

/** A paragraph. HTML in, so callers escape what came from people. */
export function emailP(html: string, opts: { muted?: boolean; small?: boolean; tight?: boolean } = {}): string {
  const size = opts.small ? 14 : 16;
  const color = opts.muted ? MUTED : ESPRESSO;
  return `<p style="margin:0 0 ${opts.tight ? 6 : 16}px;font-family:${SANS};font-size:${size}px;line-height:1.65;color:${color};">${html}</p>`;
}

/** A pill button that survives Outlook (a table cell carries the colour). */
export function emailButton(href: string, label: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:26px 0 26px;"><tr>
<td align="center" bgcolor="${ESPRESSO}" style="background:${ESPRESSO};border-radius:999px;">
<a href="${esc(href)}" style="display:inline-block;padding:15px 34px;font-family:${SANS};font-size:13px;font-weight:500;letter-spacing:0.18em;text-transform:uppercase;color:${CREAM};text-decoration:none;border-radius:999px;">${esc(label)}</a>
</td></tr></table>`;
}

/** A one-time code, big and spaced, on a cream tile. */
export function emailCode(code: string): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 24px;"><tr>
<td align="center" bgcolor="${CREAM}" style="background:${CREAM};border:1px solid ${LINE};border-radius:12px;padding:22px 12px;font-family:${SANS};font-size:40px;line-height:1;font-weight:500;letter-spacing:0.32em;color:${ESPRESSO};">${esc(code)}</td>
</tr></table>`;
}

/** A soft beige box, for details, passwords and gifts. HTML in. */
export function emailPanel(html: string): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 22px;"><tr>
<td bgcolor="${PANEL}" style="background:${PANEL};border:1px solid ${LINE};border-radius:12px;padding:18px 22px;font-family:${SANS};font-size:15px;line-height:1.65;color:${ESPRESSO};">${html}</td>
</tr></table>`;
}

/** Label and value rows inside a panel. Labels are plain text, values HTML. */
export function emailDetails(rows: Array<[string, string]>): string {
  return emailPanel(
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">${rows
      .map(
        ([label, value]) =>
          `<tr><td valign="top" style="padding:4px 14px 4px 0;font-family:${SANS};font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:${GOLD_TEXT};white-space:nowrap;">${esc(label)}</td><td valign="top" style="padding:3px 0;font-family:${SANS};font-size:15px;line-height:1.55;color:${ESPRESSO};">${value}</td></tr>`,
      )
      .join('')}</table>`,
  );
}

/** A quoted message: someone's own words, set apart. Plain text in. */
export function emailQuote(text: string, label?: string): string {
  const head = label
    ? `<p style="margin:0 0 6px;font-family:${SANS};font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:${GOLD_TEXT};">${esc(label)}</p>`
    : '';
  return `${head}<p style="margin:0 0 22px;padding:4px 0 4px 16px;border-left:2px solid ${GOLD};font-family:${SERIF};font-size:19px;line-height:1.5;font-style:italic;color:${ESPRESSO};">${esc(text).replace(/\n/g, '<br>')}</p>`;
}

/** A link written out, for when a button does not work. HTML label in. */
export function emailFallbackLink(lead: string, url: string): string {
  return `<p style="margin:-8px 0 18px;font-family:${SANS};font-size:13px;line-height:1.6;color:${MUTED};">${lead}<br><a href="${esc(url)}" style="color:${GOLD_TEXT};word-break:break-all;">${esc(url)}</a></p>`;
}

/** A gold inline link. `long` lets a written-out URL wrap instead of widening the card. */
export function emailLink(href: string, label: string, opts: { long?: boolean } = {}): string {
  const wrap = opts.long ? 'word-break:break-all;font-size:13px;' : '';
  return `<a href="${esc(href)}" style="color:${GOLD_TEXT};text-decoration:underline;${wrap}">${esc(label)}</a>`;
}

/** A gallery password, set so it can be read and typed exactly. Plain text in. */
export function emailPassword(pw: string): string {
  return `<strong style="font-family:'SFMono-Regular',Menlo,Consolas,monospace;font-size:15px;letter-spacing:0.04em;color:${ESPRESSO};">${esc(pw)}</strong>`;
}

/** A thin rule. */
export function emailRule(): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 22px;"><tr><td height="1" bgcolor="${LINE}" style="background:${LINE};height:1px;line-height:1px;font-size:0;">&nbsp;</td></tr></table>`;
}

/** Vero's sign-off: the closing line, then her name in the serif italic. */
export function emailSignOff(closing = 'Warmly,', name = 'Veronika'): string {
  return `<p style="margin:26px 0 0;font-family:${SANS};font-size:16px;line-height:1.4;color:${ESPRESSO};">${esc(closing)}</p>
<p style="margin:2px 0 0;font-family:${SERIF};font-size:28px;line-height:1.2;font-style:italic;color:${ESPRESSO};">${esc(name)}</p>`;
}

/** Numbered steps. HTML items in. */
export function emailSteps(items: string[]): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 20px;">${items
    .map(
      (item, i) =>
        `<tr><td valign="top" width="34" style="padding:6px 0;"><span style="display:inline-block;width:24px;height:24px;line-height:24px;border-radius:12px;background:${ESPRESSO};color:${CREAM};text-align:center;font-family:${SANS};font-size:12px;font-weight:500;">${i + 1}</span></td><td valign="top" style="padding:7px 0;font-family:${SANS};font-size:15px;line-height:1.55;color:${ESPRESSO};">${item}</td></tr>`,
    )
    .join('')}</table>`;
}

/** Monospace block for a command (admin emails only). Plain text in. */
export function emailCommand(text: string): string {
  return `<div style="margin:6px 0 4px;background:${ESPRESSO};color:${CREAM};padding:10px 12px;border-radius:8px;font-family:'SFMono-Regular',Menlo,Consolas,monospace;font-size:12px;line-height:1.5;word-break:break-all;">${esc(text)}</div>`;
}
